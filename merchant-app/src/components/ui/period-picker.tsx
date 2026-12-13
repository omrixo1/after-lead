import { useMemo, useState } from 'react'
import { Calendar, Check, ChevronLeft, ChevronRight } from 'lucide-react'

import { useBelowMd } from '@/components/layout/use-breakpoint'
import { Button } from '@/components/ui/button'
import {
  CalendarMonth,
  parseYmd,
  startOfMonth,
  toYmd,
} from '@/components/ui/date-picker'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { currentAppDateLocale } from '@/lib/date-format'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { tunisToday } from '@/lib/tunis-day'
import { cn } from '@/lib/utils'

/** Shared period keys across Accueil / Commandes / Analytique / Expédition. */
export type PeriodPresetKey =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | '90d'
  | 'month'
  | 'lastMonth'
  | 'custom'

export type PeriodValue = {
  preset: PeriodPresetKey
  from?: string
  to?: string
}

export type PeriodRange = { from: string; to: string }

const LABEL_KEY: Record<PeriodPresetKey, MessageKey> = {
  today: 'period.today',
  yesterday: 'period.yesterday',
  '7d': 'period.7d',
  '30d': 'period.30d',
  '90d': 'period.90d',
  month: 'period.month',
  lastMonth: 'period.lastMonth',
  custom: 'period.custom',
}

/** Trigger classes shared with compare / boutique controls in analytics header. */
export const PERIOD_TRIGGER_SM =
  'h-8 shrink-0 gap-2 rounded-lg border-0 bg-surface-secondary px-3 font-medium text-foreground shadow-none hover:bg-surface-fill'

export const PERIOD_TRIGGER_MD =
  'h-auto min-h-10 self-stretch shrink-0 gap-2 rounded-lg border-0 bg-surface-secondary px-4 font-medium text-foreground shadow-none hover:bg-surface-fill'

function shiftYmd(ymd: string, delta: number): string {
  const d = parseYmd(ymd)
  if (!d) return ymd
  d.setDate(d.getDate() + delta)
  return toYmd(d)
}

function firstOfMonth(ymd: string): string {
  const d = parseYmd(ymd)
  if (!d) return ymd
  return toYmd(new Date(d.getFullYear(), d.getMonth(), 1))
}

function lastOfMonth(ymd: string): string {
  const d = parseYmd(ymd)
  if (!d) return ymd
  return toYmd(new Date(d.getFullYear(), d.getMonth() + 1, 0))
}

/** Default Tunis calendar ranges (dashboard / analytics inclusive windows). */
export function defaultPeriodRange(preset: PeriodPresetKey, today = tunisToday()): PeriodRange {
  switch (preset) {
    case 'today':
      return { from: today, to: today }
    case 'yesterday': {
      const y = shiftYmd(today, -1)
      return { from: y, to: y }
    }
    case '7d':
      return { from: shiftYmd(today, -6), to: today }
    case '30d':
      return { from: shiftYmd(today, -29), to: today }
    case '90d':
      return { from: shiftYmd(today, -89), to: today }
    case 'month':
      return { from: firstOfMonth(today), to: today }
    case 'lastMonth': {
      const prev = shiftYmd(firstOfMonth(today), -1)
      return { from: firstOfMonth(prev), to: lastOfMonth(prev) }
    }
    case 'custom':
      return { from: today, to: today }
  }
}

/** « 4 – 10 déc. » / « 28 nov. – 3 déc. » / year only when ≠ current year. */
export function formatPeriodRangeLabel(from: string, to: string, now = new Date()): string {
  const a = parseYmd(from)
  const b = parseYmd(to)
  if (!a || !b) return ''
  const locale = currentAppDateLocale()
  const yearNow = now.getFullYear()
  const sameDay = from === to
  const sameMonth = a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()
  const sameYear = a.getFullYear() === b.getFullYear()
  const showYearA = a.getFullYear() !== yearNow
  const showYearB = b.getFullYear() !== yearNow

  const dayMonth = (d: Date, withYear: boolean) =>
    d.toLocaleDateString(locale, {
      day: 'numeric',
      month: 'short',
      ...(withYear ? { year: 'numeric' as const } : {}),
    })

  if (sameDay) return dayMonth(a, showYearA)
  if (sameMonth) {
    const monthPart = a.toLocaleDateString(locale, {
      month: 'short',
      ...(showYearA ? { year: 'numeric' as const } : {}),
    })
    return `${a.getDate()} – ${b.getDate()} ${monthPart}`
  }
  if (sameYear) {
    return `${dayMonth(a, false)} – ${dayMonth(b, showYearB)}`
  }
  return `${dayMonth(a, true)} – ${dayMonth(b, true)}`
}

