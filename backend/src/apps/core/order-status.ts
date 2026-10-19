import type { OrderStatus } from '@prisma/client'

import {
  LIFECYCLE_CODES,
  LIFECYCLE_STATUSES,
  allowedNextStatuses,
  canFulfillmentTransition,
  canTransition,
  fulfillmentNextStatuses,
  isFulfillmentOnlyTarget,
  orderStatusRank,
} from './lifecycle'

export {
  allowedNextStatuses,
  canFulfillmentTransition,
  canTransition,
  isFulfillmentOnlyTarget,
  orderStatusRank,
} from './lifecycle'

/**
 * Cibles fulfillment — jamais proposées dans le dropdown / drawer / bulk manuel.
 * Dérivées du registre lifecycle.
 */
export const FULFILLMENT_ONLY_TARGETS = LIFECYCLE_CODES.filter(
  (code) => LIFECYCLE_STATUSES[code].fulfillmentOnlyTarget,
)

/** Transitions pipeline (sources shipping / scan / courier), hors arêtes agent. */
export const FULFILLMENT_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = Object.fromEntries(
  LIFECYCLE_CODES.map((code) => [code, fulfillmentNextStatuses(code)]).filter(([, next]) => next.length > 0),
)

/** Transitions manuelles autorisées (agent / admin). */
export const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = Object.fromEntries(
  LIFECYCLE_CODES.map((code) => [code, allowedNextStatuses(code)]),
) as Record<OrderStatus, OrderStatus[]>

export { canCancelFromExternal, isEditableByExternal } from './lifecycle'

export function mapExternalStatusHint(external?: string | null): OrderStatus | null {
  if (!external) return null
  const s = external.toLowerCase().trim().replace(/[\s-]+/g, '_')

  if (s.includes('unfulfill') || s.includes('not_fulfilled')) return null
  if (s.includes('unpaid') || s.includes('unconfirm')) return null

  if (s.includes('cancel')) return 'CANCELLED'
  if (s.includes('out_for_delivery')) return 'OUT_FOR_DELIVERY'
  if (s.includes('delivery_fail') || s.includes('failed_delivery') || s.includes('undeliver')) {
    return 'DELIVERY_FAILED'
  }
  if (/(^|_)delivered($|_)/.test(s) || s === 'delivered') return 'DELIVERED'
  if (
    s === 'fulfilled' ||
    s === 'shipped' ||
    s === 'partial' ||
    s === 'partially_fulfilled' ||
    /(^|_)fulfilled($|_)/.test(s) ||
    /(^|_)shipped($|_)/.test(s)
  ) {
    return 'SHIPPED'
  }
  if (s.includes('store_pickup') || s.includes('ready_for_pickup') || s === 'pickup') return 'STORE_PICKUP'
  if (s.includes('return_requested') || s.includes('customer_return')) return 'RETURN_REQUESTED'
  if (s.includes('exchange_requested')) return 'EXCHANGE_REQUESTED'
  if (s.includes('pack') || s.includes('prepar')) return 'PACKING'
  // Shopify financial_status=paid ≠ After Lead PAID (encaissement COD post-livraison).
  // Ne mapper vers PAID que si le signal inclut clairement une livraison terminée + paiement.
  if (
    (s.includes('paid') && s.includes('deliver')) ||
    s === 'cod_paid' ||
    s === 'payment_collected'
  ) {
    return 'PAID'
  }
  if (/(^|_)confirmed($|_)/.test(s) || s === 'confirmed') return 'CONFIRMED'
  return null
}

/** Labels FR canoniques — lus depuis le registre lifecycle. */
export const ORDER_STATUS_LABEL_FR: Record<OrderStatus, string> = Object.fromEntries(
  LIFECYCLE_CODES.map((code) => [code, LIFECYCLE_STATUSES[code].meaning.fr]),
) as Record<OrderStatus, string>
