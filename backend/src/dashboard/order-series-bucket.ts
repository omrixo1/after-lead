import { OrderStatus } from '@prisma/client'

const DELIVERED: OrderStatus[] = [
  OrderStatus.DELIVERED,
  OrderStatus.PAID,
  OrderStatus.PARTIALLY_DELIVERED,
]
const SHIPPED: OrderStatus[] = [
  OrderStatus.AT_FULFILLMENT,
  OrderStatus.SHIPPED,
  OrderStatus.OUT_FOR_DELIVERY,
  OrderStatus.DELIVERY_FAILED,
  OrderStatus.DELIVERED,
  OrderStatus.PAID,
  OrderStatus.PARTIALLY_DELIVERED,
  OrderStatus.RETURN_IN_TRANSIT,
  OrderStatus.RETURNED,
]

export type OrderSeriesBucket = 'delivered' | 'returned' | 'cancelled' | 'awaitingStock' | 'confirmed' | 'pending'

/** Accueil « Commandes par jour » : Attente stock is its own series, never lumped with En attente. */
export function orderSeriesBucket(o: {
  status: OrderStatus
  confirmedAt: Date | null
}): OrderSeriesBucket {
  if (DELIVERED.includes(o.status)) return 'delivered'
  if (o.status === OrderStatus.RETURNED) return 'returned'
  if (o.status === OrderStatus.CANCELLED) return 'cancelled'
  if (o.status === OrderStatus.AWAITING_STOCK || o.status === OrderStatus.AWAITING_PARCEL) return 'awaitingStock'
  const confirmed =
    o.confirmedAt != null ||
    SHIPPED.includes(o.status) ||
    o.status === OrderStatus.CONFIRMED ||
    o.status === OrderStatus.PACKING ||
    o.status === OrderStatus.READY_TO_SHIP
  if (confirmed) return 'confirmed'
  return 'pending'
}
