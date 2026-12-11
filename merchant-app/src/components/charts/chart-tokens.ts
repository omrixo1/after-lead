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

/**
 * Semantic order statuses — same colour everywhere.
 * Confirmées #13acf0 · Livrées #078d4e · En attente #f28c28 · Annulées #8a8a8a
 */
export const CHART_STATUS_COLOR: Record<string, string> = {
  CONFIRMED: 'var(--chart-status-confirmed)',
  confirmed: 'var(--chart-status-confirmed)',
  DELIVERED: 'var(--chart-status-delivered)',
  delivered: 'var(--chart-status-delivered)',
  PENDING: 'var(--chart-status-pending)',
  pending: 'var(--chart-status-pending)',
  CANCELLED: 'var(--chart-status-cancelled)',
  cancelled: 'var(--chart-status-cancelled)',
  RETURNED: 'var(--chart-status-return)',
  returned: 'var(--chart-status-return)',
  RETURN: 'var(--chart-status-return)',
  IN_DELIVERY: 'var(--chart-status-inDelivery)',
  inDelivery: 'var(--chart-status-inDelivery)',
  SHIPPED: 'var(--chart-status-inDelivery)',
  other: 'var(--chart-muted)',
  OTHER: 'var(--chart-muted)',
}

/**
 * Series keys for Accueil / analytics stacked order charts.
 * Primary (Confirmées / #13acf0) first so it reads as the main series.
 */
export const ORDER_SERIES_KEYS = ['confirmed', 'delivered', 'pending', 'cancelled'] as const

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
  compareDash: '2 6',
  /** Unfinished part of the current period (e.g. today after the current hour): round-capped dots. */
  unfinishedDash: '0.1 5',
  revealLineMs: 900,
  revealSparklineMs: 500,
  revealBarMs: 300,
  revealBarStaggerMs: 20,
  revealDonutMs: 600,
  activeDotR: 6,
  activeDotStroke: '#ffffff',
  activeDotStrokeWidth: 2,
  tickFontSize: 11,
  tooltipOffset: 12,
  /** MetricCard / KPI strip sparklines — slightly thinner than big ChartLine (2). */
  sparklineStroke: 1.75,
  /** Display size; SVG viewBox is 2× for crisp strokes. */
  sparklineSize: { w: 80, h: 24 },
  sparklineViewBox: { w: 160, h: 48 },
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
