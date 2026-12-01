import { useEffect, useState } from 'react'
import { ArrowRight, CheckCircle2, Clock, FileCheck2, FileSearch, FileText, ShieldAlert } from 'lucide-react'
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { call } from './api.js'
import { getAnalyticsOverview, getOnboarding } from './ui/accountApi.js'
import { DoubleBezelCard, RiskBadge } from './ui/RadixUI.jsx'
import EmptyScenario from './ui/EmptyScenario.jsx'

export default function Overview({ config, runtime }) {
  const token = runtime.token
  const [live, setLive] = useState(null)
  const [onboarding, setOnboarding] = useState(null)
  const [cases, setCases] = useState([])

  useEffect(() => {
    if (!token) {
      setLive(null)
      setOnboarding(null)
      setCases([])
      return
    }
    getAnalyticsOverview(token).then(setLive).catch(() => setLive(null))
    getOnboarding(token).then(setOnboarding).catch(() => setOnboarding(null))
    call('listReviewCases', { token })
      .then(res => setCases(res.data?.results || []))
      .catch(() => setCases([]))
  }, [token, runtime.epoch])

  const analytics = live || {}
  const statusData = Object.entries(analytics.applicationsByStatus || {}).map(([name, total]) => ({ name, total }))

  const stats = [
    { label: 'Assigned / Tenant Cases', value: analytics.applicationsCount ?? cases.length, icon: FileText, bg: '#f0fdfa', color: '#0f766e' },
    { label: 'Documents Logged', value: analytics.documentsCount ?? 0, icon: FileCheck2, bg: '#e0f2fe', color: '#0369a1' },
    { label: 'Passports Issued', value: analytics.passportsIssuedCount ?? 0, icon: CheckCircle2, bg: '#d1fae5', color: '#059669' },
  ]

  return (
    <div className="cs-section" style={{ display: 'grid', gap: 18 }}>
      <DoubleBezelCard
        title="Clinical Verification Workstation"
        subtitle={live ? config.description : `${config.description} (Sign in to load assigned queue)`}
        action={
          <a className="cs-button cs-primary" href="#/workbench">
            Open Split-Screen Workbench <ArrowRight size={15} />
          </a>
        }
      >
        <div style={{ display: 'grid', gap: 16 }}>
          {token && onboarding && !onboarding.isVerified && (
            <div className="cs-notice cs-attention">
              <ShieldAlert size={17} />
              <div style={{ flex: 1 }}>
                <strong>Staff Identity Verification ({onboarding.status})</strong>: Upload your Institutional Staff ID before finalizing sensitive verification decisions.
              </div>
              <a className="cs-button cs-small cs-primary" href="#/onboarding">Verify Staff ID</a>
            </div>
          )}
          <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
            {stats.map(item => {
              const Icon = item.icon
              return (
                <div key={item.label} style={{ padding: 16, borderRadius: 14, background: 'var(--cs-bg)', border: '1px solid var(--cs-line)', display: 'grid', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ width: 34, height: 34, borderRadius: 10, background: item.bg, color: item.color, display: 'grid', placeItems: 'center' }}>
                      <Icon size={17} />
                    </span>
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--cs-muted)' }}>{item.label}</span>
                  </div>
                  <strong style={{ fontSize: 28, lineHeight: 1 }}>{item.value}</strong>
                </div>
              )
            })}
          </div>
        </div>
      </DoubleBezelCard>

      <div className="cs-overview-grid">
        <DoubleBezelCard
          title="Applications by Review Stage"
          subtitle="Live case counts across stages"
          action={<FileSearch size={18} />}
        >
          {statusData.length > 0 ? (
            <div style={{ width: '100%', height: 225 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={statusData}>
                  <XAxis dataKey="name" tick={{ fontSize: 10.5 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="total" fill="#0f766e" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyScenario
              variant="velocity"
              title={token ? 'No active cases' : 'Review stage chart'}
              description={token ? 'No submitted review cases recorded yet in your queue.' : 'Sign in as a Verification Officer to view live review progress.'}
            />
          )}
        </DoubleBezelCard>

        <DoubleBezelCard
          title="Priority Review Queue"
          subtitle="Next applications awaiting document inspection"
          action={<Clock size={18} />}
        >
          <div style={{ display: 'grid', gap: 10 }}>
            {cases.length > 0 ? cases.slice(0, 4).map(item => (
              <a
                key={item.id}
                href="#/workbench"
                style={{ textDecoration: 'none', color: 'inherit', padding: '10px 12px', borderRadius: 12, background: 'var(--cs-bg)', border: '1px solid var(--cs-line)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}
              >
                <div>
                  <strong style={{ display: 'block', fontSize: 13.5 }}>{item.applicantName} ({item.applicationNumber})</strong>
                  <span style={{ fontSize: 12, color: 'var(--cs-muted)' }}>
                    {item.scheme?.title || item.schemeTitle || 'Institutional Scheme'} | {item.status}
                  </span>
                </div>
                <RiskBadge
                  score={item.ruleEngineResult === 'ELIGIBLE' ? 10 : 45}
                  level={item.ruleEngineResult === 'ELIGIBLE' ? 'LOW' : 'MEDIUM'}
                />
              </a>
            )) : (
              <EmptyScenario
                variant="review"
                compact
                title={token ? 'Queue clear' : 'Inspection packets'}
                description={token ? 'Your verification queue is currently clear.' : 'Sign in to open assigned document inspection packets.'}
              />
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <a className="cs-button cs-primary cs-small" href="#/workbench">Launch Split Workbench</a>
              <a className="cs-button cs-small" href="#/inbox">View Escalations</a>
            </div>
          </div>
        </DoubleBezelCard>
      </div>
    </div>
  )
}
