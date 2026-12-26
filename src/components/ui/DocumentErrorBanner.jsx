import { AlertCircle, AlertTriangle } from 'lucide-react'

/** True when a processing message is a patient-identity mismatch warning (not a hard failure). */
export function isIdentityWarning(message) {
  const m = String(message || '').toLowerCase()
  return m.includes('identity') || m.includes('confirm_identity')
}

/**
 * Clean, full-width, wrapping banner for document processing errors / identity warnings.
 * Amber for identity warnings, soft rose for other errors. Optional action (e.g. Retry) sits inside.
 */
export function DocumentErrorBanner({ message, action = null, className = '' }) {
  if (!message) return null
  const warning = isIdentityWarning(message)
  const Icon = warning ? AlertTriangle : AlertCircle
  const tone = warning
    ? 'doc-banner-warning border-amber-300/80 bg-amber-50/90 text-amber-950'
    : 'doc-banner-error border-red-200 bg-red-50/90 text-red-900'
  return (
    <div
      role={warning ? 'status' : 'alert'}
      data-testid={warning ? 'document-identity-warning' : 'document-error-banner'}
      className={`doc-error-banner ${tone} w-full min-w-0 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed break-words whitespace-normal flex flex-wrap items-start gap-2.5 ${className}`}
    >
      <Icon className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
      <p className="min-w-0 flex-1 basis-[12rem] break-words whitespace-normal [overflow-wrap:anywhere]">{message}</p>
      {action ? <div className="shrink-0 ml-auto">{action}</div> : null}
    </div>
  )
}

export default DocumentErrorBanner
