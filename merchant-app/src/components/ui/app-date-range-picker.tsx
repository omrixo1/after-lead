import { useMemo } from 'react'
import {
  DateRangePicker,
  type DateRangePickerLabels,
  type DateRangePickerValue,
  type DateRangePresetId,
  type DateRangeYmd,
} from '@afterlead/ui'

import { currentAppDateLocale } from '@/lib/date-format'
import { useI18n } from '@/lib/i18n'
import { useTenantTimeZone } from '@/lib/tenant-timezone'

function ymdUtc(ymd: string): Date {
  return new Date(`${ymd}T12:00:00Z`)
}

export function useDateRangeLabels(): DateRangePickerLabels {
  const { t } = useI18n()
  const locale = currentAppDateLocale()
  return useMemo(() => {
    const dayMonth = (ymd: string, withYear: boolean) =>
      ymdUtc(ymd).toLocaleDateString(locale, {
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
        ...(withYear ? { year: 'numeric' as const } : {}),
      })
    const yearNow = new Date().getUTCFullYear()
    return {
      select: t('period.select'),
      today: t('period.today'),
      yesterday: t('period.yesterday'),
      d7: t('period.7d'),
      d30: t('period.30d'),
      d90: t('period.90d'),
      month: t('period.month'),
      lastMonth: t('period.lastMonth'),
      custom: t('period.custom'),
      from: t('period.from'),
      to: t('period.to'),
      apply: t('period.apply'),
      cancel: t('common.cancel'),
      prevMonth: t('period.prevMonth'),
      nextMonth: t('period.nextMonth'),
      calendar: t('period.calendar'),
      days: (count) => (count === 1 ? t('period.days.one') : t('period.days', { count })),
      daysSelected: (count) =>
        count === 1 ? t('period.daysSelected.one') : t('period.daysSelected', { count }),
      weekdays: Array.from({ length: 7 }, (_, i) => {
        const d = new Date(Date.UTC(2024, 0, 1 + i))
        return d.toLocaleDateString(locale, { weekday: 'narrow', timeZone: 'UTC' })
      }),
      monthTitle: (year, month) =>
        new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(locale, {
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        }),
      presetHint: (from, to) => {
        if (from === to) return dayMonth(from, from.slice(0, 4) !== String(yearNow))
        const a = ymdUtc(from)
        const b = ymdUtc(to)
        const sameMonth = from.slice(0, 7) === to.slice(0, 7)
        if (sameMonth) {
          const monthPart = a.toLocaleDateString(locale, {
            month: 'short',
            timeZone: 'UTC',
            ...(from.slice(0, 4) !== String(yearNow) ? { year: 'numeric' as const } : {}),
          })
          return `${a.getUTCDate()} – ${b.getUTCDate()} ${monthPart}`
        }
        return `${dayMonth(from, false)} – ${dayMonth(to, to.slice(0, 4) !== String(yearNow))}`
      },
      futureDate: t('period.futureDate'),
      rangeLabel: (from, to) => {
        if (from === to) return dayMonth(from, from.slice(0, 4) !== String(yearNow))
        const a = ymdUtc(from)
        const b = ymdUtc(to)
        const sameMonth = from.slice(0, 7) === to.slice(0, 7)
        if (sameMonth) {
          const monthPart = a.toLocaleDateString(locale, {
            month: 'short',
            timeZone: 'UTC',
            ...(from.slice(0, 4) !== String(yearNow) ? { year: 'numeric' as const } : {}),
          })
          return `${a.getUTCDate()} – ${b.getUTCDate()} ${monthPart}`
        }
        return `${dayMonth(from, from.slice(0, 4) !== String(yearNow))} – ${dayMonth(to, to.slice(0, 4) !== String(yearNow))}`
      },
    }
  }, [locale, t])
}

export function AppDateRangePicker({
  value,
  onChange,
  presets,
  allowCustom = true,
  align,
  className,
  getRange,
  now,
}: {
  value: DateRangePickerValue
  onChange: (next: DateRangePickerValue) => void
  presets?: readonly DateRangePresetId[]
  allowCustom?: boolean
  align?: 'start' | 'end' | 'center'
  className?: string
  getRange?: (preset: DateRangePresetId, today: string) => DateRangeYmd
  now?: Date
}) {
  const labels = useDateRangeLabels()
  const timeZone = useTenantTimeZone()
  return (
    <DateRangePicker
      value={value}
      onChange={onChange}
      presets={presets}
      allowCustom={allowCustom}
      timeZone={timeZone}
      labels={labels}
      align={align}
      className={className}
      getRange={getRange}
      now={now}
      locale={currentAppDateLocale()}
    />
  )
}
