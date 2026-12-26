import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import {
  Copy,
  Download,
  HeartPulse,
  Printer,
  QrCode,
  ShieldCheck,
} from 'lucide-react'
import { AppShell } from '../../components/layout/AppShell'
import { PATIENT_NAV } from '../../lib/nav'
import { apiRequest } from '../../lib/api'
import { capSummaryList } from '../../lib/patientUi'
import { useToast } from '../../context/ToastContext'
import { ErrorState, LoadingSkeleton } from '../../components/ui/States'
import { MedistoryLogo } from '../../components/ui/MedistoryLogo'
import { DaylightWaveBackdrop } from '../../components/ui/DaylightAccents'

export function PassportQRPage() {
  const [card, setCard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const qrContainerRef = useRef(null)
  const toast = useToast()

  const loadMedistoryID = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await apiRequest('/me/medistory-id')
      setCard(res.medistory_id || res.passport)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadMedistoryID()
  }, [])

  const medistoryUrl = card?.medistory_token
    ? `${window.location.origin}/medistory-id/${encodeURIComponent(card.medistory_token)}`
    : ''

  const downloadQrPng = () => {
    const svg = qrContainerRef.current?.querySelector('svg')
    if (!svg) return
    const serializer = new XMLSerializer()
    const svgStr = serializer.serializeToString(svg)
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      const size = 640
      canvas.width = size
      canvas.height = size
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(0, 0, size, size)
      ctx.drawImage(img, 48, 48, size - 96, size - 96)
      URL.revokeObjectURL(url)
      const link = document.createElement('a')
      link.download = `MedistoryID-${card?.patient_code || 'card'}.png`
      link.href = canvas.toDataURL('image/png')
      link.click()
      toast.success('MedistoryID QR saved as PNG.')
    }
    img.src = url
  }

  return (
    <AppShell
      title="MedistoryID"
      subtitle="Your single permanent authenticated digital health ID card"
      navItems={PATIENT_NAV}
    >
      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadMedistoryID} />
      ) : (
        <div className="space-y-6">
          {/* Aadhaar-Style Permanent MedistoryID Card */}
          <section className="relative overflow-hidden rounded-[24px] border border-[#DCD5B9] bg-[#EFEAD5] p-6 sm:p-8 shadow-soft">
            <DaylightWaveBackdrop variant="cream" />
            <div className="relative z-10 grid gap-6 lg:grid-cols-12 items-center">
              <div className="lg:col-span-7 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <MedistoryLogo size="sm" />
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1525A8] px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#F6F2DF]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Verified · Single Permanent ID
                  </span>
                </div>

                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#535775]">
                    Medistory Digital Health Identity
                  </p>
                  <h2 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-[#1525A8]">
                    {card?.full_name || 'Patient'}
                  </h2>
                </div>

                <div className="rounded-[18px] border border-[#DCD5B9] bg-[#FFFDF5] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-slate">
                      MedistoryID Number
                    </p>
                    <p className="font-mono text-xl sm:text-2xl font-bold tracking-widest text-[#1525A8] mt-0.5">
                      {card?.medistory_number || card?.patient_code}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-slate">
                      Patient Code
                    </p>
                    <p className="font-mono text-sm font-bold text-primary-navy mt-0.5">
                      {card?.patient_code}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-2xl bg-white/75 p-3">
                    <p className="text-muted-slate">DOB</p>
                    <p className="font-semibold text-primary-navy mt-0.5">{card?.date_of_birth || 'Not set'}</p>
                  </div>
                  <div className="rounded-2xl bg-white/75 p-3">
                    <p className="text-muted-slate">Sex</p>
                    <p className="font-semibold text-primary-navy mt-0.5">{card?.sex || 'Not set'}</p>
                  </div>
                  <div className="rounded-2xl bg-white/75 p-3">
                    <p className="text-muted-slate">Blood Group</p>
                    <p className="font-semibold text-primary-navy mt-0.5">{card?.blood_group || 'Not set'}</p>
                  </div>
                  <div className="rounded-2xl bg-white/75 p-3">
                    <p className="text-muted-slate">Emergency</p>
                    <p className="font-semibold text-primary-navy mt-0.5 truncate">
                      {card?.emergency_contact?.phone || 'Not set'}
                    </p>
                  </div>
                </div>

                <p className="text-xs text-secondary-navy/90 leading-relaxed">
                  Show this permanent QR code when visiting a doctor so they can open your shared records.
                </p>
              </div>

              {/* Right Column: Single Permanent Authenticated QR */}
              <div className="lg:col-span-5 flex flex-col items-center text-center">
                <div className="rounded-[26px] bg-white p-5 shadow-[0_18px_40px_rgba(79,62,232,0.2)] space-y-3">
                  <div ref={qrContainerRef} className="rounded-2xl bg-white p-2">
                    {medistoryUrl ? (
                      <QRCodeSVG
                        value={medistoryUrl}
                        size={180}
                        level="M"
                        fgColor="#242254"
                        bgColor="#FFFFFF"
                      />
                    ) : null}
                  </div>
                  <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-[#1525A8]">
                    <QrCode className="h-3.5 w-3.5" />
                    <span>Permanent Authenticated QR</span>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2.5 w-full max-w-xs sm:max-w-none sm:flex sm:flex-wrap sm:justify-center no-print">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(medistoryUrl)
                      toast.success('MedistoryID QR link copied.')
                    }}
                    className="btn-ios-primary col-span-2 sm:col-span-1 w-full sm:w-auto px-4 py-2 min-h-[42px] sm:min-h-[38px] text-xs"
                  >
                    <Copy className="h-3.5 w-3.5 shrink-0" />
                    Copy ID Link
                  </button>
                  <button
                    type="button"
                    onClick={downloadQrPng}
                    className="btn-ios-secondary w-full sm:w-auto px-3 sm:px-4 py-2 min-h-[42px] sm:min-h-[38px] text-xs"
                  >
                    <Download className="h-3.5 w-3.5 shrink-0" />
                    Download QR
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="btn-ios-secondary w-full sm:w-auto px-3 sm:px-4 py-2 min-h-[42px] sm:min-h-[38px] text-xs"
                  >
                    <Printer className="h-3.5 w-3.5 shrink-0" />
                    Print Card
                  </button>
                </div>
              </div>
            </div>
          </section>

          <section className="daylight-card p-6 space-y-4" data-testid="medistory-id-summary">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-primary-navy flex items-center gap-2">
                <HeartPulse className="h-4 w-4 text-[#1525A8]" />
                Clinical Card Summary
              </h3>
              <Link to="/patient/history" className="text-xs font-semibold text-[#1525A8] hover:underline">
                View full history
              </Link>
            </div>

            <div className="grid gap-3 sm:grid-cols-3 text-xs">
              <div className="rounded-[18px] bg-alert-red/10 p-4">
                <p className="font-semibold text-alert-red mb-1.5">Allergies</p>
                {(() => {
                  const capped = capSummaryList(card?.allergies || [], 4)
                  return capped.total ? (
                    <ul className="space-y-1">
                      {capped.visible.map((a, i) => (
                        <li key={i} className="text-alert-red font-semibold">
                          {a.name}
                        </li>
                      ))}
                      {capped.hiddenCount > 0 && (
                        <li className="text-muted-slate">+{capped.hiddenCount} more in history</li>
                      )}
                    </ul>
                  ) : (
                    <p className="text-muted-slate">None documented</p>
                  )
                })()}
              </div>

              <div className="rounded-[18px] bg-[#F4F3FC] p-4">
                <p className="font-semibold text-primary-navy mb-1.5">Key conditions</p>
                {(() => {
                  const capped = capSummaryList(card?.documented_conditions || [], 4)
                  return (
                    <ul className="space-y-1 text-ink">
                      {capped.visible.map((c, i) => (
                        <li key={i}>{c.name}</li>
                      ))}
                      {!capped.total && <li className="text-muted-slate">None</li>}
                      {capped.hiddenCount > 0 && (
                        <li className="text-muted-slate">+{capped.hiddenCount} more in history</li>
                      )}
                    </ul>
                  )
                })()}
              </div>

              <div className="rounded-[18px] bg-[#F4F3FC] p-4">
                <p className="font-semibold text-primary-navy mb-1.5">Active medications</p>
                {(() => {
                  const capped = capSummaryList(card?.latest_documented_medications || [], 4)
                  return (
                    <ul className="space-y-1 text-ink">
                      {capped.visible.map((m, i) => (
                        <li key={i}>
                          {m.name} {m.dosage || ''}
                        </li>
                      ))}
                      {!capped.total && <li className="text-muted-slate">None</li>}
                      {capped.hiddenCount > 0 && (
                        <li className="text-muted-slate">+{capped.hiddenCount} more in history</li>
                      )}
                    </ul>
                  )
                })()}
              </div>
            </div>
          </section>
        </div>
      )}
    </AppShell>
  )
}
