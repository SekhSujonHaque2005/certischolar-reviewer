import { useEffect, useState } from 'react'
import { CheckCircle2, FileSearch, ShieldAlert } from 'lucide-react'
import { call } from './api.js'
import AiDraftButton from './ui/AiDraftButton.jsx'
import ApplicationChat from './ui/ApplicationChat.jsx'
import DocumentViewer, { detectDocumentInfo } from './ui/DocumentViewer.jsx'
import { AriaListbox, DoubleBezelCard, VerificationGateCard } from './ui/RadixUI.jsx'

const REVIEWER_FIELD_LABELS = {
  percentage: 'Academic Percentage (%)',
  marks_obtained: 'Marks Obtained',
  max_marks: 'Maximum Marks',
  grade_points: 'CGPA / Grade Points',
  annual_income: 'Annual Family Income (INR)',
  category_code: 'Statutory Category',
  document_reference: 'Document Reference No.',
  institution_name: 'Institution Name',
  roll_number: 'Registration / Roll No.',
  bank_name: 'Bank Name',
  ifsc_code: 'IFSC Code',
  recommender_name: 'Recommender Name',
  notes: 'Verification Note',
}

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
      .catch(() => { })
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
      .catch(() => { })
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
      await call('recordReviewDecision', {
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
                  <div style={{ fontSize: 12.5, color: 'var(--cs-muted)' }}>
                    {detail.applicationNumber} | {detail.scheme?.title} | {detail.status}
                  </div>
                </div>
                <span className={`cs-status ${detail.ruleEngineResult === 'ELIGIBLE' ? 'cs-success' : 'cs-attention'}`}>
                  Rule Engine: {detail.ruleEngineResult || 'PENDING'}
                </span>
              </div>

              <div style={{ display: 'grid', gap: 8, padding: 12, borderRadius: 12, background: 'var(--cs-bg)', border: '1px solid var(--cs-line)' }}>
                <strong style={{ fontSize: 13 }}>Applicant Declarations &amp; Rule Evaluation</strong>
                <dl className="cs-record">
                  <div><dt>Applicant Email</dt><dd>{detail.applicantEmail || 'Not set'}</dd></div>
                  <div><dt>Registration / ID</dt><dd>{detail.applicantRegId || 'Not set'}</dd></div>
                  <div><dt>Declared Percentage</dt><dd>{detail.declaredPercentage != null ? `${detail.declaredPercentage}%` : 'Not declared'}</dd></div>
                  <div><dt>Declared Annual Income</dt><dd>{detail.declaredAnnualIncome != null ? `INR ${Number(detail.declaredAnnualIncome).toLocaleString('en-IN')}` : 'Not declared'}</dd></div>
                  {detail.recomputedPercentage != null && (
                    <div><dt>Verified Percentage</dt><dd>{detail.recomputedPercentage}%</dd></div>
                  )}
                </dl>
                {(() => {
                  const rn = detail.ruleEngineNotes
                  if (!rn) return null
                  if (typeof rn === 'string') {
                    return (
                      <div style={{ fontSize: 12.5, color: 'var(--cs-muted)', padding: '8px 10px', borderRadius: 9, background: '#ffffff', border: '1px solid var(--cs-line)' }}>
                        <strong>Rule Summary:</strong> {rn}
                      </div>
                    )
                  }
                  const checks = Array.isArray(rn.checks) ? rn.checks : []
                  const diffs = Array.isArray(rn.reportedDifferences) ? rn.reportedDifferences : []
                  if (!checks.length && !diffs.length && rn.reviewed_income == null) return null
                  return (
                    <div style={{ display: 'grid', gap: 6, fontSize: 12.5, padding: '8px 10px', borderRadius: 9, background: '#ffffff', border: '1px solid var(--cs-line)' }}>
                      <strong style={{ fontSize: 12 }}>Policy Rule Checks</strong>
                      {checks.map((ch, idx) => (
                        <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                          <span style={{ color: 'var(--cs-ink)' }}>{ch.label || ch.field || ch.name || `Check #${idx + 1}`}</span>
                          <span className={`cs-status ${ch.passed ? 'cs-success' : 'cs-attention'}`}>
                            {ch.passed ? 'Passed' : (ch.reason || 'Review')}
                          </span>
                        </div>
                      ))}
                      {diffs.map((df, idx) => (
                        <div key={`diff-${idx}`} style={{ fontSize: 12, color: 'var(--cs-muted)' }}>
                          Difference on <strong>{df.field}</strong>: declared {String(df.declared)} vs. reviewed {String(df.reviewed)}
                        </div>
                      ))}
                      {rn.reviewed_income != null && (
                        <div style={{ fontSize: 12, color: 'var(--cs-muted)' }}>
                          Verified Income Basis: INR {Number(rn.reviewed_income).toLocaleString('en-IN')}
                        </div>
                      )}
                    </div>
                  )
                })()}
              </div>

              {currentDoc && (
                <div style={{ display: 'grid', gap: 8, padding: 12, borderRadius: 12, background: 'var(--cs-bg)', border: '1px solid var(--cs-line)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <strong style={{ fontSize: 13 }}>
                      Active Document: {currentDoc.customLabel || currentDoc.docType}
                    </strong>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <span className={`cs-status ${currentDoc.status === 'OCR_COMPLETE' ? 'cs-success' : 'cs-attention'}`}>
                        {currentDoc.status}
                      </span>
                      <span className="cs-status cs-muted">
                        {Math.round((currentDoc.aggregateConfidence || 0) * 100)}% OCR Confidence
                      </span>
                    </div>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--cs-muted)' }}>
                    File: {currentDoc.fileName} ({currentDoc.mimeType})
                  </div>
                  {currentDoc.imageVerification && (
                    <div style={{ padding: '8px 10px', borderRadius: 9, background: '#ffffff', border: '1px solid var(--cs-line)', display: 'grid', gap: 4, fontSize: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong>Image &amp; Authenticity Verification</strong>
                        <span className={`cs-status ${currentDoc.imageVerification.status === 'VERIFIED_CLEAR' ? 'cs-success' : currentDoc.imageVerification.status === 'SUSPICIOUS' ? 'cs-error' : 'cs-attention'}`}>
                          {(currentDoc.imageVerification.status || 'NEEDS_REVIEW').replaceAll('_', ' ')}
                        </span>
                      </div>
                      <span>{currentDoc.imageVerification.summary}</span>
                    </div>
                  )}
                  {currentDoc.rawOcrText && (
                    <details style={{ fontSize: 12 }}>
                      <summary style={{ cursor: 'pointer', color: 'var(--cs-muted)', fontWeight: 600 }}>View extracted document transcript</summary>
                      <pre style={{ marginTop: 6, padding: 10, borderRadius: 8, background: '#ffffff', border: '1px solid var(--cs-line)', whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 11.5, maxHeight: 140, overflowY: 'auto' }}>
                        {currentDoc.rawOcrText}
                      </pre>
                    </details>
                  )}
                </div>
              )}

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
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 10px',
                      borderRadius: 9,
                      border: `1px solid ${idx === activeFieldIdx ? 'var(--cs-accent)' : 'var(--cs-line)'}`,
                      background: '#ffffff',
                      textAlign: 'left',
                    }}
                  >
                    <div>
                      <div><strong>{REVIEWER_FIELD_LABELS[f.fieldName] || f.fieldName}:</strong> {f.correctedValue || f.extractedValue}</div>
                      {f.correctionRationale && (
                        <div style={{ fontSize: 11.5, color: 'var(--cs-muted)', marginTop: 2 }}>
                          Corrected note: {f.correctionRationale}
                        </div>
                      )}
                    </div>
                    <span className="cs-status cs-muted">{Math.round((f.confidence || 0) * 100)}%</span>
                  </button>
                )) : (
                  <span style={{ fontSize: 12.5, color: 'var(--cs-muted)' }}>
                    No automated key-value fields flagged yet. Inspect the original scan on the left and record findings below.
                  </span>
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
                      return (
                        <div key={key}>
                          <dt>{matched?.label || key}</dt>
                          <dd>{typeof val === 'boolean' ? (val ? 'Yes' : 'No') : typeof val === 'object' && val !== null ? JSON.stringify(val) : String(val ?? '')}</dd>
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
                    ]}
                    onChange={setDecisionStatus}
                  />
                </div>
                <div className="cs-input">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label>Verification remarks<span className="cs-required-star" aria-hidden="true">*</span></label>
                    <AiDraftButton
                      token={token}
                      task={decisionStatus === 'NEEDS_REUPLOAD' ? 'reupload_note' : 'review_summary'}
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
