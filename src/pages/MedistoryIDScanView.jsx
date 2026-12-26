import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Upload,
} from 'lucide-react'
import { apiRequest } from '../lib/api'
import { processDocumentAndWait } from '../lib/processDocument'
import { recordDoctorPatientView } from '../lib/doctorHistory'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { DisclaimerBanner } from '../components/layout/DisclaimerBanner'
import { ErrorState, LoadingSkeleton } from '../components/ui/States'
import { MedistoryLogo } from '../components/ui/MedistoryLogo'
import { DocumentErrorBanner } from '../components/ui/DocumentErrorBanner'
import { AmbientLavenderWaves, DaylightWaveBackdrop } from '../components/ui/DaylightAccents'
import { CameraCaptureModal } from '../components/ui/CameraCaptureModal'
import {
  UploadDescriptionFields,
  EMPTY_UPLOAD_META,
  appendUploadMetadata,
} from '../components/upload/UploadDescriptionFields'
import { DocumentViewerModal } from '../components/doctor/DocumentViewerModal'
import { DoctorClinicalSuite } from '../components/doctor/DoctorClinicalSuite'

const WEAKNESS_PROMPTS = [
  'Give me a 5-minute summary of conditions, medicines, allergies, procedures & test results with exact document dates',
  'Flag any drug interactions, disagreeing hospital records, or repeated tests needing clinician attention',
  'Highlight every critical clinical detail from scattered discharge summaries and labs that must not be missed',
  'Which entries across uploaded records have missing dates, unclear notes, or missing follow-ups?',
]

