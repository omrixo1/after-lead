/**
 * Shared chart palette — Vercel observability style.
 * Light + dark CSS variables; semantic status colors are fixed app-wide.
 */

export const CHART_CATEGORICAL = [
  'var(--chart-blue)',
  'var(--chart-yellow)',
  'var(--chart-pink)',
  'var(--chart-purple)',
  'var(--chart-teal)',
  'var(--chart-green)',
  'var(--chart-orange)',
] as const

/** Semantic order statuses — same colour everywhere. */
export const CHART_STATUS_COLOR: Record<string, string> = {
  DELIVERED: 'var(--chart-status-delivered)',
  delivered: 'var(--chart-status-delivered)',
  RETURNED: 'var(--chart-status-return)',
  returned: 'var(--chart-status-return)',
  RETURN: 'var(--chart-status-return)',
  CANCELLED: 'var(--chart-status-cancelled)',
  cancelled: 'var(--chart-status-cancelled)',
  IN_DELIVERY: 'var(--chart-status-inDelivery)',
  inDelivery: 'var(--chart-status-inDelivery)',
  SHIPPED: 'var(--chart-status-inDelivery)',
  CONFIRMED: 'var(--chart-status-confirmed)',
  confirmed: 'var(--chart-status-confirmed)',
  PENDING: 'var(--chart-status-pending)',
  pending: 'var(--chart-status-pending)',
  other: 'var(--chart-muted)',
  OTHER: 'var(--chart-muted)',
}

/** Series keys used on Accueil / analytics stacked order charts. */
export const ORDER_SERIES_KEYS = ['confirmed', 'pending', 'cancelled', 'delivered'] as const

export const ORDER_SERIES_STATUS: Record<(typeof ORDER_SERIES_KEYS)[number], string> = {
  confirmed: 'CONFIRMED',
  pending: 'PENDING',
  cancelled: 'CANCELLED',
  delivered: 'DELIVERED',
}

/** Stable categorical colour from an id (livreur / boutique / channel…). */
export function chartColorForId(id: string): string {
  let h = 0
  const s = id.trim().toLowerCase() || '?'
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return CHART_CATEGORICAL[h % CHART_CATEGORICAL.length]!
}

export function chartStatusColor(status: string): string {
  return CHART_STATUS_COLOR[status] ?? chartColorForId(status)
}

/** CSS custom properties injected once on `:root` / `.dark` via chart-tokens.css. */
export const CHART_CSS_VARS = {
  grid: 'var(--chart-grid)',
  tick: 'var(--chart-tick)',
  crosshair: 'var(--chart-crosshair)',
  tooltipBg: 'var(--chart-tooltip-bg)',
  tooltipBorder: 'var(--chart-tooltip-border)',
  tooltipFg: 'var(--chart-tooltip-fg)',
  muted: 'var(--chart-muted)',
} as const

export type ChartGroupBy =
  | 'none'
  | 'status'
  | 'boutique'
  | 'livreur'
  | 'channel'
  | 'governorate'
  | 'agent'

export const CHART_GROUP_BY_OPTIONS: ChartGroupBy[] = [
  'none',
  'status',
  'boutique',
  'livreur',
  'channel',
  'governorate',
  'agent',
]
