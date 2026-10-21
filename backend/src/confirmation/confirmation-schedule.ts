import type { RecallPreset, TenantConfirmationSettingsDto } from './confirmation.types'

function parseHm(hm: string): { h: number; m: number } {
  const [h, m] = hm.split(':').map((x) => Number(x))
  return { h: Number.isFinite(h) ? h : 9, m: Number.isFinite(m) ? m : 0 }
}

/** Toute la journée : 00:00 → 24:00 (ou 23:59). */
export function isWorkdayAllDay(settings: Pick<TenantConfirmationSettingsDto, 'workdayStart' | 'workdayEnd'>) {
  const start = parseHm(settings.workdayStart || '09:00')
  const end = parseHm(settings.workdayEnd || '18:00')
  const startMins = start.h * 60 + start.m
  const endMins = end.h * 60 + end.m
  return startMins === 0 && endMins >= 23 * 60 + 59
}

/** Interprète une date dans le fuseau tenant (approximation via Intl). */
export function zonedParts(date: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat('en-GB-u-ca-gregory-nu-latn', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]))
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour === '24' ? '0' : parts.hour),
    minute: Number(parts.minute),
  }
}

/** Construit un Instant approximatif pour Y-M-D H:M dans timeZone (offset via format). */
export function zonedDateTime(
  timeZone: string,
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date {
  // Itération légère pour trouver l’UTC correspondant
  let guess = new Date(Date.UTC(year, month - 1, day, hour, minute))
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(guess, timeZone)
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute)
    const want = Date.UTC(year, month - 1, day, hour, minute)
    guess = new Date(guess.getTime() + (want - asUtc))
  }
  return guess
}

export function addMinutesClampedToWorkday(
  from: Date,
  minutes: number,
  settings: TenantConfirmationSettingsDto,
): Date {
  const raw = new Date(from.getTime() + minutes * 60_000)
  return clampToWorkingHours(raw, settings)
}

export function clampToWorkingHours(date: Date, settings: TenantConfirmationSettingsDto): Date {
  if (isWorkdayAllDay(settings)) return date

  const tz = settings.timezone || 'Africa/Tunis'
  const start = parseHm(settings.workdayStart || '09:00')
  const end = parseHm(settings.workdayEnd || '18:00')
  const p = zonedParts(date, tz)
  const mins = p.hour * 60 + p.minute
  const startMins = start.h * 60 + start.m
  const endMins = end.h * 60 + end.m

  if (mins >= startMins && mins < endMins) return date

  // Après la fin → lendemain matin
  if (mins >= endMins) {
    const next = new Date(date.getTime() + 24 * 60 * 60 * 1000)
    const n = zonedParts(next, tz)
    return zonedDateTime(tz, n.year, n.month, n.day, start.h, start.m)
  }
  // Avant le début → ce matin
  return zonedDateTime(tz, p.year, p.month, p.day, start.h, start.m)
}

export function resolveRecallAt(
  preset: RecallPreset | undefined,
  customIso: string | undefined,
  now: Date,
  settings: TenantConfirmationSettingsDto,
): Date {
  const tz = settings.timezone || 'Africa/Tunis'
  if (preset === 'custom' && customIso) {
    return clampToWorkingHours(new Date(customIso), settings)
  }
  if (preset === '15m') return addMinutesClampedToWorkday(now, 15, settings)
  if (preset === '30m') return addMinutesClampedToWorkday(now, 30, settings)
  if (preset === '1h') return addMinutesClampedToWorkday(now, 60, settings)
  if (preset === '2h') return addMinutesClampedToWorkday(now, 120, settings)
  if (preset === 'tonight_18') {
    // « Ce soir » = 1 h avant la fin des horaires d’appel (Réglages → Confirmation).
    const start = parseHm(settings.workdayStart || '09:00')
    const end = parseHm(settings.workdayEnd || '18:00')
    const startMins = start.h * 60 + start.m
    const targetMins = Math.max(startMins, end.h * 60 + end.m - 60)
    const th = Math.floor(targetMins / 60)
    const tm = targetMins % 60
    const p = zonedParts(now, tz)
    let target = zonedDateTime(tz, p.year, p.month, p.day, th, tm)
    if (target.getTime() <= now.getTime()) {
      const next = new Date(now.getTime() + 24 * 60 * 60 * 1000)
      const n = zonedParts(next, tz)
      target = zonedDateTime(tz, n.year, n.month, n.day, th, tm)
    }
    return clampToWorkingHours(target, settings)
  }
  if (preset === 'tomorrow_morning' || preset === 'tomorrow_10') {
    // « Demain matin » = début des horaires d’appel (l’ancien preset 9:00/10:00 est aligné).
    const start = parseHm(settings.workdayStart || '09:00')
    const next = new Date(now.getTime() + 24 * 60 * 60 * 1000)
    const n = zonedParts(next, tz)
    return zonedDateTime(tz, n.year, n.month, n.day, start.h, start.m)
  }
  if (preset === 'tomorrow_afternoon') {
    const next = new Date(now.getTime() + 24 * 60 * 60 * 1000)
    const n = zonedParts(next, tz)
    return zonedDateTime(tz, n.year, n.month, n.day, 14, 0)
  }
  return addMinutesClampedToWorkday(now, 60, settings)
}
