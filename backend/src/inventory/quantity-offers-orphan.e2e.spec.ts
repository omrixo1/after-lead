process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, PrismaClient, StockLayerSourceType, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { WmsLocationService } from './wms-location.service'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'QtyOrphan!2026Aa'
const email = `qor.owner.${stamp}@example.com`

type Body = Record<string, unknown>
type DetailVariant = {
  id: string
  levels: unknown[]
  onHand: number | null
  available: number | null
  ownStock?: { onHand: number; sellable: number }
  offer?: { baseVariantId: string; qty: number } | null
}

/**
 * An offer converted WITHOUT merging keeps its old own stock. That stock must be orphaned cleanly:
 * never in product totals, never in stock lists / pickers, reported to the UI, and mergeable later.
 */
describe('Quantity offers — orphaned stock, stockable-only lists, late merge', () => {
  let app: INestApplication
  let base = ''
  let token = ''
  let tenantId = ''
  let warehouseId = ''
  let productId = ''
  let baseId = ''
  let offerId = ''
  let normalId = ''

  async function call(method: string, path: string, body?: unknown, auth = token) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${auth}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    let parsed: Body = {}
    try {
      parsed = text ? (JSON.parse(text) as Body) : {}
    } catch {
      parsed = { raw: text }
    }
    return { status: response.status, body: parsed }
  }
  const level = async (variantId: string) => {
    const rows = await prisma.inventoryLevel.findMany({ where: { variantId, warehouseId } })
    return rows.reduce((n, r) => n + r.onHand, 0)
  }
  const detail = async () => {
    const res = await call('GET', `/inventory/products/${productId}`)
    expect(res.status).toBe(200)
    return new Map((res.body.variants as DetailVariant[]).map((v) => [v.id, v]))
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
    await app.init()
    await app.listen(0)
    const address = app.getHttpServer().address()
    if (!address || typeof address === 'string') throw new Error('Port de test introuvable')
    base = `http://127.0.0.1:${address.port}`

    tenantId = (await prisma.tenant.create({ data: { name: `QOR ${stamp}`, slug: `qor-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({ data: { tenantId, wmsEnabled: true } })
    const user = await prisma.user.create({
      data: { email, passwordHash: await bcrypt.hash(password, 4), status: UserStatus.ACTIVE, tenantId, fullName: 'QOR Owner' },
    })
    await prisma.membership.create({ data: { userId: user.id, tenantId, role: MembershipRole.OWNER } })
    warehouseId = (await prisma.warehouse.create({ data: { tenantId, name: 'Entrepôt QOR', code: `QOR-${stamp}`, isDefault: true } })).id
    await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
    const locationId = await app.get(WmsLocationService).defaultLocationId(tenantId, warehouseId)

    const product = await prisma.product.create({ data: { tenantId, title: 'Selling Plans Ski Wax' } })
    productId = product.id
    const mk = async (title: string, tag: string, onHand: number) => {
      const v = await prisma.variant.create({
        data: { tenantId, productId, title, sku: `QOR-${stamp}-${tag}`, barcode: `QOR${stamp}${tag}` },
      })
      await prisma.inventoryLevel.create({ data: { variantId: v.id, warehouseId, locationId, onHand, reserved: 0 } })
      await prisma.stockLayer.create({
        data: {
          tenantId,
          variantId: v.id,
          warehouseId,
          locationId,
          receivedAt: new Date('2026-10-01T08:00:00Z'),
          sourceType: StockLayerSourceType.MIGRATION,
          qtyReceived: onHand,
          qtyRemaining: onHand,
        },
      })
      return v.id
    }
    baseId = await mk('Selling Plans Ski Wax', 'B', 10)
    offerId = await mk('Special Selling Plans Ski Wax', 'S', 10)
    normalId = await mk('Sample Selling Plans Ski Wax', 'N', 10)

    const login = await call('POST', '/auth/login', { email, password, cfTurnstileToken: 'test' }, '')
    expect(login.status).toBeLessThan(400)
    token = String(login.body.access_token)
  })

  afterAll(async () => {
    const t = tenantId
    await prisma.inventoryMovement.deleteMany({ where: { tenantId: t } })
    await prisma.stockLayer.deleteMany({ where: { tenantId: t } })
    await prisma.inventoryLevel.deleteMany({ where: { warehouseId } })
    await prisma.warehouseLocation.deleteMany({ where: { tenantId: t } })
    await prisma.warehouseZone.deleteMany({ where: { tenantId: t } })
    await prisma.warehouse.deleteMany({ where: { tenantId: t } })
    await prisma.bundleComponent.deleteMany({ where: { bundleVariant: { tenantId: t } } })
    // Offers auto-create their "Pack ×N" bag models.
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId: t } })
    await prisma.variant.deleteMany({ where: { tenantId: t } })
    await prisma.product.deleteMany({ where: { tenantId: t } })
    await prisma.tenantInventorySettings.deleteMany({ where: { tenantId: t } })
    await prisma.membership.deleteMany({ where: { tenantId: t } })
    await prisma.user.deleteMany({ where: { OR: [{ email }, { tenantId: t }] } })
    await prisma.tenant.deleteMany({ where: { id: t } })
    await app.close()
    await prisma.$disconnect()
  })

  it('saved WITHOUT merge: the offer keeps 10 orphan units, reported separately and never counted', async () => {
    const res = await call('POST', `/inventory/products/${productId}/quantity-offers`, {
      offers: [{ variantId: offerId, baseVariantId: baseId, qty: 2 }],
    })
    expect(res.status).toBeLessThan(300)
    expect(await level(offerId)).toBe(10)

    const variants = await detail()
    const offer = variants.get(offerId)!
    // Raw levels are never exposed for an offer (the UI used to sum them into the header).
    expect(offer.levels).toEqual([])
    expect(offer.onHand).toBeNull()
    expect(offer.ownStock).toEqual({ onHand: 10, sellable: 10 })
    expect(offer.available).toBeNull() // offers show no stock; the base's 10 units are the only quantity
    expect(variants.get(baseId)!.ownStock).toBeUndefined()
    expect(variants.get(normalId)!.ownStock).toBeUndefined()
  })

  it('product list totals count stockable variants only (base + normal), never the offer', async () => {
    const res = await call('GET', `/inventory/products?q=${encodeURIComponent('Selling Plans Ski Wax')}`)
    expect(res.status).toBe(200)
    const items = res.body.items as Array<{ id: string; onHand: number | null; available: number | null }>
    const row = items.find((i) => i.id === productId)!
    expect(row.onHand).toBe(20) // base 10 + sample 10 — not +10 from the orphaned offer
    expect(row.available).toBe(20)
  })

  it('stock list and stats never include the offer', async () => {
    const list = await call('GET', '/inventory/stock/variants?pageSize=100')
    expect(list.status).toBe(200)
    const ids = (list.body.items as Array<{ variantId?: string; id?: string }>).map((i) => i.variantId ?? i.id)
    expect(ids).toEqual(expect.arrayContaining([baseId, normalId]))
    expect(ids).not.toContain(offerId)
    const stats = await call('GET', '/inventory/stock/stats')
    expect(stats.status).toBe(200)
  })

  it('variant search: stockable screens (handouts, counts, receiving) never get the offer; selling screens do', async () => {
    const stockable = await call('GET', '/inventory/variants/search?q=Ski%20Wax&stockable=1')
    expect(stockable.status).toBe(200)
    const sIds = (stockable.body as unknown as Array<{ id: string }>).map((v) => v.id)
    expect(sIds).toEqual(expect.arrayContaining([baseId, normalId]))
    expect(sIds).not.toContain(offerId)

    const selling = await call('GET', '/inventory/variants/search?q=Ski%20Wax')
    const allIds = (selling.body as unknown as Array<{ id: string }>).map((v) => v.id)
    expect(allIds).toContain(offerId)
  })

  it('barcode resolve: stock screens (move) refuse an offer, selling screens (POS, packing) resolve it', async () => {
    const sku = (await prisma.variant.findUniqueOrThrow({ where: { id: offerId } })).sku!
    const baseSku = (await prisma.variant.findUniqueOrThrow({ where: { id: baseId } })).sku!
    const stock = await call('GET', `/inventory/wms/resolve-barcode?q=${encodeURIComponent(sku)}&stockable=1`)
    expect(stock.status).toBe(200)
    expect(stock.body.variant).toBeNull()
    const selling = await call('GET', `/inventory/wms/resolve-barcode?q=${encodeURIComponent(sku)}`)
    expect(selling.body.variant).toMatchObject({ id: offerId })
    expect(selling.body.variant as Body).not.toHaveProperty('isQuantityOffer')
    const normal = await call('GET', `/inventory/wms/resolve-barcode?q=${encodeURIComponent(baseSku)}&stockable=1`)
    expect(normal.body.variant).toMatchObject({ id: baseId })
  })

  it('late merge: the same offer config + mergeStock moves the orphan units into the base (×N), once', async () => {
    const res = await call('POST', `/inventory/products/${productId}/quantity-offers`, {
      offers: [{ variantId: offerId, baseVariantId: baseId, qty: 2 }],
      mergeStock: true,
      multiplyByQuantity: true,
    })
    expect(res.status).toBeLessThan(300)
    expect(await level(offerId)).toBe(0)
    expect(await level(baseId)).toBe(30) // 10 + 10 × 2
    const variants = await detail()
    expect(variants.get(offerId)!.ownStock).toEqual({ onHand: 0, sellable: 0 })
    expect(variants.get(offerId)!.available).toBeNull() // no stock shown on the offer; base holds 30

    // Nothing left to merge: a second merge is a no-op, never a double count.
    const again = await call('POST', `/inventory/products/${productId}/quantity-offers`, {
      offers: [{ variantId: offerId, baseVariantId: baseId, qty: 2 }],
      mergeStock: true,
    })
    expect(again.status).toBeLessThan(300)
    expect(await level(baseId)).toBe(30)
  })
})
