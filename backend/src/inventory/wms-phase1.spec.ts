import { randomBytes } from 'crypto'

import {
  InventoryMovementType,
  PrismaClient,
  StockLayerSourceType,
} from '@prisma/client'

import { WmsLocationService } from './wms-location.service'

/**
 * Smoke Phase 1: default location per warehouse.
 * Runs against the local test DB next to other suites, so it only touches its own tenant.
 * The FIFO layer vs onHand invariant is checked in stock-rule-engine.e2e.spec on real movements.
 */
describe('WMS Phase 1 foundation', () => {
  const prisma = new PrismaClient()
  const wmsLocations = new WmsLocationService(prisma as never)
  let tenantId = ''
  let warehouseId = ''

  beforeAll(async () => {
    const suffix = randomBytes(4).toString('hex')
    const tenant = await prisma.tenant.create({
      data: { name: `WMS phase1 spec ${suffix}`, slug: `wms-phase1-spec-${suffix}` },
    })
    tenantId = tenant.id
    const wh = await prisma.warehouse.create({ data: { tenantId, name: 'Spec WH' } })
    warehouseId = wh.id
  })

  afterAll(async () => {
    if (tenantId) {
      await prisma.warehouseLocation.deleteMany({ where: { tenantId } })
      await prisma.warehouseZone.deleteMany({ where: { tenantId } })
      await prisma.warehouse.deleteMany({ where: { tenantId } })
      await prisma.tenant.delete({ where: { id: tenantId } })
    }
    await prisma.$disconnect()
  })

  it('every InventoryLevel has a locationId; STOCK-GENERAL ensureable per WH', async () => {
    const nullLoc = await prisma.$queryRaw<Array<{ c: bigint }>>`
      SELECT COUNT(*)::bigint AS c FROM "InventoryLevel" WHERE "locationId" IS NULL
    `
    expect(Number(nullLoc[0]?.c ?? 0)).toBe(0)

    const gen = await wmsLocations.ensureDefaultLocation(tenantId, warehouseId)
    expect(gen.code).toBe('STOCK-GENERAL')
    expect(gen.isDefault).toBe(true)

    const again = await wmsLocations.ensureDefaultLocation(tenantId, warehouseId)
    expect(again.id).toBe(gen.id)
    const defaults = await prisma.warehouseLocation.count({ where: { warehouseId, isDefault: true } })
    expect(defaults).toBe(1)
    expect(await prisma.warehouseZone.count({ where: { warehouseId } })).toBe(10)
  })

  it('MOVE enum and StockLayerSourceType.MIGRATION exist', () => {
    expect(InventoryMovementType.MOVE).toBe('MOVE')
    expect(InventoryMovementType.PUTAWAY).toBe('PUTAWAY')
    expect(InventoryMovementType.PICK).toBe('PICK')
    expect(StockLayerSourceType.MIGRATION).toBe('MIGRATION')
  })
})
