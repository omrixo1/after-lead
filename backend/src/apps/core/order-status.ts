import type { OrderStatus } from '@prisma/client'

/**
 * Rang monotone pour webhooks externes : un hint externe ne peut jamais baisser ce rang.
 * Les transitions manuelles agents sont contrôlées par ALLOWED_TRANSITIONS.
 */
const RANK: Record<OrderStatus, number> = {
  PENDING: 10,
  CONFIRMED: 20,
  AWAITING_STOCK: 25,
  PACKING: 28,
  READY_TO_SHIP: 30,
  POSTPONED: 27,
  SHIPPED: 40,
  OUT_FOR_DELIVERY: 45,
  DELIVERY_FAILED: 47,
  DELIVERED: 50,
  PAID: 50,
  RETURN_IN_TRANSIT: 55,
  RETURNED: 60,
  CANCELLED: 100,
  UNREACHABLE: 15,
}

/**
 * Cibles fulfillment — jamais proposées dans le dropdown / drawer / bulk manuel.
 * Atteintes uniquement via : Envoyer en préparation → PACKING, scan/Marquer emballées → READY_TO_SHIP,
 * validation manifeste (ou courier) → SHIPPED.
 */
export const FULFILLMENT_ONLY_TARGETS = [
  'PACKING',
  'READY_TO_SHIP',
  'SHIPPED',
] as const satisfies readonly OrderStatus[]

/** Transitions pipeline (sources shipping / scan / courier). */
export const FULFILLMENT_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  CONFIRMED: ['PACKING'],
  PACKING: ['READY_TO_SHIP'],
  READY_TO_SHIP: ['SHIPPED'],
}

/** Transitions manuelles autorisées (agent / admin). */
export const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ['CONFIRMED', 'AWAITING_STOCK', 'POSTPONED', 'CANCELLED', 'UNREACHABLE'],
  CONFIRMED: ['AWAITING_STOCK', 'POSTPONED', 'CANCELLED'],
  AWAITING_STOCK: ['PENDING', 'CONFIRMED', 'POSTPONED', 'CANCELLED'],
  PACKING: ['AWAITING_STOCK', 'CONFIRMED', 'POSTPONED', 'CANCELLED'],
  READY_TO_SHIP: ['CONFIRMED', 'AWAITING_STOCK', 'POSTPONED', 'CANCELLED'],
  /** Rappels / injoignable depuis reportée (file d’appels). */
  POSTPONED: ['PENDING', 'CONFIRMED', 'AWAITING_STOCK', 'CANCELLED', 'UNREACHABLE'],
  SHIPPED: ['OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'RETURN_IN_TRANSIT', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DELIVERY_FAILED', 'RETURN_IN_TRANSIT', 'POSTPONED'],
  DELIVERY_FAILED: ['OUT_FOR_DELIVERY', 'RETURN_IN_TRANSIT', 'DELIVERED', 'CANCELLED', 'POSTPONED'],
  DELIVERED: ['PAID', 'RETURN_IN_TRANSIT'],
  PAID: ['RETURN_IN_TRANSIT'],
  CANCELLED: ['PENDING', 'POSTPONED', 'CONFIRMED', 'AWAITING_STOCK'],
  RETURN_IN_TRANSIT: ['RETURNED', 'DELIVERED'],
  RETURNED: [],
  /** Réactivation manuelle manager → PENDING ; ou annulation. */
  UNREACHABLE: ['PENDING', 'CANCELLED'],
}

export function orderStatusRank(status: OrderStatus): number {
  return RANK[status] ?? 0
}

export function canCancelFromExternal(status: OrderStatus): boolean {
  return status === 'PENDING' || status === 'CONFIRMED'
}

export function isEditableByExternal(status: OrderStatus): boolean {
  return status === 'PENDING' || status === 'AWAITING_STOCK'
}

export function allowedNextStatuses(from: OrderStatus): OrderStatus[] {
  return ALLOWED_TRANSITIONS[from] ?? []
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return false
  return allowedNextStatuses(from).includes(to)
}

export function canFulfillmentTransition(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return false
  return (FULFILLMENT_TRANSITIONS[from] ?? []).includes(to)
}

export function isFulfillmentOnlyTarget(status: OrderStatus): boolean {
  return (FULFILLMENT_ONLY_TARGETS as readonly OrderStatus[]).includes(status)
}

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

/** Labels FR canoniques — source unique backend / docs. */
export const ORDER_STATUS_LABEL_FR: Record<OrderStatus, string> = {
  PENDING: 'En attente',
  CONFIRMED: 'Confirmée',
  AWAITING_STOCK: 'Attente stock',
  PACKING: 'En préparation',
  READY_TO_SHIP: 'Prêt à expédier',
  POSTPONED: 'Reportée',
  SHIPPED: 'Expédiée',
  OUT_FOR_DELIVERY: 'En livraison',
  DELIVERY_FAILED: 'Échec livraison',
  DELIVERED: 'Livrée',
  PAID: 'Payée',
  CANCELLED: 'Annulée',
  RETURN_IN_TRANSIT: 'Retour en cours',
  RETURNED: 'Retournée',
  UNREACHABLE: 'Injoignable',
}
