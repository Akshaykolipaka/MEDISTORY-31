// Pure helpers for the past-only DatePicker. All dates are local-time YYYY-MM-DD strings.

export const DEFAULT_MIN_YEAR = 1920

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

const pad2 = (n) => String(n).padStart(2, '0')

export function toIsoDate(year, month, day) {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`
}

export function localTodayIso(now = new Date()) {
  return toIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

export function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate()
}

/** Parse a strict YYYY-MM-DD string into { year, month, day } or null if invalid. */
export function parseIsoDate(value) {
  if (typeof value !== 'string') return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (month < 1 || month > 12) return null
  if (day < 1 || day > daysInMonth(year, month)) return null
  return { year, month, day }
}

/** Resolve the effective max date: never later than local today. */
export function resolveMaxDate(maxDate, today = localTodayIso()) {
  const todayParts = parseIsoDate(today) || parseIsoDate(localTodayIso())
  const todayIso = toIsoDate(todayParts.year, todayParts.month, todayParts.day)
  const given = parseIsoDate(maxDate)
  if (!given) return todayIso
  const givenIso = toIsoDate(given.year, given.month, given.day)
  return givenIso < todayIso ? givenIso : todayIso
}

/** True when iso is a valid date on or before maxDate (and on/after minYear-01-01). */
export function isSelectableDate(iso, { maxDate, minYear = DEFAULT_MIN_YEAR, today } = {}) {
  const parts = parseIsoDate(iso)
  if (!parts) return false
  const max = resolveMaxDate(maxDate, today)
  const normalized = toIsoDate(parts.year, parts.month, parts.day)
  return normalized <= max && parts.year >= minYear
}

/** Normalize an incoming value: '' when empty/invalid/out of range. */
export function normalizeValue(value, opts = {}) {
  const parts = parseIsoDate(value)
  if (!parts) return ''
  const iso = toIsoDate(parts.year, parts.month, parts.day)
  return isSelectableDate(iso, opts) ? iso : ''
}

/** Years from maxYear down to minYear (never a future year). */
export function listYears({ maxDate, minYear = DEFAULT_MIN_YEAR, today } = {}) {
  const max = parseIsoDate(resolveMaxDate(maxDate, today))
  const start = Math.min(minYear, max.year)
  const years = []
  for (let y = max.year; y >= start; y--) years.push(y)
  return years
}

/** Months (1-12) selectable for a given year: future months of the max year are excluded. */
export function listMonths(year, { maxDate, minYear = DEFAULT_MIN_YEAR, today } = {}) {
  const max = parseIsoDate(resolveMaxDate(maxDate, today))
  const last = year >= max.year ? max.month : 12
  const months = []
  for (let m = 1; m <= last; m++) months.push(m)
  return months
}

/** Clamp a viewed { year, month } into [minYear-01, maxYear-maxMonth]. */
export function clampView(year, month, { maxDate, minYear = DEFAULT_MIN_YEAR, today } = {}) {
  const max = parseIsoDate(resolveMaxDate(maxDate, today))
  let y = Number(year)
  let m = Number(month)
  if (!Number.isFinite(y)) y = max.year
  if (!Number.isFinite(m)) m = max.month
  const min = Math.min(minYear, max.year)
  if (y > max.year) y = max.year
  if (y < min) y = min
  if (m < 1) m = 1
  if (m > 12) m = 12
  if (y === max.year && m > max.month) m = max.month
  return { year: y, month: m }
}

/** Move the viewed month by delta, clamped to bounds. */
export function shiftMonth(year, month, delta, opts = {}) {
  const idx = year * 12 + (month - 1) + delta
  return clampView(Math.floor(idx / 12), (idx % 12) + 1, opts)
}

export function canGoNext(year, month, opts = {}) {
  const max = parseIsoDate(resolveMaxDate(opts.maxDate, opts.today))
  return year < max.year || (year === max.year && month < max.month)
}

export function canGoPrev(year, month, { minYear = DEFAULT_MIN_YEAR } = {}) {
  return year > minYear || (year === minYear && month > 1)
}

/**
 * Build the 7-column day grid for a month.
 * Returns an array of cells: null (padding) or { day, iso, disabled, isToday, isSelected }.
 */
export function buildMonthGrid(year, month, { value = '', maxDate, minYear = DEFAULT_MIN_YEAR, today } = {}) {
  const view = clampView(year, month, { maxDate, minYear, today })
  const max = resolveMaxDate(maxDate, today)
  const todayIso = parseIsoDate(today) ? today : localTodayIso()
  const selected = normalizeValue(value, { maxDate, minYear, today })
  const firstWeekday = new Date(view.year, view.month - 1, 1).getDay()
  const total = daysInMonth(view.year, view.month)
  const cells = []
  for (let i = 0; i < firstWeekday; i++) cells.push(null)
  for (let d = 1; d <= total; d++) {
    const iso = toIsoDate(view.year, view.month, d)
    cells.push({
      day: d,
      iso,
      disabled: iso > max || view.year < minYear,
      isToday: iso === todayIso,
      isSelected: iso === selected,
    })
  }
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

/** "27 Dec 2026" for display, or '' if invalid. */
export function formatDisplayDate(value) {
  const parts = parseIsoDate(value)
  if (!parts) return ''
  return `${parts.day} ${MONTH_SHORT[parts.month - 1]} ${parts.year}`
}
