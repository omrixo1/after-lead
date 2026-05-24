import { Prisma } from '@prisma/client'

import type { PrismaService } from '../prisma/prisma.service'

function num(d: unknown): number {
  const n = Number(d)
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0
}

export type OutboundCogsAggregate = { cogsTnd: number; unitsSold: number }

/** Somme |quantité| × coût unitaire pour mouvements OUTBOUND (optionnellement liés à commandes SHIPPED). */
export async function sumOutboundCogsAggregate(
  prisma: PrismaService,
  args: {
    tenantId: string
    from: Date
    to: Date
    channelIntegrationId?: string
    /** If true : uniquement OUTBOUND rattachés à une commande `SHIPPED`. */
    shippedOrdersOnly?: boolean
    /** If true avec shippedOrdersOnly : filtre sur firstSeenAt commande (cohort analytics). */
    cohortFirstSeenAt?: boolean
    /** Limit COGS to these inventory SKUs. */
    skus?: string[]
    /** Limit COGS to movements linked to these orders. */
    orderIds?: string[]
  },
): Promise<OutboundCogsAggregate> {
  const cid = args.channelIntegrationId?.trim() || null
  const skus = args.skus?.filter(Boolean) ?? []
  const orderIds = args.orderIds?.filter(Boolean) ?? []
  const skuFilter = skus.length > 0 ? Prisma.sql`AND ii.sku = ANY(${skus})` : Prisma.sql``
  const orderFilter =
    orderIds.length > 0 ? Prisma.sql`AND uo.id = ANY(${orderIds})` : Prisma.sql``

  if (args.shippedOrdersOnly) {
    const rows = args.cohortFirstSeenAt
      ? await prisma.$queryRaw<Array<{ cogs: unknown; units: unknown }>>(
          Prisma.sql`
        SELECT
          COALESCE(SUM(ABS(im.quantity) * ii."costPrice"), 0) AS cogs,
          COALESCE(SUM(ABS(im.quantity)), 0) AS units
        FROM "InventoryMovement" im
        INNER JOIN "InventoryItem" ii ON im."inventoryItemId" = ii.id
        INNER JOIN "UniversalOrder" uo ON im."universalOrderId" = uo.id
        WHERE im."tenantId" = ${args.tenantId}
          AND im."movementType" = 'OUTBOUND'
          AND uo."firstSeenAt" >= ${args.from}
          AND uo."firstSeenAt" <= ${args.to}
          AND uo.status = 'SHIPPED'
          AND (${cid}::text IS NULL OR uo."channelIntegrationId" = ${cid})
          ${skuFilter}
          ${orderFilter}
      `,
        )
      : await prisma.$queryRaw<Array<{ cogs: unknown; units: unknown }>>(
          Prisma.sql`
        SELECT
          COALESCE(SUM(ABS(im.quantity) * ii."costPrice"), 0) AS cogs,
          COALESCE(SUM(ABS(im.quantity)), 0) AS units
        FROM "InventoryMovement" im
        INNER JOIN "InventoryItem" ii ON im."inventoryItemId" = ii.id
        INNER JOIN "UniversalOrder" uo ON im."universalOrderId" = uo.id
        WHERE im."tenantId" = ${args.tenantId}
          AND im."movementType" = 'OUTBOUND'
          AND im."createdAt" >= ${args.from}
          AND im."createdAt" <= ${args.to}
          AND uo.status = 'SHIPPED'
          AND (${cid}::text IS NULL OR uo."channelIntegrationId" = ${cid})
          ${skuFilter}
          ${orderFilter}
      `,
        )
    return { cogsTnd: num(rows[0]?.cogs), unitsSold: Math.round(num(rows[0]?.units)) }
  }

  const rows = await prisma.$queryRaw<Array<{ cogs: unknown; units: unknown }>>(
    Prisma.sql`
      SELECT
        COALESCE(SUM(ABS(im.quantity) * ii."costPrice"), 0) AS cogs,
        COALESCE(SUM(ABS(im.quantity)), 0) AS units
      FROM "InventoryMovement" im
      INNER JOIN "InventoryItem" ii ON im."inventoryItemId" = ii.id
      WHERE im."tenantId" = ${args.tenantId}
        AND im."movementType" = 'OUTBOUND'
        AND im."createdAt" >= ${args.from}
        AND im."createdAt" <= ${args.to}
        AND (${cid}::text IS NULL OR im."universalOrderId" IS NULL OR EXISTS (
          SELECT 1 FROM "UniversalOrder" uo
          WHERE uo.id = im."universalOrderId"
            AND uo."tenantId" = ${args.tenantId}
            AND (${cid}::text IS NULL OR uo."channelIntegrationId" = ${cid})
        ))
    `,
  )
  return { cogsTnd: num(rows[0]?.cogs), unitsSold: Math.round(num(rows[0]?.units)) }
}

export async function sumOutboundCogsTnd(
  prisma: PrismaService,
  args: Parameters<typeof sumOutboundCogsAggregate>[1],
): Promise<number> {
  const agg = await sumOutboundCogsAggregate(prisma, args)
  return agg.cogsTnd
}
