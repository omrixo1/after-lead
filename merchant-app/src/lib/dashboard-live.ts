import type { QueryClient } from '@tanstack/react-query'

import { confirmationRatePct, isConfirmationConfirmed, isConfirmationTreated } from '@afterlead/shared'

import type { DashboardOverview } from '@/lib/dashboard-api'
import type { OrderListItem, OrderStatusApi } from '@/lib/orders-api'
import { queryKeys, type QueryScope } from '@/lib/query-keys'

/** KPI refetch after order events: ~1 s after the last one, never later than 1.5 s after the first. */
const REFRESH_MS = 1_000
const REFRESH_MAX_MS = 1_500

let timer: ReturnType<typeof setTimeout> | null = null
let burstStartedAt = 0

/** An order changed: refetch the overview and attention figures on screen (the others turn stale). */
export function scheduleDashboardRefresh(queryClient: QueryClient, scope: QueryScope) {
  const now = Date.now()
  if (timer) clearTimeout(timer)
  else burstStartedAt = now
  const wait = Math.max(0, Math.min(REFRESH_MS, burstStartedAt + REFRESH_MAX_MS - now))
  timer = setTimeout(() => {
    timer = null
    void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all(scope), refetchType: 'active' })
  }, wait)
}

const SHIPPED: OrderStatusApi[] = [
  'AT_FULFILLMENT',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'PAID',
  'PARTIALLY_DELIVERED',
]
const CONFIRMED: OrderStatusApi[] = [...SHIPPED, 'CONFIRMED', 'PACKING', 'READY_TO_SHIP']
const DELIVERED: OrderStatusApi[] = ['DELIVERED', 'PAID', 'PARTIALLY_DELIVERED']
/** Presets whose window ends now, so a new order falls in them. */
const LIVE_PRESETS = new Set(['today', '7d', '30d', 'month'])

/**
 * Move the period KPIs at once, like the tab counts: +1 order, then one per bucket entered or left.
 * `from` null = the order is new. The refetch that follows confirms the figures.
 */
export function patchDashboardKpis(
  queryClient: QueryClient,
  scope: QueryScope,
  change: { order: OrderListItem; from: OrderStatusApi | null; eventAt: number },
) {
  const { order, from, eventAt } = change
  const createdAt = Date.parse(order.createdAt)
  const moved = (bucket: OrderStatusApi[]) =>
    Number(bucket.includes(order.status)) - Number(from != null && bucket.includes(from))

  for (const query of queryClient.getQueryCache().findAll({ queryKey: queryKeys.dashboard.all(scope) })) {
    const [view, filters] = query.queryKey.slice(-2) as [string, Record<string, unknown>]
    const data = query.state.data as DashboardOverview | undefined
    // Figures fetched after the event already count it.
    if (view !== 'overview' || !data?.kpis || query.state.dataUpdatedAt >= eventAt) continue
    if (data.dateBase !== 'created' || data.restricted || !LIVE_PRESETS.has(String(filters.preset))) continue
    if ((filters.memberIds as string[] | undefined)?.length || filters.connectionId || filters.provider) continue
    if (filters.boutiqueId && filters.boutiqueId !== order.boutique?.id) continue
    if (!(createdAt >= Date.parse(data.period.from))) continue

    const k = data.kpis
    const add = <T extends { value: number }>(kpi: T, n: number): T => ({ ...kpi, value: Math.max(0, kpi.value + n) })
    const orders = add(k.orders, from == null ? 1 : 0)
    // A confirmation stays counted when the order is later cancelled or returned (confirmedAt).
    const confirmed = add(k.confirmed, Math.max(0, moved(CONFIRMED)))
    const snap = (status: OrderStatusApi | null) =>
      status
        ? {
            status,
            confirmedAt:
              order.confirmedAt ??
              (status === 'PENDING' || status === 'POSTPONED' || status === 'UNREACHABLE' ? null : order.createdAt),
          }
        : null
    const before = snap(from)
    const after = snap(order.status)
    const treatedNow = data.rates?.confirmation.den ?? 0
    const confirmedNow = data.rates?.confirmation.num ?? 0
    const treated = Math.max(
      0,
      treatedNow +
        Number(after != null && isConfirmationTreated(after)) -
        Number(before != null && isConfirmationTreated(before)),
    )
    const rateConfirmed = Math.max(
      0,
      confirmedNow +
        Number(after != null && isConfirmationConfirmed(after) && isConfirmationTreated(after)) -
        Number(before != null && isConfirmationConfirmed(before) && isConfirmationTreated(before)),
    )
    const confirmationRate = confirmationRatePct(rateConfirmed, treated)
    queryClient.setQueryData<DashboardOverview>(
      query.queryKey,
      {
        ...data,
        kpis: {
          ...k,
          orders,
          realOrders: add(k.realOrders, from == null ? 1 : 0),
          confirmed,
          confirmationRate,
          delivered: add(k.delivered, moved(DELIVERED)),
          returned: add(k.returned, moved(['RETURNED'])),
          cancelled: add(k.cancelled, moved(['CANCELLED'])),
        },
        rates: data.rates
          ? {
              ...data.rates,
              confirmation: {
                ...data.rates.confirmation,
                value: confirmationRate,
                num: rateConfirmed,
                den: treated,
              },
            }
          : data.rates,
      },
      // Keep the fetch time: a burst patches every event, and « stale since » stays honest.
      { updatedAt: query.state.dataUpdatedAt },
    )
  }
}
