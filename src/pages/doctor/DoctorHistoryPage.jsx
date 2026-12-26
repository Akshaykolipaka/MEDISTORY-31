import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Clock, QrCode, Search, Users } from 'lucide-react'
import { AppShell } from '../../components/layout/AppShell'
import { DOCTOR_NAV } from '../../lib/nav'
import { useAuth } from '../../context/AuthContext'
import { apiRequest } from '../../lib/api'
import { getDoctorPatientViews, mergeDoctorHistory } from '../../lib/doctorHistory'
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/ui/States'
import { DaylightWaveBackdrop } from '../../components/ui/DaylightAccents'
import { NumberOdometer } from '../../components/ui/NumberOdometer'
import { QRScannerModal } from '../../components/doctor/QRScannerModal'

function formatViewedTimestamp(iso) {
  if (!iso) return 'Previously assigned'
  const ts = Date.parse(iso)
  if (!Number.isFinite(ts)) return 'Recently viewed'
  return new Date(ts).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function DoctorHistoryPage() {
  const { profile } = useAuth()
  const [backendPatients, setBackendPatients] = useState([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [scannerOpen, setScannerOpen] = useState(false)

  const loadHistory = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await apiRequest('/patients')
      setBackendPatients(res.items || [])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadHistory()
  }, [])

  const localViews = useMemo(
    () => getDoctorPatientViews(profile?.id),
    [profile?.id, backendPatients]
  )

  const mergedPatients = useMemo(
    () => mergeDoctorHistory(backendPatients, localViews),
    [backendPatients, localViews]
  )

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return mergedPatients
    return mergedPatients.filter((p) => {
      const hay = `${p.full_name || ''} ${p.patient_code || ''} ${p.blood_group || ''}`.toLowerCase()
      return hay.includes(q)
    })
  }, [mergedPatients, search])

  return (
    <AppShell
      title="Patient History"
      subtitle="Chronological history of patients you have scanned and viewed"
      navItems={DOCTOR_NAV}
    >
      <div className="space-y-6">
        {/* Top Summary Header: Patients Viewed Count + Search + Scan QR */}
        <section className="daylight-card relative overflow-hidden p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <DaylightWaveBackdrop variant="lavender" />
          <div className="relative z-10 flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-pale-lavender text-secondary-navy">
              <Users className="h-6 w-6" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-slate">
                Patients Viewed
              </p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-primary-navy">
                <NumberOdometer value={mergedPatients.length} />
              </p>
            </div>
          </div>

          <div className="relative z-10 flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-slate" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search viewed patients..."
                aria-label="Search viewed patients"
                className="w-full rounded-xl border border-[#DCD5B9] bg-[#FFFDF5] pl-9 pr-3 py-2 text-xs sm:text-sm text-ink focus:border-[#1525A8] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="btn-ios-primary px-4 py-2 min-h-[38px] text-xs whitespace-nowrap"
            >
              <QrCode className="h-3.5 w-3.5" />
              Scan MedistoryID
            </button>
          </div>
        </section>

        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : error && mergedPatients.length === 0 ? (
          <ErrorState message={error} onRetry={loadHistory} />
        ) : filteredPatients.length === 0 ? (
          <EmptyState
            icon={Clock}
            title={search ? 'No matching patients in your history' : 'No patients viewed yet'}
            description={
              search
                ? 'Try searching by patient name or MedistoryID code.'
                : 'Scan a patient’s MedistoryID QR code from your Dashboard to view their full medical history here.'
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filteredPatients.map((p) => (
              <div
                key={p.id}
                className="daylight-card p-5 flex flex-col justify-between gap-4 hover:border-[#1525A8]/40 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-pale-lavender px-2.5 py-0.5 font-mono text-[11px] font-semibold text-secondary-navy">
                      {p.patient_code || 'MedistoryID'}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-slate">
                      <Clock className="h-3 w-3" />
                      Last viewed: {formatViewedTimestamp(p.last_viewed_at)}
                    </span>
                  </div>

                  <div>
                    <h3 className="font-display text-lg font-bold text-primary-navy">
                      {p.full_name}
                    </h3>
                    <p className="text-xs text-muted-slate mt-0.5">
                      DOB: {p.date_of_birth || 'Unknown'} · Sex: {p.sex || 'N/A'} · Blood: {p.blood_group || 'N/A'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-2 border-t border-warm-border/70">
                  <span className="text-[11px] font-medium text-muted-slate">
                    {p.view_count > 0
                      ? `Opened ${p.view_count} time${p.view_count === 1 ? '' : 's'}`
                      : 'In your care history'}
                  </span>
                  <Link
                    to={`/doctor/patients/${p.id}`}
                    className="btn-ios-primary px-4 py-1.5 min-h-[34px] text-xs"
                  >
                    Open History
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {scannerOpen && <QRScannerModal onClose={() => setScannerOpen(false)} />}
    </AppShell>
  )
}
