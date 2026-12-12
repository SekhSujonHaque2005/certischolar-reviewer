import { useEffect, useId, useRef, useState } from 'react'
import { CheckCircle2, CloudUpload, FileCheck2, Lock, ShieldCheck } from 'lucide-react'
import { getOnboarding, submitOnboarding } from './accountApi.js'
import AgentProgress, { useAgentProgress } from './AgentProgress.jsx'
import DropUploadField from './DropUploadField.jsx'
import { AriaListbox, DoubleBezelCard, RadixProgress, RiskBadge } from './RadixUI.jsx'

const DOC_OPTIONS_BY_ROLE = {
  student: [
    { value: 'STUDENT_ID', label: 'University Student ID Card' },
    { value: 'ADMISSION_LETTER', label: 'Admission / Bonafide Letter' },
    { value: 'MARKSHEET_12TH', label: '12th Board Marksheet' },
    { value: 'INCOME_CERTIFICATE', label: 'Official Income Certificate' },
  ],
  agency: [
    { value: 'CSR_TRUST_DEED', label: 'CSR Registration / Trust Deed' },
    { value: 'AGENCY_MANDATE', label: 'Authorised Signatory Mandate' },
  ],
  reviewer: [
    { value: 'STAFF_ID', label: 'Institutional Staff ID Card' },
    { value: 'APPOINTMENT_LETTER', label: 'Verification Officer Appointment Letter' },
  ],
  committee: [
    { value: 'STAFF_ID', label: 'Institutional Faculty / Committee ID' },
    { value: 'APPOINTMENT_LETTER', label: 'Committee Appointment Order' },
  ],
}

const HIDDEN_RAW_KEYS = new Set(['notes', 'readabilityScore', 'providerStatus'])

const FIELD_LABELS = {
  fullName: 'Legal Name',
  registrationId: 'Registration / ID',
  institution: 'Institution',
  admissionProgram: 'Academic Program',
  percentage: 'Academic Percentage',
  cgpa: 'CGPA',
  annualIncome: 'Annual Income (INR)',
  certificateNo: 'Certificate No.',
  issuingAuthority: 'Issuing Authority',
  validUntil: 'Valid Until',
  address: 'Address',
  ifscCode: 'IFSC Code',
  accountNumber: 'Account No.',
  gstNumber: 'GSTIN',
}

function formatFieldValue(key, value) {
  if (value === null || value === undefined || value === '') return ''
  if (key === 'percentage') return `${value}%`
  if (key === 'annualIncome' && Number.isFinite(Number(value))) {
    return `INR ${Number(value).toLocaleString('en-IN')}`
  }
  if (Array.isArray(value)) return value.join(', ')
  if (typeof value === 'object') return Object.values(value).filter(Boolean).join(', ')
  return String(value)
}

function buildFriendlyStudentMessage({ state, confPct, extracted, provider, docLabel }) {
  const fileName = state?.fileName || 'your document'
  if (state?.isVerified) {
    return `Your ${docLabel.toLowerCase()} (${fileName}) has been verified. All scholarship submissions and tracking workflows are now unlocked.`
  }
  if (state?.kycStatus === 'action_required') {
    return `Please upload an uncropped, well-lit copy of your ${docLabel.toLowerCase()} showing the full header, official seal, and registration details.`
  }
  const detectedParts = []
  if (extracted.fullName) detectedParts.push(`name (${extracted.fullName})`)
  if (extracted.registrationId) detectedParts.push(`ID (${extracted.registrationId})`)
  if (extracted.institution) detectedParts.push(extracted.institution)
  if (extracted.validUntil) detectedParts.push(`valid until ${extracted.validUntil}`)

  if (provider === 'local-fallback') {
    return `We securely received ${fileName} and forwarded it directly to an institutional administrator for visual review.`
  }
  if (detectedParts.length > 0 && confPct >= 55) {
    return `We received and read ${fileName} cleanly (${confPct}% scan clarity). Confirmed ${detectedParts.join(', ')} and forwarded your record for institutional administrator approval.`
  }
  if (confPct >= 45) {
    return `We received ${fileName} (${confPct}% readability) and queued it for an institutional administrator to verify your profile details.`
  }
  return `We securely received ${fileName} and placed it in the priority administrator queue for direct visual inspection.`
}

