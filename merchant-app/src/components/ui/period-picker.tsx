import { useState } from 'react'
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react'
import { rangeForPreset, type DateRangePresetId } from '@afterlead/ui'

import { Button } from '@/components/ui/button'
import { parseYmd } from '@/components/ui/date-picker'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { AppDateRangePicker } from '@/components/ui/app-date-range-picker'
import { currentAppDateLocale } from '@/lib/date-format'
import { useI18n } from '@/lib/i18n'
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

/** Trigger classes shared with compare / boutique controls in analytics header. */
export const PERIOD_TRIGGER_SM =
  'h-8 shrink-0 gap-2 rounded-lg border-0 bg-surface-secondary px-3 font-medium text-foreground shadow-none hover:bg-surface-fill'

export const PERIOD_TRIGGER_MD =
  'h-auto min-h-10 self-stretch shrink-0 gap-2 rounded-lg border-0 bg-surface-secondary px-4 font-medium text-foreground shadow-none hover:bg-surface-fill'

/** Default calendar ranges in the tenant zone (Africa/Tunis unless overridden). */
export function defaultPeriodRange(preset: PeriodPresetKey, today = tunisToday()): PeriodRange {
  return rangeForPreset(preset as DateRangePresetId, today)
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

/**
 * App-wide period selector. Renders the shared DateRangePicker.
 */
export function PeriodPicker({
  presets,
  value,
  onChange,
  allowCustom = false,
  align = 'start',
  className,
  getRange = defaultPeriodRange,
  ariaLabel,
}: {
  presets: readonly PeriodPresetKey[]
  value: PeriodValue
  onChange: (next: PeriodValue) => void
  allowCustom?: boolean
  align?: 'start' | 'end' | 'center'
  size?: 'sm' | 'md'
  className?: string
  getRange?: (preset: PeriodPresetKey, today?: string) => PeriodRange
  ariaLabel?: string
  placeholder?: string
}) {
  const fallback = getRange(value.preset === 'custom' ? 'today' : value.preset)
  const from = value.from || fallback.from
  const to = value.to || fallback.to
  void ariaLabel

  return (
    <AppDateRangePicker
      className={className}
      align={align}
      allowCustom={allowCustom}
      presets={presets.filter((p) => p !== 'custom')}
      value={{ preset: value.preset, from, to }}
      getRange={(preset, today) => getRange(preset, today)}
      onChange={(next) => onChange({ preset: next.preset, from: next.from, to: next.to })}
    />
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
