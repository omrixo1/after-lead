/** Inclusive working-day counter for HR leave (Mon–Sat params + holidays). */

import type { HrWorkingDay } from './hr-payroll-params'

const WEEKDAY_TO_KEY: HrWorkingDay[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

/** Parse YYYY-MM-DD as a UTC calendar date (no TZ shift). */
export function parseHrYmd(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1))
}

export function formatHrYmd(date: Date): string {
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  const d = String(date.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function hrWeekdayKey(date: Date): HrWorkingDay {
  return WEEKDAY_TO_KEY[date.getUTCDay()]!
}

/**
 * Count working days in [startYmd, endYmd] inclusive.
 * A day counts when its weekday is in `workingDays` and its YMD is not in `holidayYmds`.
 */
export function countHrWorkingDays(
  startYmd: string,
  endYmd: string,
  workingDays: readonly HrWorkingDay[],
  holidayYmds: readonly string[] = [],
): number {
  if (!startYmd || !endYmd) return 0
  const start = parseHrYmd(startYmd)
  const end = parseHrYmd(endYmd)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return 0

  const holidaySet = new Set(holidayYmds)
  const working = new Set(workingDays)
  let count = 0
  for (let d = new Date(start); d.getTime() <= end.getTime(); d.setUTCDate(d.getUTCDate() + 1)) {
    const ymd = formatHrYmd(d)
    if (holidaySet.has(ymd)) continue
    if (working.has(hrWeekdayKey(d))) count += 1
  }
  return count
}

/**
 * Apply half-day adjustments on an inclusive working-day count.
 * Each half-day flag subtracts 0.5 when the corresponding bound day is a working day.
 */
export function adjustHrWorkingDaysForHalfDays(
  fullDays: number,
  opts: { startHalfDay?: boolean; endHalfDay?: boolean } = {},
): number {
  let days = fullDays
  if (opts.startHalfDay && days > 0) days -= 0.5
  if (opts.endHalfDay && days > 0) days -= 0.5
  return Math.max(0, Math.round(days * 100) / 100)
}
