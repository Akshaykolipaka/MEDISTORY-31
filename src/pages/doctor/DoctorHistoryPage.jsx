import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Clock,
  FileUp,
  MessageSquare,
  QrCode,
  Search,
  Users,
} from 'lucide-react'
import { AppShell } from '../../components/layout/AppShell'
import { DOCTOR_NAV } from '../../lib/nav'
import { useAuth } from '../../context/AuthContext'
import { apiRequest } from '../../lib/api'
import { getDoctorPatientViews, mergeDoctorHistory } from '../../lib/doctorHistory'
import { consentStatusLabel } from '../../lib/uploadReview'
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/ui/States'
import { DaylightWaveBackdrop } from '../../components/ui/DaylightAccents'
import { NumberOdometer } from '../../components/ui/NumberOdometer'
import { QRScannerModal } from '../../components/doctor/QRScannerModal'
import { doctorVerificationNotice } from '../../lib/doctorVerification'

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

function reportCountLabel(patient) {
  const count = Number(patient?.document_count)
  if (!Number.isFinite(count)) return null
  return `${count} report${count === 1 ? '' : 's'}`
}

export function DoctorHistoryPage() {
  const { profile } = useAuth()
  const verificationNotice = doctorVerificationNotice(profile)
  const [backendPatients, setBackendPatients] = useState([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [scannerOpen, setScannerOpen] = useState(false)

  const loadHistory = async () => {
    if (verificationNotice) {
      setBackendPatients([])
      setLoading(false)
      setError('')
      return
    }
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
  }, [profile?.verification_status, profile?.role])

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

  if (verificationNotice) {
    return (
      <AppShell
        title="Patient & Review History"
        subtitle="Patients you can access, scanned, or previously viewed"
        navItems={DOCTOR_NAV}
      >
        <EmptyState
          icon={Users}
          title={verificationNotice.title}
          description={verificationNotice.message}
        />
      </AppShell>
    )
  }

  return (
    <AppShell
      title="Patient & Review History"
      subtitle="Search recently viewed patients and jump back into their chart, timeline, or AI chat"
      navItems={DOCTOR_NAV}
    >
      <div className="space-y-6 min-w-0">
        <section className="daylight-card relative overflow-hidden p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 min-w-0">
          <DaylightWaveBackdrop variant="lavender" />
          <div className="relative z-10 flex items-center gap-4 min-w-0">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-pale-lavender text-secondary-navy">
              <Users className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-slate">
                Patients in history
              </p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-primary-navy">
                <NumberOdometer value={mergedPatients.length} />
              </p>
            </div>
          </div>

          <div className="relative z-10 flex flex-wrap items-center gap-2.5 w-full sm:w-auto min-w-0">
            <div className="relative flex-1 min-w-0 sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-slate" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or MedistoryID..."
                aria-label="Search patient history"
                className="w-full min-w-0 rounded-xl border border-[#DCD5B9] bg-[#FFFDF5] pl-9 pr-3 py-2 text-base sm:text-sm text-ink focus:border-[#1525A8] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="btn-ios-primary w-full sm:w-auto px-4 py-2 min-h-[42px] text-xs"
            >
              <QrCode className="h-3.5 w-3.5 shrink-0" />
              Scan patient QR
            </button>
            <Link
              to="/doctor/upload"
              className="btn-ios-secondary w-full sm:w-auto px-4 py-2 min-h-[42px] text-xs"
            >
              <FileUp className="h-3.5 w-3.5 shrink-0" />
              Upload &amp; Review
            </Link>
          </div>
        </section>

        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : error && mergedPatients.length === 0 ? (
          <ErrorState message={error} onRetry={loadHistory} />
        ) : filteredPatients.length === 0 ? (
          <div className="daylight-card flex flex-col items-center justify-center text-center px-6 py-12 min-w-0">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-soft-lavender/90 text-primary-navy mb-4">
              <Clock className="h-6 w-6" />
            </div>
            <h3 className="font-display text-base font-semibold text-primary-navy">
              {search ? 'No matching patients in your history' : 'No patient history yet'}
            </h3>
            <p className="mt-1.5 max-w-md text-sm text-muted-slate">
              {search
                ? 'Try searching by patient name or MedistoryID code.'
                : 'Scan a patient MedistoryID QR, or open Upload & Review to add a walk-in case and reports.'}
            </p>
            {!search && (
              <div className="mt-5 grid w-full max-w-sm grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="btn-ios-primary w-full text-xs"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  Scan patient QR
                </button>
                <Link to="/doctor/upload" className="btn-ios-secondary w-full text-xs">
                  <FileUp className="h-3.5 w-3.5" />
                  Upload a report
                </Link>
              </div>
            )}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 min-w-0">
            {filteredPatients.map((p) => {
              const reports = reportCountLabel(p)
              const consent = consentStatusLabel(p.access)
              return (
                <article
                  key={p.id}
                  className="daylight-card p-5 flex flex-col justify-between gap-4 hover:border-[#1525A8]/40 transition-colors min-w-0"
                >
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                      <span className="rounded-full bg-pale-lavender px-2.5 py-0.5 font-mono text-[11px] font-semibold text-secondary-navy filename-text">
                        {p.patient_code || 'MedistoryID'}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted-slate min-w-0">
                        <Clock className="h-3 w-3 shrink-0" />
                        <span className="break-anywhere">Last activity: {formatViewedTimestamp(p.last_viewed_at)}</span>
                      </span>
                    </div>

                    <div className="min-w-0">
                      <h3 className="font-display text-lg font-bold text-primary-navy break-anywhere">
                        {p.full_name}
                      </h3>
                      <p className="text-xs text-muted-slate mt-0.5 break-anywhere">
                        DOB: {p.date_of_birth || 'Unknown'} · Sex: {p.sex || 'N/A'} · Blood: {p.blood_group || 'N/A'}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <span className="rounded-full bg-[#EFEAD5] px-2.5 py-0.5 text-[11px] font-semibold text-secondary-navy">
                        {consent}
                      </span>
                      {reports && (
                        <span className="rounded-full bg-pale-lavender px-2.5 py-0.5 text-[11px] font-semibold text-primary-navy">
                          {reports}
                        </span>
                      )}
                      <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-medium text-muted-slate">
                        {p.view_count > 0
                          ? `Opened ${p.view_count} time${p.view_count === 1 ? '' : 's'}`
                          : p.source === 'qr'
                            ? 'Scanned via QR'
                            : 'In your care history'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-warm-border/70">
                    <Link
                      to={`/doctor/patients/${p.id}`}
                      className="btn-ios-primary w-full px-3 py-2 min-h-[40px] text-xs"
                    >
                      Open Full Chart
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                    </Link>
                    <Link
                      to={`/doctor/patients/${p.id}?tab=timeline`}
                      className="btn-ios-soft w-full px-3 py-2 min-h-[40px] text-xs"
                    >
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      Timeline
                    </Link>
                    <Link
                      to={`/doctor/patients/${p.id}?tab=chat`}
                      className="btn-ios-soft w-full px-3 py-2 min-h-[40px] text-xs"
                    >
                      <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                      AI Chat
                    </Link>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>

      {scannerOpen && <QRScannerModal onClose={() => setScannerOpen(false)} />}
    </AppShell>
  )
}
