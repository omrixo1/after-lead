/* i18n-ignore-file — French NL date/time parser tokens, not UI copy. */

export type SmartTitlePatch = {
  /** Title with consumed phrases removed (trimmed). */
  cleanTitle: string
  /** First matched phrase range in the original title [start, end). */
  highlight: { start: number; end: number } | null
  dateYmd?: string
  startHm?: string
  durationMinutes?: number
  allDay?: boolean
}

const WEEKDAYS_FR: Record<string, number> = {
  dimanche: 0,
  lundi: 1,
  mardi: 2,
  mercredi: 3,
  jeudi: 4,
  vendredi: 5,
  samedi: 6,
}

function pad(n: number) {
  return String(n).padStart(2, '0')
}

function ymd(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function addDays(base: Date, n: number) {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + n)
}

function nextWeekday(from: Date, weekday: number) {
  const cur = from.getDay()
  let delta = (weekday - cur + 7) % 7
  if (delta === 0) delta = 7
  return addDays(from, delta)
}

type Span = { start: number; end: number; kind: 'allDay' | 'date' | 'time' | 'duration'; raw: string }

/**
 * Parse French natural-language date/time hints from an event title
 * (« demain 10h », « lundi 14h30 », « 15/12 9h », « 1h », « 30 min », « toute la journée »).
 */
export function parseSmartTitle(title: string, now: Date = new Date()): SmartTitlePatch {
  const spans: Span[] = []

  const push = (start: number, end: number, kind: Span['kind'], raw: string) => {
    if (spans.some((s) => !(end <= s.start || start >= s.end))) return
    spans.push({ start, end, kind, raw })
  }

  for (const m of title.matchAll(/\b(toute\s+la\s+journ[ée]e|journ[ée]e\s+enti[èe]re)\b/gi)) {
    if (m.index != null) push(m.index, m.index + m[0].length, 'allDay', m[0])
  }

  for (const m of title.matchAll(
    /\b(aujourd['’]?hui|demain|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b/gi,
  )) {
    if (m.index != null) push(m.index, m.index + m[0].length, 'date', m[0])
  }

  for (const m of title.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g)) {
    if (m.index != null) push(m.index, m.index + m[0].length, 'date', m[0])
  }

  // Clock times first (10h, 14h30) — then leftover « Nh » / « N min » as duration.
  for (const m of title.matchAll(/\b(\d{1,2})\s*h\s*(\d{2})\b/gi)) {
    if (m.index != null) push(m.index, m.index + m[0].length, 'time', m[0])
  }
  for (const m of title.matchAll(/\b(\d{1,2})\s*h\b/gi)) {
    if (m.index == null) continue
    // Skip if already covered as 14h30
    if (spans.some((s) => s.kind === 'time' && m.index! >= s.start && m.index! < s.end)) continue
    push(m.index, m.index + m[0].length, 'time', m[0])
  }
  for (const m of title.matchAll(/\b(\d+)\s*min(?:utes?)?\b/gi)) {
    if (m.index != null) push(m.index, m.index + m[0].length, 'duration', m[0])
  }

  // If we have both a time and another bare « Nh » later, treat the second as duration.
  const timeSpans = spans.filter((s) => s.kind === 'time').sort((a, b) => a.start - b.start)
  if (timeSpans.length > 1) {
    for (const s of timeSpans.slice(1)) {
      s.kind = 'duration'
    }
  }

  spans.sort((a, b) => a.start - b.start)

  let dateYmd: string | undefined
  let startHm: string | undefined
  let durationMinutes: number | undefined
  let allDay: boolean | undefined

  for (const s of spans) {
    if (s.kind === 'allDay') {
      allDay = true
      continue
    }
    if (s.kind === 'date') {
      const w = s.raw.toLowerCase().replace(/’/g, "'")
      if (w.startsWith('aujourd')) dateYmd = ymd(now)
      else if (w === 'demain') dateYmd = ymd(addDays(now, 1))
      else if (WEEKDAYS_FR[w] != null) dateYmd = ymd(nextWeekday(now, WEEKDAYS_FR[w]!))
      else {
        const dm = s.raw.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/)
        if (dm) {
          const day = Number(dm[1])
          const month = Number(dm[2])
          let year = dm[3] ? Number(dm[3]) : now.getFullYear()
          if (year < 100) year += 2000
          if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
            dateYmd = `${year}-${pad(month)}-${pad(day)}`
          }
        }
      }
      continue
    }
    if (s.kind === 'time') {
      const tm = s.raw.toLowerCase().match(/(\d{1,2})\s*h\s*(\d{2})?/)
      if (tm) {
        const h = Number(tm[1])
        const min = tm[2] ? Number(tm[2]) : 0
        if (h <= 23 && min <= 59) startHm = `${pad(h)}:${pad(min)}`
      }
      continue
    }
    if (s.kind === 'duration') {
      const hm = s.raw.toLowerCase().match(/(\d+)\s*h\s*(\d{1,2})?/)
      if (hm && !/min/i.test(s.raw)) {
        durationMinutes = Number(hm[1]) * 60 + (hm[2] ? Number(hm[2]) : 0)
        continue
      }
      const mm = s.raw.toLowerCase().match(/(\d+)\s*min/)
      if (mm) durationMinutes = Number(mm[1])
    }
  }

  // Single bare « 1h » / « 30 min » with no clock time → duration only
  if (!startHm && spans.filter((s) => s.kind === 'time').length === 1 && durationMinutes == null) {
    const only = spans.find((s) => s.kind === 'time')
    if (only && /^\d+\s*h$/i.test(only.raw.trim()) && !dateYmd && !allDay) {
      // Ambiguous: « réunion 1h » → duration; « demain 10h » already has date+time.
      // Keep as time when accompanied by a date word; else prefer duration for lone « Nh ».
    }
  }
  // « X 1h » after a time already set: second token was reclassified as duration above.

  // Lone duration-looking time with no date → treat as duration (e.g. title « Sync 1h »)
  if (!dateYmd && !allDay && startHm && durationMinutes == null && spans.length === 1) {
    const only = spans[0]!
    if (only.kind === 'time' && /^\d{1,2}\s*h$/i.test(only.raw.trim())) {
      const h = Number(only.raw.match(/(\d+)/)?.[1] ?? 0)
      if (h >= 1 && h <= 12) {
        durationMinutes = h * 60
        startHm = undefined
      }
    }
  }

  let clean = title
  for (const s of [...spans].sort((a, b) => b.start - a.start)) {
    clean = `${clean.slice(0, s.start)}${clean.slice(s.end)}`
  }
  clean = clean.replace(/\s{2,}/g, ' ').trim()

  const first = spans[0]
  return {
    cleanTitle: clean,
    highlight: first ? { start: first.start, end: first.end } : null,
    dateYmd,
    startHm,
    durationMinutes,
    allDay,
  }
}

