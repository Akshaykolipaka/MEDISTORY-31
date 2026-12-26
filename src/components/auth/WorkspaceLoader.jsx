import { useEffect, useId, useRef } from 'react'
import {
  WORKSPACE_LOADER_BPM,
  WORKSPACE_LOADER_CYCLE_MS,
  WORKSPACE_LOADER_SWEEP_CYCLES,
  heartbeatPulse,
  sampleLeadII,
} from '../../lib/ecgWaveform'

const SCREEN_W = 328
const SCREEN_H = 138
const PAD_X = 12
const MID_Y = 72
const AMP = 44
const COLS = 300
const ERASE_AHEAD = 10
const TRAIL_COLS = 42

function prefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function columnX(index) {
  return PAD_X + (index / (COLS - 1)) * (SCREEN_W - PAD_X * 2)
}

function sampleY(value) {
  return MID_Y - value * AMP
}

function buildTracePath(samples, written, fromIndex, toIndex) {
  let d = ''
  let drawing = false
  const start = Math.max(0, fromIndex)
  const end = Math.min(COLS - 1, toIndex)
  for (let i = start; i <= end; i += 1) {
    if (!written[i]) {
      drawing = false
      continue
    }
    const x = columnX(i).toFixed(2)
    const y = sampleY(samples[i]).toFixed(2)
    d += drawing ? ` L${x} ${y}` : `M${x} ${y}`
    drawing = true
  }
  return d
}

function HeartGlyph({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M12 20.4s-6.7-4.15-9.05-8.02C1.2 9.58 2.18 6.2 5.2 5.18c1.78-.6 3.62.02 4.7 1.42C11 5.2 12.84 4.58 14.62 5.18c3.02 1.02 4 4.4 2.25 7.2C18.7 16.25 12 20.4 12 20.4Z"
        fill="currentColor"
      />
    </svg>
  )
}