function ymdToDmy(ymd: string): string {
  const d = parseYmd(ymd)
  if (!d) return ''
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  return `${dd}/${mm}/${d.getFullYear()}`
}

function dmyToYmd(raw: string): string | null {
  const m = raw.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
  if (!m) return null
  const day = Number(m[1])
  const month = Number(m[2])
  const year = Number(m[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const dt = new Date(year, month - 1, day)
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) return null
  return toYmd(dt)
}

function normalizeRange(a: string, b: string): PeriodRange {
  return a <= b ? { from: a, to: b } : { from: b, to: a }
}

function inInclusiveRange(ymd: string, from: string, to: string): boolean {
  const lo = from <= to ? from : to
  const hi = from <= to ? to : from
  return ymd >= lo && ymd <= hi
}

/**
 * App-wide period selector: secondary trigger + radio list; optional custom range
 * slides to a dual-month calendar (no native `type="date"`).
 */
export function PeriodPicker({
  presets,
  value,
  onChange,
  allowCustom = false,
  align = 'start',
  size = 'md',
  className,
  getRange = defaultPeriodRange,
  ariaLabel,
  placeholder,
}: {
  presets: readonly PeriodPresetKey[]
  value: PeriodValue
  onChange: (next: PeriodValue) => void
  allowCustom?: boolean
  align?: 'start' | 'end' | 'center'
  size?: 'sm' | 'md'
  className?: string
  /** Override date windows (e.g. Expédition ends yesterday). */
  getRange?: (preset: PeriodPresetKey) => PeriodRange
  ariaLabel?: string
  /** Shown when custom is selected but from/to are empty. */
  placeholder?: string
}) {
  const { t } = useI18n()
  const isNarrow = useBelowMd()
  const [open, setOpen] = useState(false)
  const [panel, setPanel] = useState<'list' | 'custom'>('list')
  const [draftFrom, setDraftFrom] = useState('')
  const [draftTo, setDraftTo] = useState('')
  const [hoverYmd, setHoverYmd] = useState<string | null>(null)
  const [pickingEnd, setPickingEnd] = useState(false)
  const [leftMonth, setLeftMonth] = useState(() => startOfMonth(new Date()))
  const [fromText, setFromText] = useState('')
  const [toText, setToText] = useState('')

  const listKeys = useMemo(
    () => presets.filter((k) => k !== 'custom') as PeriodPresetKey[],
    [presets],
  )

  const triggerLabel = useMemo(() => {
    if (value.preset === 'custom' && value.from && value.to) {
      return formatPeriodRangeLabel(value.from, value.to)
    }
    if (value.preset === 'custom') return placeholder ?? t('period.custom')
    return t(LABEL_KEY[value.preset])
  }, [value, t, placeholder])

  function openCustom(seed?: PeriodRange) {
    const base =
      seed ??
      (value.from && value.to
        ? { from: value.from, to: value.to }
        : getRange(value.preset === 'custom' ? '30d' : value.preset))
    setDraftFrom(base.from)
    setDraftTo(base.to)
    setFromText(ymdToDmy(base.from))
    setToText(ymdToDmy(base.to))
    setPickingEnd(false)
    setHoverYmd(null)
    setLeftMonth(startOfMonth(parseYmd(base.from) ?? new Date()))
    setPanel('custom')
  }

  function resetToList() {
    setPanel('list')
    setPickingEnd(false)
    setHoverYmd(null)
  }

  const previewTo = pickingEnd && hoverYmd ? hoverYmd : draftTo
  const rangePreview = draftFrom && previewTo ? normalizeRange(draftFrom, previewTo) : null

  function onDayClick(ymd: string) {
    if (!pickingEnd || !draftFrom) {
      setDraftFrom(ymd)
      setDraftTo(ymd)
      setFromText(ymdToDmy(ymd))
      setToText(ymdToDmy(ymd))
      setPickingEnd(true)
      return
    }
    const next = normalizeRange(draftFrom, ymd)
    setDraftFrom(next.from)
    setDraftTo(next.to)
    setFromText(ymdToDmy(next.from))
    setToText(ymdToDmy(next.to))
    setPickingEnd(false)
    setHoverYmd(null)
  }

  function applyCustom() {
    if (!draftFrom || !draftTo) return
    const next = normalizeRange(draftFrom, draftTo)
    onChange({ preset: 'custom', from: next.from, to: next.to })
    setOpen(false)
    resetToList()
  }

  function dayTone(ymd: string): string {
    const selectedEdge = ymd === draftFrom || ymd === draftTo
    const inRange = rangePreview ? inInclusiveRange(ymd, rangePreview.from, rangePreview.to) : false
    if (selectedEdge) {
      return 'bg-neutral-900 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900'
    }
    if (inRange) {
      return 'bg-neutral-200 font-medium text-foreground dark:bg-white/15'
    }
    return 'hover:bg-neutral-100 dark:hover:bg-white/10'
  }

  const rightMonth = new Date(leftMonth.getFullYear(), leftMonth.getMonth() + 1, 1)

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) resetToList()
        if (next && value.preset === 'custom' && allowCustom) {
          openCustom(
            value.from && value.to ? { from: value.from, to: value.to } : undefined,
          )
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-label={ariaLabel ?? t('period.select')}
          className={cn(size === 'sm' ? PERIOD_TRIGGER_SM : PERIOD_TRIGGER_MD, className)}
        >
          <Calendar className="size-3.5 opacity-70" aria-hidden />
          <span className="whitespace-nowrap">{triggerLabel}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align={align}
        sideOffset={6}
        className={cn(
          'overflow-hidden rounded-xl p-1 shadow-pop transition-[width] duration-200',
          panel === 'list' ? 'w-80' : isNarrow ? 'w-[min(100vw-1.5rem,20rem)]' : 'w-[min(100vw-1.5rem,36rem)]',
        )}
      >
        <div
          className="flex transition-transform duration-200 ease-out"
          style={{
            width: '200%',
            transform: panel === 'list' ? 'translateX(0)' : 'translateX(-50%)',
          }}
        >
          <div className="w-1/2 shrink-0">
            <div role="radiogroup" aria-label={ariaLabel ?? t('period.select')} className="flex flex-col">
              {listKeys.map((key) => {
                const selected = value.preset === key
                const range = getRange(key)
                const hint = formatPeriodRangeLabel(range.from, range.to)
                return (
                  <Button
                    key={key}
                    type="button"
                    variant="tertiary"
                    size="sm"
                    role="radio"
                    aria-checked={selected}
                    data-al-item=""
                    onClick={() => {
                      onChange({ preset: key, from: range.from, to: range.to })
                      setOpen(false)
                    }}
                    className={cn(
                      'relative h-auto flex-col items-start gap-0.5 rounded-lg px-3 py-2.5 pe-9 text-start font-normal',
                      selected ? 'bg-surface-secondary' : 'hover:bg-surface-secondary/70',
                    )}
                  >
                    <span className="text-sm font-medium leading-5 text-foreground">
                      {t(LABEL_KEY[key])}
                    </span>
                    <span className="text-xs font-normal leading-4 text-muted-foreground">{hint}</span>
                    {selected ? (
                      <Check className="absolute end-3 top-1/2 size-4 -translate-y-1/2 text-foreground" aria-hidden />
                    ) : null}
                  </Button>
                )
              })}
              {allowCustom ? (
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  role="radio"
                  aria-checked={value.preset === 'custom'}
                  data-al-item=""
                  onClick={() => openCustom()}
                  className={cn(
                    'relative h-auto flex-col items-start gap-0.5 rounded-lg px-3 py-2.5 pe-9 text-start font-normal',
                    value.preset === 'custom' ? 'bg-surface-secondary' : 'hover:bg-surface-secondary/70',
                  )}
                >
                  <span className="text-sm font-medium leading-5 text-foreground">
                    {t('period.custom')}
                  </span>
                  <span className="text-xs font-normal leading-4 text-muted-foreground">
                    {value.preset === 'custom' && value.from && value.to
                      ? formatPeriodRangeLabel(value.from, value.to)
                      : t('period.custom.hint')}
                  </span>
                  {value.preset === 'custom' ? (
                    <Check className="absolute end-3 top-1/2 size-4 -translate-y-1/2 text-foreground" aria-hidden />
                  ) : null}
                </Button>
              ) : null}
            </div>
          </div>

          <div className="flex w-1/2 shrink-0 flex-col gap-2 p-2">
            <div className={cn('grid gap-3', isNarrow ? 'grid-cols-1' : 'grid-cols-2')}>
              <CalendarMonth
                cursor={leftMonth}
                showNav
                onCursorChange={(next) => setLeftMonth(startOfMonth(next))}
                onDayClick={onDayClick}
                onDayHover={setHoverYmd}
                dayClassName={(ymd) => dayTone(ymd)}
              />
              {!isNarrow ? (
                <CalendarMonth
                  cursor={rightMonth}
                  showNav={false}
                  onDayClick={onDayClick}
                  onDayHover={setHoverYmd}
                  dayClassName={(ymd) => dayTone(ymd)}
                />
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">{t('period.start')}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="dd/mm/yyyy"
                  value={fromText}
                  onChange={(e) => {
                    const raw = e.target.value
                    setFromText(raw)
                    const ymd = dmyToYmd(raw)
                    if (ymd) {
                      setDraftFrom(ymd)
                      setLeftMonth(startOfMonth(parseYmd(ymd)!))
                    }
                  }}
                  className="h-8 rounded-lg border-0 bg-surface-secondary px-2.5 text-sm tabular-nums text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">{t('period.end')}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="dd/mm/yyyy"
                  value={toText}
                  onChange={(e) => {
                    const raw = e.target.value
                    setToText(raw)
                    const ymd = dmyToYmd(raw)
                    if (ymd) setDraftTo(ymd)
                  }}
                  className="h-8 rounded-lg border-0 bg-surface-secondary px-2.5 text-sm tabular-nums text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-1.5 pt-1">
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={() => {
                  resetToList()
                }}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={!draftFrom || !draftTo}
                onClick={applyCustom}
              >
                {t('period.apply')}
              </Button>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}

const FR_MONTH = 'fr-TN'

export function formatMonthPeriodLabel(ym: string, locale = FR_MONTH): string {
  const [y, m] = ym.split('-').map(Number)
  if (!y || !m) return ym
  return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' })
}

/** Month-only PeriodPicker (payroll). Labels in French; no native `<input type="month">`. */
export function MonthPeriodPicker({
  value,
  onChange,
  align = 'end',
  size = 'sm',
  className,
  ariaLabel,
}: {
  /** YYYY-MM */
  value: string
  onChange: (ym: string) => void
  align?: 'start' | 'end' | 'center'
  size?: 'sm' | 'md'
  className?: string
  ariaLabel?: string
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [y, m] = value.split('-').map(Number)
  const year = y || new Date().getFullYear()
  const month = m || 1
  const [viewYear, setViewYear] = useState(year)

  const triggerClass = size === 'sm' ? PERIOD_TRIGGER_SM : PERIOD_TRIGGER_MD

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setViewYear(year)
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          className={cn(triggerClass, className)}
          aria-label={ariaLabel ?? t('hr.payroll.period')}
        >
          <Calendar className="size-3.5 text-content-secondary" aria-hidden />
          <span className="capitalize">{formatMonthPeriodLabel(value)}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align={align} className="w-56 min-w-56 p-3">
        <div className="mb-2 flex items-center justify-between">
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            aria-label={t('period.prevYear')}
            onClick={() => setViewYear((v) => v - 1)}
          >
            <ChevronLeft className="size-3.5" aria-hidden />
          </Button>
          <span className="text-body-sm font-medium tabular-nums text-content">{viewYear}</span>
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            aria-label={t('period.nextYear')}
            onClick={() => setViewYear((v) => v + 1)}
          >
            <ChevronRight className="size-3.5" aria-hidden />
          </Button>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {Array.from({ length: 12 }, (_, i) => {
            const ym = `${viewYear}-${String(i + 1).padStart(2, '0')}`
            const selected = i + 1 === month && viewYear === year
            const label = new Date(viewYear, i, 1).toLocaleDateString(FR_MONTH, { month: 'short' })
            return (
              <button
                key={ym}
                type="button"
                className={cn(
                  'h-8 rounded-lg px-1 text-body-sm capitalize text-content hover:bg-surface-fill',
                  selected && 'bg-primary/10 font-medium text-primary',
                )}
                onClick={() => {
                  onChange(ym)
                  setOpen(false)
                }}
              >
                {label}
              </button>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
