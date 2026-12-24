import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react'

import { cn } from '../cn'
import {
  addCalendarDays,
  DEFAULT_DATE_RANGE_TZ,
  dmyToYmd,
  inclusiveDayCount,
  inferPreset,
  monthCells,
  normalizeYmdRange,
  parseYmdParts,
  rangeForPreset,
  ymdInTimeZone,
  ymdToDmy,
  type DateRangePresetId,
  type DateRangeYmd,
} from '../date-range'
import { useMediaQuery } from '../hooks/use-media-query'
import { Popover, PopoverContent, PopoverTrigger } from '../primitives/popover'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '../primitives/sheet'

export type DateRangePickerValue = {
  preset: DateRangePresetId
  from: string
  to: string
}

export type DateRangePickerLabels = {
  select: string
  today: string
  yesterday: string
  d7: string
  d30: string
  d90: string
  month: string
  lastMonth: string
  custom: string
  from: string
  to: string
  apply: string
  cancel: string
  prevMonth: string
  nextMonth: string
  calendar: string
  days: (count: number) => string
  daysSelected: (count: number) => string
  weekdays: string[]
  monthTitle: (year: number, month: number) => string
  presetHint: (from: string, to: string) => string
  rangeLabel: (from: string, to: string) => string
}

const DEFAULT_PRESETS: DateRangePresetId[] = [
  'today',
  'yesterday',
  '7d',
  '30d',
  'month',
  'lastMonth',
]

const PRESET_LABEL: Record<Exclude<DateRangePresetId, 'custom'>, keyof DateRangePickerLabels> = {
  today: 'today',
  yesterday: 'yesterday',
  '7d': 'd7',
  '30d': 'd30',
  '90d': 'd90',
  month: 'month',
  lastMonth: 'lastMonth',
}

function monthOf(ymd: string): { year: number; month: number } {
  const p = parseYmdParts(ymd)
  const now = new Date()
  return { year: p?.y ?? now.getUTCFullYear(), month: p?.m ?? now.getUTCMonth() + 1 }
}

