/**
 * Format a medication strength for display without repeating the unit.
 * Existing rows may store the unit in both `dosage`/`value` ("500 mg") and `unit` ("mg").
 */
const UNIT_TOKEN =
  'mg|mcg|µg|ug|g|ml|iu|units?|mmhg|meq|tablet?s?|tabs?|caps?(?:ule)?s?'

const REPEATED_UNIT_RE = new RegExp(`\\b(${UNIT_TOKEN})(?:\\s+\\1)+\\b`, 'ig')

export function collapseRepeatedUnits(text) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim()
  if (!raw) return ''
  let next = raw
  let prev = ''
  while (prev !== next) {
    prev = next
    next = next.replace(REPEATED_UNIT_RE, '$1')
  }
  return next
}

export function textContainsUnit(text, unit) {
  const hay = String(text || '').trim()
  const needle = String(unit || '').trim()
  if (!hay || !needle) return false
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|\\s|/)${escaped}(?:\\s|$|[.,;])`, 'i').test(hay)
}

export function formatMedicationDose(dosage, unit, value) {
  const dose = collapseRepeatedUnits(dosage || value || '')
  const unitText = String(unit || '').trim()
  if (!dose && !unitText) return ''
  if (!unitText) return dose
  if (!dose) return unitText
  if (textContainsUnit(dose, unitText)) return dose
  return `${dose} ${unitText}`.trim()
}
