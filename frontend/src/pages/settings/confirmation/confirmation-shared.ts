/** Constantes et helpers partagés des sous-pages Confirmation. */

export const MANAGERS = new Set(['OWNER', 'TENANT_ADMIN'])

export const CONFIRMATION_TIMEZONES = [
  { value: 'Africa/Tunis', label: 'Tunis (UTC+1)' },
  { value: 'Africa/Algiers', label: 'Alger (UTC+1)' },
  { value: 'Africa/Casablanca', label: 'Casablanca (UTC+0/+1)' },
  { value: 'Africa/Tripoli', label: 'Tripoli (UTC+2)' },
  { value: 'Europe/Paris', label: 'Paris (UTC+1/+2)' },
  { value: 'Europe/Brussels', label: 'Bruxelles (UTC+1/+2)' },
  { value: 'Europe/London', label: 'Londres (UTC+0/+1)' },
  { value: 'UTC', label: 'UTC' },
] as const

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
