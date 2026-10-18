import type { OrderStatus } from '@prisma/client'

import { isReservedStatus, type ReservedOrderStatus } from '../inventory/inventory.types'
import type { StockEffect } from './order-transition.types'

/**
 * Table déclarative unique : (from, to) → effet stock After Lead.
 * Mode CHANNEL : le service ignore RESERVE/RELEASE/SHIP (checks only).
 *
 * Règles pipeline :
 * - RESERVE : entrée CONFIRMED / PACKING / READY_TO_SHIP depuis non-réservé
 * - RELEASE : sortie réservé → CANCELLED / PENDING / POSTPONED / AWAITING_STOCK / UNREACHABLE
 * - SHIP : sortie réservé → SHIPPED (et sauts DELIVERY_FAILED / OUT_FOR_DELIVERY / DELIVERED)
 * - DELIVERY_FAILED : stock déjà sorti — NONE (reste dehors jusqu’à RETURNED)
 * - RETURN : entrée RETURNED (RETURN_IN / DAMAGED via returnDecisions)
 */
export function resolveStockEffect(from: OrderStatus, to: OrderStatus): StockEffect {
  if (from === to) return 'NONE'

  const fromReserved = isReservedStatus(from)
  const enteringReserved =
    to === 'CONFIRMED' || to === 'PACKING' || to === 'READY_TO_SHIP'

  if (!fromReserved && enteringReserved) return 'RESERVE'

  if (
    fromReserved &&
    (to === 'CANCELLED' ||
      to === 'PENDING' ||
      to === 'POSTPONED' ||
      to === 'AWAITING_STOCK' ||
      to === 'UNREACHABLE')
  ) {
    return 'RELEASE'
  }

  if (
    fromReserved &&
    (to === 'SHIPPED' ||
      to === 'OUT_FOR_DELIVERY' ||
      to === 'DELIVERED' ||
      to === 'DELIVERY_FAILED')
  ) {
    return 'SHIP'
  }

  if (to === 'RETURNED') return 'RETURN'

  // DELIVERY_FAILED depuis SHIPPED / OUT_FOR_DELIVERY : stock déjà sorti
  return 'NONE'
}

export function isEnteringReserved(to: OrderStatus): to is ReservedOrderStatus {
  return to === 'CONFIRMED' || to === 'PACKING' || to === 'READY_TO_SHIP'
}
