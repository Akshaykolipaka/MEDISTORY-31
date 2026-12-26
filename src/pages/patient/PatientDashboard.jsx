import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Droplets,
  PersonStanding,
  QrCode,
  Scale,
  ShieldCheck,
  Thermometer,
  Upload,
} from 'lucide-react'
import { AppShell } from '../../components/layout/AppShell'
import { PATIENT_NAV } from '../../lib/nav'
import { useAuth } from '../../context/AuthContext'
import { apiRequest } from '../../lib/api'
import { extractLatestVitals } from '../../lib/extractVitals'
import { ErrorState, LoadingSkeleton } from '../../components/ui/States'
import { BalanceRing, DaylightWaveBackdrop } from '../../components/ui/DaylightAccents'
import { NumberOdometer } from '../../components/ui/NumberOdometer'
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
  const verifiedFacts = (record?.facts || []).filter((f) => f.verification_status === 'verified').length
  const openDisc = insights.discrepancies.filter((d) => d.status === 'open').length
  const verifiedDisc = insights.discrepancies.filter((d) => d.status !== 'open').length
  const totalCheckItems = factsCount + openDisc + verifiedDisc
  const verifiedPct = totalCheckItems > 0 ? ((verifiedFacts + verifiedDisc) / totalCheckItems) * 100 : 100

  const vitals = useMemo(() => extractLatestVitals(record?.facts || []), [record?.facts])

  const vitalCards = [
    {
      id: 'temperature',
      label: 'Temperature',
      icon: Thermometer,
      reading: vitals.temperature,
    },
    {
      id: 'weight',
      label: 'Weight',
      icon: Scale,
      reading: vitals.weight,
    },
    {
      id: 'bloodPressure',
      label: 'Blood Pressure',
      icon: Activity,
      reading: vitals.bloodPressure,
    },
    {
      id: 'bloodSugar',
      label: vitals.bloodSugar?.subtype || 'Blood Sugar',
      icon: Droplets,
      reading: vitals.bloodSugar,
    },
  ]

  return (
    <AppShell
      title={`Good day, ${profile?.full_name || 'Patient'}`}
      subtitle="Your health summary, latest vitals & access overview"
      navItems={PATIENT_NAV}
    >
      {loading ? (
        <LoadingSkeleton rows={3} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadSummary} />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="lg:col-span-5 daylight-card relative overflow-hidden p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4 min-w-0">
              <DaylightWaveBackdrop variant="lavender" />
              <div className="relative z-10 min-w-0 space-y-1.5">
                <h2 className="font-display text-xl font-bold text-primary-navy">My Health Story</h2>
                <p className="text-xs text-muted-slate">
                  <NumberOdometer value={factsCount} /> facts · <NumberOdometer value={docsCount} /> PDFs
                </p>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="inline-flex items-center gap-1 rounded-full bg-sage/25 px-2.5 py-0.5 text-[11px] font-semibold text-success-green">
                    <CheckCircle2 className="h-3 w-3" />
                    <NumberOdometer value={verifiedDisc} /> verified conflict{verifiedDisc === 1 ? '' : 's'}
                  </span>
                  {openDisc > 0 && (
                    <Link
                      to="/patient/history"
                      className="rounded-full bg-alert-red/10 px-2.5 py-0.5 text-[11px] font-semibold text-alert-red hover:bg-alert-red/20"
                    >
                      <NumberOdometer value={openDisc} /> open alert{openDisc === 1 ? '' : 's'}
                    </Link>
                  )}
                </div>
              </div>
              <div className="relative z-10">
                <BalanceRing percent={verifiedPct} label="Verified" caption={`${docsCount} PDFs`} />
              </div>
            </div>

            <div className="lg:col-span-7 daylight-lavender-card relative overflow-hidden p-6 flex flex-col justify-between">
              <DaylightWaveBackdrop variant="lavender" />
              <div className="relative z-10 max-w-md space-y-1.5">
                <h2 className="font-display text-2xl font-bold text-primary-navy leading-snug">
                  You control who sees your medical story
                </h2>
                <p className="text-xs text-secondary-navy/85">
                  <NumberOdometer value={activeCount} /> active doctor{activeCount === 1 ? '' : 's'} · <NumberOdometer value={pendingCount} /> pending
                </p>
              </div>
              <div className="relative z-10 mt-4 grid grid-cols-2 gap-2.5 w-full sm:w-auto sm:flex sm:flex-wrap sm:gap-3">
                <Link to="/patient/access" className="btn-ios-primary w-full sm:w-auto px-3 sm:px-5">
                  <span className="sm:hidden">Doctor Access</span>
                  <span className="hidden sm:inline">Manage Doctor Access</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </Link>
                <Link to="/patient/medistory-id" className="btn-ios-secondary w-full sm:w-auto px-3 sm:px-5">
                  <QrCode className="h-4 w-4 shrink-0" />
                  <span>MedistoryID</span>
                </Link>
              </div>
            </div>
          </div>

          {/* Latest Vitals extracted strictly from uploaded reports */}
          <section aria-label="Latest Vitals" data-testid="patient-latest-vitals" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-primary-navy">Latest Vitals</h2>
                <p className="text-xs text-muted-slate">
                  Automatically updated from your most recent uploaded prescriptions &amp; lab reports
                </p>
              </div>
              <Link
                to="/patient/documents"
                className="text-xs font-semibold text-[#1525A8] hover:underline inline-flex items-center gap-1"
              >
                Upload new report
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {vitalCards.map((item) => {
                const Icon = item.icon
                const hasReading = Boolean(item.reading?.value)
                return (
                  <div
                    key={item.id}
                    data-testid={`vital-card-${item.id}`}
                    className="daylight-card relative overflow-hidden p-5 flex flex-col justify-between gap-3"
                  >
                    <DaylightWaveBackdrop variant="lavender" />
                    <div className="relative z-10 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-slate">
                        {item.label}
                      </span>
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pale-lavender text-secondary-navy">
                        <Icon className="h-4 w-4" />
                      </div>
                    </div>

                    <div className="relative z-10 space-y-1">
                      {hasReading ? (
                        <>
                          <p className="font-display text-2xl font-bold text-primary-navy tracking-tight">
                            {item.reading.value}
                          </p>
                          <p className="text-[11px] font-medium text-muted-slate">
                            {item.reading.formattedDate
                              ? `Last recorded: ${item.reading.formattedDate}`
                              : 'Last recorded: Date unknown'}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="font-display text-base font-bold text-muted-slate/85">
                            Not recorded yet
                          </p>
                          <p className="text-[11px] text-muted-slate">
                            Extracted automatically from reports
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>

          {/* Quick actions — the 3D Body Map lives on My History */}
          <section aria-label="Quick actions" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              to="/patient/history"
              data-cursor="Explore"
              className="daylight-lavender-card relative overflow-hidden p-5 flex items-start gap-3.5 transition-transform duration-200 hover:-translate-y-0.5 motion-reduce:transition-none"
            >
              <DaylightWaveBackdrop variant="lavender" />
              <div className="relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-secondary-navy shadow-card">
                <PersonStanding className="h-5 w-5" />
              </div>
              <div className="relative z-10 min-w-0 space-y-0.5">
                <p className="font-display text-sm font-bold text-primary-navy flex items-center gap-1.5">
                  View 3D Body Map
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                </p>
                <p className="text-xs text-secondary-navy/85">
                  Time-travel your timeline &amp; see which body parts were affected in My History.
                </p>
              </div>
            </Link>
            <Link
              to="/patient/documents"
              data-cursor="Upload"
              className="daylight-card relative overflow-hidden p-5 flex items-start gap-3.5 transition-transform duration-200 hover:-translate-y-0.5 motion-reduce:transition-none"
            >
              <DaylightWaveBackdrop variant="lavender" />
              <div className="relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-pale-lavender text-secondary-navy">
                <Upload className="h-5 w-5" />
              </div>
              <div className="relative z-10 min-w-0 space-y-0.5">
                <p className="font-display text-sm font-bold text-primary-navy">Upload Report</p>
                <p className="text-xs text-muted-slate">Add medical PDFs or capture a prescription.</p>
              </div>
            </Link>
            <Link
              to="/patient/medistory-id"
              data-cursor="View"
              className="daylight-card relative overflow-hidden p-5 flex items-start gap-3.5 transition-transform duration-200 hover:-translate-y-0.5 motion-reduce:transition-none"
            >
              <DaylightWaveBackdrop variant="lavender" />
              <div className="relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-pale-lavender text-secondary-navy">
                <QrCode className="h-5 w-5" />
              </div>
              <div className="relative z-10 min-w-0 space-y-0.5">
                <p className="font-display text-sm font-bold text-primary-navy">MedistoryID QR</p>
                <p className="text-xs text-muted-slate">Show your QR so your doctor can open your records.</p>
              </div>
            </Link>
            <Link
              to="/patient/access"
              data-cursor="Manage"
              className="daylight-card relative overflow-hidden p-5 flex items-start gap-3.5 transition-transform duration-200 hover:-translate-y-0.5 motion-reduce:transition-none"
            >
              <DaylightWaveBackdrop variant="lavender" />
              <div className="relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-pale-lavender text-secondary-navy">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div className="relative z-10 min-w-0 space-y-0.5">
                <p className="font-display text-sm font-bold text-primary-navy">Doctor Access</p>
                <p className="text-xs text-muted-slate">
                  <NumberOdometer value={pendingCount} /> pending request{pendingCount === 1 ? '' : 's'} to review.
                </p>
              </div>
            </Link>
          </section>
        </div>
      )}
    </AppShell>
  )
}
