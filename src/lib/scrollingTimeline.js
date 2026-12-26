// Pure helpers for the horizontal scrolling Years -> Months -> Dates timeline.
// Works with any array of dated items (ISO strings or objects with common date fields).

export const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const MONTH_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const DATE_FIELDS = ['event_date', 'document_date', 'date', 'report_date', 'visit_date', 'created_at']

export function isLeapYear(year) {
  const y = Number(year)
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
}

export function daysInMonth(year, month) {
  const m = Number(month)
  if (m === 2) return isLeapYear(year) ? 29 : 28
  return [4, 6, 9, 11].includes(m) ? 30 : 31
}

function pad2(n) {
  return String(n).padStart(2, '0')
}

/**
 * Parses YYYY-MM-DD (optionally with time), YYYY-MM, or YYYY into
 * { year, month|null, day|null, precision: 'day'|'month'|'year' }.
 */
export function parseTimelineDate(raw) {
  if (raw === null || raw === undefined) return null
  let value = raw
  if (typeof raw === 'object' && !(raw instanceof Date)) {
    value = null
    for (const field of DATE_FIELDS) {
      if (raw[field]) {
        value = raw[field]
        break
      }
    }
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null
    value = value.toISOString().slice(0, 10)
  }
  if (value === null || value === undefined) return null
  const s = String(value).trim()
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/)
  if (m) {
    const year = Number(m[1])
    const month = Number(m[2])
    const day = Number(m[3])
    if (month < 1 || month > 12) return null
    if (day < 1 || day > daysInMonth(year, month)) return null
    return { year, month, day, precision: 'day' }
  }
  m = s.match(/^(\d{4})-(\d{2})$/)
  if (m) {
    const month = Number(m[2])
    if (month < 1 || month > 12) return null
    return { year: Number(m[1]), month, day: null, precision: 'month' }
  }
  m = s.match(/^(\d{4})$/)
  if (m) return { year: Number(m[1]), month: null, day: null, precision: 'year' }
  m = s.match(/^(\d{4})\/(\d{2})\/(\d{2})$/)
  if (m) return parseTimelineDate(`${m[1]}-${m[2]}-${m[3]}`)
  return null
}

function isAll(v) {
  return v === undefined || v === null || v === '' || v === 'all'
}

function normalizeSelection(selection = {}) {
  const year = isAll(selection.year) ? 'all' : String(Number(selection.year))
  const month = isAll(selection.month) ? 'all' : pad2(Number(selection.month))
  const day = isAll(selection.day) ? 'all' : pad2(Number(selection.day))
  return { year, month, day }
}

/**
 * Builds the continuous year window (default last 10 years ending at currentYear,
 * expanding earlier/later to include every record year) plus month & date rails.
 */
export function buildScrollingTimelineModel(
  dates = [],
  { currentYear = new Date().getFullYear(), spanYears = 10, selectedYear = 'all', selectedMonth = 'all' } = {}
) {
  const parsed = (Array.isArray(dates) ? dates : [])
    .map((d) => parseTimelineDate(d))
    .filter(Boolean)

  const endYear = Number(currentYear) || new Date().getFullYear()
  const span = Math.max(1, Number(spanYears) || 10)
  let startYear = endYear - span + 1
  let lastYear = endYear
  for (const p of parsed) {
    if (p.year < startYear) startYear = p.year
    if (p.year > lastYear) lastYear = p.year
  }

  const yearCounts = new Map()
  for (const p of parsed) yearCounts.set(p.year, (yearCounts.get(p.year) || 0) + 1)

  const years = []
  for (let y = startYear; y <= lastYear; y += 1) {
    years.push({ value: String(y), label: String(y), year: y, count: yearCounts.get(y) || 0 })
  }

  const sel = normalizeSelection({ year: selectedYear, month: selectedMonth })
  const inYear = (p) => sel.year === 'all' || String(p.year) === sel.year

  const months = MONTH_SHORT.map((label, idx) => {
    const monthNum = idx + 1
    const count = parsed.filter((p) => inYear(p) && p.month === monthNum).length
    return { value: pad2(monthNum), label, month: monthNum, count }
  })

  const dateItems = []
  if (sel.month !== 'all') {
    const monthNum = Number(sel.month)
    // Year unknown -> allow Feb 29 so leap-year records stay reachable.
    const total = sel.year === 'all' ? (monthNum === 2 ? 29 : daysInMonth(2025, monthNum)) : daysInMonth(sel.year, monthNum)
    for (let d = 1; d <= total; d += 1) {
      const count = parsed.filter((p) => inYear(p) && p.month === monthNum && p.day === d).length
      let weekday = null
      if (sel.year !== 'all') {
        weekday = WEEKDAYS[new Date(Number(sel.year), monthNum - 1, d).getDay()]
      }
      dateItems.push({
        value: pad2(d),
        day: d,
        month: monthNum,
        year: sel.year === 'all' ? null : Number(sel.year),
        weekday,
        label: weekday ? `${weekday} ${d}` : String(d),
        count,
        exact: false,
      })
    }
  } else {
    // Month = All: list the exact recorded dates (day + month label) in scope.
    const map = new Map()
    for (const p of parsed) {
      if (!inYear(p) || p.precision !== 'day') continue
      const key = `${p.year}-${pad2(p.month)}-${pad2(p.day)}`
      map.set(key, (map.get(key) || 0) + 1)
    }
    const keys = [...map.keys()].sort()
    for (const key of keys) {
      const [y, m, d] = key.split('-').map(Number)
      dateItems.push({
        value: key,
        iso: key,
        day: d,
        month: m,
        year: y,
        weekday: WEEKDAYS[new Date(y, m - 1, d).getDay()],
        label: sel.year === 'all' ? `${d} ${MONTH_SHORT[m - 1]} ${y}` : `${d} ${MONTH_SHORT[m - 1]}`,
        count: map.get(key),
        exact: true,
      })
    }
  }

  return {
    years,
    months,
    dates: dateItems,
    totalCount: parsed.length,
    startYear,
    endYear: lastYear,
  }
}

