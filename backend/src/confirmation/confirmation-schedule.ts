import {
  ALL_WEEKDAY_KEYS,
  type ExceptionOpening,
  type RecallPreset,
  type TenantConfirmationSettingsDto,
  type WeekdayKey,
} from './confirmation.types'

function parseHm(hm: string): { h: number; m: number } {
  const [h, m] = hm.split(':').map((x) => Number(x))
  return { h: Number.isFinite(h) ? h : 9, m: Number.isFinite(m) ? m : 0 }
}

const WEEKDAY_FROM_SHORT: Record<string, WeekdayKey> = {
  Mon: 'mon',
  Tue: 'tue',
  Wed: 'wed',
  Thu: 'thu',
  Fri: 'fri',
  Sat: 'sat',
  Sun: 'sun',
}

export function weekdayKey(date: Date, timeZone: string): WeekdayKey {
  const short = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(date)
  return WEEKDAY_FROM_SHORT[short] ?? 'mon'
}

export function calendarDateKey(date: Date, timeZone: string): string {
  const p = zonedParts(date, timeZone)
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}

function normalizeWorkDays(raw: unknown): WeekdayKey[] {
  if (!Array.isArray(raw) || raw.length === 0) return [...ALL_WEEKDAY_KEYS]
  const allowed = new Set(ALL_WEEKDAY_KEYS)
  const out = raw.filter((d): d is WeekdayKey => typeof d === 'string' && allowed.has(d as WeekdayKey))
  return out.length ? [...new Set(out)] : [...ALL_WEEKDAY_KEYS]
}

function normalizeClosedDates(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return [
    ...new Set(
      raw.filter(
        (d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d),
      ),
    ),
  ].sort()
}

function normalizeExceptionOpenings(raw: unknown): ExceptionOpening[] {
  if (!Array.isArray(raw)) return []
  const out: ExceptionOpening[] = []
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue
    const date = (row as { date?: unknown }).date
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    const start = (row as { start?: unknown }).start
    const end = (row as { end?: unknown }).end
    out.push({
      date,
      ...(typeof start === 'string' && /^\d{2}:\d{2}$/.test(start) ? { start } : {}),
      ...(typeof end === 'string' && /^\d{2}:\d{2}$/.test(end) ? { end } : {}),
    })
  }
  return out
}

export function normalizeCallHoursFields(input: {
  workDays?: unknown
  closedDates?: unknown
  exceptionOpenings?: unknown
}): Pick<TenantConfirmationSettingsDto, 'workDays' | 'closedDates' | 'exceptionOpenings'> {
  return {
    workDays: normalizeWorkDays(input.workDays),
    closedDates: normalizeClosedDates(input.closedDates),
    exceptionOpenings: normalizeExceptionOpenings(input.exceptionOpenings),
  }
}

function minsInWindow(mins: number, start: { h: number; m: number }, end: { h: number; m: number }) {
  const startMins = start.h * 60 + start.m
  let endMins = end.h * 60 + end.m
  if (endMins >= 23 * 60 + 59) endMins = 24 * 60
  if (startMins === 0 && endMins >= 24 * 60 - 1) return true
  return mins >= startMins && mins < endMins
}

/**
 * Hard gate : session / prochaine commande seulement dans la fenêtre d’appel.
 * Priorité : ouverture exceptionnelle > fermeture > jour ouvré > plage horaire.
 */
export function isWithinCallHours(
  now: Date,
  settings: Pick<
    TenantConfirmationSettingsDto,
    | 'workdayStart'
    | 'workdayEnd'
    | 'timezone'
    | 'workDays'
    | 'closedDates'
    | 'exceptionOpenings'
  >,
): boolean {
  const tz = settings.timezone || 'Africa/Tunis'
  const dateKey = calendarDateKey(now, tz)
  const p = zonedParts(now, tz)
  const mins = p.hour * 60 + p.minute

  const exception = (settings.exceptionOpenings ?? []).find((e) => e.date === dateKey)
  if (exception) {
    const start = parseHm(exception.start || settings.workdayStart || '09:00')
    const end = parseHm(exception.end || settings.workdayEnd || '18:00')
    return minsInWindow(mins, start, end)
  }

  if ((settings.closedDates ?? []).includes(dateKey)) return false

  const days = normalizeWorkDays(settings.workDays)
  if (!days.includes(weekdayKey(now, tz))) return false

  if (isWorkdayAllDay(settings)) return true

  const start = parseHm(settings.workdayStart || '09:00')
  const end = parseHm(settings.workdayEnd || '18:00')
  return minsInWindow(mins, start, end)
}

/**
 * Prochaine ouverture de la fenêtre d’appel (strictement après `now`), mêmes
 * priorités que isWithinCallHours. null si aucune ouverture sous 14 jours.
 */
export function nextCallWindowOpenAt(
  now: Date,
  settings: Pick<
    TenantConfirmationSettingsDto,
    | 'workdayStart'
    | 'workdayEnd'
    | 'timezone'
    | 'workDays'
    | 'closedDates'
    | 'exceptionOpenings'
  >,
): Date | null {
  const tz = settings.timezone || 'Africa/Tunis'
  const days = normalizeWorkDays(settings.workDays)
  const closed = new Set(settings.closedDates ?? [])
  const today = zonedParts(now, tz)
  for (let offset = 0; offset <= 14; offset++) {
    const noon = zonedDateTime(tz, today.year, today.month, today.day + offset, 12, 0)
    const p = zonedParts(noon, tz)
    const dateKey = calendarDateKey(noon, tz)
    const exception = (settings.exceptionOpenings ?? []).find((e) => e.date === dateKey)
    let start: { h: number; m: number }
    if (exception) {
      start = parseHm(exception.start || settings.workdayStart || '09:00')
    } else {
      if (closed.has(dateKey)) continue
      if (!days.includes(weekdayKey(noon, tz))) continue
      start = isWorkdayAllDay(settings) ? { h: 0, m: 0 } : parseHm(settings.workdayStart || '09:00')
    }
    const openAt = zonedDateTime(tz, p.year, p.month, p.day, start.h, start.m)
    if (openAt.getTime() > now.getTime()) return openAt
  }
  return null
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
