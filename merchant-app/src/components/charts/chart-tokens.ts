/**
 * Shared chart palette — Polaris-feel §8.
 * Light + dark CSS variables; semantic status colors stay fixed app-wide.
 */

/** Series colours in order (§8). Orange last so brand ≠ default data hue. */
export const CHART_CATEGORICAL = [
  'var(--chart-blue)',
  'var(--chart-blue-deep)',
  'var(--chart-indigo)',
  'var(--chart-magenta)',
  'var(--chart-orange)',
] as const

/** Lighter comparison-period stroke (dotted under primary). */
export const CHART_COMPARE = 'var(--chart-compare)'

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

/** CSS custom properties for recharts primitives. */
export const CHART_CSS_VARS = {
  grid: 'var(--chart-grid)',
  tick: 'var(--chart-tick)',
  crosshair: 'var(--chart-crosshair)',
  tooltipBg: 'var(--chart-tooltip-bg)',
  tooltipBorder: 'var(--chart-tooltip-border)',
  tooltipFg: 'var(--chart-tooltip-fg)',
  tooltipMuted: 'var(--chart-tooltip-muted)',
  tooltipChip: 'var(--chart-tooltip-chip)',
  muted: 'var(--chart-muted)',
  legend: 'var(--chart-legend)',
  compare: 'var(--chart-compare)',
  deltaUp: 'var(--chart-delta-up)',
  deltaDown: 'var(--chart-delta-down)',
  link: 'var(--chart-link)',
} as const

/** Recharts defaults (§8). */
export const CHART_THEME = {
  strokeWidth: 2,
  compareDash: '2 4',
  activeDotR: 6,
  activeDotStroke: '#ffffff',
  activeDotStrokeWidth: 2,
  tickFontSize: 12,
  tooltipOffset: 12,
  sparklineStroke: 1.5,
  sparklineSize: { w: 80, h: 24 },
  donutThickness: 14,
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
