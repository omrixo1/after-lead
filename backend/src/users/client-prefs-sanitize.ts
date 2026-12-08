export const KPI_PERIOD_VALUES = ['today', '7d', '30d', 'month'] as const
export type KpiPeriodValue = (typeof KPI_PERIOD_VALUES)[number]

export type SavedViewPref = {
  id: string
  name: string
  filters: Record<string, unknown>
}

export type OrderTabPrefs = {
  pinned: string[]
  order: string[]
}

export type ClientPrefs = {
  orderColumns?: Record<string, string[]>
  kpiPeriod?: KpiPeriodValue
  sidebarCollapsed?: boolean
  savedViews?: SavedViewPref[]
  activityViews?: SavedViewPref[]
  orderTabs?: OrderTabPrefs
}

function sanitizeStringArray(input: unknown, maxLen = 80): string[] {
  if (!Array.isArray(input)) return []
  const out: string[] = []
  for (const item of input) {
    if (typeof item !== 'string') continue
    const s = item.trim()
    if (!s || s.length > maxLen) continue
    out.push(s)
  }
  return out
}

function sanitizeSavedViews(input: unknown): SavedViewPref[] {
  if (!Array.isArray(input)) return []
  const out: SavedViewPref[] = []
  for (const row of input) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue
    const o = row as Record<string, unknown>
    const id = typeof o.id === 'string' ? o.id.trim() : ''
    const name = typeof o.name === 'string' ? o.name.trim() : ''
    if (!id || !name || id.length > 64 || name.length > 120) continue
    const filters =
      o.filters && typeof o.filters === 'object' && !Array.isArray(o.filters)
        ? (o.filters as Record<string, unknown>)
        : {}
    out.push({ id, name, filters })
    if (out.length >= 50) break
  }
  return out
}

function sanitizeOrderColumns(input: unknown): Record<string, string[]> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {}
  const out: Record<string, string[]> = {}
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (typeof key !== 'string' || key.length > 64) continue
    const cols = sanitizeStringArray(value, 64)
    if (cols.length > 0) out[key] = cols
    if (Object.keys(out).length >= 40) break
  }
  return out
}

function sanitizeOrderTabs(input: unknown): OrderTabPrefs | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined
  const o = input as Record<string, unknown>
  const pinned = sanitizeStringArray(o.pinned, 64)
  const order = sanitizeStringArray(o.order, 64)
  if (pinned.length === 0 && order.length === 0) return undefined
  return { pinned, order }
}

export function sanitizeClientPrefs(input: unknown): ClientPrefs {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {}
  const src = input as Record<string, unknown>
  const out: ClientPrefs = {}

  const orderColumns = sanitizeOrderColumns(src.orderColumns)
  if (Object.keys(orderColumns).length > 0) out.orderColumns = orderColumns

  const period = src.kpiPeriod
  if (typeof period === 'string' && (KPI_PERIOD_VALUES as readonly string[]).includes(period)) {
    out.kpiPeriod = period as KpiPeriodValue
  }

  if (typeof src.sidebarCollapsed === 'boolean') out.sidebarCollapsed = src.sidebarCollapsed

  const savedViews = sanitizeSavedViews(src.savedViews)
  if (savedViews.length > 0) out.savedViews = savedViews

  const activityViews = sanitizeSavedViews(src.activityViews)
  if (activityViews.length > 0) out.activityViews = activityViews

  const orderTabs = sanitizeOrderTabs(src.orderTabs)
  if (orderTabs) out.orderTabs = orderTabs

  return out
}

export function mergeClientPrefs(existing: unknown, patch: unknown): ClientPrefs {
  const base = sanitizeClientPrefs(existing)
  const next = sanitizeClientPrefs(patch)
  return sanitizeClientPrefs({ ...base, ...next })
}