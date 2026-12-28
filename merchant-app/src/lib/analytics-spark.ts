// i18n-ignore-file — series math only, no UI copy.
import type { MetricSparkPoint } from '@/components/analytics'
import type { DashboardSeriesPoint } from '@/lib/dashboard-api'

type SeriesKey = keyof DashboardSeriesPoint

/** Map a numeric series field into MetricCard spark points (optional compare). */
export function sparkFromSeries(
  series: DashboardSeriesPoint[] | undefined,
  compare: DashboardSeriesPoint[] | undefined,
  key: SeriesKey,
): MetricSparkPoint[] {
  if (!series?.length) return []
  return series.map((p, i) => ({
    day: p.day,
    value: typeof p[key] === 'number' ? (p[key] as number) : null,
    compare: compare?.[i] && typeof compare[i]![key] === 'number' ? (compare[i]![key] as number) : null,
  }))
}

/** Daily rate = num / den × 100 (1 decimal). Gaps when den is 0. */
export function rateSpark(
  series: DashboardSeriesPoint[] | undefined,
  compare: DashboardSeriesPoint[] | undefined,
  numKey: 'confirmed' | 'confirmedForRate' | 'delivered' | 'returned' | 'cancelled',
  denKey: 'orders' | 'confirmed' | 'delivered' | 'treated',
): MetricSparkPoint[] {
  if (!series?.length) return []
  return series.map((p, i) => {
    const den = Number(p[denKey] ?? 0)
    const num = Number(p[numKey] ?? (numKey === 'confirmedForRate' ? p.confirmed : 0) ?? 0)
    const c = compare?.[i]
    const cDen = c ? Number(c[denKey] ?? 0) : 0
    const cNum = c ? Number(c[numKey] ?? (numKey === 'confirmedForRate' ? c.confirmed : 0) ?? 0) : 0
    return {
      day: p.day,
      value: den ? Math.round((num / den) * 1000) / 10 : null,
      compare: cDen ? Math.round((cNum / cDen) * 1000) / 10 : null,
    }
  })
}

/** Return rate among terminal outcomes: returned ÷ (delivered + returned). */
export function returnRateSpark(
  series: DashboardSeriesPoint[] | undefined,
  compare: DashboardSeriesPoint[] | undefined,
): MetricSparkPoint[] {
  if (!series?.length) return []
  return series.map((p, i) => {
    const den = Number(p.delivered ?? 0) + Number(p.returned ?? 0)
    const num = Number(p.returned ?? 0)
    const c = compare?.[i]
    const cDen = c ? Number(c.delivered ?? 0) + Number(c.returned ?? 0) : 0
    const cNum = c ? Number(c.returned ?? 0) : 0
    return {
      day: p.day,
      value: den ? Math.round((num / den) * 1000) / 10 : null,
      compare: cDen ? Math.round((cNum / cDen) * 1000) / 10 : null,
    }
  })
}

/** Panier moyen = ordersAmount ÷ orders. */
export function basketSpark(
  series: DashboardSeriesPoint[] | undefined,
  compare: DashboardSeriesPoint[] | undefined,
): MetricSparkPoint[] {
  if (!series?.length) return []
  return series.map((p, i) => {
    const orders = Number(p.orders ?? 0)
    const amount = Number(p.ordersAmount ?? 0)
    const c = compare?.[i]
    const cOrders = c ? Number(c.orders ?? 0) : 0
    const cAmount = c ? Number(c.ordersAmount ?? 0) : 0
    return {
      day: p.day,
      value: orders > 0 ? Math.round((amount / orders) * 1000) / 1000 : null,
      compare: cOrders > 0 ? Math.round((cAmount / cOrders) * 1000) / 1000 : null,
    }
  })
}
