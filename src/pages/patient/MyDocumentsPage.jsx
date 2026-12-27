import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  Camera,
  Clock,
  Download,
  Eye,
  FileText,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react'
import { AppShell } from '../../components/layout/AppShell'
import { PATIENT_NAV } from '../../lib/nav'
import { apiRequest } from '../../lib/api'
import { processDocumentAndWait, shouldConfirmIdentity } from '../../lib/processDocument'
import {
  documentFilterOptions,
  filterDocuments,
  formatDocumentTitle,
  formatPageCount,
  formatProcessingStatus,
  processedReportsLabel,
} from '../../lib/patientUi'
import { useToast } from '../../context/ToastContext'
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/ui/States'
import { CameraCaptureModal } from '../../components/ui/CameraCaptureModal'
import { DocumentViewerModal } from '../../components/doctor/DocumentViewerModal'
import { CheckmarkDraw } from '../../components/ui/CheckmarkDraw'
import { DocumentErrorBanner } from '../../components/ui/DocumentErrorBanner'
import {
  UploadDescriptionFields,
  EMPTY_UPLOAD_META,
  appendUploadMetadata,
  formatBodyPartLabel,
} from '../../components/upload/UploadDescriptionFields'

export function MyDocumentsPage() {
  const [docs, setDocs] = useState([])
  const [dossier, setDossier] = useState(null)
  const [showDossier, setShowDossier] = useState(false)
  const [refreshingDossier, setRefreshingDossier] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadQueue, setUploadQueue] = useState([])
  const [viewerDocId, setViewerDocId] = useState(null)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [uploadMeta, setUploadMeta] = useState(EMPTY_UPLOAD_META)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [query, setQuery] = useState('')
  const [yearFilter, setYearFilter] = useState('all')
  const [hospitalFilter, setHospitalFilter] = useState('all')
  const fileInputRef = useRef(null)
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()

  const loadDocs = async () => {
    setLoading(true)
    setError('')
    try {
      const [res, dosRes] = await Promise.all([
        apiRequest('/me/record'),
        apiRequest('/me/dossier').catch(() => null),
      ])
      setDocs(res.documents || [])
      if (dosRes) setDossier(dosRes)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleRegenerateDossier = async () => {
    setRefreshingDossier(true)
    try {
      const dosRes = await apiRequest('/me/dossier/regenerate', { method: 'POST' })
      setDossier(dosRes)
      toast.success('AI Health Summary updated.')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setRefreshingDossier(false)
    }
  }

  const handleDownloadDossier = () => {
    if (dossier?.signed_url) {
      window.open(dossier.signed_url, '_blank', 'noopener,noreferrer')
      return
    }
    if (!dossier?.detailed_text) return
    const blob = new Blob([dossier.detailed_text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'detailed_summary.txt'
    a.click()
    URL.revokeObjectURL(url)
  }

  useEffect(() => {
    loadDocs()
  }, [])

  useEffect(() => {
    if (searchParams.get('upload') === '1') {
      setUploadOpen(true)
      const next = new URLSearchParams(searchParams)
      next.delete('upload')
      setSearchParams(next, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const updateQueueRow = (id, patch) => {
    setUploadQueue((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)))
  }

  const processFileList = async (files) => {
    if (!files.length) return
    setUploadOpen(true)

    const initial = files.map((file, idx) => ({
      id: `${Date.now()}-${idx}`,
      file,
      name: file.name,
      status: 'queued',
      message: 'Waiting in queue',
    }))
    setUploadQueue(initial)
    setUploading(true)

    for (const item of initial) {
      updateQueueRow(item.id, { status: 'uploading', message: 'Uploading record...' })
      try {
        const formData = new FormData()
        formData.append('file', item.file)
        appendUploadMetadata(formData, uploadMeta)
        const uploaded = await apiRequest('/me/documents', {
          method: 'POST',
          body: formData,
          isFormData: true,
        })
        const docId = uploaded.document.id
        updateQueueRow(item.id, { status: 'extracting', message: 'Extracting clinical facts...' })

        const procRes = await processDocumentAndWait({
          processPath: `/me/documents/${docId}/process`,
          statusPath: `/me/documents/${docId}`,
          existingDocument: uploaded.duplicate ? uploaded.document : null,
        })
        if (procRes.document?.processing_status === 'failed') {
          updateQueueRow(item.id, {
            status: 'failed',
            message: procRes.document.error_message || 'Processing failed',
          })
          toast.error(`${item.name}: ${procRes.document.error_message}`)
        } else {
          updateQueueRow(item.id, {
            status: 'done',
            message: `Processed (${procRes.facts_count} facts · summary updated)`,
          })
          toast.success(`Processed ${item.name} (${procRes.facts_count} facts) & updated your summary`)
        }
      } catch (err) {
        updateQueueRow(item.id, { status: 'failed', message: err.message })
        toast.error(`${item.name}: ${err.message}`)
      }
    }
    setUploading(false)
    setUploadMeta(EMPTY_UPLOAD_META)
    await loadDocs()
  }

  const handleFileQueue = async (e) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    await processFileList(files)
  }

  const retryProcess = async (docId, confirmIdentity = false) => {
    try {
      toast.info('Re-processing document...')
      const res = await processDocumentAndWait({
        processPath: `/me/documents/${docId}/process`,
        statusPath: `/me/documents/${docId}`,
        confirmIdentity,
        force: true,
      })
      if (res.document?.processing_status === 'failed') {
        toast.error(res.document.error_message || 'Processing failed')
      } else {
        toast.success(`Extracted ${res.facts_count} facts.`)
      }
      await loadDocs()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const filterOptions = useMemo(() => documentFilterOptions(docs), [docs])
  const visibleDocs = useMemo(
    () => filterDocuments(docs, { query, year: yearFilter, hospital: hospitalFilter }),
    [docs, query, yearFilter, hospitalFilter]
  )

  return (
    <AppShell
      title="My Medical Documents"
      subtitle="Your uploaded reports, ready to search and review"
      navItems={PATIENT_NAV}
      headerActions={
        <button
          type="button"
          onClick={() => setUploadOpen(true)}
          className="btn-ios-primary px-2.5 sm:px-4 py-2 min-h-[40px] text-xs whitespace-nowrap"
          data-testid="documents-upload-open"
        >
          <Upload className="h-4 w-4" />
          <span className="hidden sm:inline">Upload Report</span>
        </button>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-primary-navy" data-testid="processed-report-count">
              {processedReportsLabel(docs)}
            </h2>
            <p className="text-xs text-muted-slate">Search by hospital, year, or filename.</p>
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-[1fr_140px_180px]">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#535775]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search documents"
              aria-label="Search documents"
              data-testid="documents-search"
              className="w-full rounded-xl border border-[#D4CCB0] bg-[#FFFDF5] pl-9 pr-3 py-2.5 text-sm text-[#11163A] focus:border-[#1525A8] focus:outline-none focus:ring-2 focus:ring-[#1525A8]/15"
            />
          </label>
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            aria-label="Filter by year"
            data-testid="documents-year-filter"
            className="rounded-xl border border-[#D4CCB0] bg-[#FFFDF5] px-3 py-2.5 text-sm font-semibold text-[#11163A]"
          >
            <option value="all">All years</option>
            {filterOptions.years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
          <select
            value={hospitalFilter}
            onChange={(e) => setHospitalFilter(e.target.value)}
            aria-label="Filter by hospital"
            data-testid="documents-hospital-filter"
            className="rounded-xl border border-[#D4CCB0] bg-[#FFFDF5] px-3 py-2.5 text-sm font-semibold text-[#11163A]"
          >
            <option value="all">All hospitals</option>
            {filterOptions.hospitals.map((hospital) => (
              <option key={hospital} value={hospital}>
                {hospital}
              </option>
            ))}
            {filterOptions.hasPersonal && <option value="__personal__">Personal upload</option>}
          </select>
        </div>

        {uploadQueue.length > 0 && (
          <div className="space-y-2">
            {uploadQueue.map((q) => (
              <div
                key={q.id}
                className="flex flex-col gap-2 min-w-0 overflow-hidden rounded-ios border border-[#C9C6F2] bg-white/90 px-4 py-2.5 text-xs shadow-card"
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="min-w-0 flex-1 filename-text font-medium text-primary-navy">{q.name}</span>
                  <span className={`inline-flex items-center gap-1.5 shrink-0 font-semibold ${q.status === 'failed' ? 'text-alert-red' : ''}`}>
                    {q.status === 'done' && <CheckmarkDraw size={16} tone="success" />}
                    {q.status === 'failed' && <AlertCircle className="h-4 w-4 text-alert-red" />}
                    {(q.status === 'uploading' || q.status === 'extracting' || q.status === 'queued') && (
                      <Clock className="h-4 w-4 text-lavender-accent animate-spin" />
                    )}
                    <span>{q.status === 'failed' ? 'Failed' : q.message}</span>
                  </span>
                </div>
                {q.status === 'failed' && q.message && <DocumentErrorBanner message={q.message} />}
              </div>
            ))}
          </div>
        )}

        {dossier?.detailed_text && (
          <section className="daylight-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-lavender-accent" />
                  <h3 className="font-display text-sm font-bold text-primary-navy">
                    AI Health Summary
                  </h3>
                </div>
                <p className="text-xs text-muted-slate mt-0.5">
                  Generated from your {dossier.documents_count || 0} processed PDF{(dossier.documents_count || 0) === 1 ? '' : 's'} ·{' '}
                  {dossier.facts_count || 0} clinical facts, ready to share with your doctor.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 w-full sm:w-auto sm:flex sm:flex-wrap sm:items-center">
                <button
                  type="button"
                  onClick={() => setShowDossier((v) => !v)}
                  className="btn-ios-soft col-span-2 sm:col-span-1 w-full sm:w-auto px-3.5 py-2 min-h-[40px] sm:min-h-[36px] text-xs"
                >
                  <Eye className="h-3.5 w-3.5" />
                  {showDossier ? 'Hide Summary' : 'View Summary'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadDossier}
                  className="btn-ios-secondary w-full sm:w-auto px-3.5 py-2 min-h-[40px] sm:min-h-[36px] text-xs"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .txt
                </button>
                <button
                  type="button"
                  disabled={refreshingDossier}
                  onClick={handleRegenerateDossier}
                  className="btn-ios-secondary w-full sm:w-auto px-3.5 py-2 min-h-[40px] sm:min-h-[36px] text-xs"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${refreshingDossier ? 'animate-spin' : ''}`} />
                  {refreshingDossier ? 'Updating...' : 'Refresh'}
                </button>
              </div>
            </div>
            {showDossier && (
              <pre className="max-h-80 overflow-y-auto overscroll-contain whitespace-pre-wrap rounded-ios border border-soft-lavender/70 bg-warm-canvas p-4 font-mono text-[11px] leading-relaxed text-primary-navy">
                {dossier.detailed_text}
              </pre>
            )}
          </section>
        )}

        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : error ? (
          <ErrorState message={error} onRetry={loadDocs} />
        ) : docs.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No documents uploaded yet"
            description="Upload your first medical PDF to store it securely and build your timeline."
            actionLabel="Upload Report"
            onAction={() => setUploadOpen(true)}
          />
        ) : visibleDocs.length === 0 ? (
          <EmptyState
            icon={Search}
            title="No matching documents"
            description="Try a different search, year, or hospital filter."
          />
        ) : (
          <div className="daylight-card overflow-hidden">
            <div className="divide-y divide-soft-lavender/45">
              {visibleDocs.map((d) => (
                <div
                  key={d.id}
                  className="flex flex-col gap-2.5 overflow-hidden px-4 sm:px-6 py-4 hover:bg-pale-lavender/50 transition-colors min-w-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 min-w-0">
                  <div className="min-w-0 flex-1 basis-[14rem]">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <p className="font-semibold text-primary-navy">{formatDocumentTitle(d)}</p>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          d.processing_status === 'done'
                            ? 'bg-success-green/15 text-success-green'
                            : d.processing_status === 'failed'
                              ? 'bg-alert-red/15 text-alert-red'
                              : 'bg-soft-lavender text-primary-navy'
                        }`}
                      >
                        {d.processing_status === 'done' && <CheckmarkDraw size={12} tone="success" />}
                        {formatProcessingStatus(d.processing_status)}
                      </span>
                    </div>
                    <p className="text-xs text-muted-slate mt-0.5" title={d.filename}>
                      {d.filename || 'Uploaded file'} · {formatPageCount(d.page_count)}
                    </p>
                    {d.document_summary && (
                      <p className="text-xs text-[#141748]/85 mt-1 line-clamp-2">
                        {d.document_summary}
                      </p>
                    )}
                    {Array.isArray(d.affected_body_parts) && d.affected_body_parts.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {Array.from(new Set(d.affected_body_parts.map(formatBodyPartLabel))).map((lbl) => (
                          <span
                            key={lbl}
                            className="inline-flex items-center rounded-full bg-[#1525A8]/10 px-2 py-0.5 text-[10px] font-semibold text-[#1525A8]"
                          >
                            {lbl}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div
                    className={`w-full sm:w-auto ${
                      d.processing_status !== 'done'
                        ? 'grid grid-cols-2 gap-2 sm:flex sm:items-center'
                        : 'flex sm:items-center'
                    }`}
                  >
                    {d.processing_status !== 'done' && (
                      <button
                        type="button"
                        onClick={() => retryProcess(d.id, shouldConfirmIdentity(d.error_message))}
                        className="btn-ios-soft w-full sm:w-auto px-3 sm:px-3.5 py-2 min-h-[40px] sm:min-h-[34px]"
                      >
                        <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                        {shouldConfirmIdentity(d.error_message) ? (
                          <>
                            <span className="sm:hidden">Confirm &amp; Extract</span>
                            <span className="hidden sm:inline">Confirm Identity &amp; Extract</span>
                          </>
                        ) : (
                          'Extract Facts'
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setViewerDocId(d.id)}
                      className="btn-ios-primary w-full sm:w-auto px-4 py-2 min-h-[40px] sm:min-h-[36px] text-xs"
                    >
                      <Eye className="h-3.5 w-3.5 shrink-0" />
                      View PDF
                    </button>
                  </div>
                  </div>
                  {d.error_message && <DocumentErrorBanner message={d.error_message} />}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {uploadOpen && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto overscroll-contain px-4 pt-6 sm:pt-10 pb-8" data-testid="upload-report-drawer">
          <button
            type="button"
            className="fixed inset-0 bg-[#11163A]/35 backdrop-blur-sm"
            aria-label="Close upload drawer"
            onClick={() => !uploading && setUploadOpen(false)}
          />
          <div
            className={`relative z-10 w-full sm:max-w-xl rounded-t-[24px] sm:rounded-[24px] border border-[#DCD5B9] bg-[#FFFDF5] p-5 sm:p-6 shadow-soft ${
              dragActive ? 'ring-2 ring-[#1525A8]/40' : ''
            }`}
            onDragOver={(e) => {
              e.preventDefault()
              setDragActive(true)
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragActive(false)
              const files = Array.from(e.dataTransfer?.files || [])
              if (files.length) processFileList(files)
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-primary-navy">Upload Report</h2>
                <p className="text-xs text-muted-slate mt-0.5">
                  Drop a PDF or image here, or choose a file. Up to 15 MB, 40 pages.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !uploading && setUploadOpen(false)}
                aria-label="Close upload drawer"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full text-muted-slate hover:bg-[#EFEAD5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div
              className={`mt-4 rounded-2xl border border-dashed px-4 py-6 text-center ${
                dragActive ? 'border-[#1525A8] bg-[#EEF2FF]/70' : 'border-[#D4CCB0] bg-[#FAF6E6]/80'
              }`}
            >
              <Upload className="mx-auto h-5 w-5 text-[#1525A8]" />
              <p className="mt-2 text-xs font-semibold text-primary-navy">Drag and drop your report</p>
              <p className="text-[11px] text-muted-slate mt-0.5">PDF, PNG, or JPG</p>
            </div>

            <div className="mt-4">
              <UploadDescriptionFields
                value={uploadMeta}
                onChange={setUploadMeta}
                disabled={uploading}
                compact
              />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf,image/*"
                multiple
                onChange={handleFileQueue}
                disabled={uploading}
                className="sr-only"
                id="patient-pdf-upload"
              />
              <label
                htmlFor="patient-pdf-upload"
                data-cursor="Upload"
                className={`btn-ios-primary w-full min-h-[42px] px-4 cursor-pointer ${uploading ? 'opacity-60 pointer-events-none' : ''}`}
              >
                <Upload className="h-4 w-4 shrink-0" />
                {uploading ? 'Uploading...' : 'Choose file'}
              </label>
              <button
                type="button"
                disabled={uploading}
                onClick={() => setCameraOpen(true)}
                data-cursor="Camera"
                className="btn-ios-soft w-full min-h-[42px] px-4 disabled:opacity-60"
              >
                <Camera className="h-4 w-4 shrink-0" />
                Camera Capture
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {viewerDocId && (
        <DocumentViewerModal
          documentId={viewerDocId}
          initialPage={1}
          onClose={() => setViewerDocId(null)}
        />
      )}

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => processFileList([file])}
        onFallbackUpload={() => fileInputRef.current?.click()}
        title="Capture Prescription or Report"
        subtitle="Take a clear photo of your prescription, lab report, or discharge slip."
      />
    </AppShell>
  )
}
