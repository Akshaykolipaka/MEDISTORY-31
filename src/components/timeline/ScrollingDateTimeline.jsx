import { useEffect, useMemo, useRef } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import {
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

function Rail({ label, railKey, activeKey, children, scrollRef }) {
  const localRef = useRef(null)
  const ref = scrollRef || localRef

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
  }, [ref])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const target = el.querySelector('[data-active="true"]')
    if (!target) return
    const elRect = el.getBoundingClientRect()
    const tRect = target.getBoundingClientRect()
    const left = el.scrollLeft + (tRect.left - elRect.left) - el.clientWidth / 2 + tRect.width / 2
    el.scrollTo({ left: Math.max(0, left), behavior: 'smooth' })
  }, [activeKey, ref])

  const scrollBy = (dir) => {
    const el = ref.current
    if (!el) return
    el.scrollBy({ left: dir * Math.max(160, el.clientWidth * 0.7), behavior: 'smooth' })
  }

  return (
    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0" data-rail={railKey}>
      <span className="w-[52px] sm:w-[60px] shrink-0 text-[10px] font-bold uppercase tracking-[0.16em] text-[#535775]">
        {label}
      </span>
      <button
        type="button"
        aria-label={`Scroll ${label.toLowerCase()} left`}
        onClick={() => scrollBy(-1)}
        className="hidden sm:flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#DCD5B9] bg-[#FFFDF5] text-[#1525A8] hover:bg-[#EFEAD5] transition-colors"
      >
        <ChevronLeft className="h-3.5 w-3.5" />
      </button>
      <div
        ref={ref}
        className="scrolling-timeline-rail flex flex-1 min-w-0 items-center gap-1.5 overflow-x-auto py-1 px-0.5 scroll-smooth"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        {children}
      </div>
      <button
        type="button"
        aria-label={`Scroll ${label.toLowerCase()} right`}
        onClick={() => scrollBy(1)}
        className="hidden sm:flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#DCD5B9] bg-[#FFFDF5] text-[#1525A8] hover:bg-[#EFEAD5] transition-colors"
      >
        <ChevronRight className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

function Pill({ active, count = 0, onClick, children, muted = false, title, ariaLabel, compact = false }) {
  const hasRecords = count > 0
  return (
    <button
      type="button"
      onClick={onClick}
      data-active={active ? 'true' : 'false'}
      aria-pressed={active}
      aria-label={ariaLabel}
      title={title}
      className={`relative shrink-0 inline-flex items-center gap-1.5 rounded-full border ${
        compact ? 'px-2.5 py-1 text-[11px]' : 'px-3.5 py-1.5 text-xs'
      } font-semibold whitespace-nowrap transition-[background-color,color,border-color,box-shadow,transform,opacity] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none active:scale-[0.97] ${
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
          className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-[#F6F2DF]' : 'bg-[#1525A8]'} ${
            active ? '' : 'animate-pulse motion-reduce:animate-none'
          }`}
        />
      )}
      <span>{children}</span>
      {hasRecords && (
        <span
          className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none font-mono ${
            active ? 'bg-white/20 text-[#F6F2DF]' : 'bg-[#EFEAD5] text-[#1525A8]'
          }`}
        >
          {count}
        </span>
      )}
    </button>
  )
}

/**
 * Horizontal scrolling Years -> Months -> Dates timeline.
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

  const matchedCount = useMemo(() => {
    const list = Array.isArray(dates) ? dates : []
    return list.filter((d) => parseTimelineDate(d) && matchesScrollingSelection(d, sel)).length
  }, [dates, sel.year, sel.month, sel.day])

  const active = isScrollingSelectionActive(sel)
  const emit = (next) => onChange && onChange(normalize(next))

  const mostRecentActiveYear = () => {
    const withRecords = model.years.filter((y) => y.count > 0)
    if (withRecords.length) return withRecords[withRecords.length - 1].value
    return String(yearNow)
  }

  const pickYear = (value) => {
    if (value === 'all') return emit(ALL)
    if (sel.year === value) return emit({ ...sel, year: 'all', day: 'all' })
    return emit({ ...sel, year: value })
  }

  const pickMonth = (value) => {
    if (value === 'all') return emit({ ...sel, month: 'all', day: 'all' })
    if (sel.month === value) return emit({ ...sel, month: 'all', day: 'all' })
    const year = sel.year === 'all' ? mostRecentActiveYear() : sel.year
    return emit({ year, month: value, day: 'all' })
  }

  const pickDay = (item) => {
    if (item === 'all') return emit({ ...sel, day: 'all' })
    if (item.exact) {
      const y = String(item.year)
      const m = String(item.month).padStart(2, '0')
      const d = String(item.day).padStart(2, '0')
      if (sel.year === y && sel.month === m && sel.day === d) return emit({ year: y, month: 'all', day: 'all' })
      return emit({ year: y, month: m, day: d })
    }
    const d = String(item.day).padStart(2, '0')
    if (sel.day === d) return emit({ ...sel, day: 'all' })
    const year = sel.year === 'all' ? mostRecentActiveYear() : sel.year
    return emit({ year, month: sel.month, day: d })
  }

  const isExactActive = (item) =>
    item.exact
      ? sel.year === String(item.year) &&
        sel.month === String(item.month).padStart(2, '0') &&
        sel.day === String(item.day).padStart(2, '0')
      : sel.day === String(item.day).padStart(2, '0')

  const focusExact = (item) => {
    if (!focusModel) return null
    const found = focusModel.dates.find((x) =>
      item.exact ? x.iso === item.iso : x.day === item.day
    )
    return found ? found.count : 0
  }

  const dayActiveKey = `${sel.year}-${sel.month}-${sel.day}`

  return (
    <div
      data-testid="scrolling-date-timeline"
      className={`rounded-2xl border border-[#DCD5B9] bg-[#FFFDF5] p-3 sm:p-4 space-y-2 min-w-0 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFEAD5] px-3 py-1 text-[11px] font-semibold text-[#11163A]">
          <CalendarDays className="h-3.5 w-3.5 text-[#1525A8]" />
          Showing: {describeScrollingSelection(sel)} · {matchedCount} {recordNoun}
          {matchedCount === 1 ? '' : 's'}
        </span>
        {active && (
          <button
            type="button"
            onClick={() => emit(ALL)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#1525A8]/25 bg-[#1525A8]/8 px-3 py-1 text-[11px] font-semibold text-[#1525A8] hover:bg-[#1525A8]/15 transition-colors"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        )}
      </div>

      <Rail label="Years" railKey="years" activeKey={sel.year}>
        <Pill active={sel.year === 'all' && sel.month === 'all'} count={model.totalCount} onClick={() => pickYear('all')} ariaLabel="All years">
          All
        </Pill>
        {model.years.map((y) => {
          const f = focusYear(y.value)
          return (
            <Pill
              key={y.value}
              active={sel.year === y.value}
              count={y.count}
              muted={f !== null && y.count > 0 && f === 0}
              onClick={() => pickYear(y.value)}
              ariaLabel={`Year ${y.label}, ${y.count} records`}
            >
              {y.label}
            </Pill>
          )
        })}
      </Rail>

      <Rail label="Months" railKey="months" activeKey={`${sel.year}-${sel.month}`}>
        <Pill compact active={sel.month === 'all'} onClick={() => pickMonth('all')} ariaLabel="All months">
          All
        </Pill>
        {model.months.map((m) => {
          const f = focusMonth(m.value)
          return (
            <Pill
              key={m.value}
              compact
              active={sel.month === m.value}
              count={m.count}
              muted={f !== null && m.count > 0 && f === 0}
              onClick={() => pickMonth(m.value)}
              ariaLabel={`${m.label}, ${m.count} records`}
            >
              {m.label}
            </Pill>
          )
        })}
      </Rail>

      <Rail label="Dates" railKey="dates" activeKey={dayActiveKey}>
        <Pill compact active={sel.day === 'all'} onClick={() => pickDay('all')} ariaLabel="All dates">
          All
        </Pill>
        {model.dates.length === 0 ? (
          <span className="shrink-0 px-2 text-[11px] text-[#535775]">
            Pick a month to browse every day, or upload dated reports to see visit dates here.
          </span>
        ) : (
          model.dates.map((d) => {
            const f = focusExact(d)
            return (
              <Pill
                key={d.value}
                compact
                active={isExactActive(d)}
                count={d.count}
                muted={f !== null && d.count > 0 && f === 0}
                onClick={() => pickDay(d)}
                ariaLabel={`${d.label}, ${d.count} records`}
              >
                {d.label}
              </Pill>
            )
          })
        )}
      </Rail>
    </div>
  )
}

export default ScrollingDateTimeline