export function WorkspaceLoader({
  caption = 'Preparing your Medistory workspace...',
  exiting = false,
}) {
  const reactId = useId()
  const glowId = `workspace-ecg-glow-${reactId}`
  const gridId = `workspace-ecg-grid-${reactId}`
  const clipId = `workspace-ecg-clip-${reactId}`

  const dimPathRef = useRef(null)
  const trailPathRef = useRef(null)
  const dotRef = useRef(null)
  const haloRef = useRef(null)
  const heartRef = useRef(null)
  const statusDotRef = useRef(null)
  const reduced = prefersReducedMotion()

  useEffect(() => {
    const dimPath = dimPathRef.current
    const trailPath = trailPathRef.current
    const dot = dotRef.current
    const halo = haloRef.current
    if (!dimPath || !trailPath || !dot || !halo) return undefined

    const samples = new Float32Array(COLS)
    const written = new Uint8Array(COLS)

    const paintStatic = () => {
      for (let i = 0; i < COLS; i += 1) {
        const phase = (i / (COLS - 1)) * WORKSPACE_LOADER_SWEEP_CYCLES
        samples[i] = sampleLeadII(phase)
        written[i] = 1
      }
      const path = buildTracePath(samples, written, 0, COLS - 1)
      dimPath.setAttribute('d', path)
      trailPath.setAttribute('d', path)
      const lastX = columnX(COLS - 1)
      const lastY = sampleY(samples[COLS - 1])
      dot.setAttribute('cx', lastX.toFixed(2))
      dot.setAttribute('cy', lastY.toFixed(2))
      halo.setAttribute('cx', lastX.toFixed(2))
      halo.setAttribute('cy', lastY.toFixed(2))
    }

    if (reduced) {
      paintStatic()
      return undefined
    }

    let rafId = 0
    let prevHead = -1
    const startedAt = performance.now()
    const sweepMs = WORKSPACE_LOADER_CYCLE_MS * WORKSPACE_LOADER_SWEEP_CYCLES

    const writeColumn = (index, head, elapsed) => {
      let deltaCols = head - index
      if (deltaCols < 0) deltaCols += COLS
      const colElapsed = Math.max(0, elapsed - (deltaCols / (COLS - 1)) * sweepMs)
      const phase = (colElapsed % WORKSPACE_LOADER_CYCLE_MS) / WORKSPACE_LOADER_CYCLE_MS
      samples[index] = sampleLeadII(phase)
      written[index] = 1
    }

    const writeSweep = (from, to, head, elapsed) => {
      for (let i = from; i <= to; i += 1) writeColumn(i, head, elapsed)
    }

    const tick = (now) => {
      const elapsed = Math.max(0, now - startedAt)
      const phase = (elapsed % WORKSPACE_LOADER_CYCLE_MS) / WORKSPACE_LOADER_CYCLE_MS
      const sweepT = (elapsed % sweepMs) / sweepMs
      const head = Math.min(COLS - 1, Math.max(0, Math.floor(sweepT * (COLS - 1))))
      const pulse = heartbeatPulse(phase)

      if (prevHead < 0) {
        writeColumn(head, head, elapsed)
      } else if (head >= prevHead) {
        writeSweep(prevHead, head, head, elapsed)
      } else {
        writeSweep(prevHead, COLS - 1, head, elapsed)
        writeSweep(0, head, head, elapsed)
      }
      prevHead = head

      for (let step = 1; step <= ERASE_AHEAD; step += 1) {
        written[(head + step) % COLS] = 0
      }

      dimPath.setAttribute('d', buildTracePath(samples, written, 0, COLS - 1))

      const trailStart = Math.max(0, head - TRAIL_COLS)
      trailPath.setAttribute('d', buildTracePath(samples, written, trailStart, head))

      const x = columnX(head)
      const y = sampleY(samples[head])
      dot.setAttribute('cx', x.toFixed(2))
      dot.setAttribute('cy', y.toFixed(2))
      halo.setAttribute('cx', x.toFixed(2))
      halo.setAttribute('cy', y.toFixed(2))
      halo.setAttribute('r', (5.4 + pulse * 2.4).toFixed(2))
      halo.setAttribute('opacity', (0.22 + pulse * 0.38).toFixed(3))

      if (heartRef.current) {
        heartRef.current.style.transform = `scale(${(1 + pulse * 0.16).toFixed(3)})`
      }
      if (statusDotRef.current) {
        statusDotRef.current.style.transform = `scale(${(1 + pulse * 0.28).toFixed(3)})`
        statusDotRef.current.style.opacity = (0.72 + pulse * 0.28).toFixed(3)
      }

      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(rafId)
  }, [reduced])

  return (
    <div
      className={`workspace-loader-screen${exiting ? ' is-exiting' : ''}`}
      role="status"
      aria-live="polite"
      aria-busy={!exiting}
      aria-label={caption}
      data-testid="workspace-loader"
    >
      <div className="workspace-loader-stage">
        <div className="workspace-loader-device">
          <div className="workspace-loader-bezel">
            <svg
              className="workspace-loader-screen-svg"
              viewBox={`0 0 ${SCREEN_W} ${SCREEN_H}`}
              role="img"
              aria-hidden="true"
            >
              <defs>
                <pattern id={gridId} width="16" height="16" patternUnits="userSpaceOnUse">
                  <path
                    d="M16 0 H0 V16"
                    fill="none"
                    stroke="rgba(156, 196, 255, 0.13)"
                    strokeWidth="0.7"
                  />
                  <path
                    d="M8 0 V16 M0 8 H16"
                    fill="none"
                    stroke="rgba(156, 196, 255, 0.06)"
                    strokeWidth="0.5"
                  />
                </pattern>
                <filter id={glowId} x="-20%" y="-40%" width="140%" height="180%">
                  <feGaussianBlur stdDeviation="1.8" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
                <clipPath id={clipId}>
                  <rect x="0" y="0" width={SCREEN_W} height={SCREEN_H} rx="16" />
                </clipPath>
              </defs>
              <g clipPath={`url(#${clipId})`}>
                <rect width={SCREEN_W} height={SCREEN_H} fill="#0C143F" />
                <rect width={SCREEN_W} height={SCREEN_H} fill={`url(#${gridId})`} />
                <path
                  ref={dimPathRef}
                  d=""
                  fill="none"
                  stroke="#8BB4FF"
                  strokeWidth="1.85"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity="0.55"
                />
                <path
                  ref={trailPathRef}
                  d=""
                  fill="none"
                  stroke="#EAF2FF"
                  strokeWidth="2.35"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  filter={`url(#${glowId})`}
                />
                <circle ref={haloRef} cx="24" cy={MID_Y} r="6" fill="#9CC4FF" opacity="0.28" />
                <circle ref={dotRef} cx="24" cy={MID_Y} r="3.15" fill="#F4F8FF" />
              </g>
            </svg>
          </div>

          <div className="workspace-loader-controls">
            <div className="workspace-loader-vitals">
              <span ref={heartRef} className="workspace-loader-heart">
                <HeartGlyph className="h-[18px] w-[18px]" />
              </span>
              <span className="workspace-loader-bpm">
                {WORKSPACE_LOADER_BPM}
                <span>BPM</span>
              </span>
            </div>
            <div className="workspace-loader-status" aria-hidden="true">
              <span className="workspace-loader-meter">
                <span className="workspace-loader-meter-fill" />
              </span>
              <span ref={statusDotRef} className="workspace-loader-led" />
              <span className="workspace-loader-knob" />
            </div>
          </div>
        </div>

        <p className="workspace-loader-caption">{caption}</p>
      </div>
    </div>
  )
}