export function MedistoryIDScanView() {
  const { token } = useParams()
  const { profile, loading: authLoading } = useAuth()
  const [publicCard, setPublicCard] = useState(null)
  const [doctorBundle, setDoctorBundle] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [viewer, setViewer] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [uploadQueue, setUploadQueue] = useState([])
  const [scanRefreshKey, setScanRefreshKey] = useState(0)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [uploadMeta, setUploadMeta] = useState(EMPTY_UPLOAD_META)
  const scanFileRef = useRef(null)
  const toast = useToast()

  const processScanFiles = async (files) => {
    const pid = doctorBundle?.patient?.id
    if (!files.length || !pid) return

    const initial = files.map((file, idx) => ({
      id: `${Date.now()}-${idx}`,
      file,
      name: file.name,
      status: 'queued',
      message: 'Waiting...',
    }))
    setUploadQueue(initial)
    setUploading(true)

    for (const item of initial) {
      setUploadQueue((prev) =>
        prev.map((q) => (q.id === item.id ? { ...q, status: 'uploading', message: 'Uploading PDF...' } : q))
      )
      try {
        const formData = new FormData()
        formData.append('file', item.file)
        appendUploadMetadata(formData, uploadMeta)
        const up = await apiRequest(`/patients/${pid}/documents`, {
          method: 'POST',
          body: formData,
          isFormData: true,
        })
        const docId = up.document.id
        setUploadQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: 'extracting', message: 'Extracting facts...' } : q))
        )
        const proc = await processDocumentAndWait({
          processPath: `/documents/${docId}/process`,
          statusPath: `/documents/${docId}`,
          existingDocument: up.duplicate ? up.document : null,
        })
        if (proc.document?.processing_status === 'failed') {
          setUploadQueue((prev) =>
            prev.map((q) =>
              q.id === item.id ? { ...q, status: 'failed', message: proc.document.error_message || 'Failed' } : q
            )
          )
          toast.error(`${item.name}: ${proc.document.error_message}`)
        } else {
          setUploadQueue((prev) =>
            prev.map((q) =>
              q.id === item.id ? { ...q, status: 'done', message: `Done (${proc.facts_count} facts)` } : q
            )
          )
          toast.success(`Uploaded & extracted ${item.name} (${proc.facts_count} facts)`)
        }
      } catch (err) {
        setUploadQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: 'failed', message: err.message } : q))
        )
        toast.error(`${item.name}: ${err.message}`)
      }
    }
    setUploading(false)
    setUploadMeta(EMPTY_UPLOAD_META)
    await loadScannedPatient()
    setScanRefreshKey((k) => k + 1)
  }

  const handleScanUpload = async (e) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    await processScanFiles(files)
  }

  const loadScannedPatient = async () => {
    setLoading(true)
    setError('')
    try {
      if (profile?.role === 'doctor') {
        const res = await apiRequest('/medistory-id/scan', {
          method: 'POST',
          body: { token_or_url: token },
        })
        setDoctorBundle(res)
        setPublicCard(res.medistory_id)
        if (res.patient?.id) {
          recordDoctorPatientView(profile?.id, res.patient, 'qr_scan')
        }
      } else {
        const card = await apiRequest(`/medistory-id/${encodeURIComponent(token)}`, { skipAuth: true })
        setPublicCard(card)
        setDoctorBundle(null)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!authLoading) {
      loadScannedPatient()
    }
  }, [token, authLoading, profile?.role])

  const loginUrl = `/login?role=doctor&redirect=${encodeURIComponent(`/medistory-id/${token}`)}`

  return (
    <div className="relative min-h-screen flex flex-col overflow-x-clip">
      <AmbientLavenderWaves />
      <DisclaimerBanner />
      <main className="relative z-10 mx-auto w-full max-w-6xl min-w-0 flex-1 px-4 py-6 sm:py-8 space-y-6">
        {loading || authLoading ? (
          <LoadingSkeleton rows={5} />
        ) : error ? (
          <ErrorState title="MedistoryID Verification Failed" message={error} onRetry={loadScannedPatient} />
        ) : doctorBundle ? (
          /* DOCTOR AUTHENTICATED WORKSPACE AFTER QR SCAN */
          <div className="space-y-6">
            {/* Verified Header Banner */}
            <section className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#F3F1FE] via-[#EAE6FD] to-[#DDD7FA] p-4 sm:p-6 shadow-[0_16px_42px_-12px_rgba(79,62,232,0.24)] flex flex-wrap items-center justify-between gap-4 min-w-0">
              <DaylightWaveBackdrop variant="lavender" />
              <div className="relative z-10 min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <MedistoryLogo size="sm" />
                  <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-[#1525A8] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#F6F2DF] break-anywhere">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    MedistoryID Verified · Saved to Your Care Account
                  </span>
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-primary-navy break-anywhere">
                  {doctorBundle.patient?.full_name}
                </h1>
                <p className="text-xs sm:text-sm text-secondary-navy font-medium break-anywhere">
                  MedistoryID: <span className="font-mono font-bold">{doctorBundle.medistory_id?.medistory_number}</span> · Code:{' '}
                  <span className="font-mono">{doctorBundle.patient?.patient_code}</span> · DOB:{' '}
                  {doctorBundle.patient?.date_of_birth || 'Unknown'} · Blood:{' '}
                  {doctorBundle.patient?.blood_group || 'N/A'}
                </p>
              </div>

              <div className="relative z-10 w-full sm:w-auto grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap">
                <Link
                  to={`/doctor/patients/${doctorBundle.patient.id}`}
                  className="btn-ios-primary w-full sm:w-auto px-3 sm:px-5 py-2.5 text-xs sm:text-sm"
                >
                  <span className="sm:hidden">Full Chart</span>
                  <span className="hidden sm:inline">Open Full Patient Chart</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </Link>
                <Link
                  to="/doctor/patients"
                  className="btn-ios-secondary w-full sm:w-auto px-3 sm:px-4 py-2.5 text-xs sm:text-sm"
                >
                  <span className="sm:hidden">Directory</span>
                  <span className="hidden sm:inline">Patient Directory</span>
                </Link>
              </div>
            </section>

            {/* Quick Counts */}
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="daylight-card p-5">
                <p className="text-xs uppercase tracking-wider text-muted-slate">Saved Reports</p>
                <p className="mt-1 font-display text-2xl font-bold text-primary-navy">
                  {doctorBundle.counts?.documents ?? 0} PDFs
                </p>
              </div>
              <div className="daylight-card p-5">
                <p className="text-xs uppercase tracking-wider text-muted-slate">Extracted Clinical Facts</p>
                <p className="mt-1 font-display text-2xl font-bold text-primary-navy">
                  {doctorBundle.counts?.facts ?? 0}
                </p>
              </div>
              <div className="daylight-card p-5">
                <p className="text-xs uppercase tracking-wider text-muted-slate">Weaknesses / Conflicts</p>
                <p className="mt-1 font-display text-2xl font-bold text-alert-red">
                  {doctorBundle.counts?.open_discrepancies ?? 0}
                </p>
              </div>
              <div className="daylight-card p-5">
                <p className="text-xs uppercase tracking-wider text-muted-slate">Documented Allergies</p>
                <p className="mt-1 font-display text-2xl font-bold text-primary-navy">
                  {doctorBundle.allergies?.length ?? 0}
                </p>
              </div>
            </section>

            {/* Patient Weaknesses & Risk Highlights + Uploaded Reports */}
            <div className="grid gap-5 lg:grid-cols-2 items-start">
              <div className="contents">
                {/* Weaknesses & Risk Flags */}
                <section className="daylight-card p-4 sm:p-6 space-y-4 min-w-0 overflow-hidden">
                  <h2 className="font-display text-base font-bold text-primary-navy flex items-center gap-2 min-w-0">
                    <AlertTriangle className="h-4 w-4 text-alert-red shrink-0" />
                    <span className="min-w-0 break-anywhere">Patient Weaknesses & Risk Highlights</span>
                  </h2>

                  {doctorBundle.allergies?.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-alert-red">
                        Critical Allergies
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {doctorBundle.allergies.map((a) => (
                          <span
                            key={a.id}
                            className="rounded-full bg-alert-red/12 px-3 py-1 text-xs font-semibold text-alert-red"
                          >
                            {a.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {doctorBundle.open_discrepancies?.length > 0 ? (
                    <ul className="space-y-2 text-xs">
                      {doctorBundle.open_discrepancies.map((d) => (
                        <li key={d.id} className="rounded-[16px] bg-alert-red/10 p-3.5 text-ink space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-primary-navy capitalize">
                              {d.type?.replace(/_/g, ' ')}
                            </span>
                            <span className="rounded-full bg-alert-red/15 px-2 py-0.5 text-[10px] font-bold uppercase text-alert-red">
                              {d.severity}
                            </span>
                          </div>
                          <p className="leading-relaxed">{d.explanation}</p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="rounded-[16px] bg-[#F4F3FC] p-3.5 text-xs text-muted-slate">
                      No open medication or record conflicts flagged. Use AI Chat in the clinical workspace below to review
                      this patient’s reports.
                    </p>
                  )}

                  {doctorBundle.open_missing?.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-secondary-navy">
                        Missing Follow-ups / Gaps
                      </p>
                      <ul className="space-y-1.5 text-xs min-w-0">
                        {doctorBundle.open_missing.slice(0, 4).map((m) => (
                          <li key={m.id} className="min-w-0 max-w-full overflow-hidden rounded-[14px] bg-soft-yellow/35 px-3 py-2 text-ink break-anywhere">
                            {m.description}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>

                {/* All Fetched Medical Reports + Direct Doctor Upload */}
                <section className="daylight-card p-4 sm:p-6 space-y-3 min-w-0 overflow-hidden">
                  <div className="flex flex-col gap-3 min-w-0">
                    <h2 className="font-display text-base font-bold text-primary-navy flex items-center gap-2 min-w-0">
                      <FileText className="h-4 w-4 text-[#1525A8] shrink-0" />
                      <span className="min-w-0 break-anywhere">Uploaded Patient Reports ({doctorBundle.documents?.length || 0})</span>
                    </h2>
                    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                      <label
                        data-cursor="Upload"
                        className={`btn-ios-soft w-full sm:w-auto px-3.5 py-2 min-h-[42px] text-xs cursor-pointer ${
                          uploading ? 'opacity-55 pointer-events-none' : ''
                        }`}
                      >
                        <Upload className="h-3.5 w-3.5 shrink-0" />
                        {uploading ? 'Uploading...' : 'Upload PDF / File'}
                        <input
                          ref={scanFileRef}
                          type="file"
                          accept="application/pdf,.pdf,image/*"
                          multiple
                          disabled={uploading}
                          onChange={handleScanUpload}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => setCameraOpen(true)}
                        data-cursor="Camera"
                        className="btn-ios-primary w-full sm:w-auto px-3.5 py-2 min-h-[42px] text-xs disabled:opacity-55"
                      >
                        <Camera className="h-3.5 w-3.5 shrink-0" />
                        Camera Capture
                      </button>
                    </div>
                  </div>

                  <UploadDescriptionFields
                    value={uploadMeta}
                    onChange={setUploadMeta}
                    disabled={uploading}
                    compact
                  />

                  {uploadQueue.length > 0 && (
                    <div className="space-y-1.5">
                      {uploadQueue.map((q) => (
                        <div
                          key={q.id}
                          className="flex flex-col gap-2 min-w-0 overflow-hidden rounded-ios bg-[#F4F3FC] px-3.5 py-2 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-2 min-w-0">
                          <span className="min-w-0 flex-1 filename-text font-medium text-primary-navy">{q.name}</span>
                          <span className="inline-flex items-center gap-1 shrink-0 font-semibold">
                            {q.status === 'done' && <CheckCircle2 className="h-3.5 w-3.5 text-success-green" />}
                            {q.status === 'failed' && <AlertCircle className="h-3.5 w-3.5 text-alert-red" />}
                            {(q.status === 'uploading' || q.status === 'extracting' || q.status === 'queued') && (
                              <Clock className="h-3.5 w-3.5 text-lavender-accent animate-spin" />
                            )}
                            <span>{q.status === 'failed' ? 'Failed' : q.message}</span>
                          </span>
                          </div>
                          {q.status === 'failed' && q.message && <DocumentErrorBanner message={q.message} />}
                        </div>
                      ))}
                    </div>
                  )}

                  {doctorBundle.documents?.length === 0 ? (
                    <p className="text-xs text-muted-slate">
                      No medical PDFs uploaded yet. Click Upload Medical PDF above to add reports right now.
                    </p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {doctorBundle.documents.map((doc) => (
                        <li
                          key={doc.id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0 overflow-hidden rounded-[16px] bg-[#F4F3FC] px-4 py-3"
                        >
                          <div className="min-w-0 flex-1 overflow-hidden">
                            <p className="font-semibold text-primary-navy filename-text">{doc.filename}</p>
                            <p className="text-[11px] text-muted-slate mt-0.5 break-anywhere">
                              {doc.hospital_name || 'Medical Report'} · {doc.document_date || 'Date pending'} ·{' '}
                              {doc.page_count}p
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setViewer({ documentId: doc.id, page: 1, bbox: null, quoteText: '' })}
                            className="btn-ios-primary w-full sm:w-auto px-3 py-2 min-h-[40px] text-[11px] shrink-0"
                          >
                            <ExternalLink className="h-3 w-3" />
                            View PDF
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </div>

            {/* Full Patient Feature Suite for Doctor (History Timeline Slider, Alerts & Radar, Brief, Compare, Missing History) */}
            <DoctorClinicalSuite
              patientId={doctorBundle.patient.id}
              overview={doctorBundle}
              refreshToken={scanRefreshKey}
              defaultTab="timeline"
              hideAttentionBanner
              suggestedQuestionsOverride={WEAKNESS_PROMPTS}
              onOpenDocument={(docId, page, bbox, quoteText) =>
                setViewer({ documentId: docId, page: page || 1, bbox, quoteText })
              }
            />
          </div>
        ) : (
          /* PUBLIC / NON-DOCTOR MEDISTORY ID CARD VIEW + DOCTOR LOGIN CTA */
          publicCard && (
            <div className="mx-auto max-w-3xl space-y-6">
              <div className="rounded-[32px] bg-white/85 backdrop-blur-xl p-4 sm:p-8 shadow-[0_20px_54px_rgba(79,62,232,0.18)] space-y-6 min-w-0 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-soft-lavender/60">
                  <div>
                    <div className="mb-3">
                      <MedistoryLogo size="sm" />
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1525A8] px-3.5 py-1 text-xs font-semibold text-[#F6F2DF]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Authenticated MedistoryID Card
                    </span>
                    <h1 className="mt-2.5 font-display text-2xl font-extrabold text-primary-navy break-anywhere">
                      {publicCard.full_name || publicCard.patient_code}
                    </h1>
                    <p className="text-xs font-mono text-secondary-navy mt-0.5 break-anywhere">
                      ID: {publicCard.medistory_number} · Code: {publicCard.patient_code}
                    </p>
                  </div>
                </div>

                {/* Doctor Sign-in Prompt to unlock full reports + chatbot */}
                <div className="rounded-[22px] border border-[#0E1978] bg-[#1525A8] p-4 sm:p-6 text-[#F6F2DF] shadow-soft flex flex-wrap items-center justify-between gap-4 min-w-0">
                  <div className="space-y-1 max-w-md">
                    <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-white/85">
                      <Stethoscope className="h-3.5 w-3.5" />
                      Are you the consulting doctor?
                    </p>
                    <h2 className="font-display text-lg font-bold">
                      Sign in as Doctor to fetch all reports, patient weaknesses &amp; AI Chatbot
                    </h2>
                    <p className="text-xs text-white/80">
                      Even if you are seeing this patient for the first time, signing in links their MedistoryID
                      records to your doctor account automatically.
                    </p>
                  </div>
                  {profile?.role === 'patient' ? (
                    <Link
                      to="/patient/medistory-id"
                      className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-bold text-[#3E2ECF] shadow"
                    >
                      <Sparkles className="h-4 w-4" />
                      View My MedistoryID
                    </Link>
                  ) : (
                    <Link
                      to={loginUrl}
                      className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 min-h-[42px] text-xs font-bold text-[#3E2ECF] shadow hover:bg-white/95 whitespace-normal text-center"
                    >
                      Doctor Sign In / Continue with Google
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-2 text-sm">
                  <div className="rounded-[20px] bg-alert-red/10 p-4">
                    <h2 className="flex items-center gap-1.5 font-semibold text-alert-red text-xs uppercase tracking-wider">
                      <AlertCircle className="h-4 w-4" />
                      Documented Allergies
                    </h2>
                    <ul className="mt-2 space-y-1 text-ink font-semibold">
                      {(publicCard.allergies || []).map((a, i) => (
                        <li key={i}>{a.name}</li>
                      ))}
                      {!publicCard.allergies?.length && <li className="text-muted-slate">None documented</li>}
                    </ul>
                  </div>

                  <div className="rounded-[20px] bg-[#F4F3FC] p-4">
                    <h2 className="font-semibold text-primary-navy text-xs uppercase tracking-wider">
                      Emergency Contact
                    </h2>
                    <p className="mt-2 font-semibold text-ink">{publicCard.emergency_contact?.name || 'Not listed'}</p>
                    <p className="text-muted-slate">{publicCard.emergency_contact?.phone || '—'}</p>
                  </div>

                  <div className="rounded-[20px] bg-[#F4F3FC] p-4">
                    <h2 className="font-semibold text-primary-navy text-xs uppercase tracking-wider">
                      Documented Conditions
                    </h2>
                    <ul className="mt-2 space-y-1 text-ink">
                      {(publicCard.documented_conditions || []).map((c, i) => (
                        <li key={i}>{c.name}</li>
                      ))}
                      {!publicCard.documented_conditions?.length && <li className="text-muted-slate">None</li>}
                    </ul>
                  </div>

                  <div className="rounded-[20px] bg-[#F4F3FC] p-4">
                    <h2 className="font-semibold text-primary-navy text-xs uppercase tracking-wider">
                      Latest Documented Medications
                    </h2>
                    <ul className="mt-2 space-y-1 text-ink">
                      {(publicCard.latest_documented_medications || []).map((m, i) => (
                        <li key={i}>
                          {m.name} {m.dosage || ''} {m.frequency || ''}
                        </li>
                      ))}
                      {!publicCard.latest_documented_medications?.length && (
                        <li className="text-muted-slate">None</li>
                      )}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          )
        )}
      </main>

      {viewer && (
        <DocumentViewerModal
          documentId={viewer.documentId}
          initialPage={viewer.page}
          bbox={viewer.bbox}
          quoteText={viewer.quoteText}
          onClose={() => setViewer(null)}
        />
      )}

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => processScanFiles([file])}
        onFallbackUpload={() => scanFileRef.current?.click()}
        title="Capture Prescription or Report"
        subtitle={`Take a clear photo to attach to ${doctorBundle?.patient?.full_name || 'the scanned patient record'}.`}
      />
    </div>
  )
}
