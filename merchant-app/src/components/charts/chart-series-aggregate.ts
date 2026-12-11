// i18n-ignore-file — pure series rollup for ChartLine, no UI copy.
import { pickSparkAggregate, type MetricSparkAggregate } from '@/components/analytics/metric-spark-path'

function isoWeekStart(day: string): string {
  const d = new Date(`${day}T12:00:00Z`)
  if (Number.isNaN(d.getTime())) return day
  const dow = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() - (dow - 1))
  return d.toISOString().slice(0, 10)
}

function monthStart(day: string): string {
  return `${day.slice(0, 7)}-01`
}

/**
 * Sparse-data rollup for multi-series chart rows (same rule as MetricSparklines):
 * when more than half the days are 0/empty across primary keys → week (or month).
 * Curve is always monotoneX (smooth through 2–5 points; never sharp corners).
 */
export function aggregateChartSeries(
  data: Array<Record<string, unknown>>,
  xKey: string,
  valueKeys: readonly string[],
  opts: { money?: boolean; forceAggregate?: MetricSparkAggregate } = {},
): {
  data: Array<Record<string, unknown>>
  aggregate: MetricSparkAggregate
  /** Always d3 curveMonotoneX via Recharts `monotoneX`. */
  curve: 'monotoneX'
  preferBars: boolean
  /** First index with a finite primary value — for mid-period stroke fade-in. */
  firstValueIndex: number
  /** True when the primary series has exactly one finite point. */
  singlePoint: boolean
} {
  if (!data.length || !valueKeys.length) {
    return {
      data,
      aggregate: 'day',
      curve: 'monotoneX',
      preferBars: false,
      firstValueIndex: -1,
      singlePoint: false,
    }
  }
  const primaryKey = valueKeys[0]!
  const sparkPts = data.map((row) => ({
    day: String(row[xKey] ?? ''),
    value: (() => {
      const v = Number(row[primaryKey])
      return Number.isFinite(v) ? v : null
    })(),
  }))
  const aggregate = opts.forceAggregate ?? pickSparkAggregate(sparkPts)
  if (aggregate === 'day') {
    const finiteIdx = data
      .map((row, i) => {
        const raw = row[primaryKey]
        if (raw == null || raw === '') return -1
        const v = Number(raw)
        return Number.isFinite(v) ? i : -1
      })
      .filter((i) => i >= 0)
    return {
      data,
      aggregate,
      curve: 'monotoneX',
      preferBars: false,
      firstValueIndex: finiteIdx[0] ?? -1,
      singlePoint: finiteIdx.length === 1,
    }
  }
  const keyOf = aggregate === 'week' ? isoWeekStart : monthStart
  const map = new Map<string, Record<string, unknown>>()
  for (const row of data) {
    const day = String(row[xKey] ?? '')
    const bucket = keyOf(day)
    const cur = map.get(bucket) ?? { [xKey]: bucket }
    for (const k of valueKeys) {
      const v = Number(row[k])
      if (!Number.isFinite(v)) continue
      // Ratios / money rates: average; counts: sum. Money totals sum.
      const isRate = /rate|pct|margin|yield/i.test(k)
      if (isRate) {
        const nKey = `__n_${k}`
        const prevN = Number(cur[nKey] ?? 0)
        const prev = Number(cur[k] ?? 0)
        cur[k] = (prev * prevN + v) / (prevN + 1)
        cur[nKey] = prevN + 1
      } else {
        cur[k] = Number(cur[k] ?? 0) + v
      }
    }
    map.set(bucket, cur)
  }
  const rolled = [...map.values()].map((row) => {
    const out = { ...row }
    for (const k of Object.keys(out)) {
      if (k.startsWith('__n_')) delete out[k]
    }
    return out
  })
  const finiteIdx = rolled
    .map((row, i) => {
      const raw = row[primaryKey]
      if (raw == null || raw === '') return -1
      const v = Number(raw)
      return Number.isFinite(v) ? i : -1
    })
    .filter((i) => i >= 0)
  // Count metrics (non-money) on rolled sparse data → bars preferred by caller.
  const preferBars = !opts.money
  return {
    data: rolled,
    aggregate,
    curve: 'monotoneX',
    preferBars,
    firstValueIndex: finiteIdx[0] ?? -1,
    singlePoint: finiteIdx.length === 1,
  }
}
