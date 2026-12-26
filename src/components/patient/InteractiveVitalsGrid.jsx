import { Link } from 'react-router-dom'
import { ArrowRight, ArrowUpRight, CalendarDays } from 'lucide-react'
import { NumberOdometer } from '../ui/NumberOdometer'
import { missingVitalCards, recordedVitalCards } from '../../lib/patientUi'

/* ------------------------------------------------------------------ */
/* Custom crafted SVG logos (stroke uses currentColor → royal blue)     */
/* ------------------------------------------------------------------ */

function ThermometerLogo() {
  return (
    <svg viewBox="0 0 48 48" className="ivg-logo" aria-hidden="true" focusable="false">
      <rect x="19" y="5" width="10" height="27" rx="5" className="ivg-stroke" />
      <circle cx="24" cy="36" r="7" className="ivg-stroke" />
      <line x1="31.5" y1="11" x2="34.5" y2="11" className="ivg-stroke ivg-tick" />
      <line x1="31.5" y1="16" x2="33.5" y2="16" className="ivg-stroke ivg-tick" />
      <line x1="31.5" y1="21" x2="34.5" y2="21" className="ivg-stroke ivg-tick" />
      <line x1="31.5" y1="26" x2="33.5" y2="26" className="ivg-stroke ivg-tick" />
      <rect x="22" y="14" width="4" height="20" rx="2" className="ivg-mercury" />
      <circle cx="24" cy="36" r="4" className="ivg-fill" />
      <circle cx="22.6" cy="34.6" r="1.1" className="ivg-highlight" />
    </svg>
  )
}

function ScaleLogo() {
  return (
    <svg viewBox="0 0 48 48" className="ivg-logo" aria-hidden="true" focusable="false">
      <rect x="6" y="7" width="36" height="34" rx="8" className="ivg-stroke" />
      <path d="M13 27 A11 11 0 0 1 35 27" className="ivg-stroke" />
      <line x1="13" y1="27" x2="15.5" y2="27" className="ivg-stroke ivg-tick" />
      <line x1="16.2" y1="19.2" x2="17.8" y2="20.8" className="ivg-stroke ivg-tick" />
      <line x1="24" y1="16" x2="24" y2="18.4" className="ivg-stroke ivg-tick" />
      <line x1="31.8" y1="19.2" x2="30.2" y2="20.8" className="ivg-stroke ivg-tick" />
      <line x1="35" y1="27" x2="32.5" y2="27" className="ivg-stroke ivg-tick" />
      <g className="ivg-needle">
        <line x1="24" y1="28" x2="24" y2="18.5" className="ivg-stroke ivg-needle-line" />
      </g>
      <circle cx="24" cy="28" r="2.2" className="ivg-fill" />
      <line x1="17" y1="35" x2="31" y2="35" className="ivg-stroke ivg-tick" />
    </svg>
  )
}

function HeartPulseLogo() {
  return (
    <svg viewBox="0 0 48 48" className="ivg-logo" aria-hidden="true" focusable="false">
      <circle cx="24" cy="24" r="19" className="ivg-heart-halo" />
      <g className="ivg-heart">
        <path
          d="M24 39 C14 32.5 8 27.5 8 20.5 C8 15.8 11.6 12.5 15.8 12.5 C19 12.5 22 14.3 24 17.2 C26 14.3 29 12.5 32.2 12.5 C36.4 12.5 40 15.8 40 20.5 C40 27.5 34 32.5 24 39 Z"
          className="ivg-stroke"
        />
        <path d="M11.5 25 H17 L19.5 20.5 L23 29.5 L26 22.5 L28 25 H36.5" className="ivg-stroke ivg-heart-pulse" />
      </g>
    </svg>
  )
}

function DropletLogo() {
  return (
    <svg viewBox="0 0 48 48" className="ivg-logo" aria-hidden="true" focusable="false">
      <circle cx="24" cy="27" r="9" className="ivg-ripple ivg-ripple-1" />
      <circle cx="24" cy="27" r="9" className="ivg-ripple ivg-ripple-2" />
      <path
        d="M24 6 C24 6 12.5 20 12.5 28.5 A11.5 11.5 0 0 0 35.5 28.5 C35.5 20 24 6 24 6 Z"
        className="ivg-stroke ivg-droplet-body"
      />
      <path d="M17.5 29 A6.5 6.5 0 0 0 24 35.5" className="ivg-stroke ivg-tick" />
      <circle cx="27.5" cy="27" r="1.6" className="ivg-fill ivg-droplet-core" />
    </svg>
  )
}

