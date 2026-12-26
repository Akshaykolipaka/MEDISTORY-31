import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Clock, QrCode, Search, ShieldCheck } from 'lucide-react'
import { AppShell } from '../../components/layout/AppShell'
import { DOCTOR_NAV } from '../../lib/nav'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { apiRequest } from '../../lib/api'
import { DaylightWaveBackdrop } from '../../components/ui/DaylightAccents'
import { QRScannerModal } from '../../components/doctor/QRScannerModal'

function extractMedistoryToken(raw) {
  const trimmed = String(raw || '').trim()
  if (!trimmed) return ''
  const match = trimmed.match(/\/medistory-id\/([^/?#]+)/i)
  if (match && match[1]) return decodeURIComponent(match[1])
  return trimmed
}

export function DoctorDashboard() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [scannerOpen, setScannerOpen] = useState(false)
  const [idInput, setIdInput] = useState('')
  const [lookingUp, setLookingUp] = useState(false)

  const handleManualOpen = async (e) => {
    e.preventDefault()
    const raw = idInput.trim()
    if (!raw) {
      toast.error('Enter a MedistoryID token, QR link, or patient code.')
      return
    }

    const token = extractMedistoryToken(raw)
    setLookingUp(true)
    try {
      // If doctor entered a patient code (e.g. SYN-2026-001) or name, check /patients first
      if (/^SYN-/i.test(token) || token.length < 18) {
        const res = await apiRequest(`/patients?q=${encodeURIComponent(token)}`).catch(() => ({ items: [] }))
        const match = (res.items || []).find(
          (p) => (p.patient_code || '').toLowerCase() === token.toLowerCase()
        ) || (res.items || [])[0]
        if (match?.id) {
          navigate(`/doctor/patients/${match.id}`)
          return
        }
      }
      // Otherwise open as a MedistoryID scan token
      navigate(`/medistory-id/${encodeURIComponent(token)}`)
    } catch (err) {
      toast.error(err.message || 'Could not open that MedistoryID.')
    } finally {
      setLookingUp(false)
    }
  }

  return (
    <AppShell
      title={`Welcome, ${profile?.full_name || 'Doctor'}`}
      subtitle="Scan a patient's MedistoryID QR or enter their ID to open their full clinical history"
      navItems={DOCTOR_NAV}
    >
      <div className="mx-auto max-w-2xl min-w-0 py-4 sm:py-8 space-y-6">
        <section
          aria-label="Scan Patient MedistoryID"
          data-testid="doctor-qr-hub"
          className="daylight-card relative overflow-hidden p-4 sm:p-10 text-center space-y-6 min-w-0"
        >
          <DaylightWaveBackdrop variant="lavender" />

          <div className="relative z-10 flex flex-col items-center gap-3 min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-pale-lavender px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-secondary-navy">
              <ShieldCheck className="h-3.5 w-3.5" />
              MedistoryID Instant Access
            </span>

            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#1525A8] text-[#F6F2DF] shadow-[0_14px_30px_rgba(21,37,168,0.28)]">
              <QrCode className="h-8 w-8" />
            </div>

            <div className="space-y-1.5 max-w-md min-w-0">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-primary-navy">
                Scan Patient&apos;s MedistoryID
              </h2>
              <p className="text-xs sm:text-sm text-muted-slate leading-relaxed">
                Use your camera, upload a QR image, or enter a patient&apos;s MedistoryID to inspect their timeline, affected 3D body parts, prescriptions, and blood reports.
              </p>
            </div>
          </div>

          <div className="relative z-10 flex justify-center">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              data-testid="doctor-scan-qr-btn"
              className="btn-ios-primary w-full sm:w-auto max-w-full px-5 sm:px-7 py-3.5 min-h-[48px] text-sm whitespace-normal shadow-[0_12px_28px_rgba(21,37,168,0.26)]"
            >
              <QrCode className="h-4.5 w-4.5" />
              Scan Patient&apos;s MedistoryID QR
            </button>
          </div>

          <div className="relative z-10 flex items-center gap-3 pt-1 min-w-0">
            <div className="h-px flex-1 bg-warm-border" />
            <span className="min-w-0 text-center text-[11px] font-semibold uppercase tracking-wider text-muted-slate break-anywhere">
              or enter MedistoryID / token directly
            </span>
            <div className="h-px flex-1 bg-warm-border" />
          </div>

          <form onSubmit={handleManualOpen} className="relative z-10 flex flex-col sm:flex-row gap-2.5 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-slate" />
              <input
                type="text"
                value={idInput}
                onChange={(e) => setIdInput(e.target.value)}
                placeholder="Enter MedistoryID token, QR URL, or code (e.g. SYN-...)"
                aria-label="MedistoryID or patient code"
                className="w-full rounded-xl border border-[#DCD5B9] bg-[#FFFDF5] pl-10 pr-4 py-3 text-sm text-ink placeholder:text-muted-slate/70 focus:border-[#1525A8] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={lookingUp}
              className="btn-ios-secondary px-5 py-3 min-h-[46px] text-sm whitespace-nowrap"
            >
              {lookingUp ? 'Opening...' : 'Open Patient Record'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="relative z-10 pt-2">
            <Link
              to="/doctor/history"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1525A8] hover:underline"
            >
              <Clock className="h-3.5 w-3.5" />
              View Recently Viewed Patients
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>
      </div>

      {scannerOpen && <QRScannerModal onClose={() => setScannerOpen(false)} />}
    </AppShell>
  )
}
