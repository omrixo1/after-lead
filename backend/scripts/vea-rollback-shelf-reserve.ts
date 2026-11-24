/**
 * One-shot Vea rollback (hung SHELF→PARCEL switch): shelf re-reserve + CONFIRMED
 * in a single interactive transaction. Plain PrismaClient (no Nest) to avoid
 * cross-connection locks.
 */
import { config as loadDotenv } from 'dotenv'
import { randomBytes } from 'crypto'
import { resolve } from 'path'

loadDotenv({ path: resolve(__dirname, '../.env') })

import { PrismaClient, OrderStatus, Prisma } from '@prisma/client'

const SINCE = new Date('2026-11-16T21:30:00.000Z')
const OPEN = [
  'CONFIRMED',
  'PACKING',
  'READY_TO_SHIP',
  'AWAITING_STOCK',
  'AWAITING_PARCEL',
  'STORE_PICKUP',
]

type Line = {
  quantity?: number
  qty?: number
  variantId?: string | null
  lineType?: string
  mappingStatus?: string
  requiresShipping?: boolean
  title?: string
}

function lineQty(l: Line): number {
  return Math.max(0, Number(l.quantity ?? l.qty ?? 0))
}

function newId(prefix: string) {
  return `${prefix}_${randomBytes(12).toString('hex')}`
}

