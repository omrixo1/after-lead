import { OrderStatus } from '@prisma/client'

/**
 * Table de correspondance Intigo → statuts After Lead.
 *
 * Exact codes win over ranges. Known event types from Intigo webhooks:
 * - 1000 pickup_pending
 * - 2000 pending_delivery
 * - 2004 in_depot
 * - 3100 in_transit
 * - 4000 out_for_delivery
 * - 5000 delivered
 * - 6000 return_pending
 * - 6900 returned (« Retour reçu ») → RETURNED (restock)
 */
export const INTIGO_STATUS_EXACT: Record<number, { status: OrderStatus; label: string }> = {
  99: { status: OrderStatus.SHIPPED, label: 'Réacheminé' },
  1000: { status: OrderStatus.AT_FULFILLMENT, label: 'En attente d’enlèvement' },
  1100: { status: OrderStatus.CANCELLED, label: 'Enlèvement annulé' },
  2000: { status: OrderStatus.SHIPPED, label: 'En attente de livraison' },
  2001: { status: OrderStatus.DELIVERY_FAILED, label: 'Échec de livraison — à relancer' },
  2004: { status: OrderStatus.SHIPPED, label: 'Reçu en dépôt' },
  2100: { status: OrderStatus.DELIVERY_FAILED, label: 'Échec de livraison — à relancer' },
  3100: { status: OrderStatus.SHIPPED, label: 'En transit' },
  4000: { status: OrderStatus.OUT_FOR_DELIVERY, label: 'En cours de livraison' },
  5000: { status: OrderStatus.DELIVERED, label: 'Livré' },
  6000: { status: OrderStatus.RETURN_IN_TRANSIT, label: 'Préparation retour' },
  /** « Retour reçu » — must restock (not RETURN_IN_TRANSIT). */
  6900: { status: OrderStatus.RETURNED, label: 'Retour reçu' },
}

export const INTIGO_STATUS_RANGES: Array<{
  from: number
  to: number
  status: OrderStatus
  label: string
}> = [
  { from: 2000, to: 2999, status: OrderStatus.SHIPPED, label: 'En dépôt / en livraison' },
  { from: 3000, to: 3999, status: OrderStatus.SHIPPED, label: 'Transfert' },
  { from: 4000, to: 4999, status: OrderStatus.OUT_FOR_DELIVERY, label: 'En cours de livraison' },
  { from: 5000, to: 5999, status: OrderStatus.DELIVERED, label: 'Livré' },
  { from: 6001, to: 6899, status: OrderStatus.RETURN_IN_TRANSIT, label: 'Retour en cours' },
  { from: 6901, to: 6999, status: OrderStatus.RETURN_IN_TRANSIT, label: 'Retour en cours' },
  { from: 7000, to: 7999, status: OrderStatus.RETURNED, label: 'Retourné' },
]

export type IntigoMappedStatus = {
  /** Statut After Lead, ou null si le code est inconnu (on ne bouge pas). */
  status: OrderStatus | null
  known: boolean
  label: string | null
}

export function mapIntigoStatus(code: number | null | undefined): IntigoMappedStatus {
  if (code == null || !Number.isFinite(code)) return { status: null, known: false, label: null }
  const exact = INTIGO_STATUS_EXACT[code]
  if (exact) return { status: exact.status, known: true, label: exact.label }
  for (const range of INTIGO_STATUS_RANGES) {
    if (code >= range.from && code <= range.to) {
      return { status: range.status, known: true, label: range.label }
    }
  }
  return { status: null, known: false, label: null }
}

/** Pickup pending at Intigo — livreur has not collected yet. */
export const INTIGO_STATUS_PICKUP_PENDING = 1000

/** True when the parcel has left « en attente d’enlèvement » (auto-Remis). */
export function intigoLeftPickupPending(newStatus: number): boolean {
  return Number.isFinite(newStatus) && newStatus !== INTIGO_STATUS_PICKUP_PENDING && newStatus !== 1100
}