/* ------------------------------------------------------------------ */
/* Bottom micro-visual strips                                          */
/* ------------------------------------------------------------------ */

function ThermalGauge({ level }) {
  const pct = level == null ? 0 : Math.round(level * 100)
  return (
    <div className="ivg-strip ivg-thermal" aria-hidden="true">
      <div className="ivg-thermal-track">
        <div
          className={`ivg-thermal-fill ${level == null ? 'is-idle' : ''}`}
          style={{ '--ivg-level': `${level == null ? 38 : pct}%` }}
        />
        {[25, 50, 75].map((t) => (
          <span key={t} className="ivg-thermal-tick" style={{ left: `${t}%` }} />
        ))}
      </div>
      {level != null && <span className="ivg-thermal-marker" style={{ left: `${pct}%` }} />}
    </div>
  )
}

function RulerStrip() {
  return (
    <div className="ivg-strip ivg-ruler" aria-hidden="true">
      <div className="ivg-ruler-ticks" />
      <span className="ivg-ruler-pointer" />
    </div>
  )
}

const ECG_PATH =
  'M0 20 H22 L27 20 L31 14 L35 26 L39 20 H58 L63 20 L66 6 L70 34 L74 20 H80 L84 15 L88 20 H112 L117 20 L121 14 L125 26 L129 20 H148 L153 20 L156 6 L160 34 L164 20 H170 L174 15 L178 20 H200'

function EcgStrip() {
  return (
    <div className="ivg-strip ivg-ecg" aria-hidden="true">
      <svg viewBox="0 0 200 40" preserveAspectRatio="none" className="ivg-ecg-svg">
        <path d={ECG_PATH} className="ivg-ecg-base" />
        <path d={ECG_PATH} className="ivg-ecg-trace" pathLength="100" />
      </svg>
    </div>
  )
}

