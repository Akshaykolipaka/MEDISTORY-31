/**
 * Pure helpers for the post-login workspace ECG loader.
 * Lead-II P-Q-R-S-T samples, 72 BPM timing, and handoff visibility rules.
 */

export const WORKSPACE_LOADER_BPM = 72
export const WORKSPACE_LOADER_CYCLE_MS = 60000 / WORKSPACE_LOADER_BPM
export const WORKSPACE_LOADER_MIN_MS = 980
export const WORKSPACE_LOADER_FADE_MS = 280
export const WORKSPACE_LOADER_SWEEP_CYCLES = 1.42

function gaussian(phase, center, width, amplitude) {
  const d = (phase - center) / width
  return amplitude * Math.exp(-(d * d))
}

/**
 * Normalized Lead-II sample in roughly [-0.35, 1] for a cardiac phase in [0, 1).
 */
export function sampleLeadII(phase = 0) {
  const t = ((Number(phase) % 1) + 1) % 1
  return (
    gaussian(t, 0.158, 0.028, 0.17) +
    gaussian(t, 0.272, 0.011, -0.13) +
    gaussian(t, 0.308, 0.0135, 1) +
    gaussian(t, 0.344, 0.014, -0.3) +
    gaussian(t, 0.518, 0.046, 0.29)
  )
}

/**
 * Systolic pulse intensity in [0, 1], peaking on the R wave so the heart
 * icon and status LED can beat in sync with the sweep.
 */
export function heartbeatPulse(phase = 0) {
  const t = ((Number(phase) % 1) + 1) % 1
  const lub = gaussian(t, 0.308, 0.034, 1)
  const dub = gaussian(t, 0.392, 0.03, 0.42)
  return Math.max(0, Math.min(1, lub + dub))
}

export function isProtectedWorkspacePath(pathname = '') {
  const path = String(pathname || '')
  return (
    path === '/admin' ||
    path.startsWith('/admin/') ||
    path === '/doctor' ||
    path.startsWith('/doctor/') ||
    path === '/patient' ||
    path.startsWith('/patient/')
  )
}

/**
 * Whether the full-screen workspace loader should stay mounted.
 * Public landing/sign-in pages stay uncovered unless a post-auth handoff is active.
 */
export function isWorkspaceSessionReady({
  loading = false,
  session = null,
  profile = null,
  pathname = '',
} = {}) {
  return Boolean(session && profile && !loading && isProtectedWorkspacePath(pathname))
}

export function shouldHoldWorkspaceLoader({
  handoffActive = false,
  loading = false,
  session = null,
  profile = null,
  profileError = null,
  pathname = '',
} = {}) {
  if (isWorkspaceSessionReady({ loading, session, profile, pathname })) return false
  if (profileError && session && !profile && !loading) return false
  if (handoffActive) return true
  if (!isProtectedWorkspacePath(pathname)) return false
  if (loading) return true
  if (session && !profile && !profileError) return true
  return false
}

export function remainingHoldMs(shownAt, now = Date.now(), minMs = WORKSPACE_LOADER_MIN_MS) {
  if (!Number.isFinite(shownAt) || shownAt <= 0) return minMs
  if (!Number.isFinite(now)) return minMs
  return Math.max(0, minMs - (now - shownAt))
}

export function workspaceLoaderCaption({
  handoffCaption = '',
  profile = null,
  loading = false,
} = {}) {
  if (handoffCaption) return handoffCaption
  if (profile) return 'Preparing your Medistory workspace...'
  if (loading) return 'Checking clinical vitals...'
  return 'Preparing your Medistory workspace...'
}
