import { randomBytes } from 'crypto'

import { PrismaClient } from '@prisma/client'

import { WarehouseLayoutService } from './warehouse-layout.service'
import { WmsLocationService } from './wms-location.service'
import { WmsStructureService } from './wms-structure.service'

/** Runs against the local test DB (afterlead_test). Creates and removes its own tenant. */
describe('WmsStructureService (DB)', () => {
  const prisma = new PrismaClient()
  const locations = new WmsLocationService(prisma as never)
  const layout = new WarehouseLayoutService(prisma as never, locations)
  const service = new WmsStructureService(prisma as never, locations, layout)
  let tenantId = ''
  let warehouseId = ''
  let variantId = ''

  beforeAll(async () => {
    const suffix = randomBytes(4).toString('hex')
    const tenant = await prisma.tenant.create({
      data: { name: `Structure spec ${suffix}`, slug: `structure-spec-${suffix}` },
    })
    tenantId = tenant.id
    const wh = await prisma.warehouse.create({ data: { tenantId, name: 'Spec WH' } })
    warehouseId = wh.id
    const product = await prisma.product.create({ data: { tenantId, title: 'Spec tee' } })
    const variant = await prisma.variant.create({
      data: { tenantId, productId: product.id, sku: `SPEC-${suffix}` },
    })
    variantId = variant.id
  })

  afterAll(async () => {
    if (tenantId) {
      await prisma.$transaction([
        prisma.stockLayer.deleteMany({ where: { warehouseId } }),
        prisma.inventoryLevel.deleteMany({ where: { warehouseId } }),
      ])
      await prisma.warehouseLocationSlot.deleteMany({ where: { tenantId } })
      await prisma.warehouseLocation.deleteMany({ where: { tenantId } })
      await prisma.warehouseZone.deleteMany({ where: { tenantId } })
      await prisma.warehouseArea.deleteMany({ where: { tenantId } })
      await prisma.variant.deleteMany({ where: { tenantId } })
      await prisma.product.deleteMany({ where: { tenantId } })
      await prisma.warehouse.deleteMany({ where: { tenantId } })
      await prisma.tenant.delete({ where: { id: tenantId } })
    }
    await prisma.$disconnect()
  })

  it('previews and creates racks with generated codes', async () => {
    const zone = await service.createArea(tenantId, warehouseId, 'Stockage')
    const input = { areaId: zone.id, aisle: 'a', rackCount: 4, levels: 3, binsPerLevel: 4, capacity: 10 }
    const preview = await service.previewRacks(tenantId, warehouseId, input)
    expect(preview).toMatchObject({ count: 48, first: 'A-01-1-01', last: 'A-04-3-04', conflicts: [] })

    const created = await service.createRacks(tenantId, warehouseId, input)
    expect(created).toEqual({ created: 48, first: 'A-01-1-01', last: 'A-04-3-04' })

    const next = await service.previewRacks(tenantId, warehouseId, { ...input, rackCount: 1 })
    expect(next.first).toBe('A-05-1-01')

    const tree = await service.getStructure(tenantId, warehouseId)
    expect(tree.hasStructure).toBe(true)
    expect(tree.totals.bins).toBe(48)
    expect(tree.zones[0]!.name).toBe('Stockage')
    expect(tree.zones[0]!.aisles[0]!.racks).toHaveLength(4)
    expect(tree.zones[0]!.aisles[0]!.racks[0]!.levels[0]!.bins).toHaveLength(4)
  })

  it('adds a level and bins', async () => {
    const lvl = await service.addLevel(tenantId, warehouseId, { aisle: 'A', rackNo: 1 })
    expect(lvl).toMatchObject({ created: 4, levelNo: 4, first: 'A-01-4-01' })
    const bins = await service.addBins(tenantId, warehouseId, { aisle: 'A', rackNo: 1, levelNo: 4, count: 2 })
    expect(bins).toMatchObject({ created: 2, first: 'A-01-4-05', last: 'A-01-4-06' })
  })

  it('suggests the same-product bin first, then the nearest empty bin', async () => {
    const bin = await prisma.warehouseLocation.findFirstOrThrow({
      where: { warehouseId, code: 'A-02-1-02' },
    })
    // Level + FIFO layer together: wms-phase1.spec checks the layer invariant concurrently.
    await prisma.$transaction([
      prisma.inventoryLevel.create({
        data: { variantId, warehouseId, locationId: bin.id, onHand: 4 },
      }),
      prisma.stockLayer.create({
        data: {
          tenantId,
          variantId,
          warehouseId,
          locationId: bin.id,
          receivedAt: new Date(),
          sourceType: 'MIGRATION',
          qtyReceived: 4,
          qtyRemaining: 4,
        },
      }),
    ])
    const first = await service.suggestPutaway(tenantId, warehouseId, variantId, 5)
    expect(first.suggestion).toMatchObject({ code: 'A-02-1-02', reason: 'SAME_PRODUCT' })

    const overflow = await service.suggestPutaway(tenantId, warehouseId, variantId, 9)
    expect(overflow.suggestion?.reason).toBe('NEAREST_EMPTY')
    expect(['A-02-1-01', 'A-02-1-03']).toContain(overflow.suggestion?.code)
  })

  it('blocks deactivation while a bin holds stock and lists it', async () => {
    const check = await service.checkDeactivate(tenantId, warehouseId, { aisle: 'A', rackNo: 2 })
    expect(check.locations).toBe(12)
    expect(check.conflicts.map((c) => c.code)).toEqual(['A-02-1-02'])
    expect(check.conflicts[0]!.products[0]).toMatchObject({ variantId, onHand: 4 })
    await expect(
      service.deactivate(tenantId, warehouseId, { aisle: 'A', rackNo: 2 }),
    ).rejects.toThrow(/STRUCTURE_REMOVAL_BLOCKED/)

    const ok = await service.deactivate(tenantId, warehouseId, { aisle: 'A', rackNo: 4 })
    expect(ok.deactivated).toBe(12)
  })

  it('lists locations with product search and fill filter', async () => {
    const sku = (await prisma.variant.findUniqueOrThrow({ where: { id: variantId } })).sku!
    const found = await service.listLocations(tenantId, warehouseId, { q: sku })
    expect(found.rows.map((r) => r.code)).toEqual(['A-02-1-02'])
    expect(found.rows[0]!.matches[0]).toMatchObject({ variantId, qty: 4 })

    const partial = await service.listLocations(tenantId, warehouseId, { fill: 'partial' })
    expect(partial.rows.map((r) => r.code)).toEqual(['A-02-1-02'])
  })

  it('renames an aisle and regenerates codes', async () => {
    const res = await service.renameAisle(tenantId, warehouseId, { aisle: 'A', newAisle: 'B' })
    expect(res.renamed).toBe(54)
    const loc = await prisma.warehouseLocation.findFirst({ where: { warehouseId, code: 'B-02-1-02' } })
    expect(loc?.barcode).toBe('LOC-B02102')
  })

  it('sorts pick lines in serpentine order', async () => {
    await service.createRacks(tenantId, warehouseId, { aisle: 'C', rackCount: 2, levels: 1, binsPerLevel: 1 })
    const codes = ['C-01-1-01', 'B-03-1-01', 'B-01-1-01', 'C-02-1-01']
    const locs = await prisma.warehouseLocation.findMany({
      where: { warehouseId, code: { in: codes } },
      select: { id: true, code: true },
    })
    const byId = new Map(locs.map((l) => [l.id, l.code]))
    const sorted = await service.sortByPickPath(
      tenantId,
      locs.map((l) => l.id),
    )
    // B is the 2nd aisle (descending racks), C the 3rd (ascending).
    expect(sorted.map((id) => byId.get(id))).toEqual(['B-03-1-01', 'B-01-1-01', 'C-01-1-01', 'C-02-1-01'])
  })
})
