/**
 * Render free-tier instances sleep after inactivity. Re-ping /health often
 * enough to start a wake-up before sign-in, without flooding the API.
 */

export const BACKEND_WARM_TTL_MS = 8 * 60 * 1000
export const OAUTH_INTENT_KEY = 'medistory_firebase_oauth_intent'

export function hasPendingOauthIntent() {
  if (typeof sessionStorage === 'undefined') return false
  try {
    return Boolean(sessionStorage.getItem(OAUTH_INTENT_KEY))
  } catch {
    return false
  }
}

export function shouldStartBackendWarmup({
  lastWarmAt = 0,
  now = Date.now(),
  force = false,
  inFlight = false,
  ttlMs = BACKEND_WARM_TTL_MS,
} = {}) {
  if (inFlight) return false
  if (force) return true
  if (!lastWarmAt) return true
  if (!Number.isFinite(now) || !Number.isFinite(lastWarmAt)) return true
  return now - lastWarmAt >= ttlMs
}

export function profileFromOnboard(payload) {
  if (!payload || typeof payload !== 'object' || !payload.role) return null
  return {
    id: payload.id,
    email: payload.email || '',
    role: payload.role,
    full_name: payload.full_name || '',
    specialty: payload.specialty ?? null,
    is_active: payload.is_active !== false,
    verification_status: payload.verification_status || 'verified',
  }
}
