import type { OrderStatus } from '@prisma/client'

import { isReservedStatus, type ReservedOrderStatus, type StoredOrderLine } from '../inventory/inventory.types'
import type { ReturnLineDecision, StockEffect } from './order-transition.types'

/**
 * Table déclarative unique : (from, to) → effet stock After Lead.
 * Mode CHANNEL : le service ignore RESERVE/RELEASE/SHIP (checks only).
 *
 * Règles pipeline :
 * - RESERVE : entrée CONFIRMED / PACKING / READY_TO_SHIP depuis non-réservé
 * - RELEASE : sortie réservé → annulation / report, ou envoi Shipper (AT_FULFILLMENT)
 * - SHIP : sortie réservé → SHIPPED (et sauts DELIVERY_FAILED / OUT_FOR_DELIVERY / DELIVERED)
 *   Pas de SHIP depuis AT_FULFILLMENT : le miroir available_qte est la source de vérité.
 * - DELIVERY_FAILED : stock déjà sorti — NONE (reste dehors jusqu’à RETURNED)
 * - RETURN : entrée RETURNED (RETURN_IN / DAMAGED via returnDecisions)
 */
export function resolveStockEffect(from: OrderStatus, to: OrderStatus): StockEffect {
  if (from === to) return 'NONE'

  const fromReserved = isReservedStatus(from)
  if (to === 'ON_HOLD' || from === 'ON_HOLD') return 'NONE'
  if (to === 'PARTIALLY_DELIVERED') return 'PARTIAL'

  const enteringReserved = isEnteringReserved(to)
  if (!fromReserved && enteringReserved) return 'RESERVE'

  if (
    fromReserved &&
    (to === 'CANCELLED' ||
      to === 'PENDING' ||
      to === 'POSTPONED' ||
      to === 'AWAITING_STOCK' ||
      to === 'AWAITING_PARCEL' ||
      to === 'UNREACHABLE' ||
      to === 'AT_FULFILLMENT')
  ) {
    return 'RELEASE'
  }

  if (
    fromReserved &&
    (to === 'SHIPPED' ||
      to === 'OUT_FOR_DELIVERY' ||
      to === 'DELIVERED' ||
      to === 'DELIVERY_FAILED' ||
      to === 'LOST')
  ) {
    return 'SHIP'
  }

  if (to === 'RETURNED') return 'RETURN'

  // DELIVERY_FAILED depuis SHIPPED / OUT_FOR_DELIVERY : stock déjà sorti
  return 'NONE'
}

export function isEnteringReserved(to: OrderStatus): to is ReservedOrderStatus {
  return (
    to === 'CONFIRMED' ||
    to === 'PACKING' ||
    to === 'READY_TO_SHIP' ||
    to === 'STORE_PICKUP'
  )
}

/** Reprise d’une pause : ne pas réserver une seconde fois si la réserve a été gardée. */
export function holdStockEffect(keptReservation: boolean, resumeTo: OrderStatus): StockEffect {
  const resumeReserved = isReservedStatus(resumeTo)
  if (keptReservation && !resumeReserved) return 'RELEASE'
  if (!keptReservation && resumeReserved) return 'RESERVE'
  return 'NONE'
}

/** Lignes marquées « Endommagé » à la réception du retour (index, sinon variantId). */
export function splitDamagedReturnLines(
  lines: StoredOrderLine[],
  decisions: ReturnLineDecision[] | undefined,
): { goodLines: StoredOrderLine[]; damagedLines: StoredOrderLine[] } {
  const goodLines: StoredOrderLine[] = []
  const damagedLines: StoredOrderLine[] = []
  lines.forEach((line, index) => {
    const decision =
      decisions?.find((d) => d.lineIndex === index) ||
      decisions?.find((d) => d.variantId && d.variantId === line.variantId)
    if (decision?.mode === 'DAMAGED') damagedLines.push(line)
    else goodLines.push(line)
  })
  return { goodLines, damagedLines }
}

export function splitPartialLines(
  lines: StoredOrderLine[],
  accepted: Array<{ lineIndex: number; quantity: number }>,
): { acceptedLines: StoredOrderLine[]; refusedLines: StoredOrderLine[] } {
  const acceptedLines: StoredOrderLine[] = []
  const refusedLines: StoredOrderLine[] = []
  lines.forEach((line, index) => {
    const keep = accepted.find((row) => row.lineIndex === index)
    const qty = Math.max(0, Math.trunc(keep?.quantity ?? 0))
    const total = Math.max(0, Math.trunc(line.quantity))
    if (qty <= 0) {
      refusedLines.push(line)
      return
    }
    if (qty >= total) {
      acceptedLines.push(line)
      return
    }
    acceptedLines.push({ ...line, quantity: qty })
    refusedLines.push({ ...line, quantity: total - qty })
  })
  return { acceptedLines, refusedLines }
}
