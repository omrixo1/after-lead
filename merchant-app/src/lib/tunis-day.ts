// i18n-ignore-file — technical values (time zone, media query), never rendered as text.
import { dateFormatter } from '@afterlead/shared'

import { currentAppDateLocale } from '@/lib/date-format'

const TUNIS = 'Africa/Tunis'

/** Two-column layout of the Expédition page (the right column becomes a bottom sheet below it). */
export const EXPEDITION_WIDE_QUERY = '(min-width: 1280px)'

/** Africa/Tunis calendar day (« 2026-11-30 »): the day a parcel is sent, whatever the browser's time zone. */
export function tunisToday(now = new Date()): string {
  return dateFormatter('en-CA', { timeZone: TUNIS }).format(now)
}

export function isTunisToday(iso: string): boolean {
  const d = new Date(iso)
  return !Number.isNaN(d.getTime()) && tunisToday(d) === tunisToday()
}

/** « 30 nov. »: a Tunis day (« 2026-11-30 ») or a moment, in the user's language. */
export function shortDate(value: string): string {
  const d = new Date(value.length === 10 ? `${value}T12:00:00+01:00` : value)
  if (Number.isNaN(d.getTime())) return '—'
  return dateFormatter(currentAppDateLocale(), { day: 'numeric', month: 'short', timeZone: TUNIS }).format(d)
}
