process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { OrderStatus, PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { PacksService } from './packs.service'
import { ProductsService } from './products.service'
import { WmsLocationService } from './wms-location.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

describe('Catalogue kit product detail', () => {
  let app: INestApplication
  let tenantId = ''
  let warehouseId = ''
  let gelulesId = ''
  let gelId = ''
  let productId = ''
  let packIds: string[] = []

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()

    const leftover = await prisma.tenant.findMany({ where: { slug: { startsWith: 'kd-' } }, select: { id: true } })
    for (const row of leftover) await wipeTenant(row.id)

    tenantId = (await prisma.tenant.create({ data: { name: `KD ${stamp}`, slug: `kd-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({ data: { tenantId } })
    warehouseId = (await prisma.warehouse.create({ data: { tenantId, name: 'Main', code: `KD-${stamp}` } })).id
    const locations = app.get(WmsLocationService)
    await locations.seedWarehouse(tenantId, warehouseId)
    const locationId = await locations.defaultLocationId(tenantId, warehouseId)

    async function physical(title: string, onHand: number) {
      const p = await prisma.product.create({ data: { tenantId, title } })
      const v = await prisma.variant.create({
        data: {
          tenantId,
          productId: p.id,
          title: 'Default Title',
          sku: `${title}-${stamp}`,
          inventoryTracked: true,
        },
      })
      await prisma.inventoryLevel.create({
        data: { variantId: v.id, warehouseId, locationId, onHand, reserved: 0 },
      })
      return v.id
    }

    gelulesId = await physical('Gélules', 5)
    gelId = await physical('Gel', 10)

    const pack = await prisma.product.create({ data: { tenantId, title: 'Dolera Pack Duo' } })
    productId = pack.id
    packIds = []
    for (const [title, gQty, gelQty] of [
      ['Pack 1', 1, 1],
      ['Pack 2', 2, 1],
      ['Pack 3', 3, 2],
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

    await prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        status: OrderStatus.CONFIRMED,
        currency: 'TND',
        total: 40,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client KD',
        customerPhone: '+21690111000',
        shippingCity: 'Tunis',
        shippingAddress: '1 rue KD',
        confirmedAt: new Date(),
        lines: [
          {
            title: 'Pack 1',
            quantity: 2,
            unitPrice: 40,
            variantId: packIds[0],
            mappingStatus: 'MAPPED',
          },
        ],
      },
    })
  })

  async function wipeTenant(id: string) {
    if (!id) return
    await prisma.wmsPrepackStock.deleteMany({ where: { tenantId: id } }).catch(() => undefined)
    await prisma.order.deleteMany({ where: { tenantId: id } })
    await prisma.bundleComponent.deleteMany({ where: { bundleVariant: { tenantId: id } } })
    await prisma.inventoryLevel.deleteMany({ where: { warehouse: { tenantId: id } } })
    await prisma.variant.updateMany({ where: { tenantId: id }, data: { packTemplateId: null } })
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId: id } })
    await prisma.variant.deleteMany({ where: { tenantId: id } })
    await prisma.product.deleteMany({ where: { tenantId: id } })
    await prisma.warehouseLocation.deleteMany({ where: { tenantId: id } })
    await prisma.warehouseZone.deleteMany({ where: { tenantId: id } })
    await prisma.warehouse.deleteMany({ where: { tenantId: id } })
    await prisma.tenantInventorySettings.deleteMany({ where: { tenantId: id } })
    await prisma.tenant.deleteMany({ where: { id } })
  }

  afterAll(async () => {
    await wipeTenant(tenantId)
    await app.close()
    await prisma.$disconnect()
  })

  it('lists 3 compositions with product names, reserved kits, and no physical stock', async () => {
    const products = app.get(ProductsService)
    const detail = await products.getOne(tenantId, productId)
    const kits = detail.variants.filter((v) => v.isBundle && !v.isQuantityOffer)
    expect(kits).toHaveLength(3)
    const lines = kits.map((v) =>
      [...(v.bundleComponents ?? [])]
        .map((c) => `${c.qty}× ${c.componentVariant?.title}`)
        .sort()
        .join(' + '),
    )
    expect(lines).toEqual([
      ['1× Gel', '1× Gélules'].sort().join(' + '),
      ['1× Gel', '2× Gélules'].sort().join(' + '),
      ['2× Gel', '3× Gélules'].sort().join(' + '),
    ])
    expect(lines.join(' ')).not.toMatch(/Default Title/)
    expect(kits.every((v) => v.onHand === v.available)).toBe(true)
    expect(kits[0]?.available).toBe(5)
    expect(kits[1]?.available).toBe(2)
    expect(kits[2]?.available).toBe(1)
    expect(kits[0]?.reserved).toBe(2)
    expect(kits[1]?.reserved).toBe(0)
  })

  it('editing Pack 3 does not touch Pack 2', async () => {
    const products = app.get(ProductsService)
    await products.setBundleComponents({
      tenantId,
      bundleVariantId: packIds[2]!,
      components: [
        { componentVariantId: gelulesId, qty: 4 },
        { componentVariantId: gelId, qty: 2 },
      ],
    })
    const pack2 = await prisma.bundleComponent.findMany({
      where: { bundleVariantId: packIds[1] },
      orderBy: { qty: 'desc' },
    })
    expect(pack2.map((c) => c.qty).sort((a, b) => a - b)).toEqual([1, 2])
    const pack3 = await prisma.bundleComponent.findMany({
      where: { bundleVariantId: packIds[2] },
    })
    expect(pack3.find((c) => c.componentVariantId === gelulesId)?.qty).toBe(4)
  })

  it('product row kits possible is the max of variants, not the sum', async () => {
    const products = app.get(ProductsService)
    const catalog = await products.list({ tenantId, pageSize: 50 })
    const row = catalog.items.find((p) => p.id === productId)
    expect(row?.isKit).toBe(true)
    // After Pack 3 edit: Pack 3 is limited by Gélules floor(5/4)=1. Max stays 5.
    expect(row?.available).toBe(5)
    expect(row?.available).not.toBe(5 + 2 + 1)
    expect(row?.kitVariantPossibles?.map((v) => v.kitsPossible).sort((a, b) => a - b)).toEqual([1, 2, 5])
    const packs = app.get(PacksService)
    const listed = await packs.list(tenantId)
    const pack1 = listed.items.find((p) => p.id === packIds[0])
    expect(pack1?.components.every((c) => c.title !== 'Default Title')).toBe(true)
    expect(pack1?.components.map((c) => c.title).sort()).toEqual(['Gel', 'Gélules'])
  })
})
