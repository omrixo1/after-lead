import {
  InventoryMovementType,
  PrismaClient,
  StockLayerSourceType,
} from '@prisma/client'

import { WmsLocationService } from './wms-location.service'

/**
 * Smoke Phase 1 : backfill locationId + invariant couches vs onHand.
 * Tourne contre la DB locale (migration déjà appliquée).
 */
describe('WMS Phase 1 foundation', () => {
  const prisma = new PrismaClient()
  const wmsLocations = new WmsLocationService(prisma as never)

  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('every InventoryLevel has a locationId; STOCK-GENERAL ensureable per WH', async () => {
    const nullLoc = await prisma.$queryRaw<Array<{ c: bigint }>>`
      SELECT COUNT(*)::bigint AS c FROM "InventoryLevel" WHERE "locationId" IS NULL
    `
    expect(Number(nullLoc[0]?.c ?? 0)).toBe(0)

    const warehouses = await prisma.warehouse.findMany({
      where: { archivedAt: null },
      select: { id: true, tenantId: true },
    })
    for (const wh of warehouses) {
      const gen = await wmsLocations.ensureDefaultLocation(wh.tenantId, wh.id)
      expect(gen.code).toBe('STOCK-GENERAL')
      expect(gen.isDefault).toBe(true)
    }
  })

  it('layer qtyRemaining sums match onHand per location (invariant)', async () => {
    const drifts = await prisma.$queryRaw<
      Array<{ variantId: string; locationId: string; onHand: number; layerSum: number }>
    >`
      SELECT il."variantId", il."locationId", il."onHand",
             COALESCE(SUM(sl."qtyRemaining"), 0)::int AS "layerSum"
      FROM "InventoryLevel" il
      LEFT JOIN "StockLayer" sl
        ON sl."variantId" = il."variantId" AND sl."locationId" = il."locationId"
      GROUP BY il."variantId", il."locationId", il."onHand"
      HAVING il."onHand" <> COALESCE(SUM(sl."qtyRemaining"), 0)
         AND il."onHand" > 0
      LIMIT 10
    `
    expect(drifts).toEqual([])
  })

  it('MOVE enum and StockLayerSourceType.MIGRATION exist', () => {
    expect(InventoryMovementType.MOVE).toBe('MOVE')
    expect(InventoryMovementType.PUTAWAY).toBe('PUTAWAY')
    expect(InventoryMovementType.PICK).toBe('PICK')
    expect(StockLayerSourceType.MIGRATION).toBe('MIGRATION')
  })
})
