import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  inferPreset,
  isYmd,
  rangeForPreset,
  ymdInTimeZone,
  type DateRangePickerValue,
  type DateRangePresetId,
} from '@afterlead/ui'

import { useTenantTimeZone } from '@/lib/tenant-timezone'

export const DATE_RANGE_URL_PRESETS: DateRangePresetId[] = [
  'today',
  'yesterday',
  '7d',
  '30d',
  '90d',
  'month',
  'lastMonth',
]

/** Read `?from=&to=` (or the default preset) as a picker value. */
export function readDateRangeFromParams(
  params: URLSearchParams,
  today: string,
  defaultPreset: DateRangePresetId = 'today',
): DateRangePickerValue {
  const from = params.get('from')
  const to = params.get('to')
  if (isYmd(from) && isYmd(to)) {
    const range = from <= to ? { from, to } : { from: to, to: from }
    return { preset: inferPreset(range.from, range.to, today, DATE_RANGE_URL_PRESETS), ...range }
  }
  const range = rangeForPreset(defaultPreset, today)
  return { preset: defaultPreset, ...range }
}

/** Write the chosen range into search params, keeping unrelated keys. */
export function applyDateRangeToParams(
  prev: URLSearchParams,
  next: DateRangePickerValue,
): URLSearchParams {
  const p = new URLSearchParams(prev)
  p.set('from', next.from)
  p.set('to', next.to)
  p.delete('kpiPeriod')
  return p
}

/** Persist a page period as `?from=YYYY-MM-DD&to=YYYY-MM-DD`. */
export function useDateRangeUrl(
  defaultPreset: DateRangePresetId = 'today',
): [DateRangePickerValue, (next: DateRangePickerValue) => void] {
  const timeZone = useTenantTimeZone()
  const today = ymdInTimeZone(new Date(), timeZone)
  const [params, setParams] = useSearchParams()

  const value = useMemo<DateRangePickerValue>(
    () => readDateRangeFromParams(params, today, defaultPreset),
    [params, today, defaultPreset],
  )

  const setValue = useCallback(
    (next: DateRangePickerValue) => {
      setParams((prev) => applyDateRangeToParams(prev, next), { replace: true })
    },
    [setParams],
  )

  return [value, setValue]
}
