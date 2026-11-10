/** Constantes et helpers partagés des sous-pages Confirmation. */
import { TUNIS_TIME_ZONE } from '@/lib/date-format'
import type { MessageKey } from '@/lib/i18n'

export const MANAGERS = new Set(['OWNER', 'TENANT_ADMIN'])

export const CONFIRMATION_TIMEZONES: ReadonlyArray<{ value: string; labelKey: MessageKey }> = [
  { value: TUNIS_TIME_ZONE, labelKey: 'confirmationSettings.tz.tunis' },
  { value: 'Africa/Algiers', labelKey: 'confirmationSettings.tz.algiers' },
  { value: 'Africa/Casablanca', labelKey: 'confirmationSettings.tz.casablanca' },
  { value: 'Africa/Tripoli', labelKey: 'confirmationSettings.tz.tripoli' },
  { value: 'Europe/Paris', labelKey: 'confirmationSettings.tz.paris' },
  { value: 'Europe/Brussels', labelKey: 'confirmationSettings.tz.brussels' },
  { value: 'Europe/London', labelKey: 'confirmationSettings.tz.london' },
  { value: 'UTC', labelKey: 'confirmationSettings.tz.utc' },
]

export const ALL_DAY_START = '00:00'
export const ALL_DAY_END = '24:00'
export const DEFAULT_RANGE_START = '09:00'
export const DEFAULT_RANGE_END = '18:00'

export function isWorkdayAllDay(start: string, end: string) {
  const norm = (hm: string) => {
    const [h, m] = hm.split(':').map((x) => Number(x))
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0)
  }
  return norm(start) === 0 && norm(end) >= 23 * 60 + 59
}

/** Ancres legacy → sous-page. */
export const CONFIRMATION_HASH_REDIRECT: Record<string, string> = {
  points: 'points',
  upsell: 'points',
  primes: 'points',
  horaires: 'horaires',
  hours: 'horaires',
  workday: 'horaires',
  calls: 'horaires',
  file: 'file',
  queue: 'file',
  dispatch: 'file',
  attribution: 'file',
  assignment: 'file',
  repartition: 'file',
  resultats: 'resultats',
  outcomes: 'resultats',
  priorisation: 'priorisation',
  priority: 'priorisation',
  agent: 'priorisation',
  agents: 'priorisation',
}
