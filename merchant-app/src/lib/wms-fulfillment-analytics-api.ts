import { apiFetch } from '@/lib/api'
import type { PrepPeriod } from '@/lib/wms-prep-analytics-api'
import type { WmsTeamShift, WmsTeamWorker } from '@/lib/wms-team-api'

export type FulfillmentFilters = {
  period: PrepPeriod
  from?: string
  to?: string
  shift?: WmsTeamShift
  warehouseId?: string
  userId?: string
}

export type FulfillmentKpi = { value: number | null; delta: number | null }

export type FulfillmentAnalytics = {
  range: { from: string; to: string; shift: string; timezone: string }
  previous: { from: string; to: string }
  timingMs?: number
  kpis: {
    ordersPicked: FulfillmentKpi
    ordersPacked: FulfillmentKpi
    gap: FulfillmentKpi
    damaged: FulfillmentKpi
    avgPickMs: FulfillmentKpi
    avgPackMs: FulfillmentKpi
    lateOrders: FulfillmentKpi
    ordersPerHour: FulfillmentKpi
  }
  slim: {
    late: {
      count: number
      more: boolean
      orders: { orderId: string; externalNumber: string | null; pickedAt: string }[]
    }
  }
  series: {
    volume: Array<{
      day: string
      ordersPicked: number
      ordersPacked: number
      ordersPickedCompare?: number | null
      ordersPackedCompare?: number | null
      damaged: number
      missing: number
      avgPickMs: number | null
      avgPackMs: number | null
      avgPickMsCompare?: number | null
      avgPackMsCompare?: number | null
    }>
    packedByWorker: Array<Record<string, string | number>>
    workerKeys: { key: string; name: string }[]
  }
  workers: WmsTeamWorker[]
  filters: { workers: { userId: string; name: string }[] }
}

function qs(filters: FulfillmentFilters): string {
  const p = new URLSearchParams()
  p.set('period', filters.period)
  if (filters.from) p.set('from', filters.from)
  if (filters.to) p.set('to', filters.to)
  if (filters.shift && filters.shift !== 'all') p.set('shift', filters.shift)
  if (filters.warehouseId) p.set('warehouseId', filters.warehouseId)
  if (filters.userId) p.set('userId', filters.userId)
  return p.toString()
}

export async function fetchFulfillmentAnalytics(
  token: string,
  filters: FulfillmentFilters,
): Promise<FulfillmentAnalytics> {
  return apiFetch<FulfillmentAnalytics>(`/inventory/wms/team/fulfillment?${qs(filters)}`, { token })
}
