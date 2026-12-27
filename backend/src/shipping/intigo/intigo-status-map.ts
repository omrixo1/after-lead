import { OrderStatus } from '@prisma/client'

/**
 * Table de correspondance Intigo → statuts After Lead.
 * Partner V3.5.0 status table (api.intigo.net/docs). Exact codes win over ranges.
 */
export const INTIGO_STATUS_EXACT: Record<number, { status: OrderStatus; label: string }> = {
  99: { status: OrderStatus.SHIPPED, label: 'Réacheminé' },
  1000: { status: OrderStatus.AT_FULFILLMENT, label: 'En attente d’enlèvement' },
  1001: { status: OrderStatus.AT_FULFILLMENT, label: 'Enlèvement en cours' },
  1002: { status: OrderStatus.AT_FULFILLMENT, label: 'Enlèvement en cours' },
  1003: { status: OrderStatus.AT_FULFILLMENT, label: 'Enlèvement en cours' },
  1004: { status: OrderStatus.AT_FULFILLMENT, label: 'Enlèvement en cours' },
  1005: { status: OrderStatus.AT_FULFILLMENT, label: 'Enlèvement en cours' },
  1006: { status: OrderStatus.AT_FULFILLMENT, label: 'Enlèvement en cours' },
  1007: { status: OrderStatus.AT_FULFILLMENT, label: 'Enlèvement en cours' },
  1008: { status: OrderStatus.AT_FULFILLMENT, label: 'Enlèvement en cours' },
  1100: { status: OrderStatus.CANCELLED, label: 'Enlèvement annulé' },
  1101: { status: OrderStatus.CANCELLED, label: 'Annulation' },
  1102: { status: OrderStatus.CANCELLED, label: 'Annulation' },
  2000: { status: OrderStatus.SHIPPED, label: 'En attente de livraison' },
  2001: { status: OrderStatus.DELIVERY_FAILED, label: 'Échec de livraison — à relancer' },
  2004: { status: OrderStatus.SHIPPED, label: 'Reçu en dépôt' },
  /** Vérification — still in the delivery flow, not a delivery failure. */
  2100: { status: OrderStatus.SHIPPED, label: 'En vérification' },
  3100: { status: OrderStatus.SHIPPED, label: 'En transit' },
  3201: { status: OrderStatus.RETURN_IN_TRANSIT, label: 'Transfert retour' },
  4000: { status: OrderStatus.OUT_FOR_DELIVERY, label: 'En cours de livraison' },
  5000: { status: OrderStatus.DELIVERED, label: 'Livré' },
  6000: { status: OrderStatus.RETURN_IN_TRANSIT, label: 'Préparation retour' },
  6001: { status: OrderStatus.RETURN_IN_TRANSIT, label: 'Retour prêt' },
  6500: { status: OrderStatus.RETURN_IN_TRANSIT, label: 'Retour échange' },
  /** « Retour reçu » — must restock (not RETURN_IN_TRANSIT). */
  6900: { status: OrderStatus.RETURNED, label: 'Retour reçu' },
  9000: { status: OrderStatus.CANCELLED, label: 'Annulé par le transporteur' },
  9001: { status: OrderStatus.CANCELLED, label: 'Annulé par le transporteur' },
  9002: { status: OrderStatus.CANCELLED, label: 'Annulé par le transporteur' },
  9003: { status: OrderStatus.CANCELLED, label: 'Annulé par le transporteur' },
  9004: { status: OrderStatus.CANCELLED, label: 'Annulé par le transporteur' },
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

/** Pickup steps 1000–1008 and pickup cancellations 1100–1102. */
export function intigoStillAwaitingPickup(status: number): boolean {
  if (!Number.isFinite(status)) return false
  if (status >= 1000 && status <= 1008) return true
  if (status >= 1100 && status <= 1102) return true
  return false
}

/** True when the parcel has left pickup (auto-Remis). False for 1000–1008 and 1100–1102. */
export function intigoLeftPickupPending(newStatus: number): boolean {
  return Number.isFinite(newStatus) && !intigoStillAwaitingPickup(newStatus)
}
