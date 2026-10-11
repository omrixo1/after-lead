/** Default COD confirmation table window (local calendar → API) — avoids requesting unbounded Shopify open-order scans. */
export function defaultCodPeriodYmd(daysBack = 90): { from: string; to: string } {
  const to = new Date()
  const from = new Date()
  from.setDate(from.getDate() - daysBack)
  return { from: formatLocalYmd(from), to: formatLocalYmd(to) }
}

function formatLocalYmd(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Shopify ISO 8601 range from calendar Y-M-D (local day → UTC). Swaps if reversed. */
export function createdAtRangeForApi(fromYmd: string, toYmd: string): {
  created_at_min?: string
  created_at_max?: string
} {
  let a = fromYmd.trim()
  let b = toYmd.trim()
  if (a && b && a > b) [a, b] = [b, a]
  return {
    ...(a ? { created_at_min: localDayStartIso(a) } : {}),
    ...(b ? { created_at_max: localDayEndIso(b) } : {}),
  }
}

function localDayStartIso(ymd: string): string {
  const parts = ymd.split('-').map((x) => Number.parseInt(x, 10))
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return `${ymd}T00:00:00.000Z`
  const [y, m, d] = parts
  return new Date(y, m - 1, d, 0, 0, 0, 0).toISOString()
}

function localDayEndIso(ymd: string): string {
  const parts = ymd.split('-').map((x) => Number.parseInt(x, 10))
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return `${ymd}T23:59:59.999Z`
  const [y, m, d] = parts
  return new Date(y, m - 1, d, 23, 59, 59, 999).toISOString()
}
