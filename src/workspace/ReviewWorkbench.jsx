import { useEffect, useState } from 'react'
import { CheckCircle2, FileSearch, RotateCw, ShieldAlert, ZoomIn, ZoomOut } from 'lucide-react'
import { call } from './api.js'
import AiDraftButton from './ui/AiDraftButton.jsx'
import ApplicationChat from './ui/ApplicationChat.jsx'
import { AriaListbox, DoubleBezelCard, RiskBadge } from './ui/RadixUI.jsx'

export default function ReviewWorkbench({ runtime }) {
  const token = runtime.token
  const [cases, setCases] = useState([])
  const [selectedId, setSelectedId] = useState('')
  const [detail, setDetail] = useState(null)
  const [detailEtag, setDetailEtag] = useState('')
  const [previewUrl, setPreviewUrl] = useState('')
  const [previewMime, setPreviewMime] = useState('')
  const [zoom, setZoom] = useState(1)
  const [rotation, setRotation] = useState(0)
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
    call('getReviewCase', { token, params: { application_id: selectedId } })
      .then(res => {
        if (!active) return
        setDetail(res.data)
        setDetailEtag(res.etag || '')
        const firstDoc = res.data?.documents?.[0]
        if (firstDoc) {
          call('downloadDocument', { token, params: { document_id: firstDoc.id } })
            .then(fileRes => {
              if (!active || !(fileRes.data instanceof Blob)) return
              setPreviewMime(fileRes.data.type.split(';')[0])
              setPreviewUrl(URL.createObjectURL(fileRes.data))
            })
            .catch(() => setPreviewUrl(''))
        } else {
          setPreviewUrl('')
        }
      })
      .catch(() => {})
    return () => { active = false }
  }, [token, selectedId, runtime.epoch])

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

  const docs = detail?.documents || []
  const currentDoc = docs[0]
  const fields = currentDoc?.extractedFields || []

  return (
    <div className="cs-section" style={{ display: 'grid', gap: 16 }}>
      <DoubleBezelCard
        title="Split-Screen Document Verification Workbench"
        subtitle="Compare original scans alongside OCR bounding boxes, AI verification notes, and risk signals"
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', borderRadius: 12, background: 'var(--cs-bg)', border: '1px solid var(--cs-line)' }}>
                <strong style={{ fontSize: 13 }}>{currentDoc ? currentDoc.fileName : 'No uploaded document'}</strong>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="cs-icon-button" aria-label="Zoom out" onClick={() => setZoom(z => Math.max(0.75, z - 0.15))}><ZoomOut size={15} /></button>
                  <button type="button" className="cs-icon-button" aria-label="Zoom in" onClick={() => setZoom(z => Math.min(1.6, z + 0.15))}><ZoomIn size={15} /></button>
                  <button type="button" className="cs-icon-button" aria-label="Rotate" onClick={() => setRotation(r => (r + 90) % 360)}><RotateCw size={15} /></button>
                </div>
              </div>
              <div style={{ position: 'relative', minHeight: 360, borderRadius: 14, border: '1px solid var(--cs-line)', background: '#0f172a', overflow: 'hidden', display: 'grid', placeItems: 'center' }}>
                {previewUrl ? (
                  previewMime === 'application/pdf' ? (
                    <iframe title="Original PDF Preview" src={previewUrl} style={{ width: '100%', height: 420, border: 0 }} />
                  ) : (
                    <div style={{ position: 'relative', transform: `scale(${zoom}) rotate(${rotation}deg)`, transition: 'transform 0.2s ease' }}>
                      <img src={previewUrl} alt="Document scan" style={{ maxWidth: '100%', maxHeight: 400, display: 'block' }} />
                      <svg viewBox="0 0 1 1" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
                        {fields.map((f, i) => f.boundingBox ? (
                          <rect
                            key={f.id || i}
                            x={f.boundingBox[0]}
                            y={f.boundingBox[1]}
                            width={Math.max(0.02, f.boundingBox[2] - f.boundingBox[0])}
                            height={Math.max(0.02, f.boundingBox[3] - f.boundingBox[1])}
                            fill={i === activeFieldIdx ? 'rgba(15, 118, 110, 0.25)' : 'rgba(245, 158, 11, 0.16)'}
                            stroke={i === activeFieldIdx ? '#14b8a6' : '#f59e0b'}
                            strokeWidth="0.008"
                          />
                        ) : null)}
                      </svg>
                    </div>
                  )
                ) : (
                  <div style={{ padding: 24, color: '#cbd5e1', textAlign: 'center', fontSize: 13 }}>
                    <FileSearch size={28} style={{ marginBottom: 8 }} />
                    <div>Original scan preview renders here once document bytes are uploaded.</div>
                  </div>
                )}
              </div>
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
                <strong style={{ fontSize: 13 }}>OCR Extracted Fields ({fields.length})</strong>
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
                  <span style={{ fontSize: 12.5, color: 'var(--cs-muted)' }}>No automated OCR bounding boxes recorded yet.</span>
                )}
              </div>

              <form onSubmit={submitDecision} style={{ display: 'grid', gap: 10 }}>
                <div className="cs-input">
                  <label>Next verification stage</label>
                  <AriaListbox
                    value={decisionStatus}
                    options={[
                      { value: 'COMMITTEE_REVIEW', label: 'Forward to Committee Quorum' },
                      { value: 'NEEDS_REUPLOAD', label: 'Request Student Document Re-upload' },
                      { value: 'UNDER_REVIEW', label: 'Keep Under Verification Review' },
                      { value: 'REJECTED', label: 'Mark Ineligible / Reject' },
                    ]}
                    onChange={setDecisionStatus}
                  />
                </div>
                <div className="cs-input">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label>Verification remarks</label>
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
