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
 * Returns rolled rows + curve mode (`linear` + dots when &lt; 6 points after agg).
 */
export function aggregateChartSeries(
  data: Array<Record<string, unknown>>,
  xKey: string,
  valueKeys: readonly string[],
  opts: { money?: boolean; forceAggregate?: MetricSparkAggregate } = {},
): {
  data: Array<Record<string, unknown>>
  aggregate: MetricSparkAggregate
  /** `linear` + dots when few points; otherwise monotone. */
  curve: 'linear' | 'monotoneX'
  preferBars: boolean
} {
  if (!data.length || !valueKeys.length) {
    return { data, aggregate: 'day', curve: 'linear', preferBars: false }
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
    const n = data.length
    return {
      data,
      aggregate,
      curve: n < 6 ? 'linear' : 'monotoneX',
      preferBars: false,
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
  const n = rolled.length
  // Count metrics (non-money) on rolled sparse data → bars preferred by caller.
  const preferBars = !opts.money && aggregate !== 'day'
  return {
    data: rolled,
    aggregate,
    curve: n < 6 ? 'linear' : 'monotoneX',
    preferBars,
  }
}
