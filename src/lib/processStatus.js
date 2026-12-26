export function isIdentityWarning(message) {
  const m = String(message || '').toLowerCase()
  return m.includes('identity') || m.includes('confirm_identity')
}

export function shouldConfirmIdentity(message) {
  return isIdentityWarning(message)
}

export function alreadyProcessed(document) {
  return document?.processing_status === 'done'
}
