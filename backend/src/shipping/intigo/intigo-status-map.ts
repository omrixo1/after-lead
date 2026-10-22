import { OrderStatus } from '@prisma/client'

/**
 * Table de correspondance Intigo → statuts After Lead.
 *
 * DONNÉES (pas de logique) : compléter ici quand Intigo transmettra sa
 * liste complète des statuts. Les codes exacts priment sur les plages.
 * Codes documentés / connus à ce jour :
 * - 99    réacheminé
 * - 1000  en attente d’enlèvement
 * - 1100  enlèvement annulé
 * - 2001  relance (échec de livraison à relancer)
 * - 2004  reçu en dépôt
 * - 2100  vérification (échec de livraison à relancer)
 * - 2xxx  en dépôt / en livraison
 * - 3xxx  transfert
 * - 6000  préparation retour
 * Les plages 4xxx (en livraison), 5xxx (livré) et 6xxx/7xxx (retours)
 * suivent la convention Intigo (les modifications sont bloquées ≥ 5000) ;
 * à confirmer avec la liste officielle.
 */
export const INTIGO_STATUS_EXACT: Record<number, { status: OrderStatus; label: string }> = {
  99: { status: OrderStatus.SHIPPED, label: 'Réacheminé' },
  1000: { status: OrderStatus.AT_FULFILLMENT, label: 'En attente d’enlèvement' },
  1100: { status: OrderStatus.CANCELLED, label: 'Enlèvement annulé' },
  2001: { status: OrderStatus.DELIVERY_FAILED, label: 'Échec de livraison — à relancer' },
  2004: { status: OrderStatus.SHIPPED, label: 'Reçu en dépôt' },
  2100: { status: OrderStatus.DELIVERY_FAILED, label: 'Échec de livraison — à relancer' },
  6000: { status: OrderStatus.RETURN_IN_TRANSIT, label: 'Préparation retour' },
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
  { from: 6001, to: 6999, status: OrderStatus.RETURN_IN_TRANSIT, label: 'Retour en cours' },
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
