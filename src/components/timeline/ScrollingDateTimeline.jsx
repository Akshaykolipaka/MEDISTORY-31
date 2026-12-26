import { useEffect, useMemo, useRef } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import {
  MONTH_SHORT,
  buildScrollingTimelineModel,
  describeScrollingSelection,
  isScrollingSelectionActive,
  matchesScrollingSelection,
  parseTimelineDate,
} from '../../lib/scrollingTimeline'

const ALL = { year: 'all', month: 'all', day: 'all' }

function normalize(selection) {
  const s = selection || {}
  return {
    year: s.year && s.year !== 'all' ? String(s.year) : 'all',
    month: s.month && s.month !== 'all' ? String(s.month).padStart(2, '0') : 'all',
    day: s.day && s.day !== 'all' ? String(s.day).padStart(2, '0') : 'all',
  }
}

function ScrollStrip({ stripKey, activeKey, label, children }) {
  const ref = useRef(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const onWheel = (e) => {
      if (el.scrollWidth <= el.clientWidth) return
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
      if (!delta) return
      const atStart = el.scrollLeft <= 0 && delta < 0
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 && delta > 0
      if (atStart || atEnd) return
      e.preventDefault()
      el.scrollLeft += delta
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const target = el.querySelector('[data-active="true"]')
    if (!target) {
      el.scrollTo({ left: 0 })
      return
    }
    const elRect = el.getBoundingClientRect()
    const tRect = target.getBoundingClientRect()
    const left = el.scrollLeft + (tRect.left - elRect.left) - el.clientWidth / 2 + tRect.width / 2
    el.scrollTo({ left: Math.max(0, left), behavior: 'smooth' })
  }, [activeKey, stripKey])

  const scrollBy = (dir) => {
    const el = ref.current
    if (!el) return
    el.scrollBy({ left: dir * Math.max(140, el.clientWidth * 0.7), behavior: 'smooth' })
  }

  return (
    <>
      <button
        type="button"
        aria-label={`Scroll ${label} left`}
        onClick={() => scrollBy(-1)}
        className="single-timeline-chevron flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#1525A8] hover:bg-[#EFEAD5] transition-colors"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <div
        ref={ref}
        key={stripKey}
        data-rail={stripKey}
        role="group"
        aria-label={label}
        className="single-timeline-strip single-timeline-enter flex flex-1 min-w-0 items-center gap-1.5 overflow-x-auto overflow-y-hidden px-0.5 scroll-smooth"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        {children}
      </div>
      <button
        type="button"
        aria-label={`Scroll ${label} right`}
        onClick={() => scrollBy(1)}
        className="single-timeline-chevron flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#1525A8] hover:bg-[#EFEAD5] transition-colors"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </>
  )
}

