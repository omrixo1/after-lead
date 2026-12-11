/**
 * Minimal RRULE expander for calendar events.
 * Supports FREQ=DAILY|WEEKLY|MONTHLY with optional UNTIL=YYYYMMDD or ISO date.
 */

export type RRuleFreq = 'DAILY' | 'WEEKLY' | 'MONTHLY'

export function parseRRule(raw: string | null | undefined): {
  freq: RRuleFreq
  until: Date | null
} | null {
  if (!raw || !raw.trim()) return null
  const parts = Object.fromEntries(
    raw
      .split(';')
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => {
        const i = p.indexOf('=')
        return i < 0 ? [p, ''] : [p.slice(0, i).toUpperCase(), p.slice(i + 1)]
      }),
  ) as Record<string, string>
  const freq = (parts.FREQ ?? '').toUpperCase() as RRuleFreq
  if (freq !== 'DAILY' && freq !== 'WEEKLY' && freq !== 'MONTHLY') return null
  let until: Date | null = null
  if (parts.UNTIL) {
    const u = parts.UNTIL
    if (/^\d{8}$/.test(u)) {
      until = new Date(
        Date.UTC(Number(u.slice(0, 4)), Number(u.slice(4, 6)) - 1, Number(u.slice(6, 8)), 23, 59, 59),
      )
    } else {
      const d = new Date(u)
      if (!Number.isNaN(d.getTime())) until = d
    }
  }
  return { freq, until }
}

export function expandOccurrences(
  start: Date,
  end: Date | null,
  recurrence: string | null | undefined,
  rangeFrom: Date,
  rangeTo: Date,
  max = 366,
): Array<{ start: Date; end: Date | null }> {
  const rule = parseRRule(recurrence)
  const durationMs = end && end > start ? end.getTime() - start.getTime() : null
  if (!rule) {
    if (start <= rangeTo && (end ?? start) >= rangeFrom) return [{ start, end }]
    return []
  }

  const out: Array<{ start: Date; end: Date | null }> = []
  let cursor = new Date(start)
  let n = 0
  while (n < max && cursor <= rangeTo) {
    if (rule.until && cursor > rule.until) break
    const occEnd = durationMs != null ? new Date(cursor.getTime() + durationMs) : end
    if (cursor <= rangeTo && (occEnd ?? cursor) >= rangeFrom) {
      out.push({ start: new Date(cursor), end: occEnd ? new Date(occEnd) : null })
    }
    if (rule.freq === 'DAILY') cursor.setUTCDate(cursor.getUTCDate() + 1)
    else if (rule.freq === 'WEEKLY') cursor.setUTCDate(cursor.getUTCDate() + 7)
    else {
      const m = cursor.getUTCMonth()
      cursor.setUTCMonth(m + 1)
      // Clamp day if month rolled (e.g. Jan 31 → Mar 3): keep last day of month.
      if (cursor.getUTCMonth() !== (m + 1) % 12) {
        cursor.setUTCDate(0)
      }
    }
    n += 1
  }
  return out
}

export function buildRRule(freq: 'none' | 'daily' | 'weekly' | 'monthly', until?: string | null): string | null {
  if (freq === 'none') return null
  const f = freq.toUpperCase() as RRuleFreq
  if (!until) return `FREQ=${f}`
  const d = until.replace(/-/g, '')
  return `FREQ=${f};UNTIL=${d.length === 8 ? d : until}`
}