async function main() {
  const url = process.env.DIRECT_URL
  if (!url) throw new Error('DIRECT_URL missing')
  const u = new URL(url)
  console.log(`db ${u.hostname}:${u.port}`)

  const prisma = new PrismaClient({ datasources: { db: { url } } })
  const vea = await prisma.tenant.findFirstOrThrow({ where: { slug: 'vea' }, select: { id: true } })
  const tenantId = vea.id
  const owner = await prisma.membership.findFirstOrThrow({
    where: { tenantId, role: 'OWNER' },
    select: { userId: true },
  })
  const defaultWh = await prisma.warehouse.findFirstOrThrow({
    where: { tenantId, isDefault: true, active: true },
    select: { id: true },
  })
  const defaultLoc = await prisma.warehouseLocation.findUniqueOrThrow({
    where: { warehouseId_code: { warehouseId: defaultWh.id, code: 'STOCK-GENERAL' } },
    select: { id: true },
  })

  const releasedIds = await prisma.$queryRaw<Array<{ orderId: string }>>`
    SELECT DISTINCT m."orderId" AS "orderId"
    FROM "InventoryMovement" m
    WHERE m."tenantId" = ${tenantId}
      AND m.type = 'RELEASE'
      AND m."createdAt" >= ${SINCE}
  `
  const idSet = [...new Set(releasedIds.map((r) => r.orderId))]
  const orders = await prisma.order.findMany({
    where: {
      tenantId,
      id: { in: idSet },
      OR: [{ status: OrderStatus.AWAITING_PARCEL }, { parcelWaitJson: { not: Prisma.DbNull } }],
    },
    select: { id: true, externalNumber: true, status: true, lines: true, warehouseId: true },
    orderBy: { id: 'asc' },
  })
  console.log(
    'rollback_targets',
    orders.length,
    orders.map((o) => `${o.externalNumber ?? o.id.slice(0, 8)}:${o.status}`),
  )
  if (!orders.length) {
    await prisma.$disconnect()
    return
  }

  // Resolve location per warehouse once.
  const whIds = [...new Set(orders.map((o) => o.warehouseId ?? defaultWh.id))]
  const locs = await prisma.warehouseLocation.findMany({
    where: { warehouseId: { in: whIds }, code: 'STOCK-GENERAL' },
    select: { id: true, warehouseId: true },
  })
  const locByWh = new Map(locs.map((l) => [l.warehouseId, l.id]))
  for (const whId of whIds) {
    if (!locByWh.has(whId)) locByWh.set(whId, defaultLoc.id)
  }

  type Prep = {
    orderId: string
    externalNumber: string | null
    warehouseId: string
    locationId: string
    demand: Map<string, number>
  }

  const lineVariantIds = [
    ...new Set(
      orders.flatMap((o) =>
        (o.lines as Line[])
          .filter((l) => l.variantId && l.lineType !== 'CUSTOM' && l.mappingStatus !== 'UNMAPPED')
          .map((l) => l.variantId as string),
      ),
    ),
  ]
  const variants = await prisma.variant.findMany({
    where: { tenantId, id: { in: lineVariantIds } },
    select: {
      id: true,
      isBundle: true,
      requiresShipping: true,
      bundleComponents: { select: { componentVariantId: true, qty: true } },
    },
  })
  const variantById = new Map(variants.map((v) => [v.id, v]))

  const prepared: Prep[] = []
  for (const o of orders) {
    const warehouseId = o.warehouseId ?? defaultWh.id
    const demand = new Map<string, number>()
    for (const l of o.lines as Line[]) {
      if (l.lineType === 'CUSTOM' || l.mappingStatus === 'CUSTOM' || l.mappingStatus === 'UNMAPPED') continue
      if (l.requiresShipping === false) continue
      const qty = lineQty(l)
      if (!qty || !l.variantId) continue
      const v = variantById.get(l.variantId)
      if (!v || v.requiresShipping === false) continue
      if (v.isBundle && v.bundleComponents.length) {
        for (const c of v.bundleComponents) {
          demand.set(c.componentVariantId, (demand.get(c.componentVariantId) ?? 0) + qty * c.qty)
        }
      } else {
        demand.set(v.id, (demand.get(v.id) ?? 0) + qty)
      }
    }
    prepared.push({
      orderId: o.id,
      externalNumber: o.externalNumber,
      warehouseId,
      locationId: locByWh.get(warehouseId)!,
      demand,
    })
  }

  const rolled = await prisma.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '300s'`)
      await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '120s'`)

      // Release leftover RESERVED parcels for these orders.
      await tx.wmsPrepackAllocation.updateMany({
        where: {
          tenantId,
          orderId: { in: prepared.map((p) => p.orderId) },
          status: 'RESERVED',
        },
        data: { status: 'RELEASED', releasedAt: new Date() },
      })

      const ok: string[] = []
      for (const row of prepared) {
        // Active shelf reserve? RESERVE count > RELEASE count per variant.
        const movements = await tx.inventoryMovement.groupBy({
          by: ['type'],
          where: { orderId: row.orderId, type: { in: ['RESERVE', 'RELEASE'] } },
          _count: { _all: true },
        })
        const reserves = movements.find((m) => m.type === 'RESERVE')?._count._all ?? 0
        const releases = movements.find((m) => m.type === 'RELEASE')?._count._all ?? 0
        const alreadyHeld = reserves > releases

        if (!alreadyHeld) {
          const variants = [...row.demand.keys()].sort()
          for (const variantId of variants) {
            const need = row.demand.get(variantId)!
            const levels = await tx.$queryRawUnsafe<
              Array<{ id: string; onHand: number; reserved: number }>
            >(
              `SELECT id, "onHand", reserved FROM "InventoryLevel"
               WHERE "variantId" = $1 AND "locationId" = $2
               FOR UPDATE`,
              variantId,
              row.locationId,
            )
            let level = levels[0]
            if (!level) {
              const created = await tx.inventoryLevel.create({
                data: {
                  variantId,
                  warehouseId: row.warehouseId,
                  locationId: row.locationId,
                  onHand: 0,
                  reserved: 0,
                },
                select: { id: true, onHand: true, reserved: true },
              })
              level = created
            }
            const available = level.onHand - level.reserved
            if (available < need) {
              throw new Error(
                `Shortage ${row.externalNumber ?? row.orderId} ${variantId}: need ${need}, available ${available}`,
              )
            }

            // nextReserveCycle: max+1 for this order+variant
            const cycleRows = await tx.$queryRawUnsafe<Array<{ c: number }>>(
              `SELECT COALESCE(MAX("reserveCycle"), 0)::int AS c
               FROM "InventoryMovement"
               WHERE "orderId" = $1 AND "variantId" = $2 AND type = 'RESERVE'`,
              row.orderId,
              variantId,
            )
            const reserveCycle = (cycleRows[0]?.c ?? 0) + 1

            await tx.inventoryMovement.create({
              data: {
                id: newId('im'),
                tenantId,
                variantId,
                warehouseId: row.warehouseId,
                type: 'RESERVE',
                qty: -need,
                orderId: row.orderId,
                actorUserId: owner.userId,
                reserveCycle,
                fromBucket: 'DISPONIBLE',
                toBucket: 'ENGAGE',
              },
            })
            await tx.inventoryLevel.update({
              where: { id: level.id },
              data: { reserved: level.reserved + need },
            })
          }
        }

        await tx.order.update({
          where: { id: row.orderId },
          data: {
            parcelWaitJson: Prisma.DbNull,
            warehouseId: row.warehouseId,
            status: OrderStatus.CONFIRMED,
            confirmedAt: new Date(),
          },
        })
        ok.push(row.externalNumber ?? row.orderId)
      }
      return ok
    },
    { timeout: 300_000, maxWait: 30_000 },
  )

  console.log('rolled_back', rolled.length, rolled)

  const [confirmed, awaitingParcel, shelf, openPicks, mode] = await Promise.all([
    prisma.order.count({ where: { tenantId, status: OrderStatus.CONFIRMED } }),
    prisma.order.count({ where: { tenantId, status: OrderStatus.AWAITING_PARCEL } }),
    prisma.$queryRawUnsafe<Array<{ c: number }>>(
      `SELECT COUNT(DISTINCT m."orderId")::int AS c
       FROM "InventoryMovement" m
       JOIN "Order" o ON o.id = m."orderId"
       WHERE m."tenantId" = $1
         AND m.type = 'RESERVE'
         AND o.status::text = ANY($2)
         AND (
           SELECT COUNT(*) FROM "InventoryMovement" r
           WHERE r."orderId" = m."orderId" AND r.type = 'RELEASE'
             AND r."variantId" = m."variantId"
             AND COALESCE(r."reserveCycle", 0) = COALESCE(m."reserveCycle", 0)
         ) < (
           SELECT COUNT(*) FROM "InventoryMovement" r2
           WHERE r2."orderId" = m."orderId" AND r2.type = 'RESERVE'
             AND r2."variantId" = m."variantId"
             AND COALESCE(r2."reserveCycle", 0) = COALESCE(m."reserveCycle", 0)
         )`,
      tenantId,
      OPEN,
    ),
    prisma.$queryRawUnsafe<Array<{ c: number }>>(
      `SELECT COUNT(*)::int AS c
       FROM "PickTask" t
       JOIN "Order" o ON o.id = t."orderId"
       WHERE t."tenantId" = $1
         AND t.status::text IN ('OPEN', 'IN_PROGRESS')
         AND o.status::text = ANY($2)`,
      tenantId,
      OPEN,
    ),
    prisma.tenantInventorySettings.findUnique({
      where: { tenantId },
      select: { reservationMode: true },
    }),
  ])

  console.log(
    JSON.stringify(
      {
        confirmed,
        awaitingParcel,
        shelfReservedOrders: shelf[0]?.c ?? 0,
        openPickTasks: openPicks[0]?.c ?? 0,
        reservationMode: mode?.reservationMode,
      },
      null,
      2,
    ),
  )

  await prisma.$disconnect()
}

main().catch(async (e) => {
  console.error(e)
  process.exit(1)
})
