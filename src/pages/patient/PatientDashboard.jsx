import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, FileUp } from 'lucide-react'
import { AppShell } from '../../components/layout/AppShell'
import { PATIENT_NAV } from '../../lib/nav'
import { useAuth } from '../../context/AuthContext'
import { apiRequest } from '../../lib/api'
import { extractLatestVitals } from '../../lib/extractVitals'
import { consentStripLabel } from '../../lib/patientUi'
import { ErrorState, LoadingSkeleton } from '../../components/ui/States'
import { DaylightWaveBackdrop } from '../../components/ui/DaylightAccents'
import { NumberOdometer } from '../../components/ui/NumberOdometer'
import { InteractiveVitalsGrid } from '../../components/patient/InteractiveVitalsGrid'
import { useOpenPatientScope } from '../../hooks/useOpenPatientScope'

export function PatientDashboard() {
  const { profile } = useAuth()
  const [accessRows, setAccessRows] = useState([])
  const [record, setRecord] = useState(null)
  const [insights, setInsights] = useState({ discrepancies: [], missing_items: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useOpenPatientScope(record?.patient?.id || null)

  const loadSummary = async (silent = false) => {
    if (!silent) setLoading(true)
    setError('')
    try {
      const [accRes, recRes, insRes] = await Promise.all([
        apiRequest('/me/access'),
        apiRequest('/me/record'),
        apiRequest('/me/insights').catch(() => ({ discrepancies: [], missing_items: [] })),
      ])
      setAccessRows(accRes.items || [])
      setRecord(recRes)
      setInsights({
        discrepancies: insRes.discrepancies || [],
        missing_items: insRes.missing_items || [],
      })
    } catch (err) {
      setError(err.message)
    } finally {
      if (!silent) setLoading(false)
    }
  }

  useEffect(() => {
    loadSummary()
  }, [])

  const pendingCount = accessRows.filter((r) => r.status === 'pending').length
  const activeCount = accessRows.filter((r) => r.status === 'active').length
  const factsCount = record?.facts?.length ?? 0
  const docsCount = record?.documents?.length ?? 0
  const openDisc = insights.discrepancies.filter((d) => d.status === 'open').length

  const vitals = useMemo(() => extractLatestVitals(record?.facts || []), [record?.facts])

  return (
    <AppShell
      title={`Good day, ${profile?.full_name || 'Patient'}`}
      subtitle="Your health summary, latest vitals, and records"
      navItems={PATIENT_NAV}
    >
      {loading ? (
        <LoadingSkeleton rows={3} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadSummary} />
      ) : (
        <div className="space-y-5">
          <div className="daylight-card relative overflow-hidden p-4 sm:p-6 min-w-0">
            <DaylightWaveBackdrop variant="lavender" />
            <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 space-y-3">
                <h2 className="font-display text-xl font-bold text-primary-navy">My Health Story</h2>
                <div className="flex flex-wrap gap-2.5">
                  <div className="rounded-2xl border border-[#DCD5B9] bg-[#FFFDF5] px-3.5 py-2.5 min-w-[7.5rem]">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-slate">Reports</p>
                    <p className="mt-0.5 font-display text-2xl font-bold text-primary-navy">
                      <NumberOdometer value={docsCount} />
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[#DCD5B9] bg-[#FFFDF5] px-3.5 py-2.5 min-w-[7.5rem]">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-slate">Clinical facts</p>
                    <p className="mt-0.5 font-display text-2xl font-bold text-primary-navy">
                      <NumberOdometer value={factsCount} />
                    </p>
                  </div>
                </div>
                {openDisc > 0 && (
                  <Link
                    to="/patient/history"
                    className="inline-flex rounded-full bg-alert-red/10 px-2.5 py-0.5 text-[11px] font-semibold text-alert-red hover:bg-alert-red/20"
                  >
                    <NumberOdometer value={openDisc} /> item{openDisc === 1 ? '' : 's'} to review
                  </Link>
                )}
              </div>
              <Link
                to="/patient/documents?upload=1"
                className="btn-ios-primary px-4 sm:px-5 min-h-[42px]"
                data-testid="dashboard-upload-cta"
              >
                <FileUp className="h-4 w-4 shrink-0" />
                Upload report
              </Link>
            </div>
          </div>

          <Link
            to="/patient/access"
            data-testid="dashboard-consent-strip"
            className="flex items-center justify-between gap-3 rounded-[16px] border border-[#DCD5B9] bg-[#FFFDF5] px-4 py-2.5 text-xs font-semibold text-primary-navy hover:bg-[#EFEAD5] transition-colors"
          >
            <span>{consentStripLabel({ activeCount, pendingCount })}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" />
          </Link>

          <section aria-label="Latest Vitals" data-testid="patient-latest-vitals" className="space-y-3">
            <div>
              <h2 className="font-display text-base font-bold text-primary-navy">Latest Vitals</h2>
              <p className="text-xs text-muted-slate">
                Taken from your most recent uploaded prescriptions and lab reports
              </p>
            </div>
            <InteractiveVitalsGrid vitals={vitals} />
          </section>
        </div>
      )}
    </AppShell>
  )
}
