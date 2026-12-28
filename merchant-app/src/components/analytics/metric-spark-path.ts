// i18n-ignore-file — pure path math, no UI copy.
import { area as d3Area, line as d3Line, curveMonotoneX } from 'd3-shape'

export type MetricSparkPoint = {
  day: string
  value: number | null
  compare?: number | null
}

export type MetricSparkKind = 'line' | 'bars' | 'ratio'

export type MetricSparkBucket = {
  /** First day of the bucket (ISO). */
  day: string
  /** Tooltip label stem — caller i18n-ifies (« Semaine du … »). */
  labelDay: string
  value: number | null
  compare: number | null
  /** How many source days rolled into this bucket. */
  span: number
}

export type MetricSparkAggregate = 'day' | 'week' | 'month'

export type MetricSparkLayout = {
  aggregate: MetricSparkAggregate
  buckets: MetricSparkBucket[]
  linePath: string | null
  areaPath: string | null
  comparePath: string | null
  bars: Array<{ x: number; y: number; w: number; h: number; value: number }>
  /** Single real point → soft flat baseline + this dot (never a triangle). */
  singleDot: { x: number; y: number } | null
  /**
   * When the series starts mid-period, x of the first real point in viewBox units.
   * Caller fades the stroke from this x over ~8 % of the width.
   */
  strokeFadeFromX: number | null
  /** viewBox width / height used for the paths (2× displayed MetricCard slot). */
  vb: { w: number; h: number }
}

/** Display slot ≈ 320×48; viewBox is 2× so strokes stay crisp. */
const VB_W = 640
const VB_H = 96
/** ~3 px on the 48 px slot (viewBox is 2×), plus headroom so the peak stroke is not clipped. */
const PAD_Y = 8
/** Soft fade length when a series starts mid-card (~8 % of width). */
const STROKE_FADE_W = VB_W * 0.08

function isoWeekStart(day: string): string {
  const d = new Date(`${day}T12:00:00Z`)
  if (Number.isNaN(d.getTime())) return day
  const dow = d.getUTCDay() || 7 // Mon=1 … Sun=7
  d.setUTCDate(d.getUTCDate() - (dow - 1))
  return d.toISOString().slice(0, 10)
}

function monthStart(day: string): string {
  return `${day.slice(0, 7)}-01`
}

/** > half the buckets are 0 / empty → roll up. */
export function pickSparkAggregate(points: MetricSparkPoint[]): MetricSparkAggregate {
  if (points.length < 8) return 'day'
  const empty = points.filter((p) => p.value == null || p.value === 0).length
  if (empty / points.length <= 0.5) return 'day'
  if (points.length > 60) return 'month'
  return 'week'
}

function rollup(
  points: MetricSparkPoint[],
  keyOf: (day: string) => string,
): MetricSparkBucket[] {
  const map = new Map<
    string,
    { day: string; sum: number; n: number; cSum: number; cN: number; span: number }
  >()
  for (const p of points) {
    const key = keyOf(p.day)
    const cur = map.get(key) ?? { day: key, sum: 0, n: 0, cSum: 0, cN: 0, span: 0 }
    cur.span += 1
    if (p.value != null && Number.isFinite(p.value)) {
      cur.sum += p.value
      cur.n += 1
    }
    if (p.compare != null && Number.isFinite(p.compare)) {
      cur.cSum += p.compare
      cur.cN += 1
    }
    map.set(key, cur)
  }
  return [...map.values()].map((b) => ({
    day: b.day,
    labelDay: b.day,
    value: b.n ? b.sum : null,
    compare: b.cN ? b.cSum : null,
    span: b.span,
  }))
}

/**
 * Build buckets (day / week / month). Count metrics sum; ratio metrics average
 * only days with a value (empty days stay gaps when aggregate=day).
 */
export function buildSparkBuckets(
  points: MetricSparkPoint[],
  kind: MetricSparkKind,
  forceAggregate?: MetricSparkAggregate,
): { aggregate: MetricSparkAggregate; buckets: MetricSparkBucket[] } {
  const aggregate = forceAggregate ?? pickSparkAggregate(points)
  if (aggregate === 'day') {
    return {
      aggregate,
      buckets: points.map((p) => ({
        day: p.day,
        labelDay: p.day,
        value: p.value,
        compare: p.compare ?? null,
        span: 1,
      })),
    }
  }
  const keyOf = aggregate === 'week' ? isoWeekStart : monthStart
  // Ratios: average of non-null days in the bucket (never invent zeros).
  if (kind === 'ratio') {
    const map = new Map<
      string,
      { day: string; vals: number[]; compares: number[]; span: number }
    >()
    for (const p of points) {
      const key = keyOf(p.day)
      const cur = map.get(key) ?? { day: key, vals: [], compares: [], span: 0 }
      cur.span += 1
      if (p.value != null && Number.isFinite(p.value)) cur.vals.push(p.value)
      if (p.compare != null && Number.isFinite(p.compare)) cur.compares.push(p.compare)
      map.set(key, cur)
    }
    return {
      aggregate,
      buckets: [...map.values()].map((b) => ({
        day: b.day,
        labelDay: b.day,
        value: b.vals.length
          ? Math.round((b.vals.reduce((a, c) => a + c, 0) / b.vals.length) * 10) / 10
          : null,
        compare: b.compares.length
          ? Math.round((b.compares.reduce((a, c) => a + c, 0) / b.compares.length) * 10) / 10
          : null,
        span: b.span,
      })),
    }
  }
  return { aggregate, buckets: rollup(points, keyOf) }
}

