import { useEffect, useState } from 'react'
import { CheckCircle2, FileSearch, ShieldAlert } from 'lucide-react'
import { call } from './api.js'
import AiDraftButton from './ui/AiDraftButton.jsx'
import ApplicationChat from './ui/ApplicationChat.jsx'
import DocumentViewer, { detectDocumentInfo } from './ui/DocumentViewer.jsx'
import { AriaListbox, DoubleBezelCard, RiskBadge, VerificationGateCard } from './ui/RadixUI.jsx'

export default function ReviewWorkbench({ runtime }) {
  const token = runtime.token
  const [cases, setCases] = useState([])
  const [selectedId, setSelectedId] = useState('')
  const [detail, setDetail] = useState(null)
  const [detailEtag, setDetailEtag] = useState('')
  const [selectedDocIdx, setSelectedDocIdx] = useState(0)
  const [docAsset, setDocAsset] = useState(null)
  const [activeFieldIdx, setActiveFieldIdx] = useState(0)
  const [decisionStatus, setDecisionStatus] = useState('COMMITTEE_REVIEW')
  const [remarks, setRemarks] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)

  useEffect(() => {
    if (!token) return
    call('listReviewCases', { token })
      .then(res => {
        const list = res.data?.results || []
        setCases(list)
        if (!selectedId && list.length) setSelectedId(list[0].id)
      })
      .catch(() => {})
  }, [token, runtime.epoch])

  useEffect(() => {
    if (!token || !selectedId) return
    let active = true
    setSelectedDocIdx(0)
    setActiveFieldIdx(0)
    call('getReviewCase', { token, params: { application_id: selectedId } })
      .then(res => {
        if (!active) return
        setDetail(res.data)
        setDetailEtag(res.etag || '')
      })
      .catch(() => {})
    return () => { active = false }
  }, [token, selectedId, runtime.epoch])

  const docs = detail?.documents || []
  const currentDoc = docs[selectedDocIdx] || docs[0]
  const fields = currentDoc?.extractedFields || []

  useEffect(() => {
    if (!token || !currentDoc?.id) {
      setDocAsset(null)
      return
    }
    let active = true
    let createdUrl = ''
    call('downloadDocument', { token, params: { document_id: currentDoc.id } })
      .then(async fileRes => {
        if (!active || !(fileRes.data instanceof Blob)) return
        const info = await detectDocumentInfo(fileRes.data, {
          fallbackName: currentDoc.fileName,
          fallbackMime: currentDoc.mimeType,
          headers: fileRes.headers,
        })
        if (!active) return
        createdUrl = URL.createObjectURL(fileRes.data)
        setDocAsset({ blob: fileRes.data, url: createdUrl, fileName: info.fileName, mimeType: info.mimeType })
      })
      .catch(() => {
        if (active) setDocAsset(null)
      })
    return () => {
      active = false
      if (createdUrl) URL.revokeObjectURL(createdUrl)
    }
  }, [token, currentDoc?.id, currentDoc?.fileName, currentDoc?.mimeType])

  async function submitDecision(e) {
    e.preventDefault()
    if (!token || !detail || !remarks.trim() || busy) return
    setBusy(true)
    setNotice(null)
    try {
      await call('recordReviewerDecision', {
        token,
        params: { application_id: detail.id },
        etag: detailEtag,
        key: crypto.randomUUID(),
        body: { status: decisionStatus, remarks: remarks.trim() },
      })
      setNotice({ kind: 'success', text: `Case transitioned to ${decisionStatus}.` })
      runtime.refresh?.()
    } catch (err) {
      setNotice({ kind: 'error', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  if (token && runtime.onboardingReady && (!runtime.onboarding || !runtime.onboarding.isVerified)) {
    return (
      <div className="cs-section" style={{ display: 'grid', gap: 16 }}>
        <DoubleBezelCard
          title="Document Verification Workbench"
          subtitle="Complete institutional staff verification before reviewing applicant records"
        >
          <VerificationGateCard
            onboarding={runtime.onboarding}
            workflowLabel="reviewing applications and recording verification decisions"
          />
        </DoubleBezelCard>
      </div>
    )
  }

  return (
    <div className="cs-section" style={{ display: 'grid', gap: 16 }}>
      <DoubleBezelCard
        title="Document Verification Workbench"
        subtitle="Compare original uploaded PDFs and images alongside extracted details and verification alerts"
        action={
          <div style={{ minWidth: 260 }}>
            <AriaListbox
              value={selectedId}
              options={cases.map(c => ({ value: c.id, label: `${c.applicationNumber} | ${c.applicantName}` }))}
              placeholder="Select assigned case"
              onChange={setSelectedId}
            />
          </div>
        }
      >
        {!detail ? (
          <p className="cs-muted">Select an assigned application case to open split-screen inspection.</p>
        ) : (
          <div style={{ display: 'grid', gap: 18, gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
            {/* Left Pane: Original File & SVG OCR Bounding-Box Overlay */}
            <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
              {docs.length > 1 && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {docs.map((doc, idx) => (
                    <button
                      key={doc.id || idx}
                      type="button"
                      className={`cs-button cs-small${idx === selectedDocIdx ? ' cs-primary' : ''}`}
                      onClick={() => { setSelectedDocIdx(idx); setActiveFieldIdx(0) }}
                    >
                      {doc.customLabel ? `${doc.customLabel} (${doc.fileName})` : doc.fileName}
                    </button>
                  ))}
                </div>
              )}
              {docAsset ? (
                <DocumentViewer
                  blob={docAsset.blob}
                  blobUrl={docAsset.url}
                  fileName={docAsset.fileName}
                  mimeType={docAsset.mimeType}
                  boxes={fields}
                  activeBoxIdx={activeFieldIdx}
                  minHeight={360}
                />
              ) : (
                <div style={{ position: 'relative', minHeight: 360, borderRadius: 14, border: '1px solid var(--cs-line)', background: '#0f172a', display: 'grid', placeItems: 'center', padding: 24, color: '#cbd5e1', textAlign: 'center', fontSize: 13 }}>
                  <div>
                    <FileSearch size={28} style={{ marginBottom: 8 }} />
                    <div>Original scan preview renders here once document bytes are uploaded.</div>
                  </div>
                </div>
              )}
            </div>

            {/* Right Pane: OCR Verification, Risk & Decision */}
            <div style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <strong style={{ fontSize: 16 }}>{detail.applicantName}</strong>
                  <div style={{ fontSize: 12.5, color: 'var(--cs-muted)' }}>{detail.scheme?.title} | {detail.status}</div>
                </div>
                <RiskBadge score={detail.ruleEngineResult === 'ELIGIBLE' ? 12 : 46} level={detail.ruleEngineResult === 'ELIGIBLE' ? 'LOW' : 'MEDIUM'} />
              </div>

              <div style={{ display: 'grid', gap: 8, padding: 12, borderRadius: 12, background: 'var(--cs-bg)', border: '1px solid var(--cs-line)' }}>
                <strong style={{ fontSize: 13 }}>Extracted Document Details ({fields.length})</strong>
                {fields.length ? fields.map((f, idx) => (
                  <button
                    key={f.id || idx}
                    type="button"
                    onClick={() => setActiveFieldIdx(idx)}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      borderRadius: 9,
                      border: `1px solid ${idx === activeFieldIdx ? 'var(--cs-accent)' : 'var(--cs-line)'}`,
                      background: '#ffffff',
                      textAlign: 'left',
                    }}
                  >
                    <span><strong>{f.fieldName}:</strong> {f.correctedValue || f.extractedValue}</span>
                    <span style={{ fontSize: 12, color: 'var(--cs-muted)' }}>{Math.round((f.confidence || 0) * 100)}%</span>
                  </button>
                )) : (
                  <span style={{ fontSize: 12.5, color: 'var(--cs-muted)' }}>No automated document fields extracted yet.</span>
                )}
              </div>

              {detail.customResponses && Object.keys(detail.customResponses).length > 0 && (
                <div style={{ display: 'grid', gap: 8, padding: 12, borderRadius: 12, background: 'var(--cs-bg)', border: '1px solid var(--cs-line)' }}>
                  <strong style={{ fontSize: 13 }}>Additional Scheme Responses</strong>
                  <dl className="cs-record">
                    {Object.entries(detail.customResponses).map(([key, val]) => {
                      const matched = (detail.scheme?.customSteps || [])
                        .flatMap(st => st.fields || [])
                        .find(fld => fld.key === key)
                      if (token && runtime.onboardingReady && (!runtime.onboarding || !runtime.onboarding.isVerified)) {
    return (
      <div className="cs-section" style={{ display: 'grid', gap: 16 }}>
        <DoubleBezelCard
          title="Document Verification Workbench"
          subtitle="Complete institutional staff verification before reviewing applicant records"
        >
          <VerificationGateCard
            onboarding={runtime.onboarding}
            workflowLabel="reviewing applications and recording verification decisions"
          />
        </DoubleBezelCard>
      </div>
    )
  }

  return (
                        <div key={key}>
                          <dt>{matched?.label || key}</dt>
                          <dd>{typeof val === 'boolean' ? (val ? 'Yes' : 'No') : String(val)}</dd>
                        </div>
                      )
                    })}
                  </dl>
                </div>
              )}

              <form onSubmit={submitDecision} style={{ display: 'grid', gap: 10 }}>
                <div className="cs-input">
                  <label>Next verification stage<span className="cs-required-star" aria-hidden="true">*</span></label>
                  <AriaListbox
                    value={decisionStatus}
                    options={[
                      { value: 'COMMITTEE_REVIEW', label: 'Send to Scholarship Committee' },
                      { value: 'NEEDS_REUPLOAD', label: 'Request Student Document Re-upload' },
                      { value: 'UNDER_REVIEW', label: 'Keep Under Verification Review' },
                      { value: 'REJECTED', label: 'Mark Ineligible / Reject' },
                    ]}
                    onChange={setDecisionStatus}
                  />
                </div>
                <div className="cs-input">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label>Verification remarks<span className="cs-required-star" aria-hidden="true">*</span></label>
                    <AiDraftButton
                      token={token}
                      task={decisionStatus === 'NEEDS_REUPLOAD' ? 'reupload_note' : decisionStatus === 'REJECTED' ? 'rejection_reason' : 'review_summary'}
                      label="Draft remarks"
                      context={{
                        name: detail.applicantName,
                        schemeTitle: detail.scheme?.title,
                        cgpa: detail.declaredPercentage,
                        notes: remarks,
                      }}
                      onDraft={text => setRemarks(text)}
                    />
                  </div>
                  <textarea rows={3} required value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Record objective document verification findings..." />
                </div>
                {notice && (
                  <div className={`cs-notice cs-${notice.kind}`}>
                    {notice.kind === 'success' ? <CheckCircle2 size={16} /> : <ShieldAlert size={16} />}
                    <span>{notice.text}</span>
                  </div>
                )}
                <button type="submit" className="cs-button cs-primary" disabled={busy || !remarks.trim()}>
                  {busy ? 'Recording decision...' : 'Record Verification Decision'}
                </button>
              </form>
            </div>
          </div>
        )}
      </DoubleBezelCard>

      {detail && <ApplicationChat applicationId={detail.id} token={token} role="reviewer" />}
    </div>
  )
}