export default function OnboardingPage({ config, runtime, onVerifiedChange }) {
  const token = runtime.token
  const role = config.role || 'student'
  const options = DOC_OPTIONS_BY_ROLE[role] || DOC_OPTIONS_BY_ROLE.student
  const idPrefix = useId()

  const [state, setState] = useState(null)
  const [docType, setDocType] = useState(options[0].value)
  const [declared, setDeclared] = useState({ fullName: runtime.claims?.name || '', regId: runtime.claims?.reg_id || '', department: '', percentage: '', annualIncome: '', organisationName: '', registrationId: '' })
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(null)
  const [completedMeta, setCompletedMeta] = useState(null)
  const [error, setError] = useState('')
  const abortRef = useRef(null)

  const ocrSteps = [
    'Upload document securely',
    'Run multi-engine OCR & text extraction',
    'Verify declared profile fields',
    'Compute calibrated ML risk score',
    'Prepare record for Admin review',
  ]
  const agentProgress = useAgentProgress(ocrSteps, busy, { stepIntervalMs: 1600 })

  useEffect(() => {
    if (!token) return
    getOnboarding(token)
      .then(data => {
        setState(data)
        if (data?.declaredData) setDeclared(prev => ({ ...prev, ...data.declaredData }))
        onVerifiedChange?.(data)
      })
      .catch(err => setError(err.message))
  }, [token, runtime.epoch])

  async function handleSubmit(e) {
    e.preventDefault()
    if (!token || !file || busy || uploadLocked) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    const started = performance.now()
    setBusy(true)
    setError('')
    setCompletedMeta(null)
    setUploadProgress({ active: true, loaded: 0, total: file.size, percent: 0, speedBps: 0, elapsedSec: 0, stageLabel: 'Uploading document...' })
    try {
      const updated = await submitOnboarding(token, {
        file,
        documentType: docType,
        declaredData: {
          ...declared,
          percentage: declared.percentage ? Number(declared.percentage) : undefined,
          annualIncome: declared.annualIncome ? Number(declared.annualIncome) : undefined,
        },
        onProgress: stats => setUploadProgress({ ...stats, active: true }),
        signal: controller.signal,
      })
      setState(updated)
      setCompletedMeta({ fileName: file.name, durationMs: Math.round(performance.now() - started) })
      setFile(null)
      onVerifiedChange?.(updated)
      runtime.refresh?.()
    } catch (err) {
      if (err.name !== 'AbortError') {
        setError(err.message)
        agentProgress.markError()
      } else {
        agentProgress.reset()
      }
    } finally {
      setBusy(false)
      setUploadProgress(null)
    }
  }

  const stepIndex = state?.isVerified ? 100 : ['under_review', 'submitted'].includes(state?.status) ? 70 : state?.status === 'rejected' ? 45 : 25
  const isWaitingReview = ['submitted', 'under_review'].includes(state?.status)
  const canUpload = !state
    ? Boolean(token)
    : (typeof state.canUpload === 'boolean'
        ? state.canUpload
        : (!state.isVerified && (!state.hasDocument || state.kycStatus === 'action_required' || state.status === 'pending')))
  const uploadLocked = Boolean(token && state && !canUpload)
  const ocr = state?.ocrSummary || {}
  const rawExtracted = ocr?.aiVerification?.extractedFields || {}
  const extractedEntries = Object.entries(rawExtracted).filter(
    ([k, v]) => !HIDDEN_RAW_KEYS.has(k) && v !== null && v !== undefined && v !== '',
  )
  const extracted = Object.fromEntries(extractedEntries)
  const confPct = Math.round((ocr.aggregateConfidence || 0) * 100)
  const provider = ocr?.aiVerification?.provider || ''
  const imageVer = ocr?.imageVerification || null
  const imageFriendlyNote = imageVer?.status === 'VERIFIED_CLEAR'
    ? 'Image clarity and visual integrity passed automated inspection.'
    : imageVer?.status === 'SUSPICIOUS'
      ? 'Image check flagged possible editing traces or cropping; an administrator will inspect the original.'
      : imageVer?.sharpnessLabel === 'BLURRY'
        ? 'Image appears slightly blurry; consider preparing a sharper photo if requested.'
        : ''
  const selectedDocLabel = options.find(o => o.value === (state?.documentType || docType))?.label || state?.documentType || 'Institutional Document'
  const friendlyMessage = state?.hasDocument
    ? buildFriendlyStudentMessage({ state, confPct, extracted, provider, docLabel: selectedDocLabel })
    : ''
  const clarityTone = confPct >= 75 ? 'cs-success' : confPct >= 45 ? 'cs-attention' : 'cs-muted'
  const clarityLabel = provider === 'local-fallback'
    ? 'Visual Review Queue'
    : confPct >= 75
      ? `${confPct}% Clear Scan`
      : `${confPct}% Readability`

  return (
    <div className="cs-section" style={{ display: 'grid', gap: 18 }}>
      <DoubleBezelCard
        title="Account & Document Verification"
        subtitle="Upload your official ID or institutional document so an administrator can verify and activate your account"
        action={state?.riskScore !== undefined ? <RiskBadge score={state.riskScore} level={state.riskLevel} /> : null}
      >
        <div style={{ display: 'grid', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <strong>Current Status: </strong>
              <span className={`cs-status ${state?.isVerified ? 'cs-success' : state?.status === 'rejected' ? 'cs-muted' : 'cs-attention'}`}>
                {(state?.status || 'pending').replace('_', ' ').toUpperCase()}
              </span>
            </div>
            <span style={{ fontSize: 12.5, color: 'var(--cs-muted)' }}>Verification readiness: {stepIndex}%</span>
          </div>
          <RadixProgress value={stepIndex} label="Onboarding verification progress" />

          {state?.isVerified && (
            <div className="cs-notice cs-success" role="status">
              <CheckCircle2 size={17} />
              <span>Your account is verified. Full institutional submissions and portal workflows are unlocked.</span>
            </div>
          )}

          {state?.kycStatus === 'action_required' && (
            <div className="cs-notice cs-error" role="alert">
              <strong>Re-upload access granted:</strong> {state.rejectionReason || 'An administrator unlocked document re-upload for your account. Upload an updated file below.'}
            </div>
          )}

          {uploadLocked && !state?.isVerified && (
            <div className={`cs-notice ${isWaitingReview ? 'cs-attention' : 'cs-error'}`} role="status">
              <Lock size={17} />
              <span>
                {isWaitingReview
                  ? 'Your verification document has been submitted and is awaiting Admin review. Re-uploading is locked unless an administrator sends you re-upload access via email.'
                  : (state?.rejectionReason || 'Verification rejected. Re-uploading is locked unless an administrator grants re-upload access.')}
              </span>
            </div>
          )}

          <div className="cs-overview-grid">
            <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 12 }}>
              <div className="cs-input">
                <label id={`${idPrefix}-doctype-lbl`} htmlFor={`${idPrefix}-doctype`}>Verification document type<span className="cs-required-star" aria-hidden="true">*</span></label>
                <AriaListbox
                  id={`${idPrefix}-doctype`}
                  labelId={`${idPrefix}-doctype-lbl`}
                  value={docType}
                  options={options}
                  disabled={uploadLocked || busy}
                  onChange={setDocType}
                />
              </div>

              <div className="cs-input">
                <label htmlFor={`${idPrefix}-fname`}>Legal / Institutional Name<span className="cs-required-star" aria-hidden="true">*</span></label>
                <input id={`${idPrefix}-fname`} required disabled={uploadLocked || busy} value={declared.fullName || ''} onChange={e => setDeclared({ ...declared, fullName: e.target.value })} />
              </div>

              {role === 'agency' ? (
                <div className="cs-fields">
                  <div className="cs-input">
                    <label htmlFor={`${idPrefix}-orgname`}>CSR Trust / Agency Name<span className="cs-required-star" aria-hidden="true">*</span></label>
                    <input id={`${idPrefix}-orgname`} required disabled={uploadLocked || busy} value={declared.organisationName || ''} onChange={e => setDeclared({ ...declared, organisationName: e.target.value })} />
                  </div>
                  <div className="cs-input">
                    <label htmlFor={`${idPrefix}-reg`}>Trust Registration / GSTIN<span className="cs-required-star" aria-hidden="true">*</span></label>
                    <input id={`${idPrefix}-reg`} required disabled={uploadLocked || busy} value={declared.registrationId || ''} onChange={e => setDeclared({ ...declared, registrationId: e.target.value })} />
                  </div>
                </div>
              ) : (
                <div className="cs-fields">
                  <div className="cs-input">
                    <label htmlFor={`${idPrefix}-dept`}>Department / School</label>
                    <input id={`${idPrefix}-dept`} disabled={uploadLocked || busy} value={declared.department || ''} onChange={e => setDeclared({ ...declared, department: e.target.value })} />
                  </div>
                  {role === 'student' && (
                    <>
                      <div className="cs-input">
                        <label htmlFor={`${idPrefix}-student-reg`}>Registration number</label>
                        <input id={`${idPrefix}-student-reg`} disabled={uploadLocked || busy} placeholder="e.g. 12204819" value={declared.regId || ''} onChange={e => setDeclared({ ...declared, regId: e.target.value })} />
                      </div>
                      <div className="cs-input">
                        <label htmlFor={`${idPrefix}-pct`}>Latest Marks (%)</label>
                        <input id={`${idPrefix}-pct`} disabled={uploadLocked || busy} type="number" step="0.01" value={declared.percentage || ''} onChange={e => setDeclared({ ...declared, percentage: e.target.value })} />
                      </div>
                    </>
                  )}
                </div>
              )}

              <DropUploadField
                id={`${idPrefix}-file`}
                label="Upload original PDF, PNG, JPEG, or WebP (max 5 MiB)"
                hint={uploadLocked ? 'Upload locked after submission until Admin grants re-upload access' : 'Drag and drop from your desktop or click to browse'}
                accept="application/pdf,image/png,image/jpeg,image/webp"
                maxBytes={5 * 1024 * 1024}
                file={file}
                required
                disabled={!token || busy || uploadLocked}
                progress={uploadProgress}
                completedMeta={completedMeta}
                onFileSelect={picked => { setError(''); setCompletedMeta(null); agentProgress.reset(); setFile(picked) }}
                onClear={() => setFile(null)}
                onCancelUpload={() => abortRef.current?.abort()}
              />

              {error && <div className="cs-notice cs-error" role="alert">{error}</div>}

              <button type="submit" className="cs-button cs-primary" disabled={!token || !file || busy || uploadLocked}>
                {uploadLocked ? <Lock size={16} /> : <CloudUpload size={16} />}
                <span>
                  {busy
                    ? 'Checking & Uploading Document...'
                    : state?.isVerified
                      ? 'Account Verified (Locked)'
                      : uploadLocked && isWaitingReview
                        ? 'Submitted - Awaiting Admin Review'
                        : uploadLocked
                          ? 'Re-upload Locked (Admin Access Required)'
                          : state?.hasDocument
                            ? 'Upload Updated Document'
                            : 'Submit for Verification'}
                </span>
              </button>
            </form>

            <div style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
              {agentProgress.visible && (
                <AgentProgress
                  steps={ocrSteps}
                  activeIndex={busy && uploadProgress && uploadProgress.percent < 95 ? 0 : agentProgress.activeIndex}
                  status={error ? 'error' : agentProgress.status}
                  completionMs={agentProgress.completionMs}
                  errorMessage={error}
                />
              )}

              <div style={{ display: 'grid', gap: 12, alignContent: 'start', padding: 18, borderRadius: 16, background: 'var(--cs-bg)', border: '1px solid var(--cs-line)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <FileCheck2 size={18} />
                    <strong>Verification Summary</strong>
                  </div>
                  {state?.hasDocument && (
                    <span className={`cs-status ${clarityTone}`}>{clarityLabel}</span>
                  )}
                </div>

                {state?.hasDocument ? (
                  <>
                    <div style={{ fontSize: 13.5, lineHeight: 1.55, color: 'var(--cs-ink)', padding: '10px 12px', borderRadius: 12, background: '#ffffff', border: '1px solid var(--cs-line)' }}>
                      {friendlyMessage}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--cs-muted)' }}>
                      <strong>Submitted File:</strong> {state.fileName} ({selectedDocLabel})
                    </div>
                    {imageFriendlyNote && (
                      <div style={{ fontSize: 12.5, color: imageVer?.status === 'VERIFIED_CLEAR' ? 'var(--cs-muted)' : 'var(--cs-ink)' }}>
                        <strong>Image Check:</strong> {imageFriendlyNote}
                      </div>
                    )}
                    {extractedEntries.length > 0 && (
                      <div style={{ display: 'grid', gap: 8 }}>
                        <strong style={{ fontSize: 12.5, color: 'var(--cs-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                          Detected Highlights
                        </strong>
                        <dl className="cs-record">
                          {extractedEntries.map(([k, v]) => (
                            <div key={k}>
                              <dt>{FIELD_LABELS[k] || k}</dt>
                              <dd>{formatFieldValue(k, v)}</dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    )}
                  </>
                ) : (
                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--cs-muted)' }}>
                    Upload your official PDF, PNG, JPEG, or WebP document on the left. Once submitted, live multi-step verification progress and extracted confirmation details will appear here.
                  </p>
                )}

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--cs-muted)', paddingTop: 4, borderTop: '1px solid var(--cs-line)' }}>
                  <ShieldCheck size={14} /> Your document is encrypted in transit and reviewed solely by authorized institutional administrators.
                </div>
              </div>
            </div>
          </div>
        </div>
      </DoubleBezelCard>
    </div>
  )
}
