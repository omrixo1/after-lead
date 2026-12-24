/** Calendar-day helpers in a named IANA zone. Never uses the browser's local midnight. */

export const DEFAULT_DATE_RANGE_TZ = 'Africa/Tunis'

export type DateRangePresetId =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | '90d'
  | 'month'
  | 'lastMonth'
  | 'custom'

export type DateRangeYmd = { from: string; to: string }

const YMD = /^\d{4}-\d{2}-\d{2}$/

export function isYmd(value: string | null | undefined): value is string {
  return Boolean(value && YMD.test(value))
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/** YYYY-MM-DD of `instant` in `timeZone`. */
export function ymdInTimeZone(instant: Date, timeZone: string = DEFAULT_DATE_RANGE_TZ): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timeZone || DEFAULT_DATE_RANGE_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant)
}

export function parseYmdParts(ymd: string): { y: number; m: number; d: number } | null {
  if (!isYmd(ymd)) return null
  const y = Number(ymd.slice(0, 4))
  const m = Number(ymd.slice(5, 7))
  const d = Number(ymd.slice(8, 10))
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  const utc = new Date(Date.UTC(y, m - 1, d))
  if (utc.getUTCFullYear() !== y || utc.getUTCMonth() !== m - 1 || utc.getUTCDate() !== d) return null
  return { y, m, d }
}

/** Shift a calendar day. Independent of any clock zone. */
export function addCalendarDays(ymd: string, days: number): string {
  const p = parseYmdParts(ymd)
  if (!p) return ymd
  const utc = new Date(Date.UTC(p.y, p.m - 1, p.d + days))
  return `${utc.getUTCFullYear()}-${pad2(utc.getUTCMonth() + 1)}-${pad2(utc.getUTCDate())}`
}

export function firstOfMonth(ymd: string): string {
  const p = parseYmdParts(ymd)
  if (!p) return ymd
  return `${p.y}-${pad2(p.m)}-01`
}

export function lastOfMonth(ymd: string): string {
  const p = parseYmdParts(ymd)
  if (!p) return ymd
  const utc = new Date(Date.UTC(p.y, p.m, 0))
  return `${utc.getUTCFullYear()}-${pad2(utc.getUTCMonth() + 1)}-${pad2(utc.getUTCDate())}`
}

/** Monday = 0 … Sunday = 6. */
export function weekdayMondayFirst(ymd: string): number {
  const p = parseYmdParts(ymd)
  if (!p) return 0
  return (new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay() + 6) % 7
}

export function inclusiveDayCount(from: string, to: string): number {
  const a = parseYmdParts(from)
  const b = parseYmdParts(to)
  if (!a || !b) return 0
  const ms = Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)
  return Math.round(ms / 86_400_000) + 1
}

export function normalizeYmdRange(a: string, b: string): DateRangeYmd {
  return a <= b ? { from: a, to: b } : { from: b, to: a }
}

export function rangeForPreset(
  preset: DateRangePresetId,
  today: string,
): DateRangeYmd {
  switch (preset) {
    case 'today':
      return { from: today, to: today }
    case 'yesterday': {
      const y = addCalendarDays(today, -1)
      return { from: y, to: y }
    }
    case '7d':
      return { from: addCalendarDays(today, -6), to: today }
    case '30d':
      return { from: addCalendarDays(today, -29), to: today }
    case '90d':
      return { from: addCalendarDays(today, -89), to: today }
    case 'month':
      return { from: firstOfMonth(today), to: today }
    case 'lastMonth': {
      const prev = addCalendarDays(firstOfMonth(today), -1)
      return { from: firstOfMonth(prev), to: lastOfMonth(prev) }
    }
    case 'custom':
      return { from: today, to: today }
  }
}

export function inferPreset(
  from: string,
  to: string,
  today: string,
  presets: readonly DateRangePresetId[],
): DateRangePresetId {
  for (const preset of presets) {
    if (preset === 'custom') continue
    const range = rangeForPreset(preset, today)
    if (range.from === from && range.to === to) return preset
  }
  return 'custom'
}

export function ymdToDmy(ymd: string): string {
  const p = parseYmdParts(ymd)
  if (!p) return ''
  return `${pad2(p.d)}/${pad2(p.m)}/${p.y}`
}

export function dmyToYmd(raw: string): string | null {
  const m = raw.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
  if (!m) return null
  const day = Number(m[1])
  const month = Number(m[2])
  const year = Number(m[3])
  const ymd = `${year}-${pad2(month)}-${pad2(day)}`
  return parseYmdParts(ymd) ? ymd : null
}

export function monthCells(year: number, month: number): Array<{ key: string; day: number | null; ymd?: string }> {
  const first = `${year}-${pad2(month)}-01`
  const startPad = weekdayMondayFirst(first)
  const daysInMonth = Number(lastOfMonth(first).slice(8, 10))
  const out: Array<{ key: string; day: number | null; ymd?: string }> = []
  for (let i = 0; i < startPad; i++) out.push({ key: `pad-${i}`, day: null })
  for (let day = 1; day <= daysInMonth; day++) {
    const ymd = `${year}-${pad2(month)}-${pad2(day)}`
    out.push({ key: ymd, day, ymd })
  }
  while (out.length % 7 !== 0) out.push({ key: `tail-${out.length}`, day: null })
  return out
}
