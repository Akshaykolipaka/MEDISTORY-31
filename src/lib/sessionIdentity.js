/**
 * Session identity helpers used when switching accounts without a full page reload.
 */

export function authUserId(session) {
  return session?.user?.uid || session?.user?.id || session?.user?.sub || null
}

export function sessionIdentityChanged(previousSession, nextSession) {
  return authUserId(previousSession) !== authUserId(nextSession)
}

export function shouldClearStaleProfile(previousUserId, nextUserId) {
  if (!previousUserId) return false
  return previousUserId !== nextUserId
}

export function shouldReloadProfileOnAuthEvent({
  previousUserId = null,
  nextUserId = null,
  isInitialAuthEvent = false,
  hasPendingOauth = false,
} = {}) {
  if (!nextUserId) return false
  if (isInitialAuthEvent && hasPendingOauth) return false
  if (!previousUserId) return true
  if (previousUserId !== nextUserId) return true
  return Boolean(isInitialAuthEvent)
}

export function shouldResetPatientScope(previousProfileId, nextProfileId) {
  if (!previousProfileId) return false
  return previousProfileId !== nextProfileId
}
