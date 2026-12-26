import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, MessageSquare } from 'lucide-react'
import { AppShell } from '../../components/layout/AppShell'
import { PATIENT_NAV } from '../../lib/nav'
import { apiRequest } from '../../lib/api'
import { friendlyAttentionSeverity, friendlyAttentionTitle } from '../../lib/patientUi'
import { ErrorState, LoadingSkeleton } from '../../components/ui/States'
import { DocumentViewerModal } from '../../components/doctor/DocumentViewerModal'
import { TimelineAnatomySync } from '../../components/doctor/TimelineAnatomySync'
import { useOpenPatientScope } from '../../hooks/useOpenPatientScope'
import { filterFactsFromProcessedDocuments } from '../../lib/clinicalScope'

export function MyHistoryPage() {
  const navigate = useNavigate()
  const [patient, setPatient] = useState(null)
  const [documents, setDocuments] = useState([])
  const [insights, setInsights] = useState({ discrepancies: [], missing_items: [] })
  const [facts, setFacts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [viewer, setViewer] = useState(null)
  const [historyTab, setHistoryTab] = useState('summary')
  useOpenPatientScope(patient?.id || null)

  const loadRecord = async () => {
    setLoading(true)
    setError('')
    try {
      const [res, ins] = await Promise.all([apiRequest('/me/record'), apiRequest('/me/insights')])
      setPatient(res.patient)
      setDocuments(res.documents || [])
      setInsights({
        discrepancies: ins.discrepancies || [],
        missing_items: ins.missing_items || [],
      })
      if (Array.isArray(res.facts) && res.facts.length > 0) {
        setFacts(filterFactsFromProcessedDocuments(res.facts, res.documents || []))
      } else if (res.patient?.id) {
        const tl = await apiRequest(`/patients/${res.patient.id}/timeline?limit=200`).catch(() => ({}))
        setFacts(
          filterFactsFromProcessedDocuments(
            [
              ...(tl.dated || []),
              ...(tl.date_unknown || []),
              ...(tl.items || []),
            ]
              .filter((item) => item.entry_type === 'fact' || (item.entry_type !== 'visit' && item.category))
              .map((item) => item.fact || item),
            res.documents || []
          )
        )
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadRecord()
  }, [])

  const openAlerts = [
    ...insights.discrepancies.filter((d) => d.status === 'open').map((d) => ({ ...d, kind: 'Interaction / Conflict' })),
    ...insights.missing_items.filter((m) => m.status === 'open').map((m) => ({ ...m, kind: 'Missing Follow-up' })),
  ]
  const verifiedDiscrepancies = insights.discrepancies.filter((d) => d.status !== 'open')

  return (
    <AppShell
      title="My History"
      subtitle="Summary, 3D explorer, and reports in date order"
      navItems={PATIENT_NAV}
      headerActions={
        <Link
          to="/patient/chat"
          className="btn-ios-primary px-2.5 sm:px-4 py-2 min-h-[40px] text-xs whitespace-nowrap"
          aria-label="Ask Medistory AI"
        >
          <MessageSquare className="h-4 w-4" />
          <span className="hidden md:inline">Ask Medistory AI</span>
        </Link>
      }
    >
      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadRecord} />
      ) : patient && (
        <div className="space-y-5 min-w-0">
          <div id="anatomy" className="scroll-mt-24">
          <TimelineAnatomySync
            patient={patient}
            documents={documents}
            facts={facts}
            discrepancies={insights.discrepancies}
            lockGenderToProfile={true}
            layout="patient"
            historyTab={historyTab}
            onHistoryTabChange={setHistoryTab}
            onRequestUpload={() => navigate('/patient/documents?upload=1')}
            onRequestCamera={() => navigate('/patient/documents?upload=1')}
            onOpenDocument={(documentId, page, bbox, quoteText) =>
              setViewer({ documentId, page, bbox, quoteText })
            }
          />
          </div>

          {historyTab === 'summary' && openAlerts.length > 0 && (
            <section className="daylight-card p-4 sm:p-5 space-y-3 min-w-0" data-testid="history-attention-notes">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-alert-red flex items-start gap-2 min-w-0">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span className="min-w-0 break-anywhere">Attention notes</span>
              </h2>
              <p className="text-xs text-muted-slate">These notes are reminders from your records, not a diagnosis.</p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {openAlerts.slice(0, 6).map((item) => (
                  <div
                    key={item.id}
                    className="rounded-[18px] bg-alert-red/10 p-3.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-primary-navy">
                        {friendlyAttentionTitle(item)}
                      </span>
                      <span className="rounded-full bg-alert-red/15 px-2 py-0.5 text-[10px] font-bold text-alert-red">
                        {friendlyAttentionSeverity(item.severity || item.priority)}
                      </span>
                    </div>
                    <p className="text-ink leading-relaxed">{item.explanation || item.description}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {historyTab === 'summary' && verifiedDiscrepancies.length > 0 && (
            <section className="daylight-card p-5 space-y-3">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-success-green flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" />
                Reviewed record notes ({verifiedDiscrepancies.length})
              </h2>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {verifiedDiscrepancies.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-[18px] bg-sage/20 p-3.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-primary-navy">
                        {friendlyAttentionTitle(item)}
                      </span>
                      <span className="rounded-full bg-sage/30 px-2.5 py-0.5 text-[10px] font-bold text-success-green">
                        {item.status === 'resolved' ? 'Reviewed · Resolved' : 'Reviewed'}
                      </span>
                    </div>
                    <p className="text-ink leading-relaxed">{item.explanation}</p>
                    {item.resolution_note && (
                      <p className="text-[11px] text-secondary-navy font-medium pt-0.5">
                        Doctor note: {item.resolution_note}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

        </div>
      )}

      {viewer && (
        <DocumentViewerModal
          documentId={viewer.documentId}
          initialPage={viewer.page}
          bbox={viewer.bbox}
          quoteText={viewer.quoteText}
          onClose={() => setViewer(null)}
        />
      )}
    </AppShell>
  )
}
