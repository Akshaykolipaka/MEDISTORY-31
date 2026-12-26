const FORMULA_PREFIXES = ['=', '+', '-', '@', '\t', '\r']

export function csvSafeCell(value) {
  let text = ''
  if (value == null) text = ''
  else if (typeof value === 'object') text = JSON.stringify(value)
  else text = String(value)
  if (FORMULA_PREFIXES.some((prefix) => text.startsWith(prefix))) {
    return `'${text}`
  }
  return text
}

export function escapeCsvField(value) {
  const safe = csvSafeCell(value)
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`
  }
  return safe
}
