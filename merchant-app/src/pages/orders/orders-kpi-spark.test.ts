import { describe, expect, it } from 'vitest'

import type { DashboardSeriesPoint } from '@/lib/dashboard-api'
import {
  ORDERS_KPI_SERIES_KEY,
  ordersKpiSparkValues,
  type OrdersKpiCardKey,
} from './orders-kpi-spark'

const point = (over: Partial<DashboardSeriesPoint> = {}): DashboardSeriesPoint => ({
  day: '2026-10-01',
  orders: 8,
  confirmed: 5,
  confirmedForRate: 3,
  treated: 4,
  pending: 1,
  cancelled: 9,
  delivered: 2,
  returned: 1,
  other: 0,
  revenue: 0,
  toCollect: 0,
  collected: 0,
  ...over,
})

describe('orders KPI spark series', () => {
  it('maps each card key to the same metric as the number shown', () => {
    expect(ORDERS_KPI_SERIES_KEY).toEqual({
      all: 'orders',
      pending: null,
      confirmationRate: 'confirmationRate',
      delivered: 'delivered',
      returns: 'returned',
    } satisfies Record<OrdersKpiCardKey, string | null>)
  })

  it('Retours uses returned, not cancelled', () => {
    expect(ordersKpiSparkValues([point()], 'returns')).toEqual([1])
    expect(ordersKpiSparkValues([point()], 'all')).toEqual([8])
    expect(ordersKpiSparkValues([point()], 'delivered')).toEqual([2])
    expect(ordersKpiSparkValues([point()], 'pending')).toBeUndefined()
  })

  it('Taux de confirmation is confirmées ÷ traitées; 0 traitées is a gap', () => {
    expect(ordersKpiSparkValues([point()], 'confirmationRate')).toEqual([75])
    expect(
      ordersKpiSparkValues([point({ confirmedForRate: 0, treated: 0 })], 'confirmationRate'),
    ).toEqual([null])
  })
})
