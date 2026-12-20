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
  AWAITING_STOCK: 'var(--chart-status-awaiting-stock)',
  awaitingStock: 'var(--chart-status-awaiting-stock)',
  AWAITING_PARCEL: 'var(--chart-status-awaiting-stock)',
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
export const ORDER_SERIES_KEYS = ['confirmed', 'delivered', 'pending', 'awaitingStock', 'cancelled'] as const

export const ORDER_SERIES_STATUS: Record<(typeof ORDER_SERIES_KEYS)[number], string> = {
  confirmed: 'CONFIRMED',
  pending: 'PENDING',
  awaitingStock: 'AWAITING_STOCK',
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

/**
 * Chart motion — single source of truth. Also written to `:root` as CSS variables
 * (`applyChartMotionCssVars`); chart-tokens.css / metric-spark.css / components
 * must read only those vars (no hard-coded ms or cubic-bezier).
 */
export const CHART_MOTION = {
  /** Soft start, long glide — not the abrupt (0.2, 0.8, 0, 1). */
  ease: 'cubic-bezier(0.45,0,0.15,1)',
  easeFade: 'cubic-bezier(0.4,0,0.2,1)',
  /** Line draw / wipe left → right. */
  lineMs: 1400,
  /** Area under the line; delay = 40% of line. */
  areaMs: 600,
  areaDelayMs: 560,
  /** Dashed comparison line. */
  compareMs: 500,
  compareDelayMs: 900,
  /** Grid / axes fade from 0. */
  axisMs: 300,
  /** MetricCard / mini sparklines. */
  sparkMs: 1200,
  sparkAreaMs: 500,
  sparkAreaDelayMs: 400,
  /** Bars: duration each; stagger step reduced so total stagger ≤ cap. */
  barMs: 700,
  barStaggerMs: 40,
  barStaggerCapMs: 500,
  donutMs: 1100,
  /** Period / filter morph between datasets. */
  morphMs: 650,
  /** Card cascade on a page (+ms per card, capped). */
  cardCascadeMs: 60,
  cardCascadeCapMs: 360,
  tooltipMs: 150,
} as const

/** CSS custom properties mirrored from {@link CHART_MOTION}. */
export const CHART_MOTION_CSS_VARS = {
  '--chart-ease': CHART_MOTION.ease,
  '--chart-ease-fade': CHART_MOTION.easeFade,
  '--chart-line-ms': `${CHART_MOTION.lineMs}ms`,
  '--chart-area-ms': `${CHART_MOTION.areaMs}ms`,
  '--chart-area-delay-ms': `${CHART_MOTION.areaDelayMs}ms`,
  '--chart-compare-ms': `${CHART_MOTION.compareMs}ms`,
  '--chart-compare-delay-ms': `${CHART_MOTION.compareDelayMs}ms`,
  '--chart-axis-ms': `${CHART_MOTION.axisMs}ms`,
  '--chart-spark-ms': `${CHART_MOTION.sparkMs}ms`,
  '--chart-spark-area-ms': `${CHART_MOTION.sparkAreaMs}ms`,
  '--chart-spark-area-delay-ms': `${CHART_MOTION.sparkAreaDelayMs}ms`,
  '--chart-bar-ms': `${CHART_MOTION.barMs}ms`,
  '--chart-bar-stagger-ms': `${CHART_MOTION.barStaggerMs}ms`,
  '--chart-donut-ms': `${CHART_MOTION.donutMs}ms`,
  '--chart-morph-ms': `${CHART_MOTION.morphMs}ms`,
  '--chart-card-cascade-ms': `${CHART_MOTION.cardCascadeMs}ms`,
  '--chart-tooltip-ms': `${CHART_MOTION.tooltipMs}ms`,
  /** Alias used by the line wipe clip (`--chart-reveal-ms`). */
  '--chart-reveal-ms': `${CHART_MOTION.lineMs}ms`,
} as const

/** Write {@link CHART_MOTION_CSS_VARS} onto `:root` (idempotent). */
export function applyChartMotionCssVars(target: HTMLElement | null = typeof document !== 'undefined' ? document.documentElement : null) {
  if (!target) return
  for (const [key, value] of Object.entries(CHART_MOTION_CSS_VARS)) {
    if (target.style.getPropertyValue(key) !== value) target.style.setProperty(key, value)
  }
}

if (typeof document !== 'undefined') applyChartMotionCssVars()

/** Stagger delay for bar index `i` among `count` bars (total stagger ≤ cap). */
export function chartBarStaggerMs(index: number, count: number): number {
  if (count <= 1 || index <= 0) return 0
  const step = Math.min(
    CHART_MOTION.barStaggerMs,
    CHART_MOTION.barStaggerCapMs / Math.max(1, count - 1),
  )
  return Math.round(index * step)
}

/** Card cascade delay (+60 ms / card, max 360 ms). */
export function chartCardCascadeMs(index: number): number {
  return Math.min(Math.max(0, index) * CHART_MOTION.cardCascadeMs, CHART_MOTION.cardCascadeCapMs)
}

/** Recharts defaults (§8). Motion durations alias {@link CHART_MOTION}. */
export const CHART_THEME = {
  strokeWidth: 2,
  compareDash: '2 6',
  /** Unfinished part of the current period (e.g. today after the current hour): round-capped dots. */
  unfinishedDash: '0.1 5',
  revealLineMs: CHART_MOTION.lineMs,
  revealSparklineMs: CHART_MOTION.sparkMs,
  revealBarMs: CHART_MOTION.barMs,
  revealBarStaggerMs: CHART_MOTION.barStaggerMs,
  revealDonutMs: CHART_MOTION.donutMs,
  morphMs: CHART_MOTION.morphMs,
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