function Pill({ active, count = 0, onClick, children, muted = false, title, ariaLabel, dotOnly = false }) {
  const hasRecords = count > 0
  return (
    <button
      type="button"
      onClick={onClick}
      data-active={active ? 'true' : 'false'}
      aria-pressed={active}
      aria-label={ariaLabel}
      title={title}
      className={`relative shrink-0 inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold whitespace-nowrap transition-[background-color,color,border-color,box-shadow,transform,opacity] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none active:scale-[0.97] ${
        active
          ? 'bg-[#1525A8] text-[#F6F2DF] border-[#1525A8] shadow-[0_6px_16px_-8px_rgba(13,22,94,0.55)]'
          : muted
            ? 'bg-[#FAF6E6]/60 text-[#8A8EA6] border-[#E8E3CC] opacity-60 hover:opacity-100'
            : hasRecords
              ? 'bg-[#FFFDF5] text-[#11163A] border-[#1525A8]/35 hover:border-[#1525A8] hover:text-[#1525A8]'
              : 'bg-[#FFFDF5] text-[#535775] border-[#DCD5B9] hover:border-[#1525A8]/50 hover:text-[#1525A8]'
      }`}
    >
      {hasRecords && (
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-[#F6F2DF]' : 'bg-[#1525A8]'}`}
        />
      )}
      <span>{children}</span>
      {hasRecords && !dotOnly && (
        <span
          className={`text-[10px] leading-none font-mono ${active ? 'text-[#F6F2DF]/85' : 'text-[#1525A8]/80'}`}
        >
          {count}
        </span>
      )}
    </button>
  )
}

/**
 * Single-bar drill-down timeline scrubber: Years -> Months -> Dates on ONE horizontal row.
 * Controlled component: pass `selection` ({ year, month, day } with 'all') and `onChange`.
 * `dates` may be ISO strings or objects with event_date / document_date / date / created_at.
 * `focusDates` (optional) dims pills that have no records related to a reverse organ filter.
 */
export function ScrollingDateTimeline({
  dates = [],
  selection,
  onChange,
  focusDates = null,
  recordNoun = 'record',
  className = '',
  currentYear,
}) {
  const sel = normalize(selection)
  const yearNow = currentYear || new Date().getFullYear()

  const model = useMemo(
    () =>
      buildScrollingTimelineModel(dates, {
        currentYear: yearNow,
        spanYears: 10,
        selectedYear: sel.year,
        selectedMonth: sel.month,
      }),
    [dates, yearNow, sel.year, sel.month]
  )

  const focusModel = useMemo(() => {
    if (!Array.isArray(focusDates)) return null
    return buildScrollingTimelineModel(focusDates, {
      currentYear: yearNow,
      spanYears: 10,
      selectedYear: sel.year,
      selectedMonth: sel.month,
    })
  }, [focusDates, yearNow, sel.year, sel.month])

  const focusYear = (y) => (focusModel ? focusModel.years.find((x) => x.value === y)?.count || 0 : null)
  const focusMonth = (m) => (focusModel ? focusModel.months.find((x) => x.value === m)?.count || 0 : null)
  const focusDay = (item) => {
    if (!focusModel) return null
    const found = focusModel.dates.find((x) => (item.exact ? x.iso === item.iso : x.day === item.day))
    return found ? found.count : 0
  }

  const matchedCount = useMemo(() => {
    const list = Array.isArray(dates) ? dates : []
    return list.filter((d) => parseTimelineDate(d) && matchesScrollingSelection(d, sel)).length
  }, [dates, sel.year, sel.month, sel.day])

  const active = isScrollingSelectionActive(sel)
  const emit = (next) => onChange && onChange(normalize(next))

  const level = sel.year === 'all' ? 'years' : sel.month === 'all' ? 'months' : 'dates'
  const monthShort = sel.month !== 'all' ? MONTH_SHORT[Number(sel.month) - 1] : ''

  const mostRecentActiveYear = () => {
    const withRecords = model.years.filter((y) => y.count > 0)
    if (withRecords.length) return withRecords[withRecords.length - 1].value
    return String(yearNow)
  }

  const pickYear = (value) => {
    if (value === 'all') return emit(ALL)
    return emit({ year: value, month: 'all', day: 'all' })
  }

  const pickMonth = (value) => {
    if (value === 'all') return emit({ ...sel, month: 'all', day: 'all' })
    const year = sel.year === 'all' ? mostRecentActiveYear() : sel.year
    return emit({ year, month: value, day: 'all' })
  }

  const pickDay = (item) => {
    if (item === 'all') return emit({ ...sel, day: 'all' })
    const d = String(item.day).padStart(2, '0')
    if (sel.day === d) return emit({ ...sel, day: 'all' })
    return emit({ year: sel.year, month: sel.month, day: d })
  }

  const stepBack = () => {
    if (level === 'dates') return emit({ ...sel, month: 'all', day: 'all' })
    if (level === 'months') return emit(ALL)
    return undefined
  }

  const yearCount = model.years.find((y) => y.value === sel.year)?.count || 0
  const monthCount = model.months.find((m) => m.value === sel.month)?.count || 0

  return (
    <div
      data-testid="scrolling-date-timeline"
      data-level={level}
      className={`single-timeline-bar flex h-[52px] items-center gap-1 sm:gap-1.5 rounded-2xl border border-[#DCD5B9] bg-[#FFFDF5] px-1.5 sm:px-2 min-w-0 ${className}`}
    >
      {level !== 'years' && (
        <button
          type="button"
          onClick={stepBack}
          aria-label={level === 'dates' ? `Back to months of ${sel.year}` : 'Back to years'}
          title={level === 'dates' ? 'Back to months' : 'Back to years'}
          className="single-timeline-back shrink-0 inline-flex h-8 items-center gap-1 rounded-full border border-[#1525A8]/30 bg-[#EFEAD5] px-2 sm:px-2.5 text-xs font-bold text-[#1525A8] hover:bg-[#E5DEC3] transition-colors active:scale-[0.97]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span className="whitespace-nowrap">
            {level === 'dates' ? `${monthShort} ${sel.year}` : sel.year}
          </span>
        </button>
      )}

      {level === 'years' && (
        <ScrollStrip stripKey="years" activeKey={sel.year} label="years">
          <Pill
            active
            count={model.totalCount}
            onClick={() => pickYear('all')}
            ariaLabel="All years"
          >
            All
          </Pill>
          {model.years.map((y) => {
            const f = focusYear(y.value)
            return (
              <Pill
                key={y.value}
                active={false}
                count={y.count}
                muted={f !== null && y.count > 0 && f === 0}
                onClick={() => pickYear(y.value)}
                ariaLabel={`Year ${y.label}, ${y.count} records`}
              >
                {y.label}
              </Pill>
            )
          })}
        </ScrollStrip>
      )}

      {level === 'months' && (
        <ScrollStrip stripKey={`months-${sel.year}`} activeKey={`${sel.year}-${sel.month}`} label="months">
          <Pill
            active
            count={yearCount}
            onClick={() => pickMonth('all')}
            ariaLabel={`All of ${sel.year}`}
          >
            All {sel.year}
          </Pill>
          {model.months.map((m) => {
            const f = focusMonth(m.value)
            return (
              <Pill
                key={m.value}
                active={false}
                count={m.count}
                muted={f !== null && m.count > 0 && f === 0}
                onClick={() => pickMonth(m.value)}
                ariaLabel={`${m.label} ${sel.year}, ${m.count} records`}
              >
                {m.label}
              </Pill>
            )
          })}
        </ScrollStrip>
      )}

      {level === 'dates' && (
        <ScrollStrip stripKey={`dates-${sel.year}-${sel.month}`} activeKey={`${sel.year}-${sel.month}-${sel.day}`} label="dates">
          <Pill
            active={sel.day === 'all'}
            count={monthCount}
            onClick={() => pickDay('all')}
            ariaLabel={`All of ${monthShort}`}
          >
            All {monthShort}
          </Pill>
          {model.dates.map((d) => {
            const f = focusDay(d)
            const isActive = sel.day === String(d.day).padStart(2, '0')
            return (
              <Pill
                key={d.value}
                active={isActive}
                count={d.count}
                dotOnly
                muted={f !== null && d.count > 0 && f === 0}
                onClick={() => pickDay(d)}
                title={d.weekday ? `${d.weekday}, ${d.day} ${monthShort} ${sel.year}` : undefined}
                ariaLabel={`${d.day} ${monthShort} ${sel.year}, ${d.count} records`}
              >
                {d.day}
              </Pill>
            )
          })}
        </ScrollStrip>
      )}

      <div className="shrink-0 flex items-center gap-1.5 pl-1 sm:pl-1.5 border-l border-[#DCD5B9]/70 h-7">
        <span
          className="whitespace-nowrap text-[11px] font-semibold text-[#535775]"
          title={`Showing: ${describeScrollingSelection(sel)}`}
          data-testid="timeline-record-count"
        >
          {matchedCount} {recordNoun}
          {matchedCount === 1 ? '' : 's'}
        </span>
        {active && (
          <button
            type="button"
            onClick={() => emit(ALL)}
            aria-label="Reset timeline"
            className="inline-flex h-7 items-center gap-1 rounded-full px-2 text-[11px] font-semibold text-[#1525A8] hover:bg-[#EFEAD5] transition-colors"
          >
            <RotateCcw className="h-3 w-3" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        )}
      </div>
    </div>
  )
}

export default ScrollingDateTimeline