export function DateRangePicker({
  value,
  onChange,
  presets = DEFAULT_PRESETS,
  allowCustom = true,
  timeZone = DEFAULT_DATE_RANGE_TZ,
  now,
  locale: _locale,
  labels,
  align = 'start',
  className,
  getRange,
  disabled,
}: {
  value: DateRangePickerValue
  onChange: (next: DateRangePickerValue) => void
  presets?: readonly DateRangePresetId[]
  allowCustom?: boolean
  timeZone?: string
  /** Test seam. Defaults to `new Date()`. */
  now?: Date
  locale?: string
  labels: DateRangePickerLabels
  align?: 'start' | 'end' | 'center'
  className?: string
  getRange?: (preset: DateRangePresetId, today: string) => DateRangeYmd
  disabled?: boolean
}) {
  const tz = timeZone || DEFAULT_DATE_RANGE_TZ
  const today = ymdInTimeZone(now ?? new Date(), tz)
  const resolve = (preset: DateRangePresetId) =>
    getRange ? getRange(preset, today) : rangeForPreset(preset, today)

  const applied: DateRangePickerValue = useMemo(() => {
    if (value.from && value.to) {
      const preset =
        value.preset === 'custom'
          ? 'custom'
          : inferPreset(value.from, value.to, today, presets)
      return { preset: value.preset === 'custom' ? 'custom' : preset, from: value.from, to: value.to }
    }
    const preset = value.preset === 'custom' ? 'today' : value.preset
    const range = resolve(preset)
    return { preset, from: range.from, to: range.to }
    // resolve closes over today/getRange
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, today, presets])

  const [open, setOpen] = useState(false)
  const [draftFrom, setDraftFrom] = useState(applied.from)
  const [draftTo, setDraftTo] = useState(applied.to)
  const [fromText, setFromText] = useState(ymdToDmy(applied.from))
  const [toText, setToText] = useState(ymdToDmy(applied.to))
  const [pickingEnd, setPickingEnd] = useState(false)
  const [hoverYmd, setHoverYmd] = useState<string | null>(null)
  const [leftSel, setLeftSel] = useState<DateRangePresetId>(applied.preset)
  const [view, setView] = useState(() => monthOf(applied.to || today))
  const [focusYmd, setFocusYmd] = useState(applied.to || today)
  const gridId = useId()
  const narrow = useMediaQuery('(max-width: 767px)')
  const dayRefs = useRef(new Map<string, HTMLButtonElement>())

  function seedFromApplied() {
    setDraftFrom(applied.from)
    setDraftTo(applied.to)
    setFromText(ymdToDmy(applied.from))
    setToText(ymdToDmy(applied.to))
    setPickingEnd(false)
    setHoverYmd(null)
    setLeftSel(applied.preset)
    setView(monthOf(applied.to || today))
    setFocusYmd(applied.to || today)
  }

  useEffect(() => {
    if (open) seedFromApplied()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const previewTo = pickingEnd && hoverYmd ? hoverYmd : draftTo
  const preview =
    draftFrom && previewTo ? normalizeYmdRange(draftFrom, previewTo) : draftFrom ? { from: draftFrom, to: draftFrom } : null
  const selectedDays = preview ? inclusiveDayCount(preview.from, preview.to) : 0
  const canApply = Boolean(draftFrom && draftTo)

  const triggerLabel =
    applied.preset === 'custom'
      ? labels.rangeLabel(applied.from, applied.to)
      : labels[PRESET_LABEL[applied.preset as Exclude<DateRangePresetId, 'custom'>]] as string
  const customDays = applied.preset === 'custom' ? inclusiveDayCount(applied.from, applied.to) : 0

  function applyPreset(preset: DateRangePresetId) {
    const range = resolve(preset)
    onChange({ preset, from: range.from, to: range.to })
    setOpen(false)
  }

  function markCustom() {
    setLeftSel('custom')
  }

  function onDayClick(ymd: string) {
    if (ymd > today) return
    markCustom()
    setFocusYmd(ymd)
    if (!pickingEnd || !draftFrom) {
      setDraftFrom(ymd)
      setDraftTo('')
      setFromText(ymdToDmy(ymd))
      setToText('')
      setPickingEnd(true)
      return
    }
    const next = normalizeYmdRange(draftFrom, ymd)
    setDraftFrom(next.from)
    setDraftTo(next.to)
    setFromText(ymdToDmy(next.from))
    setToText(ymdToDmy(next.to))
    setPickingEnd(false)
    setHoverYmd(null)
  }

  function applyTyped() {
    const a = dmyToYmd(fromText)
    const b = dmyToYmd(toText)
    if (!a || !b || a > today || b > today) return
    const next = normalizeYmdRange(a, b)
    onChange({ preset: 'custom', from: next.from, to: next.to })
    setOpen(false)
  }

  function applyCustom() {
    if (!canApply) return
    const typedFrom = dmyToYmd(fromText)
    const typedTo = dmyToYmd(toText)
    const from = typedFrom && typedFrom <= today ? typedFrom : draftFrom
    const to = typedTo && typedTo <= today ? typedTo : draftTo
    if (!from || !to) return
    const next = normalizeYmdRange(from, to)
    onChange({ preset: 'custom', from: next.from, to: next.to })
    setOpen(false)
  }

  function moveFocus(delta: number) {
    const next = addCalendarDays(focusYmd, delta)
    if (next > today) return
    setFocusYmd(next)
    const p = parseYmdParts(next)
    if (p) setView({ year: p.y, month: p.m })
    queueMicrotask(() => dayRefs.current.get(next)?.focus())
  }

  function onGridKey(e: KeyboardEvent) {
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      moveFocus(-1)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      moveFocus(1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      moveFocus(-7)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      moveFocus(7)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      onDayClick(focusYmd)
    }
  }

  const cells = monthCells(view.year, view.month)
  const listPresets = presets.filter((p) => p !== 'custom')

  const body = (
    <div
      className={cn(
        'flex bg-white text-[#1a1a1a]', // typography-ignore
        narrow ? 'w-full flex-col' : 'w-[640px] flex-row',
      )}
    >
      <div
        className={cn(
          'flex flex-col gap-0.5 p-2',
          narrow ? 'w-full border-b border-[#f0f0f0]' : 'w-[200px] border-e border-[#f0f0f0]',
        )}
      >
        {listPresets.map((preset) => {
          const range = resolve(preset)
          const selected = leftSel === preset
          const key = PRESET_LABEL[preset as Exclude<DateRangePresetId, 'custom'>]
          return (
            <button
              key={preset}
              type="button"
              data-preset={preset}
              className={cn(
                'flex flex-col items-start gap-px rounded-lg px-2.5 py-1.5 text-start outline-none',
                'focus-visible:ring-2 focus-visible:ring-[#1a1a1a]/20',
                selected ? 'bg-[#f3f3f3]' : 'hover:bg-[#f7f7f7]',
              )}
              onClick={() => applyPreset(preset)}
            >
              {/* typography-ignore */}
              <span className={cn('text-[13px] leading-4', selected ? 'font-semibold' : 'font-medium')}>
                {labels[key] as string}
              </span>
              {/* typography-ignore — preset dates 11.5 */}
              <span className="text-[11.5px] leading-4 text-[#8a8a8a]">{labels.presetHint(range.from, range.to)}</span>
            </button>
          )
        })}
        {allowCustom ? (
          <>
            <div className="mx-1 my-1.5 h-px bg-[#f0f0f0]" />
            <button
              type="button"
              data-preset="custom"
              className={cn(
                'flex items-center justify-between rounded-lg px-2.5 py-1.5 text-start outline-none',
                'focus-visible:ring-2 focus-visible:ring-[#1a1a1a]/20',
                leftSel === 'custom' ? 'bg-[#FFF4ED]' : 'hover:bg-[#f7f7f7]',
              )}
              onClick={() => {
                markCustom()
              }}
            >
              {/* typography-ignore */}
              <span className={cn('text-[13px] font-semibold', leftSel === 'custom' ? 'text-[#C2410C]' : 'text-[#1a1a1a]')}>
                {labels.custom}
              </span>
              {leftSel === 'custom' ? <span className="text-[#C2410C]">✓</span> : null}
            </button>
          </>
        ) : null}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3 px-4 py-3.5">
        <div className="flex items-end gap-2">
          <label className="min-w-0 flex-1">
            {/* typography-ignore */}
            <span className="mb-1 block text-[11px] text-[#777]">{labels.from}</span>
            <input
              data-range-from=""
              inputMode="numeric"
              placeholder="dd/mm/yyyy"
              value={fromText}
              onChange={(e) => {
                const raw = e.target.value
                setFromText(raw)
                markCustom()
                const ymd = dmyToYmd(raw)
                if (ymd && ymd <= today) {
                  setDraftFrom(ymd)
                  setView(monthOf(ymd))
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  applyTyped()
                }
              }}
              className="h-[34px] w-full rounded-lg border border-[#d9d9d9] px-2.5 text-[13px] font-medium outline-none focus-visible:border-[#1a1a1a] focus-visible:shadow-[0_0_0_3px_rgba(0,0,0,.06)]" // typography-ignore
            />
          </label>
          <span className="mb-2 text-[#aaa]" aria-hidden>
            →
          </span>
          <label className="min-w-0 flex-1">
            {/* typography-ignore */}
            <span className="mb-1 block text-[11px] text-[#777]">{labels.to}</span>
            <input
              data-range-to=""
              inputMode="numeric"
              placeholder="dd/mm/yyyy"
              value={toText}
              onChange={(e) => {
                const raw = e.target.value
                setToText(raw)
                markCustom()
                const ymd = dmyToYmd(raw)
                if (ymd && ymd <= today) setDraftTo(ymd)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  applyTyped()
                }
              }}
              className="h-[34px] w-full rounded-lg border border-[#d9d9d9] px-2.5 text-[13px] font-medium outline-none focus-visible:border-[#1a1a1a] focus-visible:shadow-[0_0_0_3px_rgba(0,0,0,.06)]" // typography-ignore
            />
          </label>
        </div>

        <div className="flex items-center justify-between">
          <button
            type="button"
            aria-label={labels.prevMonth}
            className="grid size-[26px] place-items-center rounded-[7px] border border-[#eee] text-[#555] outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a1a]/20" // typography-ignore
            onClick={() =>
              setView((v) => (v.month === 1 ? { year: v.year - 1, month: 12 } : { year: v.year, month: v.month - 1 }))
            }
          >
            <ChevronLeft className="size-3.5" />
          </button>
          <p className="text-[13.5px] font-semibold capitalize">{labels.monthTitle(view.year, view.month)}</p>
          <button
            type="button"
            aria-label={labels.nextMonth}
            className="grid size-[26px] place-items-center rounded-[7px] border border-[#eee] text-[#555] outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a1a]/20" // typography-ignore
            onClick={() =>
              setView((v) => (v.month === 12 ? { year: v.year + 1, month: 1 } : { year: v.year, month: v.month + 1 }))
            }
          >
            <ChevronRight className="size-3.5" />
          </button>
        </div>

        <div
          role="grid"
          id={gridId}
          aria-label={labels.calendar}
          className="grid grid-cols-7 gap-y-[3px]"
          onKeyDown={onGridKey}
          onMouseLeave={() => setHoverYmd(null)}
        >
          <div role="row" className="contents">
            {labels.weekdays.map((d, i) => (
              <span
                key={`${d}-${i}`}
                role="columnheader"
                className="pb-1 text-center text-[11px] text-[#9a9a9a]" // typography-ignore
              >
                {d}
              </span>
            ))}
          </div>
          <div role="row" className="contents">
            {cells.map((c) => {
              if (c.day == null || !c.ymd) {
                return <span key={c.key} role="gridcell" className="h-[34px]" />
              }
              const ymd = c.ymd
              const future = ymd > today
              const isStart = preview?.from === ymd
              const isEnd = preview?.to === ymd
              const inRange = preview ? ymd >= preview.from && ymd <= preview.to : false
              const isToday = ymd === today
              return (
                <span
                  key={c.key}
                  role="gridcell"
                  aria-selected={inRange}
                  className={cn(
                    'relative grid h-[34px] place-items-center',
                    inRange && 'bg-[#FFEDD5]',
                    isStart && 'rounded-s-[9px]',
                    isEnd && 'rounded-e-[9px]',
                  )}
                >
                  <button
                    type="button"
                    ref={(el) => {
                      if (el) dayRefs.current.set(ymd, el)
                      else dayRefs.current.delete(ymd)
                    }}
                    data-day={ymd}
                    disabled={future}
                    tabIndex={ymd === focusYmd ? 0 : -1}
                    aria-label={ymd}
                    aria-disabled={future || undefined}
                    aria-current={isToday ? 'date' : undefined}
                    onClick={() => onDayClick(ymd)}
                    onMouseEnter={() => {
                      if (!future) setHoverYmd(ymd)
                    }}
                    onFocus={() => setFocusYmd(ymd)}
                    className={cn(
                      'relative z-[1] grid size-[34px] place-items-center rounded-[9px] text-[13px] outline-none', // typography-ignore
                      'focus-visible:ring-2 focus-visible:ring-[#1a1a1a]/25',
                      (isStart || isEnd) && 'bg-[#EA580C] font-semibold text-white',
                      isToday && !isStart && !isEnd && 'shadow-[inset_0_0_0_1.5px_#1a1a1a]',
                      future && 'cursor-not-allowed text-[#c4c4c4]', // typography-ignore
                    )}
                  >
                    {c.day}
                  </button>
                </span>
              )
            })}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-[#f0f0f0] pt-3">
          {/* typography-ignore */}
          <p className="text-[13px] text-[#666]">
            {selectedDays > 0 ? labels.daysSelected(selectedDays) : labels.daysSelected(0)}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="h-8 rounded-lg border border-[#e0e0e0] bg-white px-3.5 text-[13px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a1a]/20" // typography-ignore
              onClick={() => setOpen(false)}
            >
              {labels.cancel}
            </button>
            <button
              type="button"
              data-range-apply=""
              disabled={!canApply}
              className="h-8 rounded-lg bg-[#1a1a1a] px-3.5 text-[13px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a1a]/30 disabled:opacity-40" // typography-ignore
              onClick={applyCustom}
            >
              {labels.apply}
            </button>
          </div>
        </div>
      </div>
    </div>
  )

  const trigger = (
    <button
      type="button"
      disabled={disabled}
      aria-label={labels.select}
      aria-haspopup="dialog"
      aria-expanded={open}
      className={cn(
        'inline-flex h-[34px] shrink-0 items-center gap-2 rounded-[9px] border border-[#d9d9d9] bg-white px-3 text-[13px] font-semibold text-[#1a1a1a] outline-none', // typography-ignore
        'focus-visible:ring-2 focus-visible:ring-[#1a1a1a]/20',
        className,
      )}
    >
      {/* typography-ignore */}
      <Calendar className="size-[15px] text-[#555]" aria-hidden />
      <span className="whitespace-nowrap">{triggerLabel}</span>
      {customDays > 0 ? (
        <small className="font-medium text-[#777]">· {labels.days(customDays)}</small>
      ) : null}
    </button>
  )

  if (narrow) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <span onClick={() => !disabled && setOpen(true)}>{trigger}</span>
        <SheetContent side="bottom" className="max-h-[92vh] overflow-y-auto rounded-t-[14px] p-0" showCloseButton={false}>
          <SheetHeader className="sr-only">
            <SheetTitle>{labels.select}</SheetTitle>
          </SheetHeader>
          {body}
        </SheetContent>
      </Sheet>
    )
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
      }}
    >
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align={align}
        sideOffset={8}
        data-al-date-range=""
        className="w-[640px] overflow-hidden rounded-[14px] border border-[#e6e6e6] bg-white p-0 shadow-[0_12px_32px_-12px_rgba(0,0,0,.18)]"
      >
        {body}
      </PopoverContent>
    </Popover>
  )
}
