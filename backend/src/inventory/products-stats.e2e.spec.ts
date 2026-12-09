process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { PrismaClient, ProductStatus } from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { PrismaService } from '../prisma/prisma.service'
import { ProductsService } from './products.service'
import { WmsLocationService } from './wms-location.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

/** Produits header KPIs: same numbers as before, computed in ONE SQL round trip, cached 60 s. */
describe('ProductsService.stats (single query)', () => {
  let app: INestApplication
  let tenantId = ''
  let seq = 0
  const locOf = new Map<string, string>()

  async function product(
    title: string,
    variants: Array<{
      title?: string
      cost?: number
      requiresShipping?: boolean
      inventoryTracked?: boolean
      levels?: Array<{ warehouseId: string; onHand: number; reserved?: number; reorderPoint?: number }>
    }>,
    status: ProductStatus = ProductStatus.ACTIVE,
  ) {
    const p = await prisma.product.create({ data: { tenantId, title, status } })
    for (const v of variants) {
      seq += 1
      const variant = await prisma.variant.create({
        data: {
          tenantId,
          productId: p.id,
          title: v.title ?? 'Default',
          sku: `PS-${seq}-${stamp}`,
          costPrice: v.cost,
          requiresShipping: v.requiresShipping ?? true,
          inventoryTracked: v.inventoryTracked ?? true,
        },
      })
      for (const l of v.levels ?? []) {
        await prisma.inventoryLevel.create({
          data: {
            variantId: variant.id,
            warehouseId: l.warehouseId,
            locationId: locOf.get(l.warehouseId)!,
            onHand: l.onHand,
            reserved: l.reserved ?? 0,
            reorderPoint: l.reorderPoint ?? 0,
          },
        })
      }
    }
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()

    tenantId = (await prisma.tenant.create({ data: { name: `PS ${stamp}`, slug: `ps-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({ data: { tenantId } })
    const wh = (await prisma.warehouse.create({ data: { tenantId, name: 'Main', code: `PS-${stamp}` } })).id
    const archived = (
      await prisma.warehouse.create({
        data: { tenantId, name: 'Old', code: `PSX-${stamp}`, archivedAt: new Date() },
      })
    ).id
    const locations = app.get(WmsLocationService)
    for (const id of [wh, archived]) {
      await locations.seedWarehouse(tenantId, id)
      locOf.set(id, await locations.defaultLocationId(tenantId, id))
    }

    await product('Healthy', [{ cost: 2, levels: [{ warehouseId: wh, onHand: 10, reserved: 2, reorderPoint: 5 }] }])
    await product('Low', [{ cost: 3, levels: [{ warehouseId: wh, onHand: 4, reorderPoint: 5 }] }])
    await product('Empty here, full in an archived warehouse', [
      { cost: 1, levels: [{ warehouseId: wh, onHand: 0 }, { warehouseId: archived, onHand: 100 }] },
    ])
    await product('Bon', [{ title: 'Carte cadeau 50 DT', requiresShipping: false }])
    await product('No variants', [])
    await product('Not tracked', [{ inventoryTracked: false }])
    await product('Archived', [{ cost: 9, levels: [{ warehouseId: wh, onHand: 50 }] }], ProductStatus.ARCHIVED)

    const conn = await prisma.appConnection.create({
      data: { tenantId, provider: 'shopify', name: 'Shop', externalAccountId: `ps-${stamp}.myshopify.com`, credentialsEnc: 'x' },
    })
    await prisma.productMapping.createMany({
      data: [
        { connectionId: conn.id, externalVariantId: `a-${stamp}`, active: true },
        { connectionId: conn.id, externalVariantId: `b-${stamp}`, active: true },
        { connectionId: conn.id, externalVariantId: `c-${stamp}`, active: false },
      ],
    })
    await prisma.productCategory.createMany({
      data: [
        { tenantId, name: 'Cat A' },
        { tenantId, name: 'Cat old', archivedAt: new Date() },
      ],
    })
  })

  afterAll(async () => {
    await prisma.productMapping.deleteMany({ where: { connection: { tenantId } } })
    await prisma.appConnection.deleteMany({ where: { tenantId } })
    await prisma.productCategory.deleteMany({ where: { tenantId } })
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

  it('computes the KPIs in one database round trip, then serves them from cache', async () => {
    const db = app.get(PrismaService)
    const raw = jest.spyOn(db, '$queryRaw')
    const stats = app.get(ProductsService)

    const first = await stats.stats(tenantId)
    expect(first).toEqual({
      activeProducts: 6,
      archivedProducts: 1,
      stockValue: 2 * 10 + 3 * 4,
      stockValueMissingCosts: false,
      lowStock: 1,
      outOfStock: 2,
      unmapped: 2,
      categoriesCount: 1,
    })
    expect(raw).toHaveBeenCalledTimes(1)

    await stats.stats(tenantId)
    expect(raw).toHaveBeenCalledTimes(1)
    raw.mockRestore()
  })

  it('unmapped badge count is a single COUNT', async () => {
    await expect(app.get(ProductsService).unmappedCount(tenantId)).resolves.toEqual({ unmapped: 2 })
  })
})
