import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileText,
  RefreshCw,
  XCircle,
} from 'lucide-react'
import { apiRequest } from '../../lib/api'
import { useToast } from '../../context/ToastContext'
import { EmptyState, LoadingSkeleton } from '../ui/States'
import { CheckmarkDraw } from '../ui/CheckmarkDraw'
import { DocumentErrorBanner } from '../ui/DocumentErrorBanner'
import {
  discrepanciesForDocument,
  documentReviewMeta,
  factsForDocument,
} from '../../lib/uploadReview'

function statusClass(status) {
  if (status === 'done') return 'bg-success-green/15 text-success-green'
  if (status === 'failed') return 'bg-alert-red/15 text-alert-red'
  return 'bg-soft-lavender text-primary-navy'
}

function factValue(fact) {
  if (fact.value) return `${fact.value}${fact.unit ? ` ${fact.unit}` : ''}`
  if (fact.dosage || fact.frequency) return [fact.dosage, fact.frequency].filter(Boolean).join(' · ')
  return ''
}

export function UploadReviewQueue({
  patientName,
  documents = [],
  facts = [],
  discrepancies = [],
  loading = false,
  onPreview,
  onRetryProcess,
  onRefresh,
}) {
  const toast = useToast()
  const [openDocId, setOpenDocId] = useState(documents[0]?.id || '')
  const [busyFactId, setBusyFactId] = useState('')
  const [busyDiscId, setBusyDiscId] = useState('')

  const selectedId = documents.some((d) => d.id === openDocId) ? openDocId : documents[0]?.id || ''
  const selectedDoc = documents.find((d) => d.id === selectedId) || null
  const selectedFacts = useMemo(() => factsForDocument(facts, selectedId), [facts, selectedId])
  const selectedDiscrepancies = useMemo(
    () => discrepanciesForDocument(discrepancies, selectedId),
    [discrepancies, selectedId]
  )
  const selectedMeta = selectedDoc ? documentReviewMeta(selectedDoc, facts) : null

  const handleFactAction = async (factId, action) => {
    setBusyFactId(factId)
    try {
      await apiRequest(`/facts/${factId}`, { method: 'PATCH', body: { action } })
      toast.success(action === 'verify' ? 'Extracted fact verified.' : 'Extracted fact rejected.')
      await onRefresh?.()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusyFactId('')
    }
  }

  const handleDiscrepancy = async (id, status) => {
    setBusyDiscId(id)
    try {
      await apiRequest(`/discrepancies/${id}`, {
        method: 'PATCH',
        body: { status, resolution_note: null },
      })
      toast.success(status === 'reviewed' ? 'Discrepancy marked reviewed.' : 'Discrepancy updated.')
      await onRefresh?.()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusyDiscId('')
    }
  }

  if (loading) return <LoadingSkeleton rows={3} />

  if (documents.length === 0) {
    return (
      <EmptyState
        icon={FileText}
        title={`No reports uploaded yet for ${patientName || 'this patient'}`}
        description="Upload a PDF or capture a photo above. Gemini 3.5 Flash will extract the clinical facts for review."
      />
    )
  }

  return (
    <section className="space-y-4 min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-2 px-1 min-w-0">
        <div className="min-w-0">
          <h3 className="font-display text-base font-bold text-primary-navy">
            Uploaded Reports &amp; Review Queue
          </h3>
          <p className="text-xs text-muted-slate mt-0.5">
            Review extraction status, summaries, detected findings, and source facts for each uploaded report.
          </p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.15fr)] min-w-0">
        <div className="daylight-card overflow-hidden min-w-0">
          <div className="divide-y divide-soft-lavender/45">
            {documents.map((doc) => {
              const meta = documentReviewMeta(doc, facts)
              const active = doc.id === selectedId
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => setOpenDocId(doc.id)}
                  className={`w-full text-left px-4 sm:px-5 py-4 min-w-0 transition-colors ${
                    active ? 'bg-pale-lavender/70' : 'hover:bg-pale-lavender/40'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <p className="font-semibold text-primary-navy filename-text">{doc.filename}</p>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${statusClass(
                        doc.processing_status
                      )}`}
                    >
                      {doc.processing_status === 'done' && <CheckmarkDraw size={12} tone="success" />}
                      {doc.processing_status}
                    </span>
                  </div>
                  <p className="text-xs text-muted-slate mt-1 break-anywhere">
                    {doc.hospital_name || 'Clinician upload'} · {doc.document_date || 'Date pending'} ·{' '}
                    {doc.page_count || 0} pages
                    {meta.factCount ? ` · ${meta.factCount} facts` : ''}
                    {meta.unverifiedCount ? ` · ${meta.unverifiedCount} to review` : ''}
                  </p>
                  {meta.summary && (
                    <p className="text-xs text-secondary-navy mt-1.5 line-clamp-2 break-anywhere">{meta.summary}</p>
                  )}
                  {(meta.diseases.length > 0 || meta.bodyParts.length > 0) && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {meta.diseases.slice(0, 3).map((label) => (
                        <span
                          key={`d-${doc.id}-${label}`}
                          className="rounded-full bg-[#EFEAD5] px-2 py-0.5 text-[10px] font-semibold text-secondary-navy"
                        >
                          {label}
                        </span>
                      ))}
                      {meta.bodyParts.slice(0, 3).map((label) => (
                        <span
                          key={`b-${doc.id}-${label}`}
                          className="rounded-full bg-pale-lavender px-2 py-0.5 text-[10px] font-semibold text-primary-navy"
                        >
                          {label}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {selectedDoc && selectedMeta && (
          <div className="daylight-card p-4 sm:p-5 space-y-4 min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-3 min-w-0">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-slate">Selected report</p>
                <h4 className="font-display text-lg font-bold text-primary-navy filename-text">{selectedDoc.filename}</h4>
                <p className="text-xs text-muted-slate mt-1 break-anywhere">
                  Extraction status: {selectedDoc.processing_status}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                {selectedDoc.processing_status !== 'done' && (
                  <button
                    type="button"
                    onClick={() =>
                      onRetryProcess?.(
                        selectedDoc.id,
                        selectedDoc.error_message?.toLowerCase().includes('confirm_identity')
                      )
                    }
                    className="btn-ios-soft w-full sm:w-auto px-3 py-2 min-h-[40px] text-xs"
                  >
                    <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                    {selectedDoc.error_message?.toLowerCase().includes('confirm_identity')
                      ? 'Confirm & Extract'
                      : 'Extract Facts'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onPreview?.(selectedDoc.id, 1, null, '')}
                  className="btn-ios-primary w-full sm:w-auto px-4 py-2 min-h-[40px] text-xs"
                >
                  <Eye className="h-3.5 w-3.5 shrink-0" />
                  Preview report
                </button>
              </div>
            </div>

            {selectedDoc.error_message && <DocumentErrorBanner message={selectedDoc.error_message} />}

            <div className="rounded-[18px] bg-[#EFEAD5]/70 p-4 min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary-navy">Document summary</p>
              <p className="mt-1 text-sm text-ink leading-relaxed break-anywhere">
                {selectedMeta.summary ||
                  (selectedDoc.processing_status === 'done'
                    ? 'No summary was stored for this report yet.'
                    : 'Summary appears after Gemini 3.5 Flash extraction finishes.')}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 min-w-0">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-slate">Detected diseases</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {selectedMeta.diseases.length === 0 ? (
                    <span className="text-xs text-muted-slate">None recorded</span>
                  ) : (
                    selectedMeta.diseases.map((label) => (
                      <span
                        key={`sel-d-${label}`}
                        className="rounded-full bg-[#EFEAD5] px-2.5 py-0.5 text-[11px] font-semibold text-secondary-navy"
                      >
                        {label}
                      </span>
                    ))
                  )}
                </div>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-slate">Affected body parts</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {selectedMeta.bodyParts.length === 0 ? (
                    <span className="text-xs text-muted-slate">None recorded</span>
                  ) : (
                    selectedMeta.bodyParts.map((label) => (
                      <span
                        key={`sel-b-${label}`}
                        className="rounded-full bg-pale-lavender px-2.5 py-0.5 text-[11px] font-semibold text-primary-navy"
                      >
                        {label}
                      </span>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-2 min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-slate">
                Extracted clinical facts
              </p>
              {selectedFacts.length === 0 ? (
                <p className="text-xs text-muted-slate">
                  {selectedDoc.processing_status === 'done'
                    ? 'No clinical facts were extracted from this report.'
                    : 'Facts appear here after extraction completes.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {selectedFacts.map((fact) => (
                    <div
                      key={fact.id}
                      className="rounded-[16px] border border-[#DCD5B9] bg-[#FFFDF5] p-3 min-w-0"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-primary-navy break-anywhere">{fact.name}</p>
                          <p className="text-xs text-muted-slate mt-0.5 capitalize break-anywhere">
                            {fact.category}
                            {factValue(fact) ? ` · ${factValue(fact)}` : ''}
                            {fact.event_date ? ` · ${fact.event_date}` : ''}
                            {` · ${fact.verification_status || 'unverified'}`}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => onPreview?.(fact.document_id, fact.source_page || 1, fact.bbox, fact.source_text)}
                            className="btn-ios-soft px-2.5 py-1.5 min-h-[34px] text-[11px]"
                          >
                            Source
                          </button>
                          {fact.verification_status !== 'verified' && (
                            <button
                              type="button"
                              disabled={busyFactId === fact.id}
                              onClick={() => handleFactAction(fact.id, 'verify')}
                              className="btn-ios-primary px-2.5 py-1.5 min-h-[34px] text-[11px]"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Verify
                            </button>
                          )}
                          {fact.verification_status !== 'rejected' && (
                            <button
                              type="button"
                              disabled={busyFactId === fact.id}
                              onClick={() => handleFactAction(fact.id, 'reject')}
                              className="inline-flex items-center justify-center gap-1 rounded-xl bg-alert-red/10 px-2.5 py-1.5 min-h-[34px] text-[11px] font-semibold text-alert-red"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2 min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-slate flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" />
                Discrepancies linked to this report
              </p>
              {selectedDiscrepancies.length === 0 ? (
                <p className="text-xs text-muted-slate">No discrepancies currently cite this report.</p>
              ) : (
                selectedDiscrepancies.map((item) => (
                  <div key={item.id} className="rounded-[16px] border border-[#DCD5B9] bg-[#FFFDF5] p-3 space-y-2 min-w-0">
                    <p className="text-sm font-semibold text-primary-navy break-anywhere">{item.explanation}</p>
                    <p className="text-xs text-muted-slate capitalize">
                      {item.type?.replaceAll('_', ' ')} · {item.severity} · {item.status}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {[item.fact_a, item.fact_b].filter(Boolean).map((fact) => (
                        <button
                          key={`${item.id}-${fact.id}`}
                          type="button"
                          onClick={() =>
                            onPreview?.(fact.document_id, fact.source_page || 1, fact.bbox, fact.source_text)
                          }
                          className="btn-ios-soft px-2.5 py-1.5 min-h-[34px] text-[11px]"
                        >
                          Inspect {fact.name}
                        </button>
                      ))}
                      {item.status === 'open' && (
                        <button
                          type="button"
                          disabled={busyDiscId === item.id}
                          onClick={() => handleDiscrepancy(item.id, 'reviewed')}
                          className="btn-ios-secondary px-2.5 py-1.5 min-h-[34px] text-[11px]"
                        >
                          Mark reviewed
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
