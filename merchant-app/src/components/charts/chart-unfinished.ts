/** Suffix of the dotted "still in progress" segment added next to a series key. */
export const OPEN_SUFFIX = '__open'

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/

function bucketStart(x: unknown): number | null {
  if (typeof x !== 'string' || !x) return null
  const day = DAY_RE.exec(x)
  if (day) return new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])).getTime()
  if (!x.includes('T')) return null
  const t = Date.parse(x)
  return Number.isFinite(t) ? t : null
}

/**
 * Splits the current, unfinished bucket (the hour or day containing `now`) off the main series:
 * the solid line stops at the previous bucket, a `${key}__open` series draws the dotted segment
 * into the current bucket, and later buckets are left empty (the period has not happened yet).
 * Comparison series stay whole. Returns null when the data is not hourly/daily or does not
 * contain `now`.
 */
export function splitUnfinishedPeriod(
  data: ReadonlyArray<Record<string, unknown>>,
  xKey: string,
  keys: readonly string[],
  now: number = Date.now(),
): { data: Array<Record<string, unknown>>; openKeys: string[] } | null {
  if (data.length < 2 || keys.length === 0) return null
  const starts = data.map((row) => bucketStart(row[xKey]))
  if (starts.some((t) => t == null)) return null
  const t = starts as number[]
  const step = t[1] - t[0]
  if (step <= 0) return null
  const current = t.findIndex((start, i) => now >= start && now < (i + 1 < t.length ? t[i + 1] : start + step))
  if (current < 1) return null

  const openKeys = keys.map((k) => `${k}${OPEN_SUFFIX}`)
  const rows = data.map((row, i) => {
    if (i < current - 1) return row
    const next: Record<string, unknown> = { ...row }
    for (const k of keys) {
      const open = `${k}${OPEN_SUFFIX}`
      if (i === current - 1) next[open] = row[k]
      else if (i === current) {
        next[open] = row[k]
        next[k] = null
      } else {
        next[open] = null
        next[k] = null
      }
    }
    return next
  })
  return { data: rows, openKeys }
}

/** Folds `${key}__open` tooltip entries back into their base series (first non-null value wins). */
export function foldOpenPayload<T extends { dataKey?: string | number; value?: unknown }>(payload: readonly T[]): T[] {
  const byKey = new Map<string, T>()
  for (const p of payload) {
    const raw = String(p.dataKey ?? '')
    const key = raw.endsWith(OPEN_SUFFIX) ? raw.slice(0, -OPEN_SUFFIX.length) : raw
    const prev = byKey.get(key)
    if (!prev || (prev.value == null && p.value != null)) byKey.set(key, { ...p, dataKey: key })
  }
  return [...byKey.values()]
}
