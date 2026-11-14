import type { Prisma } from '@prisma/client'
import { resolveCodTotal } from '@afterlead/shared'

type Amount = Prisma.Decimal | number | string | null | undefined

/**
 * Amount to collect on delivery = lines + delivery fee − discount: the « À encaisser »
 * shown on the order (a stored fee of 0 falls back to the default delivery fee).
 * Labels, manifests and carton labels print this, never the raw `order.total`.
 */
export function orderCod(o: { total: Amount; shippingFee?: Amount }): { fee: number; total: number } {
  return resolveCodTotal({ total: Number(o.total ?? 0), shippingFee: Number(o.shippingFee ?? 0) })
}

export function sumCod(orders: Array<{ total: Amount; shippingFee?: Amount }>): number {
  return Math.round(orders.reduce((s, o) => s + orderCod(o).total, 0) * 1000) / 1000
}
