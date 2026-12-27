// i18n-ignore-file — Intigo status codes and carrier key matching, never rendered raw.
/** Partner V3 cancel outcome from the Intigo status code (mirrors backend). */

export type IntigoCancelKind = 'pickup' | 'warehouse' | 'transit' | 'blocked'

export type IntigoCancelBlockReason = 'route' | 'delivered' | 'returning' | 'cancelled' | 'unknown'

export type IntigoCancelPolicy = {
  kind: IntigoCancelKind
  cancellable: boolean
  blockReason: IntigoCancelBlockReason | null
}

export function parseIntigoStatusCode(raw: string | number | null | undefined): number | null {
  if (raw == null || raw === '') return null
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim())
  return Number.isFinite(n) ? n : null
}

export function classifyIntigoCancel(code: number | null | undefined): IntigoCancelPolicy {
  if (code == null || !Number.isFinite(code)) {
    return { kind: 'blocked', cancellable: false, blockReason: 'unknown' }
  }
  if (code >= 1000 && code <= 1008) {
    return { kind: 'pickup', cancellable: true, blockReason: null }
  }
  if (code >= 2000 && code <= 2999) {
    return { kind: 'warehouse', cancellable: true, blockReason: null }
  }
  if (code >= 3000 && code <= 3999) {
    return { kind: 'transit', cancellable: true, blockReason: null }
  }
  if (code === 1100 || (code >= 1101 && code <= 1102) || (code >= 9000 && code <= 9004)) {
    return { kind: 'blocked', cancellable: false, blockReason: 'cancelled' }
  }
  if (code >= 4000 && code <= 4999) {
    return { kind: 'blocked', cancellable: false, blockReason: 'route' }
  }
  if (code >= 5000 && code <= 5999) {
    return { kind: 'blocked', cancellable: false, blockReason: 'delivered' }
  }
  if (code >= 6000) {
    return { kind: 'blocked', cancellable: false, blockReason: 'returning' }
  }
  return { kind: 'blocked', cancellable: false, blockReason: 'unknown' }
}

export function isIntigoCarrier(order: {
  carrierKey?: string | null
  carrier?: string | null
  assignedCarrier?: { carrierKey?: string | null } | null
  carrierAccount?: { carrierKey?: string | null } | null
}): boolean {
  const keys = [
    order.carrierKey,
    order.carrier,
    order.assignedCarrier?.carrierKey,
    order.carrierAccount?.carrierKey,
  ]
  return keys.some((k) => (k ?? '').trim().toLowerCase() === 'intigo')
}

export function intigoCancelOutcomeKey(
  policy: IntigoCancelPolicy,
):
  | 'orders.intigo.cancelOutcomePickup'
  | 'orders.intigo.cancelOutcomeWarehouse'
  | 'orders.intigo.cancelOutcomeTransit'
  | 'orders.intigo.cancelBlockedRoute'
  | 'orders.intigo.cancelBlockedDelivered'
  | 'orders.intigo.cancelBlockedReturning'
  | 'orders.intigo.cancelBlockedCancelled'
  | 'orders.intigo.cancelBlockedUnknown' {
  if (policy.kind === 'pickup') return 'orders.intigo.cancelOutcomePickup'
  if (policy.kind === 'warehouse') return 'orders.intigo.cancelOutcomeWarehouse'
  if (policy.kind === 'transit') return 'orders.intigo.cancelOutcomeTransit'
  if (policy.blockReason === 'route') return 'orders.intigo.cancelBlockedRoute'
  if (policy.blockReason === 'delivered') return 'orders.intigo.cancelBlockedDelivered'
  if (policy.blockReason === 'returning') return 'orders.intigo.cancelBlockedReturning'
  if (policy.blockReason === 'cancelled') return 'orders.intigo.cancelBlockedCancelled'
  return 'orders.intigo.cancelBlockedUnknown'
}
