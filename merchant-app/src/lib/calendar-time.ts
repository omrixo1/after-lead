/* i18n-ignore-file — timezone IANA id + date math helpers, not UI copy. */
/** Africa/Tunis calendar helpers (Mon-first weeks). */
import { dateFormatter } from '@afterlead/shared'

export const CALENDAR_TZ = 'Africa/Tunis'

/** Tunisia has no DST (UTC+1 all year, as `tunisMidnight` assumes): plain arithmetic, no `Intl`. */
export function tunisParts(d: Date): { y: number; m: number; day: number; h: number; min: number } {
  const local = new Date(d.getTime() + 3_600_000)
  return {
    y: local.getUTCFullYear(),
    m: local.getUTCMonth() + 1,
    day: local.getUTCDate(),
    h: local.getUTCHours(),
    min: local.getUTCMinutes(),
  }
}

export function tunisDateKey(d: Date): string {
  const { y, m, day } = tunisParts(d)
  return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** Local Tunis midnight as a Date (UTC instant). */
export function tunisMidnight(y: number, m: number, day: number): Date {
  // Tunisia has no DST — UTC+1 year-round.
  return new Date(Date.UTC(y, m - 1, day, -1, 0, 0, 0))
}

export function startOfTunisDay(d: Date): Date {
  const { y, m, day } = tunisParts(d)
  return tunisMidnight(y, m, day)
}

export function addTunisDays(d: Date, n: number): Date {
  const { y, m, day } = tunisParts(d)
  return tunisMidnight(y, m, day + n)
}

/** Monday 00:00 Tunis of the week containing d. */
export function startOfTunisWeek(d: Date): Date {
  const start = startOfTunisDay(d)
  const weekday = new Date(start.getTime() + 3_600_000).getUTCDay()
  return addTunisDays(start, -((weekday + 6) % 7))
}

export function startOfTunisMonth(d: Date): Date {
  const { y, m } = tunisParts(d)
  return tunisMidnight(y, m, 1)
}

export function daysInTunisMonth(d: Date): number {
  const { y, m } = tunisParts(d)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

export function formatRangeLabel(from: Date, to: Date, locale: string): string {
  const a = tunisParts(from)
  const b = tunisParts(to)
  const monthFmt = dateFormatter(locale, { timeZone: CALENDAR_TZ, month: 'long' })
  if (a.y === b.y && a.m === b.m && a.day === b.day) {
    return dateFormatter(locale, {
      timeZone: CALENDAR_TZ,
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(from)
  }
  if (a.y === b.y && a.m === b.m) {
    return `${a.day} – ${b.day} ${monthFmt.format(from)} ${a.y}`
  }
  const full = dateFormatter(locale, {
    timeZone: CALENDAR_TZ,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  return `${full.format(from)} – ${full.format(to)}`
}

/** ISO week number (Mon-first) for a Tunis instant. */
export function isoWeekNumber(d: Date): number {
  const { y, m, day } = tunisParts(d)
  const utc = Date.UTC(y, m - 1, day)
  const date = new Date(utc)
  const dayNum = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  return Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
}

export const GRID_ROW_PX = 58

export function formatTimeHm(d: Date, locale: string): string {
  return dateFormatter(locale, {
    timeZone: CALENDAR_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d)
}

export const GRID_START_H = 7
export const GRID_END_H = 21
export const SLOT_MIN = 30

export function minutesFromGridStart(d: Date): number {
  const { h, min } = tunisParts(d)
  return (h - GRID_START_H) * 60 + min
}
