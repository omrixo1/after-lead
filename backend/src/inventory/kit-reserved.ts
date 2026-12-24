import { OrderStatus, Prisma } from '@prisma/client'

import type { PrismaService } from '../prisma/prisma.service'

/**
 * Confirmed kit orders that still hold a reservation and are not packed yet.
 * READY_TO_SHIP is packed; PENDING is not confirmed.
 */
export const KIT_RESERVED_UNPACKED_STATUSES: OrderStatus[] = [
  OrderStatus.CONFIRMED,
  OrderStatus.AWAITING_STOCK,
  OrderStatus.AWAITING_PARCEL,
  OrderStatus.PACKING,
]

/** Kits of each kit variant sitting on confirmed, not-yet-packed orders. */
export async function loadKitReservedMap(
  prisma: PrismaService,
  tenantId: string,
  kitVariantIds: string[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  const ids = [...new Set(kitVariantIds.filter(Boolean))]
  if (!ids.length) return out
  const rows = await prisma.$queryRaw<Array<{ variantId: string; qty: number }>>(Prisma.sql`
    SELECT elem->>'variantId' AS "variantId",
           COALESCE(SUM((elem->>'quantity')::numeric), 0)::int AS qty
    FROM "Order" o
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(o."lines") = 'array' THEN o."lines" ELSE '[]'::jsonb END
    ) AS elem
    WHERE o."tenantId" = ${tenantId}
      AND o."status"::text IN (${Prisma.join(KIT_RESERVED_UNPACKED_STATUSES.map(String))})
      AND elem->>'variantId' IN (${Prisma.join(ids)})
    GROUP BY 1
  `)
  for (const r of rows) out.set(r.variantId, Number(r.qty) || 0)
  return out
}

/**
 * Variants that share components cannot be sold at the same time:
 * the product row shows the max, never the sum.
 */
export function maxKitPossible(counts: number[]): number {
  if (!counts.length) return 0
  return Math.max(0, ...counts)
}