/**
 * Converts a { year, month, day } selection into an inclusive { fromDate, toDate, label }.
 */
export function computeDateRangeFromSelection(selection = {}) {
  const sel = normalizeSelection(selection)
  if (sel.year === 'all') return { fromDate: '', toDate: '', label: 'All History' }
  const y = sel.year
  if (sel.month === 'all') return { fromDate: `${y}-01-01`, toDate: `${y}-12-31`, label: y }
  const m = Number(sel.month)
  const last = daysInMonth(y, m)
  if (sel.day === 'all' || Number(sel.day) > last) {
    return { fromDate: `${y}-${sel.month}-01`, toDate: `${y}-${sel.month}-${pad2(last)}`, label: `${MONTH_SHORT[m - 1]} ${y}` }
  }
  return {
    fromDate: `${y}-${sel.month}-${sel.day}`,
    toDate: `${y}-${sel.month}-${sel.day}`,
    label: `${sel.day} ${MONTH_SHORT[m - 1]} ${y}`,
  }
}

/**
 * Human friendly selection label, e.g. "June 15, 2025", "June 2025", "2025", "All History".
 */
export function describeScrollingSelection(selection = {}) {
  const sel = normalizeSelection(selection)
  if (sel.year === 'all') {
    if (sel.month !== 'all') return `${MONTH_LONG[Number(sel.month) - 1]} (all years)`
    return 'All History'
  }
  if (sel.month === 'all') return sel.year
  const monthName = MONTH_LONG[Number(sel.month) - 1]
  if (sel.day === 'all') return `${monthName} ${sel.year}`
  return `${monthName} ${Number(sel.day)}, ${sel.year}`
}

/**
 * True when an item's date falls inside the chosen Year / Month / Date.
 * Records with coarser precision (e.g. "2024" or "2024-06") match any
 * month/day selection inside their known span.
 */
export function matchesScrollingSelection(dateStr, selection = {}) {
  const sel = normalizeSelection(selection)
  if (sel.year === 'all' && sel.month === 'all') return true
  const p = parseTimelineDate(dateStr)
  if (!p) return false
  if (sel.year !== 'all' && String(p.year) !== sel.year) return false
  if (sel.month !== 'all') {
    if (p.month === null) return true
    if (pad2(p.month) !== sel.month) return false
    if (sel.day !== 'all' && sel.year !== 'all') {
      if (p.day === null) return true
      if (pad2(p.day) !== sel.day) return false
    } else if (sel.day !== 'all' && p.day !== null && pad2(p.day) !== sel.day) {
      return false
    }
  }
  return true
}

export function isScrollingSelectionActive(selection = {}) {
  const sel = normalizeSelection(selection)
  return !(sel.year === 'all' && sel.month === 'all' && sel.day === 'all')
}