export function applySmartTitlePatch(
  patch: SmartTitlePatch,
  current: { dateYmd: string; startHm: string; endHm: string; allDay: boolean },
): { dateYmd: string; startHm: string; endHm: string; allDay: boolean } {
  let { dateYmd, startHm, endHm, allDay } = current
  if (patch.dateYmd) dateYmd = patch.dateYmd
  if (patch.allDay != null) allDay = patch.allDay
  const dur =
    patch.durationMinutes ??
    Math.max(15, hmToMinutes(endHm) - hmToMinutes(startHm) || 60)
  if (patch.startHm) {
    startHm = patch.startHm
    endHm = minutesToHm(hmToMinutes(startHm) + dur)
  } else if (patch.durationMinutes != null) {
    endHm = minutesToHm(hmToMinutes(startHm) + patch.durationMinutes)
  }
  return { dateYmd, startHm, endHm, allDay }
}

export function hmToMinutes(hm: string): number {
  const [h, m] = hm.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

export function minutesToHm(total: number): string {
  const t = ((total % (24 * 60)) + 24 * 60) % (24 * 60)
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`
}

export function formatDurationLabel(minutes: number, locale: 'fr' | 'en' | 'ar' = 'fr'): string {
  if (minutes < 60) {
    if (locale === 'ar') return `${minutes} د`
    return `${minutes} min`
  }
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (m === 0) {
    if (locale === 'ar') return `${h} س`
    return `${h} h`
  }
  if (locale === 'ar') return `${h} س ${m} د`
  return `${h} h ${m}`
}

export function dayTimeSlots(step = 15): string[] {
  const out: string[] = []
  for (let m = 0; m < 24 * 60; m += step) out.push(minutesToHm(m))
  return out
}
