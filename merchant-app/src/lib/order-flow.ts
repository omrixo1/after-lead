import type { OrderStatusApi, OrdersCountsResponse } from '@/lib/orders-api'

/**
 * Daily COD flow: call to confirm → prepare (pick) → pack → hand to the courier → in delivery.
 * Each step groups the order statuses it is waiting on.
 */
export const ORDER_FLOW_STEPS = {
  toConfirm: ['PENDING', 'POSTPONED', 'UNREACHABLE'],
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
  if (!counts) return 0
  return ORDER_FLOW_STEPS[step].reduce((sum, status) => sum + (counts.byStatus[status] ?? 0), 0)
}

/** Sidebar Préparation badge: packing in classic, labels-to-print in parcel mode. */
export function preparationBadgeStep(parcelOnly: boolean): OrderFlowStep {
  return parcelOnly ? 'toLabel' : 'toPack'
}

/** Badge text: hidden at 0, capped at « 99+ ». */
export function badgeCount(n: number): string | null {
  if (n <= 0) return null
  return n > 99 ? '99+' : String(n)
}