function GlucoseWave({ level }) {
  const y = level == null ? 22 : 32 - level * 20
  const wave = (offset) =>
    `M${-200 + offset} ${y} C ${-175 + offset} ${y - 6}, ${-150 + offset} ${y + 6}, ${-125 + offset} ${y} S ${-75 + offset} ${y - 6}, ${-50 + offset} ${y} S 0 ${y + 6}, ${25 + offset} ${y} S ${75 + offset} ${y - 6}, ${100 + offset} ${y} S ${150 + offset} ${y + 6}, ${175 + offset} ${y} S ${225 + offset} ${y - 6}, ${250 + offset} ${y}`
  return (
    <div className="ivg-strip ivg-glucose" aria-hidden="true">
      <svg viewBox="0 0 200 40" preserveAspectRatio="none" className="ivg-glucose-svg">
        <g className="ivg-wave ivg-wave-back">
          <path d={`${wave(0)} V40 H-200 Z`} className="ivg-wave-fill-soft" />
        </g>
        <g className="ivg-wave ivg-wave-front">
          <path d={`${wave(0)} V40 H-200 Z`} className="ivg-wave-fill" />
          <path d={wave(0)} className="ivg-wave-line" />
        </g>
      </svg>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Helpers — display only, never invent values                         */
/* ------------------------------------------------------------------ */

function splitReading(raw) {
  const str = String(raw ?? '').trim()
  const m = str.match(/^([\d./]+)\s*(.*)$/)
  if (!m) return { amount: str, unit: '' }
  return { amount: m[1], unit: m[2].trim() }
}

function numericPart(raw) {
  const m = String(raw ?? '').match(/-?\d+(?:\.\d+)?/)
  return m ? Number(m[0]) : null
}

function clamp01(n) {
  return Math.max(0.04, Math.min(1, n))
}

function temperatureLevel(reading) {
  const n = numericPart(reading?.value)
  if (n == null) return null
  const isF = /f/i.test(String(reading.value)) || n > 45
  return isF ? clamp01((n - 95) / (106 - 95)) : clamp01((n - 35) / (41 - 35))
}

function glucoseLevel(reading) {
  const n = numericPart(reading?.value)
  if (n == null) return null
  if (/%/.test(String(reading.value)) || reading?.subtype === 'HbA1c') return clamp01((n - 4) / (14 - 4))
  return clamp01((n - 60) / (300 - 60))
}

const CARDS = [
  { id: 'temperature', key: 'temperature', label: 'Temperature', Logo: ThermometerLogo },
  { id: 'weight', key: 'weight', label: 'Weight', Logo: ScaleLogo },
  { id: 'bloodPressure', key: 'bloodPressure', label: 'Blood Pressure', Logo: HeartPulseLogo },
  { id: 'bloodSugar', key: 'bloodSugar', label: 'Blood Sugar', Logo: DropletLogo },
]

function Strip({ id, reading }) {
  if (id === 'temperature') return <ThermalGauge level={reading ? temperatureLevel(reading) : null} />
  if (id === 'weight') return <RulerStrip />
  if (id === 'bloodPressure') return <EcgStrip />
  return <GlucoseWave level={reading ? glucoseLevel(reading) : null} />
}

/**
 * Interactive Latest Vitals grid.
 * Values come strictly from extractLatestVitals(facts) — never invented.
 */
export function InteractiveVitalsGrid({ vitals = {} }) {
  const recorded = recordedVitalCards(CARDS, vitals)
  const missing = missingVitalCards(CARDS, vitals)
  const visibleCards = recorded.length > 0 ? recorded : []

  return (
    <div className="space-y-3" data-testid="interactive-vitals-grid">
      {visibleCards.length === 0 ? (
        <div className="rounded-[18px] border border-dashed border-[#DCD5B9] bg-[#FAF6E6]/70 px-4 py-5 text-sm text-muted-slate">
          No vitals recorded yet. Upload a report to start tracking temperature, weight, blood pressure, and blood sugar.
        </div>
      ) : (
        <div className={`ivg-grid grid gap-4 ${visibleCards.length === 1 ? 'sm:grid-cols-1' : 'sm:grid-cols-2'} ${visibleCards.length >= 3 ? 'lg:grid-cols-3' : ''} ${visibleCards.length >= 4 ? 'lg:grid-cols-4' : ''}`}>
          {visibleCards.map((card, index) => {
            const reading = vitals?.[card.key] || null
            const label = card.id === 'bloodSugar' && reading?.subtype ? reading.subtype : card.label
            const { amount, unit } = splitReading(reading.value)
            const Logo = card.Logo

            return (
              <Link
                key={card.id}
                to="/patient/history"
                data-testid={`vital-card-${card.id}`}
                data-recorded="true"
                aria-label={`${label}: ${reading.value}${reading.formattedDate ? `, last recorded ${reading.formattedDate}` : ''}. View history`}
                className={`ivg-card daylight-card ivg-${card.id} group relative flex min-h-[232px] flex-col overflow-hidden p-5`}
                style={{ '--ivg-delay': `${index * 90}ms` }}
              >
                <span className="ivg-sheen" aria-hidden="true" />

                <div className="relative z-10 flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1.5">
                    <span className="block truncate text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-slate">
                      {label}
                    </span>
                    <span className="ivg-status is-recorded">
                      <span className="ivg-status-dot" aria-hidden="true" />
                      Recorded
                    </span>
                  </div>
                  <div className="ivg-logo-badge">
                    <Logo />
                  </div>
                </div>

                <div className="relative z-10 mt-4 flex-1">
                  <p className="flex items-baseline gap-1.5 font-display text-primary-navy">
                    <span className="text-[30px] font-extrabold leading-none tracking-tight tabular-nums">
                      <NumberOdometer value={amount} />
                    </span>
                    {unit && <span className="text-sm font-semibold text-muted-slate">{unit}</span>}
                  </p>
                  <span className="ivg-date-pill mt-2.5">
                    <CalendarDays className="h-3 w-3 shrink-0" aria-hidden="true" />
                    {reading.formattedDate ? `Last recorded: ${reading.formattedDate}` : 'Last recorded: Date unknown'}
                  </span>
                </div>

                <div className="relative z-10 mt-3">
                  <Strip id={card.id} reading={reading} />
                </div>

                <div className="relative z-10 mt-2.5 flex items-center justify-between text-[11px] font-semibold">
                  <span className="ivg-cta inline-flex items-center gap-1 text-[#1525A8]">
                    View in history
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
              </Link>
            )
          })}
        </div>
      )}

      {missing.length > 0 && (
        <p className="text-xs text-muted-slate" data-testid="track-more-vitals">
          {recorded.length > 0 ? 'Track more vitals' : 'Start tracking vitals'}
          {': '}
          {missing.map((card) => card.label).join(', ')}
          {' · '}
          <Link to="/patient/documents?upload=1" className="font-semibold text-[#1525A8] hover:underline inline-flex items-center gap-1">
            Upload report
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </p>
      )}
    </div>
  )
}
