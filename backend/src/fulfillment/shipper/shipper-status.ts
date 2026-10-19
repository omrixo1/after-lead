import type { OrderStatus } from '@prisma/client'

export type ShipperStatusKind = 'shipment' | 'order'

export type ShipperStatusMap = {
  /** Statut After Lead à appliquer, ou null si on ne bouge pas. */
  status: OrderStatus | null
  partial: boolean
  unknown: boolean
  /** Motif brut (échec / mise en attente) pour l’historique et la relance. */
  reason?: string
}

/**
 * Statut interne « envoyée au fulfillment » : OrderStatus.AT_FULFILLMENT
 * (libellé « Envoyée au fulfillment », étape UI « Chez le fulfillment »).
 *
 * Expédition Shipper :
 * - awaitingpackaging → AT_FULFILLMENT
 * - at_carrier_origin_facility, in_transit → SHIPPED (colis remis au transporteur)
 * - onitsway → OUT_FOR_DELIVERY (tournée en cours)
 * - delivered → DELIVERED
 * - returnedtosender → RETURN_IN_TRANSIT
 * - canceled → CANCELLED
 * - échec livraison / mise en attente → DELIVERY_FAILED (motif = statut brut)
 *
 * Commande Shipper :
 * - Fulfilled → SHIPPED
 * - In Transit → OUT_FOR_DELIVERY
 * - Delivered → DELIVERED
 * - Paid → PAID
 * - Returned → RETURNED
 * - Partial Delivery / Partial Return → flag partiel, pas de transition
 * - Canceled → CANCELLED
 * - Pending → inchangé
 */
const SHIPMENT: Record<string, OrderStatus> = {
  awaitingpackaging: 'AT_FULFILLMENT',
  at_carrier_origin_facility: 'SHIPPED',
  in_transit: 'SHIPPED',
  onitsway: 'OUT_FOR_DELIVERY',
  delivered: 'DELIVERED',
  returnedtosender: 'RETURN_IN_TRANSIT',
  canceled: 'CANCELLED',
  cancelled: 'CANCELLED',
}

const ORDER: Record<string, OrderStatus | 'PARTIAL'> = {
  fulfilled: 'SHIPPED',
  in_transit: 'OUT_FOR_DELIVERY',
  delivered: 'DELIVERED',
  paid: 'PAID',
  returned: 'RETURNED',
  partial_delivery: 'PARTIAL',
  partial_return: 'PARTIAL',
  canceled: 'CANCELLED',
  cancelled: 'CANCELLED',
  pending: 'AT_FULFILLMENT',
}

export function normalizeShipperToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s-]+/g, '_')
}

const FAILURE_TOKENS = new Set([
  'failed_delivery',
  'delivery_failed',
  'deliveryfailed',
  'failed',
  'undelivered',
  'attempt_failed',
  'customer_unavailable',
  'on_hold',
  'onhold',
  'hold',
])

function isDeliveryFailure(token: string): boolean {
  if (FAILURE_TOKENS.has(token)) return true
  if (token.includes('fail')) return true
  if (token.includes('hold') && !token.includes('threshold')) return true
  return false
}

export function mapShipperStatus(kind: ShipperStatusKind, raw: string | null | undefined): ShipperStatusMap {
  if (!raw?.trim()) return { status: null, partial: false, unknown: false }
  const token = normalizeShipperToken(raw)
  if (isDeliveryFailure(token)) {
    return { status: 'DELIVERY_FAILED', partial: false, unknown: false, reason: raw.trim() }
  }
  if (kind === 'shipment') {
    const status = SHIPMENT[token]
    if (!status) return { status: null, partial: false, unknown: true }
    return { status, partial: false, unknown: false }
  }
  const status = ORDER[token]
  if (!status) return { status: null, partial: false, unknown: true }
  if (status === 'PARTIAL') return { status: null, partial: true, unknown: false }
  return { status, partial: false, unknown: false }
}

export const SHIPPER_STATUS_LABEL = 'Envoyée au fulfillment'
