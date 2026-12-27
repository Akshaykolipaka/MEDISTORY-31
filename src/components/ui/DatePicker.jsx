import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react'
import {
  DEFAULT_MIN_YEAR,
  MONTH_NAMES,
  WEEKDAY_LABELS,
  buildMonthGrid,
  canGoNext,
  canGoPrev,
  clampView,
  formatDisplayDate,
  listMonths,
  listYears,
  localTodayIso,
  normalizeValue,
  parseIsoDate,
  resolveMaxDate,
  shiftMonth,
} from '../../lib/datePicker'

const POPOVER_WIDTH = 292
const POPOVER_HEIGHT = 356

/**
 * Smooth, past-only date picker in Medistory's warm ivory & royal blue theme.
 * value / onChange use YYYY-MM-DD strings ('' when empty). Future dates are never selectable.
 */
export function DatePicker({
  value = '',
  onChange,
  placeholder = 'Select date',
  disabled = false,
  minYear = DEFAULT_MIN_YEAR,
  maxDate,
  id,
  name,
  className = '',
  buttonClassName = '',
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
}) {
  const autoId = useId()
  const triggerId = id || `datepicker-${autoId}`
  const today = localTodayIso()
  const max = resolveMaxDate(maxDate, today)
  const opts = useMemo(() => ({ maxDate: max, minYear, today }), [max, minYear, today])
  const selected = normalizeValue(value, opts)

  const [open, setOpen] = useState(false)
  const [view, setView] = useState(() => initialView(selected, max, opts))
  const [pos, setPos] = useState({ top: 0, left: 0, width: POPOVER_WIDTH })
  const triggerRef = useRef(null)
  const popRef = useRef(null)

  const years = useMemo(() => listYears(opts), [opts])
  const months = useMemo(() => listMonths(view.year, opts), [view.year, opts])
  const grid = useMemo(
    () => buildMonthGrid(view.year, view.month, { ...opts, value: selected }),
    [view.year, view.month, opts, selected],
  )

  const updatePosition = useCallback(() => {
    const el = triggerRef.current
    if (!el || typeof window === 'undefined') return
    const rect = el.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const width = Math.min(POPOVER_WIDTH, vw - 16)
    const popH = popRef.current?.offsetHeight || POPOVER_HEIGHT
    const spaceBelow = vh - rect.bottom
    let top = rect.bottom + 6
    if (spaceBelow < popH + 12 && rect.top > popH + 12) top = rect.top - popH - 6
    top = Math.max(8, Math.min(top, vh - popH - 8))
    let left = rect.left
    if (left + width > vw - 8) left = vw - width - 8
    left = Math.max(8, left)
    setPos({ top, left, width })
  }, [])

  const openPicker = () => {
    if (disabled) return
    setView(initialView(selected, max, opts))
    setOpen(true)
  }

  const closePicker = (refocus = false) => {
    setOpen(false)
    if (refocus) triggerRef.current?.focus()
  }

  useLayoutEffect(() => {
    if (open) updatePosition()
  }, [open, updatePosition])

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (e) => {
      if (popRef.current?.contains(e.target) || triggerRef.current?.contains(e.target)) return
      setOpen(false)
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closePicker(true)
      }
    }
    const onReflow = () => updatePosition()
    document.addEventListener('mousedown', onPointerDown, true)
    document.addEventListener('touchstart', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('resize', onReflow)
    window.addEventListener('scroll', onReflow, true)
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true)
      document.removeEventListener('touchstart', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('resize', onReflow)
      window.removeEventListener('scroll', onReflow, true)
    }
  }, [open, updatePosition])

  const pick = (iso) => {
    const safe = normalizeValue(iso, opts)
    if (!safe) return
    onChange?.(safe)
    closePicker(true)
  }

  const clear = () => {
    onChange?.('')
  }

  const changeYear = (y) => setView((v) => clampView(Number(y), v.month, opts))
  const changeMonth = (m) => setView((v) => clampView(v.year, Number(m), opts))
  const step = (delta) => setView((v) => shiftMonth(v.year, v.month, delta, opts))

  const display = formatDisplayDate(selected)
  const nextOk = canGoNext(view.year, view.month, opts)
  const prevOk = canGoPrev(view.year, view.month, opts)
  const todaySelectable = today <= max

  const popover = open && typeof document !== 'undefined'
    ? createPortal(
        <div
          ref={popRef}
          role="dialog"
          aria-label="Choose date"
          className="fixed z-[10000] rounded-2xl border border-[#DDD7C5] bg-[#FCFBF6] p-3 shadow-[0_18px_40px_-12px_rgba(30,58,138,0.28)] text-[#141748]"
          style={{ top: pos.top, left: pos.left, width: pos.width }}
        >
          <div className="flex items-center gap-1.5 mb-2.5">
            <button
              type="button"
              aria-label="Previous month"
              disabled={!prevOk}
              onClick={() => step(-1)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#DDD7C5] bg-[#F3EFE3] text-[#1E3A8A] hover:bg-[#E9E3D2] disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <select
              aria-label="Month"
              value={view.month}
              onChange={(e) => changeMonth(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-[#DDD7C5] bg-[#F3EFE3] px-2 py-1.5 text-xs font-semibold text-[#1E3A8A] focus:border-[#1D4ED8] focus:outline-none"
            >
              {months.map((m) => (
                <option key={m} value={m}>{MONTH_NAMES[m - 1]}</option>
              ))}
            </select>
            <select
              aria-label="Year"
              value={view.year}
              onChange={(e) => changeYear(e.target.value)}
              className="w-[78px] shrink-0 rounded-lg border border-[#DDD7C5] bg-[#F3EFE3] px-2 py-1.5 text-xs font-semibold text-[#1E3A8A] focus:border-[#1D4ED8] focus:outline-none"
            >
              {years.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <button
              type="button"
              aria-label="Next month"
              disabled={!nextOk}
              onClick={() => step(1)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#DDD7C5] bg-[#F3EFE3] text-[#1E3A8A] hover:bg-[#E9E3D2] disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-0.5 mb-1">
            {WEEKDAY_LABELS.map((w) => (
              <div key={w} className="py-1 text-center text-[10px] font-bold uppercase tracking-wide text-[#535775]">
                {w}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-0.5" role="grid">
            {grid.map((cell, i) =>
              cell ? (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={cell.disabled}
                  aria-disabled={cell.disabled}
                  aria-pressed={cell.isSelected}
                  aria-label={formatDisplayDate(cell.iso)}
                  onClick={() => pick(cell.iso)}
                  className={[
                    'h-8 rounded-lg text-xs font-medium transition-colors',
                    cell.disabled
                      ? 'text-[#A9A48F] opacity-50 cursor-not-allowed'
                      : cell.isSelected
                        ? 'bg-[#1D4ED8] text-white font-bold shadow-sm'
                        : 'text-[#141748] hover:bg-[#E6ECFB] hover:text-[#1E3A8A]',
                    !cell.disabled && !cell.isSelected && cell.isToday ? 'ring-1 ring-inset ring-[#1D4ED8]/60 font-bold text-[#1D4ED8]' : '',
                  ].join(' ')}
                >
                  {cell.day}
                </button>
              ) : (
                <div key={`pad-${i}`} className="h-8" aria-hidden="true" />
              ),
            )}
          </div>

          <div className="mt-2.5 flex items-center justify-between border-t border-[#DDD7C5] pt-2">
            <button
              type="button"
              disabled={!todaySelectable}
              onClick={() => pick(today)}
              className="rounded-lg px-2.5 py-1 text-xs font-semibold text-[#1D4ED8] hover:bg-[#E6ECFB] disabled:opacity-40"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => {
                clear()
                closePicker(true)
              }}
              className="rounded-lg px-2.5 py-1 text-xs font-semibold text-[#535775] hover:bg-[#F3EFE3]"
            >
              Clear
            </button>
          </div>
        </div>,
        document.body,
      )
    : null

  return (
    <div className={`relative w-full ${className}`}>
      {name ? <input type="hidden" name={name} value={selected} /> : null}
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        onClick={() => (open ? closePicker() : openPicker())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault()
            openPicker()
          }
        }}
        className={`flex w-full min-h-[38px] items-center justify-between gap-2 rounded-xl border border-[#DDD7C5] bg-[#FCFBF6] px-3 py-2 text-left text-xs text-[#141748] transition-colors hover:border-[#1D4ED8]/50 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15 disabled:opacity-60 disabled:cursor-not-allowed ${open ? 'border-[#1D4ED8] ring-2 ring-[#1D4ED8]/15' : ''} ${buttonClassName}`}
      >
        <span className={`truncate ${display ? 'font-medium' : 'text-[#535775]/75'}`}>{display || placeholder}</span>
        <span className="flex shrink-0 items-center gap-1">
          {selected && !disabled ? (
            <span
              role="button"
              tabIndex={0}
              aria-label="Clear date"
              onClick={(e) => {
                e.stopPropagation()
                clear()
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  e.stopPropagation()
                  clear()
                }
              }}
              className="flex h-5 w-5 items-center justify-center rounded-full text-[#535775] hover:bg-[#F3EFE3] hover:text-[#1E3A8A]"
            >
              <X className="h-3.5 w-3.5" />
            </span>
          ) : null}
          <Calendar className="h-4 w-4 text-[#1D4ED8]" />
        </span>
      </button>
      {popover}
    </div>
  )
}

function initialView(selected, max, opts) {
  const base = parseIsoDate(selected) || parseIsoDate(max)
  return clampView(base.year, base.month, opts)
}

export default DatePicker
