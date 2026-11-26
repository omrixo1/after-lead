import type { Prisma } from '@prisma/client'
import { resolveCodTotal } from '@afterlead/shared'

type Amount = Prisma.Decimal | number | string | null | undefined

/**
 * Amount to collect on delivery = the order total (net of discounts, shipping line included) — the
 * « À encaisser » shown on the order. A stored fee of 0 means free shipping: the default fee is never added.
 * Labels, manifests and carton labels print this, never a recomputed amount.
 */
export function orderCod(o: { total: Amount; shippingFee?: Amount }): { fee: number; total: number } {
  return resolveCodTotal({ total: Number(o.total ?? 0), shippingFee: Number(o.shippingFee ?? 0) })
}

export function sumCod(orders: Array<{ total: Amount; shippingFee?: Amount }>): number {
  return Math.round(orders.reduce((s, o) => s + orderCod(o).total, 0) * 1000) / 1000
}
