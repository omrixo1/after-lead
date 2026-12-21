process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { PrismaClient, StockSourceMode } from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { ProductsService } from './products.service'
import { WmsLocationService } from './wms-location.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

describe('Stock list: kits are combos, After Lead tracks physical variants', () => {
  let app: INestApplication
  let tenantId = ''
  let warehouseId = ''
  let gelulesId = ''
  let gelId = ''
  let packIds: string[] = []

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()

    tenantId = (await prisma.tenant.create({ data: { name: `SK ${stamp}`, slug: `sk-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({ data: { tenantId } })
    warehouseId = (await prisma.warehouse.create({ data: { tenantId, name: 'Main', code: `SK-${stamp}` } })).id
    const locations = app.get(WmsLocationService)
    await locations.seedWarehouse(tenantId, warehouseId)
    const locationId = await locations.defaultLocationId(tenantId, warehouseId)

    async function physical(title: string, onHand: number, tracked = false) {
      const p = await prisma.product.create({ data: { tenantId, title } })
      const v = await prisma.variant.create({
        data: {
          tenantId,
          productId: p.id,
          title: 'Default Title',
          sku: `${title}-${stamp}`,
          inventoryTracked: tracked,
        },
      })
      if (onHand > 0) {
        await prisma.inventoryLevel.create({
          data: { variantId: v.id, warehouseId, locationId, onHand, reserved: 0 },
        })
      }
      return v.id
    }

    gelulesId = await physical('Gélules', 0)
    gelId = await physical('Gel', 0)

    const pack = await prisma.product.create({ data: { tenantId, title: 'Dolera Pack Duo' } })
    packIds = []
    for (const [title, gQty, gelQty] of [
      ['Pack 1', 1, 1],
      ['Pack 2', 2, 1],
      ['Pack 3', 3, 1],
    ] as const) {
      const v = await prisma.variant.create({
        data: {
          tenantId,
          productId: pack.id,
          title,
          sku: `${title}-${stamp}`,
          isBundle: true,
          inventoryTracked: false,
        },
      })
      await prisma.bundleComponent.createMany({
        data: [
          { bundleVariantId: v.id, componentVariantId: gelulesId, qty: gQty },
          { bundleVariantId: v.id, componentVariantId: gelId, qty: gelQty },
        ],
      })
      packIds.push(v.id)
    }
  })

  afterAll(async () => {
    await prisma.bundleComponent.deleteMany({ where: { bundleVariant: { tenantId } } })
    await prisma.inventoryLevel.deleteMany({ where: { warehouse: { tenantId } } })
    await prisma.variant.deleteMany({ where: { tenantId } })
    await prisma.product.deleteMany({ where: { tenantId } })
    await prisma.warehouseLocation.deleteMany({ where: { tenantId } })
    await prisma.warehouseZone.deleteMany({ where: { tenantId } })
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.tenantInventorySettings.deleteMany({ where: { tenantId } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  it('lists physical variants only, with used-in kits, and a separate kits payload', async () => {
    const products = app.get(ProductsService)
    const list = await products.listStockVariants({ tenantId, pageSize: 50 })
    expect(list.items.map((r) => r.variantId).sort()).toEqual([gelId, gelulesId].sort())
    expect(list.items.every((r) => r.inventoryTracked && r.available === 0 && r.onHand === 0)).toBe(true)
    const gelules = list.items.find((r) => r.variantId === gelulesId)!
    expect(gelules.usedInKits?.map((k) => `${k.variantTitle} ×${k.qty}`)).toEqual([
      'Pack 1 ×1',
      'Pack 2 ×2',
      'Pack 3 ×3',
    ])
    expect(list.kits).toHaveLength(3)
    expect(list.kits.map((k) => k.variantTitle)).toEqual(['Pack 1', 'Pack 2', 'Pack 3'])
    expect(list.kits.every((k) => k.kitsPossible === 0)).toBe(true)
    expect(
      [...(list.kits[0]?.kitComponents ?? [])]
        .map((c) => `${c.qty}× ${c.title}`)
        .sort()
        .join(' + '),
    ).toBe(['1× Gel', '1× Gélules'].sort().join(' + '))
    const searched = await products.listStockVariants({ tenantId, q: 'Gélules', pageSize: 50 })
    expect(searched.items.map((r) => r.variantId)).toEqual([gelulesId])
    expect(searched.items[0]?.usedInKits).toHaveLength(3)
    expect(searched.kits).toHaveLength(3)

    const stats = await products.stockInventoryStats(tenantId)
    expect(stats.trackedProducts).toBe(2)
    expect(stats.outOfStock).toBe(2)
    expect(stats.inStock).toBe(0)
    expect(stats.untracked).toBe(0)
    expect(stats.kits).toBe(3)
    expect(stats.kitsPossible).toBe(0)

    const catalog = await products.list({ tenantId, pageSize: 50 })
    const gelulesProduct = catalog.items.find((p) => p.title === 'Gélules')
    expect(gelulesProduct?.available).toBe(0)
    expect(gelulesProduct?.variants[0]?.inventoryTracked).toBe(true)
    expect(gelulesProduct?.variants[0]?.available).toBe(0)
  })

  it('channel mode still treats Shopify-untracked variants with no level as Non suivi', async () => {
    await prisma.tenantInventorySettings.update({
      where: { tenantId },
      data: { stockSourceMode: StockSourceMode.CHANNEL },
    })
    const products = app.get(ProductsService)
    const list = await products.listStockVariants({ tenantId, pageSize: 50 })
    const gelules = list.items.find((r) => r.variantId === gelulesId)!
    expect(gelules.inventoryTracked).toBe(false)
    expect(gelules.available).toBeNull()
    await prisma.tenantInventorySettings.update({
      where: { tenantId },
      data: { stockSourceMode: StockSourceMode.AFTER_LEAD },
    })
  })
})