function yScale(values: number[], h: number): (v: number) => number {
  const min = Math.min(0, ...values)
  const rawMax = Math.max(...values, 0)
  const max = rawMax === min ? rawMax + 1 : min + (rawMax - min) * 1.15
  const span = max - min || 1
  const inner = h - PAD_Y * 2
  return (v: number) => PAD_Y + inner - ((v - min) / span) * inner
}

function finiteSeries(
  buckets: MetricSparkBucket[],
  key: 'value' | 'compare',
  yOf: (v: number) => number,
): Array<{ x: number; y: number; v: number } | null> {
  const n = buckets.length
  if (n === 0) return []
  const step = n <= 1 ? 0 : VB_W / (n - 1)
  return buckets.map((b, i) => {
    const v = b[key]
    if (v == null || !Number.isFinite(v)) return null
    return { x: n <= 1 ? VB_W / 2 : i * step, y: yOf(v), v }
  })
}

function firstDefinedX(
  series: Array<{ x: number; y: number; v: number } | null>,
): number | null {
  for (const p of series) {
    if (p) return p.x
  }
  return null
}

/** Build SVG paths for a sparkline — always curveMonotoneX, fixed 2× viewBox. */
export function layoutMetricSpark(
  points: MetricSparkPoint[],
  kind: MetricSparkKind = 'line',
): MetricSparkLayout {
  const { aggregate, buckets } = buildSparkBuckets(points, kind)
  const scaleNums = buckets
    .flatMap((b) => [b.value, b.compare])
    .filter((v): v is number => v != null && Number.isFinite(v))
  const yOf = scaleNums.length ? yScale(scaleNums, VB_H) : () => VB_H / 2
  const primary = finiteSeries(buckets, 'value', yOf)
  const compare = finiteSeries(buckets, 'compare', yOf)
  const definedPrimary = primary.filter((p): p is { x: number; y: number; v: number } => p != null)

  const lineGen = d3Line<{ x: number; y: number; v: number } | null>()
    .defined((d) => d != null)
    .x((d) => d!.x)
    .y((d) => d!.y)
    .curve(curveMonotoneX)

  const areaGen = d3Area<{ x: number; y: number; v: number } | null>()
    .defined((d) => d != null)
    .x((d) => d!.x)
    .y0(VB_H - PAD_Y)
    .y1((d) => d!.y)
    .curve(curveMonotoneX)

  // Count metrics with sparse (rolled-up) data → thin rounded bars; ratios always line with gaps.
  const preferBars = kind === 'bars' && aggregate !== 'day'

  let bars: MetricSparkLayout['bars'] = []
  if (preferBars) {
    const nums = buckets.map((b) => b.value).filter((v): v is number => v != null && Number.isFinite(v))
    const barY = nums.length ? yScale(nums, VB_H) : () => VB_H / 2
    const slot = VB_W / Math.max(buckets.length, 1)
    const barW = Math.max(4, Math.min(20, slot * 0.45))
    bars = buckets
      .map((b, i) => {
        if (b.value == null || !Number.isFinite(b.value)) return null
        const y = barY(b.value)
        const base = VB_H - PAD_Y
        return {
          x: i * slot + (slot - barW) / 2,
          y,
          w: barW,
          h: Math.max(2, base - y),
          value: b.value,
        }
      })
      .filter((b): b is NonNullable<typeof b> => b != null)
  }

  const drawLine = !preferBars || bars.length === 0
  let linePath: string | null = null
  let areaPath: string | null = null
  let singleDot: MetricSparkLayout['singleDot'] = null

  if (drawLine) {
    if (definedPrimary.length === 1) {
      const p = definedPrimary[0]!
      singleDot = { x: p.x, y: p.y }
      // Soft flat line across the card — never a triangle / single-segment spike.
      linePath = `M0,${p.y.toFixed(2)} L${VB_W},${p.y.toFixed(2)}`
      areaPath = `M0,${(VB_H - PAD_Y).toFixed(2)} L0,${p.y.toFixed(2)} L${VB_W},${p.y.toFixed(2)} L${VB_W},${(VB_H - PAD_Y).toFixed(2)} Z`
    } else if (definedPrimary.length > 1) {
      linePath = lineGen(primary)
      areaPath = areaGen(primary)
    }
  }

  const firstX = firstDefinedX(primary)
  const strokeFadeFromX =
    firstX != null && firstX > VB_W * 0.02 && definedPrimary.length >= 1 ? firstX : null

  return {
    aggregate,
    buckets,
    linePath,
    areaPath,
    comparePath: definedPrimary.length === 1 ? null : lineGen(compare),
    bars: drawLine ? [] : bars,
    singleDot,
    strokeFadeFromX,
    vb: { w: VB_W, h: VB_H },
  }
}

export const METRIC_SPARK_VB = { w: VB_W, h: VB_H } as const
export const METRIC_SPARK_STROKE_FADE_W = STROKE_FADE_W
