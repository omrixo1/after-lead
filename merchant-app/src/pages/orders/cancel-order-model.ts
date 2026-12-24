// i18n-ignore-file — cancel reason codes persisted on the order, never rendered raw.

export const CANCEL_REASON_CODES = ['CUSTOMER', 'DUPLICATE', 'FRAUD', 'OUT_OF_STOCK', 'OTHER'] as const
export type CancelReasonCode = (typeof CANCEL_REASON_CODES)[number]

export const CANCEL_REASON_LABEL_KEY = {
  CUSTOMER: 'ordersUi.cancelReason.customer',
  DUPLICATE: 'ordersUi.cancelReason.duplicate',
  FRAUD: 'ordersUi.cancelReason.fake',
  OUT_OF_STOCK: 'ordersUi.cancelReason.stock',
  OTHER: 'ordersUi.cancelReason.other',
} as const

export function encodeCancelReason(code: CancelReasonCode, note: string): string {
  const trimmed = note.trim()
  if (code === 'OTHER') return trimmed ? `OTHER: ${trimmed}` : 'OTHER'
  return trimmed ? `${code}: ${trimmed}` : code
}

export function stockHeldStatus(status: string): boolean {
  return !['pending', 'rescheduled', 'unreachable', 'cancelled'].includes(status)
}

export function parcelAtCarrier(order: {
  trackingNumber?: string | null
  shipmentSyncedAt?: string | null
  status: string
}): boolean {
  if (order.trackingNumber?.trim() || order.shipmentSyncedAt) return true
  return ['shipped', 'delivering', 'deliveryFailed'].includes(order.status)
}

export function stockReleaseLines(
  products: Array<{ name: string; qty: number; nonPhysical?: boolean }>,
): string {
  return products
    .filter((p) => !p.nonPhysical)
    .map((p) => `${p.qty}× ${p.name}`)
    .join(', ')
}
