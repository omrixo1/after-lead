// i18n-ignore-file — date maths on « YYYY-MM-DD » days, nothing rendered.
import { tunisToday } from '@/lib/tunis-day'

/** Same rules as the API: from tomorrow, at most 30 days ahead, never a Sunday. */
export const SCHEDULE_MAX_DAYS = 30

export type ScheduleDayError = 'invalid' | 'past' | 'tooFar' | 'sunday'

export type SchedulePresetId = 'tomorrow' | 'in3' | 'in4' | 'nextMonday'

function toUtc(day: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
  const d = new Date(`${day}T00:00:00Z`)
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== day ? null : d
}

export function addDays(day: string, n: number): string {
  const d = toUtc(day)
  if (!d) return day
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export function isSunday(day: string): boolean {
  return toUtc(day)?.getUTCDay() === 0
}

export function scheduleBounds(today = tunisToday()): { min: string; max: string } {
  return { min: addDays(today, 1), max: addDays(today, SCHEDULE_MAX_DAYS) }
}

export function validateScheduleDay(day: string, today = tunisToday()): ScheduleDayError | null {
  if (!toUtc(day)) return 'invalid'
  const { min, max } = scheduleBounds(today)
  if (day < min) return 'past'
  if (day > max) return 'tooFar'
  if (isSunday(day)) return 'sunday'
  return null
}

/** Chips of the « Livrer plus tard » panel, in display order. */
export function schedulePresets(today = tunisToday()): Array<{ id: SchedulePresetId; day: string }> {
  const dow = toUtc(today)?.getUTCDay() ?? 1
  const toNextMonday = (8 - dow) % 7 || 7
  return [
    { id: 'tomorrow', day: addDays(today, 1) },
    { id: 'in3', day: addDays(today, 3) },
    { id: 'in4', day: addDays(today, 4) },
    { id: 'nextMonday', day: addDays(today, toNextMonday) },
  ]
}
