// i18n-ignore-file — KPI spark series mapping, no UI copy.
import { confirmationRatePct } from '@afterlead/shared'

import type { DashboardSeriesPoint } from '@/lib/dashboard-api'

export type OrdersKpiCardKey = 'all' | 'pending' | 'confirmationRate' | 'delivered' | 'returns'

/** Series field that matches the number on the card. `null` = live backlog, no spark. */
export type OrdersKpiSeriesKey = 'orders' | 'delivered' | 'returned' | 'confirmationRate'

export const ORDERS_KPI_SERIES_KEY: Record<OrdersKpiCardKey, OrdersKpiSeriesKey | null> = {
  all: 'orders',
  pending: null,
  confirmationRate: 'confirmationRate',
  delivered: 'delivered',
  returns: 'returned',
}

/** Daily confirmation rate; buckets with 0 traitées are gaps, not 0 %. */
export function ordersKpiSparkValues(
  series: DashboardSeriesPoint[],
  card: OrdersKpiCardKey,
): Array<number | null> | undefined {
  const key = ORDERS_KPI_SERIES_KEY[card]
  if (!key) return undefined
  if (key === 'confirmationRate') {
    return series.map((p) =>
      confirmationRatePct(Number(p.confirmedForRate ?? 0), Number(p.treated ?? 0)),
    )
  }
  return series.map((p) => Number(p[key] ?? 0))
}
