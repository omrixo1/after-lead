import { formatBadgeCount } from '@afterlead/ui'

import type { OrderStatusApi, OrdersCountsResponse } from '@/lib/orders-api'

/**
 * Daily COD flow: call to confirm → prepare (pick) → pack → hand to the courier → in delivery.
 * Each step groups the order statuses it is waiting on.
 */
export const ORDER_FLOW_STEPS = {
  toConfirm: ['PENDING', 'POSTPONED', 'UNREACHABLE'],
  /** What the call queue holds (PENDING + recalls): « Unreachable » orders wait for a manager, not for a call. */
  toCall: ['PENDING', 'POSTPONED'],
  /** Classic: confirmed + waiting stock (sidebar “to prepare” aggregate). */
  toPrepare: ['CONFIRMED', 'AWAITING_STOCK'],
  /** Parcel mode: confirmed orders waiting for shipping labels. */
  toLabel: ['CONFIRMED'],
  awaitingParcel: ['AWAITING_PARCEL'],
  toPack: ['PACKING'],
  readyForCourier: ['READY_TO_SHIP'],
  inDelivery: ['SHIPPED', 'OUT_FOR_DELIVERY'],
} as const satisfies Record<string, readonly OrderStatusApi[]>

export type OrderFlowStep = keyof typeof ORDER_FLOW_STEPS

export function flowStepCount(counts: OrdersCountsResponse | null | undefined, step: OrderFlowStep): number {
  if (!counts?.byStatus) return 0
  const statuses: readonly OrderStatusApi[] = ORDER_FLOW_STEPS[step]
  const total = statuses.reduce((sum, status) => sum + (counts.byStatus[status] ?? 0), 0)
  // Held « livrer plus tard » orders wait for their release day, not for the warehouse.
  const held = statuses.includes('CONFIRMED') ? (counts.scheduled ?? 0) : 0
  return Math.max(0, total - held)
}

/** @deprecated Prefer `formatBadgeCount` from `@afterlead/ui`. */
export const badgeCount = formatBadgeCount
export { formatBadgeCount }
