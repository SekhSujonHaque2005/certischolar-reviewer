import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react'
import { MotionConfig } from 'framer-motion'
import { Bell, ChevronLeft, ChevronRight, FileCheck2, FileSearch, House, Search, Settings2, ShieldCheck, User } from 'lucide-react'
import BrandMark from './BrandMark.jsx'
import config from './config.json'
import { WorkspaceTokenContext } from './Fields.jsx'
import { Notice } from './Resources.jsx'
import { getOnboarding } from './ui/accountApi.js'
import GlobalSearch from './ui/GlobalSearch.jsx'
import NotificationBell from './ui/NotificationBell.jsx'
import './workspace.css'

const Overview = lazy(() => import('./Overview.jsx'))
const ReviewWorkbench = lazy(() => import('./ReviewWorkbench.jsx'))
const Section = lazy(() => import('./Section.jsx'))
const OnboardingPage = lazy(() => import('./ui/OnboardingPage.jsx'))
const ProfilePage = lazy(() => import('./ui/ProfilePage.jsx'))
const SettingsPage = lazy(() => import('./ui/SettingsPage.jsx'))

const customPages = [
  { slug: '', title: 'Workstation', icon: House, lead: config.description },
  { slug: 'workbench', title: 'Document Workbench', icon: FileSearch, lead: 'Inspect uploaded PDFs & scans side-by-side with extracted details and review notes.' },
  { slug: 'cases', title: 'Case Queue', icon: FileCheck2, lead: 'Assigned verification queue and document escalations.' },
  { slug: 'inbox', title: 'Inbox', icon: Bell, lead: 'Notifications and assignment alerts.' },
  { slug: 'onboarding', title: 'Staff Verification', icon: ShieldCheck, lead: 'Upload your Institutional Staff ID for administrator approval.' },
  { slug: 'profile', title: 'Profile', icon: User, lead: 'Verification officer profile and completeness.' },
  { slug: 'settings', title: 'Settings', icon: Settings2, lead: 'Display density, language, notifications, and password.' },
]

const subscribeRoute = cb => { window.addEventListener('hashchange', cb); return () => window.removeEventListener('hashchange', cb) }
const getRoute = () => window.location.hash

export default function Workspace({ session, signOut }) {
  const hash = useSyncExternalStore(subscribeRoute, getRoute)
  const route = hash.replace(/^#\/?/, '').split('?')[0].replace(/\/$/, '')
  const active = customPages.find(p => p.slug === route) || config.sections.find(s => s.slug === route) || customPages[0]

  const [collapsed, setCollapsed] = useState(false)
  const [epoch, setEpoch] = useState(0)
  const [onboarding, setOnboarding] = useState(null)
  const [onboardingReady, setOnboardingReady] = useState(() => !session?.accessToken)
  const [searchOpen, setSearchOpen] = useState(false)
  const [displayPrefs, setDisplayPrefs] = useState({ fontScale: 100, density: 'comfortable' })

  const runtime = {
    token: session?.accessToken,
    claims: session?.claims,
    epoch,
    onboarding,
    onboardingReady,
    refresh: () => setEpoch(v => v + 1),
  }

  useEffect(() => {
    if (!runtime.token) {
      setOnboardingReady(true)
      return
    }
    setOnboardingReady(false)
    getOnboarding(runtime.token)
      .then(setOnboarding)
      .catch(() => {})
      .finally(() => setOnboardingReady(true))
  }, [runtime.token, epoch])

  useEffect(() => {
    document.title = `${active.title} | CertiScholar Reviewer`
    window.scrollTo(0, 0)
  }, [route, active])

  function renderPage() {
    if (!route) return <Overview config={config} runtime={runtime} />
    if (route === 'workbench') return <ReviewWorkbench runtime={runtime} />
    if (route === 'onboarding') return <OnboardingPage config={config} runtime={runtime} />
    if (route === 'profile') return <ProfilePage config={config} runtime={runtime} />
    if (route === 'settings') return <SettingsPage config={config} runtime={runtime} signOut={signOut} displayPrefs={displayPrefs} onDisplayChange={setDisplayPrefs} />
    const section = config.sections.find(s => s.slug === route)
    return section ? <Section section={section} runtime={runtime} /> : <Notice>Requested section unavailable.</Notice>
  }

  return (
    <MotionConfig reducedMotion="user">
      <WorkspaceTokenContext.Provider value={runtime.token || ''}>
        <div
          className={`cs-shell cs-reviewer-rail${collapsed ? ' is-collapsed' : ''}${displayPrefs.density === 'compact' ? ' cs-compact' : ''}`}
          data-portal="reviewer"
          style={{ fontSize: `${Math.round(14 * (displayPrefs.fontScale || 100) / 100)}px` }}
        >
          <aside className="cs-rail">
            <div className="cs-rail-top">
              {!collapsed && <a className="cs-brand" href="#/"><BrandMark subtitle="Reviewer Desk" /></a>}
              <button
                type="button"
                className="cs-icon-button"
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                onClick={() => setCollapsed(v => !v)}
              >
                {collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
              </button>
            </div>
            <nav className="cs-rail-nav" aria-label="Reviewer workstation navigation">
              {customPages.map(item => {
                const Icon = item.icon
                const current = route === item.slug
                return (
                  <a
                    key={item.slug}
                    href={`#/${item.slug}`}
                    className={`cs-rail-link${current ? ' is-active' : ''}`}
                    title={collapsed ? item.title : undefined}
                  >
                    <Icon size={18} />
                    {!collapsed && <span>{item.title}</span>}
                  </a>
                )
              })}
            </nav>
            <div className="cs-rail-foot">{signOut}</div>
          </aside>

          <div className="cs-main-shell">
            <header className="cs-top">
              <div className="cs-top-left">
                <strong style={{ fontSize: 15 }}>Verification Workstation</strong>
                <span className="cs-role-chip" style={{ background: '#ccfbf1', color: '#115e59' }}>reviewer</span>
              </div>
              <div className="cs-top-actions">
                <button type="button" className="cs-icon-button" aria-label="Search" onClick={() => setSearchOpen(true)}><Search size={17} /></button>
                <NotificationBell token={runtime.token} epoch={epoch} />
                <a className="cs-icon-button" href="#/profile" aria-label="Profile"><User size={17} /></a>
              </div>
            </header>

            <main className="cs-main">
              {route !== '' && (
                <div className="cs-head" style={{ marginBottom: 16 }}>
                  <h1 style={{ fontFamily: "'Lora', Georgia, serif", fontWeight: 600 }}>{active.title}</h1>
                  {active.lead && <p style={{ color: 'var(--cs-muted)', marginTop: 3 }}>{active.lead}</p>}
                </div>
              )}
              <Suspense fallback={<Notice>Loading workstation...</Notice>}>
                {renderPage()}
              </Suspense>
            </main>
          </div>

          <GlobalSearch pages={customPages} open={searchOpen} onOpenChange={setSearchOpen} />
        </div>
      </WorkspaceTokenContext.Provider>
    </MotionConfig>
  )
}
