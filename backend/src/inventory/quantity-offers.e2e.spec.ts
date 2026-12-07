process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import {
  MembershipRole,
  OrderStatus,
  PrismaClient,
  StockLayerSourceType,
  UserStatus,
} from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { OrderTransitionService } from '../orders/order-transition.service'
import { StockService } from './stock.service'
import { WmsLocationService } from './wms-location.service'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
// Global-unique TN phones (User.phone) — avoid hardcodes that collide with scan-dispatch e2e (maxWorkers:2).
const qoPh = (n: number) =>
  `+2162${String(Number(stamp) % 100000).padStart(5, '0')}${String(n).padStart(2, '0')}`.slice(0, 12)
const password = 'QtyOffers!2026Aa'

type Body = Record<string, unknown>
type Ctx = {
  mode: 'SHELF' | 'PARCEL_ONLY'
  tenantId: string
  warehouseId: string
  locationId: string
  ownerId: string
  email: string
  token: string
  productId: string
  baseId: string
  offer2Id: string
  offer3Id: string
}

/**
 * Quantity offers ("1 pièce / 2 pièces / 3 pièces" = variants of ONE physical item):
 * setup helper + merge, availability, reservation/release/shipping/returns expansion,
 * stock screens listing only stockable items, and Colis prêts bags (default + dedicated first).
 */
describe('Quantity offers', () => {
  let app: INestApplication
  let base = ''
  const ctxs: Ctx[] = []

  async function call(token: string, method: string, path: string, body?: unknown) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    let parsed: Body = {}
    try {
      parsed = text ? (JSON.parse(text) as Body) : {}
    } catch {
      parsed = { raw: text }
    }
    return { status: response.status, body: parsed, text }
  }

  async function setup(mode: 'SHELF' | 'PARCEL_ONLY'): Promise<Ctx> {
    const tag = `${mode === 'SHELF' ? 'qs' : 'qp'}${stamp}${ctxs.length}`
    const tenantId = (await prisma.tenant.create({ data: { name: `QO ${tag}`, slug: `qo-${tag}` } })).id
    await prisma.tenantInventorySettings.create({
      data: {
        tenantId,
        wmsEnabled: true,
        wmsPackVerify: true,
        reservationMode: mode,
        warehouseReleaseMode: 'AUTO_ON_CONFIRM',
      },
    })
    await prisma.tenantCompany.create({
      data: {
        tenantId,
        tradeName: 'QO Test SARL',
        phone: '+21671123456',
        address: '1 rue Test',
        city: 'Tunis',
        governorate: 'Tunis',
        taxId: '1234567/A/M/000',
      },
    })
    await prisma.tenantShippingSettings.create({ data: { tenantId, defaultCarrierAccountId: null } })
    const email = `qo.owner.${tag}@example.com`
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(password, 4),
        status: UserStatus.ACTIVE,
        tenantId,
        fullName: 'QO Owner',
      },
    })
    await prisma.membership.create({ data: { userId: user.id, tenantId, role: MembershipRole.OWNER } })
    const warehouseId = (
      await prisma.warehouse.create({
        data: { tenantId, name: 'Entrepôt QO', code: `QO-${tag}`, isDefault: true },
      })
    ).id
    await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
    const locationId = await app.get(WmsLocationService).defaultLocationId(tenantId, warehouseId)

    const product = await prisma.product.create({ data: { tenantId, title: 'Ski Wax' } })
    const mk = async (title: string, onHand: number) => {
      const v = await prisma.variant.create({
        data: { tenantId, productId: product.id, title, sku: `QO-${tag}-${title.charAt(0)}`, barcode: `QO${tag}${title.charAt(0)}` },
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
    // Same physical item sold three ways, each Shopify variant carrying its own (wrong) stock.
    const baseId = await mk('1 pièce', 50)
    const offer2Id = await mk('2 pièces', 10)
    const offer3Id = await mk('3 pièces', 10)

    const login = await call('', 'POST', '/auth/login', { email, password, cfTurnstileToken: 'test' })
    expect(login.status).toBeLessThan(400)
    const ctx: Ctx = {
      mode,
      tenantId,
      warehouseId,
      locationId,
      ownerId: user.id,
      email,
      token: String(login.body.access_token),
      productId: product.id,
      baseId,
      offer2Id,
      offer3Id,
    }
    ctxs.push(ctx)
    return ctx
  }

  const as = (c: Ctx, method: string, path: string, body?: unknown) => call(c.token, method, path, body)

  async function makeOrder(c: Ctx, key: string, lines: Array<{ variantId: string; quantity: number; title: string }>) {
    return prisma.order.create({
      data: {
        tenantId: c.tenantId,
        warehouseId: c.warehouseId,
        source: 'manual',
        externalId: `qo-${key}-${stamp}`,
        externalNumber: `#QO${key}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 27,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client QO',
        customerPhone: '+21690111222',
        shippingCity: 'La Marsa',
        shippingAddress: '10 rue QO',
        shippingGov: 'Tunis',
        lines: lines.map((l) => ({ ...l, unitPrice: 10 })),
      },
    })
  }
  const confirm = (c: Ctx, orderId: string) =>
    app.get(OrderTransitionService).transition(orderId, OrderStatus.CONFIRMED, {
      tenantId: c.tenantId,
      actorUserId: c.ownerId,
      source: 'system',
    })
  /** Totals across the warehouse's locations (returns land in their own compartment/location). */
  const level = async (variantId: string, warehouseId: string) => {
    const rows = await prisma.inventoryLevel.findMany({ where: { variantId, warehouseId } })
    return {
      onHand: rows.reduce((n, r) => n + r.onHand, 0),
      reserved: rows.reduce((n, r) => n + r.reserved, 0),
    }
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
  })

  afterAll(async () => {
    for (const c of ctxs) {
      const t = c.tenantId
      await prisma.shippingManifestItem.deleteMany({ where: { manifest: { tenantId: t } } })
      await prisma.shippingManifest.deleteMany({ where: { tenantId: t } })
      await prisma.wmsPrepackAllocation.deleteMany({ where: { tenantId: t } })
      await prisma.wmsPrepackBatch.deleteMany({ where: { tenantId: t } })
      await prisma.wmsPrepackStock.deleteMany({ where: { tenantId: t } })
      await prisma.inventoryMovement.deleteMany({ where: { tenantId: t } })
      await prisma.wmsHandout.deleteMany({ where: { tenantId: t } })
      await prisma.wmsPackTemplate.deleteMany({ where: { tenantId: t } })
      await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId: t } } })
      await prisma.orderScanToken.deleteMany({ where: { tenantId: t } }).catch(() => undefined)
      await prisma.order.deleteMany({ where: { tenantId: t } })
      await prisma.stockLayer.deleteMany({ where: { tenantId: t } })
      await prisma.inventoryLevel.deleteMany({ where: { warehouseId: c.warehouseId } })
      await prisma.warehouseLocation.deleteMany({ where: { tenantId: t } })
      await prisma.warehouseZone.deleteMany({ where: { tenantId: t } })
      await prisma.warehouse.deleteMany({ where: { tenantId: t } })
      await prisma.bundleComponent.deleteMany({ where: { bundleVariant: { tenantId: t } } })
      await prisma.variant.deleteMany({ where: { tenantId: t } })
      await prisma.product.deleteMany({ where: { tenantId: t } })
      await prisma.tenantShippingSettings.deleteMany({ where: { tenantId: t } })
      await prisma.tenantCompany.deleteMany({ where: { tenantId: t } })
      await prisma.tenantInventorySettings.deleteMany({ where: { tenantId: t } })
      await prisma.membership.deleteMany({ where: { tenantId: t } })
      await prisma.user.deleteMany({
        where: { OR: [{ email: c.email }, { tenantId: t }, { email: { endsWith: '@packer.staff.afterlead.local' } }] },
      })
      await prisma.tenant.deleteMany({ where: { id: t } })
    }
    await app.close()
    await prisma.$disconnect()
  })

  describe('shelf mode', () => {
    let c: Ctx
    let orderId = ''

    beforeAll(async () => {
      c = await setup('SHELF')
    })

    it('proposes base + N from the variant names without applying anything', async () => {
      const res = await as(c, 'GET', `/inventory/products/${c.productId}/quantity-offers`)
      expect(res.status).toBe(200)
      const proposal = res.body.proposal as { detected: boolean; items: Array<{ variantId: string; qty: number | null; baseVariantId: string | null; role: string }> }
      expect(proposal.detected).toBe(true)
      const by = new Map(proposal.items.map((i) => [i.variantId, i]))
      expect(by.get(c.baseId)).toMatchObject({ role: 'base' })
      expect(by.get(c.offer2Id)).toMatchObject({ role: 'offer', qty: 2, baseVariantId: c.baseId })
      expect(by.get(c.offer3Id)).toMatchObject({ role: 'offer', qty: 3, baseVariantId: c.baseId })
      expect((await prisma.variant.findUniqueOrThrow({ where: { id: c.offer2Id } })).isQuantityOffer).toBe(false)
    })

    it('rejects an invalid base or quantity', async () => {
      const selfBase = await as(c, 'POST', `/inventory/products/${c.productId}/quantity-offers`, {
        offers: [{ variantId: c.offer2Id, baseVariantId: c.offer2Id, qty: 2 }],
      })
      expect(selfBase.status).toBe(400)
      const zero = await as(c, 'POST', `/inventory/products/${c.productId}/quantity-offers`, {
        offers: [{ variantId: c.offer2Id, baseVariantId: c.baseId, qty: 0 }],
      })
      expect(zero.status).toBe(400)
    })

    it('applies the offers and merges their stock into the base with a history entry', async () => {
      const res = await as(c, 'POST', `/inventory/products/${c.productId}/quantity-offers`, {
        offers: [
          { variantId: c.offer2Id, baseVariantId: c.baseId, qty: 2 },
          { variantId: c.offer3Id, baseVariantId: c.baseId, qty: 3 },
        ],
        mergeStock: true,
        multiplyByQuantity: true,
      })
      expect(res.status).toBeLessThan(300)
      // 50 + 10 × 2 + 10 × 3
      expect((await level(c.baseId, c.warehouseId)).onHand).toBe(100)
      expect((await level(c.offer2Id, c.warehouseId)).onHand).toBe(0)
      expect((await level(c.offer3Id, c.warehouseId)).onHand).toBe(0)
      const moves = await prisma.inventoryMovement.findMany({
        where: { tenantId: c.tenantId, type: 'ADJUST', variantId: { in: [c.baseId, c.offer2Id, c.offer3Id] } },
      })
      expect(moves.some((m) => m.variantId === c.baseId && m.qty === 20)).toBe(true)
      expect(moves.some((m) => m.variantId === c.offer2Id)).toBe(true)
      const comp = await prisma.bundleComponent.findFirstOrThrow({ where: { bundleVariantId: c.offer3Id } })
      expect(comp).toMatchObject({ componentVariantId: c.baseId, qty: 3 })
    })

    it('shows no stock on offers: only the base product has a quantity', async () => {
      const res = await as(c, 'GET', `/inventory/products/${c.productId}`)
      expect(res.status).toBe(200)
      const variants = res.body.variants as Array<{ id: string; available: number; onHand: number | null; offer?: { qty: number } | null }>
      const by = new Map(variants.map((v) => [v.id, v]))
      expect(by.get(c.baseId)!.available).toBe(100)
      // floor(base / N) stays internal (Shopify push); the UI never gets a stock number for an offer.
      expect(by.get(c.offer2Id)).toMatchObject({ available: null, onHand: null, offer: { qty: 2 } })
      expect(by.get(c.offer3Id)).toMatchObject({ available: null, onHand: null, offer: { qty: 3 } })
    })

    it('refuses to give an offer stock of its own', async () => {
      const res = await as(c, 'POST', '/inventory/adjust', {
        lines: [{ variantId: c.offer2Id, qty: 5 }],
        warehouseId: c.warehouseId,
        reason: 'test',
      })
      expect(res.status).toBeGreaterThanOrEqual(400)
      expect((await level(c.offer2Id, c.warehouseId)).onHand).toBe(0)
    })

    it('reserves N × quantity base units of the base for an offer line (offer shows no stock)', async () => {
      const order = await makeOrder(c, 'S1', [{ variantId: c.offer2Id, quantity: 2, title: 'Ski Wax - 2 pièces' }])
      orderId = order.id
      await confirm(c, orderId)
      expect((await level(c.baseId, c.warehouseId)).reserved).toBe(4)
      expect((await level(c.offer2Id, c.warehouseId)).reserved).toBe(0)
      const res = await as(c, 'GET', `/inventory/products/${c.productId}`)
      const variants = res.body.variants as Array<{ id: string; available: number | null }>
      // Only the base moves: 100 − 4.
      expect(variants.find((v) => v.id === c.baseId)!.available).toBe(96)
      expect(variants.find((v) => v.id === c.offer2Id)!.available).toBeNull()
      // The order keeps showing the offer name.
      const stored = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
      expect(JSON.stringify(stored.lines)).toContain('2 pièces')
    })

    it('debits N × quantity base units when the order ships', async () => {
      const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
      await app.get(StockService).shipOrder({
        tenantId: c.tenantId,
        orderId,
        lines: order.lines as never,
        actorUserId: c.ownerId,
        skipLocal: false,
      })
      const after = await level(c.baseId, c.warehouseId)
      expect(after.onHand).toBe(96)
      expect(after.reserved).toBe(0)
    })

    it('puts N × quantity base units back on return, even for lines saved before the conversion', async () => {
      await prisma.order.update({ where: { id: orderId }, data: { status: OrderStatus.RETURN_IN_TRANSIT } })
      await app.get(OrderTransitionService).transition(orderId, OrderStatus.RETURNED, {
        tenantId: c.tenantId,
        actorUserId: c.ownerId,
        source: 'system',
      })
      const after = await level(c.baseId, c.warehouseId)
      expect(after.onHand).toBe(100)
      expect((await level(c.offer2Id, c.warehouseId)).onHand).toBe(0)
    })

    it('releases the base units when an order with an offer line is cancelled', async () => {
      const order = await makeOrder(c, 'S2', [{ variantId: c.offer3Id, quantity: 1, title: 'Ski Wax - 3 pièces' }])
      await confirm(c, order.id)
      expect((await level(c.baseId, c.warehouseId)).reserved).toBe(3)
      await app.get(OrderTransitionService).transition(order.id, OrderStatus.CANCELLED, {
        tenantId: c.tenantId,
        actorUserId: c.ownerId,
        source: 'system',
        cancelReason: 'OTHER',
      })
      expect((await level(c.baseId, c.warehouseId)).reserved).toBe(0)
    })

    it('lists only stockable base items on stock screens, dotations and receiving search', async () => {
      const list = await as(c, 'GET', '/inventory/stock/variants')
      expect(list.status).toBe(200)
      const ids = JSON.stringify(list.body)
      expect(ids).toContain(c.baseId)
      expect(ids).not.toContain(c.offer2Id)
      expect(ids).not.toContain(c.offer3Id)

      const stockable = await as(c, 'GET', '/inventory/variants/search?q=pi%C3%A8ce&stockable=1')
      expect(stockable.status).toBe(200)
      const stockableIds = (stockable.body as unknown as Array<{ id: string }>).map((v) => v.id)
      expect(stockableIds).toContain(c.baseId)
      expect(stockableIds).not.toContain(c.offer2Id)

      // Order carts still find the offers, but they carry no stock number (only a pointer to the base).
      const cart = await as(c, 'GET', '/inventory/variants/search?q=pi%C3%A8ce')
      const found = (cart.body as unknown as Array<{ id: string; available: number | null; offer?: { qty: number } | null }>).find(
        (v) => v.id === c.offer2Id,
      )
      expect(found).toBeTruthy()
      expect(found!.available).toBeNull()
      expect(found!.offer).toMatchObject({ qty: 2 })
    })

    it('catalogue: variant count excludes the offers (they only show in offerCount)', async () => {
      const res = await as(c, 'GET', `/inventory/products?q=${encodeURIComponent('Ski Wax')}`)
      expect(res.status).toBe(200)
      const items = ((res.body as { items?: unknown[] }).items ?? (res.body as unknown as unknown[])) as Array<{
        id: string
        variantsCount: number
        offerCount: number
        variants: Array<{ id: string; isQuantityOffer?: boolean }>
      }>
      const product = items.find((p) => p.id === c.productId)
      expect(product).toBeTruthy()
      const offers = product!.variants.filter((v) => v.isQuantityOffer).length
      expect(offers).toBeGreaterThanOrEqual(2)
      expect(product!.offerCount).toBe(offers)
      expect(product!.variantsCount).toBe(product!.variants.length - offers)
    })

    it('refuses to hand an offer out in a dotation', async () => {
      const worker = await as(c, 'POST', '/team/employees', { fullName: 'Prep QO', phone: qoPh(1) })
      expect(worker.status).toBe(201)
      const res = await as(c, 'POST', '/inventory/wms/handouts', {
        warehouseId: c.warehouseId,
        workerUserId: String(worker.body.userId),
        lines: [{ variantId: c.offer2Id, qty: 1, fromLocationId: c.locationId }],
      })
      expect(res.status).toBe(400)
    })

    it('blocks a conversion change while an open order uses the variant', async () => {
      const order = await makeOrder(c, 'S3', [{ variantId: c.offer2Id, quantity: 1, title: 'Ski Wax - 2 pièces' }])
      await confirm(c, order.id)
      const res = await as(c, 'POST', `/inventory/products/${c.productId}/quantity-offers`, {
        offers: [{ variantId: c.offer2Id, baseVariantId: c.baseId, qty: 4 }],
      })
      expect(res.status).toBe(400)
      expect((await prisma.bundleComponent.findFirstOrThrow({ where: { bundleVariantId: c.offer2Id } })).qty).toBe(2)
    })
  })

  describe('Colis prêts mode', () => {
    let c: Ctx
    let handoutId = ''
    let baseTemplateId = ''
    let baseTemplateCode = ''

    beforeAll(async () => {
      c = await setup('PARCEL_ONLY')
      const applied = await as(c, 'POST', `/inventory/products/${c.productId}/quantity-offers`, {
        offers: [
          { variantId: c.offer2Id, baseVariantId: c.baseId, qty: 2 },
          { variantId: c.offer3Id, baseVariantId: c.baseId, qty: 3 },
        ],
      })
      expect(applied.status).toBeLessThan(300)
      const worker = await as(c, 'POST', '/team/employees', { fullName: 'Prep QP', phone: qoPh(2) })
      expect(worker.status).toBe(201)
      const opened = await as(c, 'POST', '/inventory/wms/handouts', {
        warehouseId: c.warehouseId,
        workerUserId: String(worker.body.userId),
        lines: [{ variantId: c.baseId, qty: 20, fromLocationId: c.locationId }],
      })
      expect(opened.status).toBe(201)
      handoutId = String(opened.body.id)
      const tpl = await prisma.wmsPackTemplate.findFirstOrThrow({
        where: { tenantId: c.tenantId, signature: `${c.baseId}:1` },
      })
      baseTemplateId = tpl.id
      baseTemplateCode = tpl.code
      const declared = await as(c, 'POST', `/inventory/wms/handouts/${handoutId}/prepack`, {
        templateId: baseTemplateId,
        parcels: 8,
      })
      expect(declared.status).toBe(201)
    })

    it('never gives an offer its own ready-parcel model', async () => {
      const missing = await prisma.wmsPackTemplate.count({
        where: { tenantId: c.tenantId, signature: { in: [`${c.offer2Id}:1`, `${c.offer3Id}:1`] } },
      })
      expect(missing).toBe(0)
    })

    it('reserves N single bags of the base for an offer ×N by default', async () => {
      const order = await makeOrder(c, 'P1', [{ variantId: c.offer2Id, quantity: 1, title: 'Ski Wax - 2 pièces' }])
      await confirm(c, order.id)
      const allocations = await prisma.wmsPrepackAllocation.findMany({ where: { orderId: order.id, status: 'RESERVED' } })
      expect(allocations).toHaveLength(2)
      expect(allocations.every((a) => a.templateId === baseTemplateId)).toBe(true)

      const queue = await as(c, 'GET', `/inventory/wms/etiquetage/queue?warehouseId=${c.warehouseId}`)
      expect(queue.status).toBe(200)
      const item = ((queue.body.items as Array<{ orderId: string; bags?: Array<{ code: string; qty: number }> }>) ?? []).find(
        (i) => i.orderId === order.id,
      )
      // « prendre 2 sacs PK-xxx »
      expect(item?.bags).toEqual(expect.arrayContaining([expect.objectContaining({ code: baseTemplateCode, qty: 2 })]))
    })

    it('uses free "Pack ×N" bags first (auto-created, no setup), then falls back to single bags', async () => {
      const dedicated = await prisma.wmsPackTemplate.findFirstOrThrow({
        where: { tenantId: c.tenantId, signature: `${c.baseId}:2` },
      })
      const declared = await as(c, 'POST', `/inventory/wms/handouts/${handoutId}/prepack`, {
        templateId: dedicated.id,
        parcels: 2,
      })
      expect(declared.status).toBe(201)

      // 3 × "2 pièces": 2 dedicated bags + 1 offer × 2 single bags.
      const order = await makeOrder(c, 'P2', [{ variantId: c.offer2Id, quantity: 3, title: 'Ski Wax - 2 pièces' }])
      await confirm(c, order.id)
      const allocations = await prisma.wmsPrepackAllocation.findMany({ where: { orderId: order.id, status: 'RESERVED' } })
      expect(allocations.filter((a) => a.templateId === dedicated.id)).toHaveLength(2)
      expect(allocations.filter((a) => a.templateId === baseTemplateId)).toHaveLength(2)
    })
  })

  describe('Business model: offers have no stock, bags are made at packing', () => {
    let c: Ctx
    let handoutId = ''
    let workerId = ''
    let unitTplId = ''
    let pack3TplId = ''
    let pack3Code = ''

    const waitFor = async (cond: () => Promise<boolean>) => {
      for (let i = 0; i < 40; i++) {
        if (await cond()) return true
        await new Promise((r) => setTimeout(r, 100))
      }
      return cond()
    }
    const declare = (templateId: string, parcels: number) =>
      as(c, 'POST', `/inventory/wms/handouts/${handoutId}/prepack`, { templateId, parcels })
    const allocationsOf = (orderId: string) =>
      prisma.wmsPrepackAllocation.findMany({ where: { orderId, status: 'RESERVED' } })

    beforeAll(async () => {
      c = await setup('PARCEL_ONLY')
      // Only the product holds stock: 1000 units, offers none.
      await prisma.inventoryLevel.updateMany({ where: { variantId: c.baseId }, data: { onHand: 1000 } })
      await prisma.stockLayer.updateMany({ where: { variantId: c.baseId }, data: { qtyReceived: 1000, qtyRemaining: 1000 } })
      const applied = await as(c, 'POST', `/inventory/products/${c.productId}/quantity-offers`, {
        offers: [
          { variantId: c.offer2Id, baseVariantId: c.baseId, qty: 2 },
          { variantId: c.offer3Id, baseVariantId: c.baseId, qty: 3 },
        ],
      })
      expect(applied.status).toBeLessThan(300)
      const worker = await as(c, 'POST', '/team/employees', { fullName: 'Prep BM', phone: qoPh(3) })
      expect(worker.status).toBe(201)
      workerId = String(worker.body.userId)
    })

    it('shows no stock on offers (list, detail, search) but points to the base product', async () => {
      const detail = await as(c, 'GET', `/inventory/products/${c.productId}`)
      expect(detail.status).toBe(200)
      const variants = detail.body.variants as Array<{ id: string; available: number | null; offer?: { qty: number; baseProductTitle: string } | null }>
      const o3 = variants.find((v) => v.id === c.offer3Id)!
      expect(o3.available).toBeNull()
      expect(o3.offer).toMatchObject({ qty: 3, baseProductTitle: 'Ski Wax' })
      expect(variants.find((v) => v.id === c.baseId)!.available).toBe(1000)

      const list = await as(c, 'GET', '/inventory/products?q=Ski')
      const item = (list.body.items as Array<{ variants?: Array<{ id: string; available: number | null }> }>)[0]
      expect(item?.variants?.find((v) => v.id === c.offer2Id)?.available).toBeNull()

      const search = await as(c, 'GET', `/inventory/variants/search?q=${encodeURIComponent('3 pièces')}`)
      const hit = (search.body as unknown as Array<{ id: string; available: number | null }>).find((h) => h.id === c.offer3Id)
      expect(hit?.available).toBeNull()
    })

    it('creates the "Unité" + "Pack ×N" bag models automatically, with no stock', async () => {
      const templates = await as(c, 'GET', '/inventory/wms/handouts/templates')
      const rows = templates.body as unknown as Array<{ id: string; code: string; packQty: number | null; stock: { parcels: number } }>
      expect(rows.map((r) => r.packQty).sort()).toEqual([1, 2, 3])
      const pack3 = await prisma.wmsPackTemplate.findFirstOrThrow({ where: { tenantId: c.tenantId, signature: `${c.baseId}:3` } })
      pack3TplId = pack3.id
      pack3Code = pack3.code
      expect(rows.every((r) => r.stock.parcels === 0)).toBe(true)
    })

    it('hands out base units only and keeps the packer instruction on the line', async () => {
      const rejected = await as(c, 'POST', '/inventory/wms/handouts', {
        warehouseId: c.warehouseId,
        workerUserId: workerId,
        lines: [{ variantId: c.offer3Id, qty: 3, fromLocationId: c.locationId }],
      })
      expect(rejected.status).toBe(400)
      const opened = await as(c, 'POST', '/inventory/wms/handouts', {
        warehouseId: c.warehouseId,
        workerUserId: workerId,
        lines: [{ variantId: c.baseId, qty: 300, fromLocationId: c.locationId, packAs: 3 }],
      })
      expect(opened.status).toBe(201)
      handoutId = String(opened.body.id)
      const line = (opened.body.lines as Array<{ variantId: string; packAs: number | null; taken: number }>)[0]!
      expect(line).toMatchObject({ variantId: c.baseId, taken: 300, packAs: 3 })
      // Top-up without an instruction keeps the previous one.
      const topped = await as(c, 'POST', `/inventory/wms/handouts/${handoutId}/lines`, {
        lines: [{ variantId: c.baseId, qty: 20, fromLocationId: c.locationId }],
      })
      expect(topped.status).toBeLessThan(300)
      expect((topped.body.lines as Array<{ packAs: number | null; taken: number }>)[0]).toMatchObject({ taken: 320, packAs: 3 })
      unitTplId = (await prisma.wmsPackTemplate.findFirstOrThrow({ where: { tenantId: c.tenantId, signature: `${c.baseId}:1` } })).id
    })

    it('declares 100 × Pack ×3: 300 base units leave the handout, reconciliation stays in base units', async () => {
      const declared = await declare(pack3TplId, 100)
      expect(declared.status).toBe(201)
      const stock = await prisma.wmsPrepackStock.findFirstOrThrow({ where: { templateId: pack3TplId } })
      expect(stock.qtyParcels).toBe(100)
      const line = await prisma.wmsHandoutLine.findFirstOrThrow({ where: { handoutId, variantId: c.baseId } })
      expect(line.qtyPrepacked).toBe(300)
      expect(line.qtyTaken).toBe(320)
      // 20 units still held: sorti = units in bags + retour + endommagé + écart.
      const detail = await as(c, 'GET', `/inventory/wms/handouts/${handoutId}`)
      expect((detail.body.lines as Array<{ held: number }>)[0]!.held).toBe(20)
      expect((detail.body.totals as { prepacked: number; held: number }).prepacked).toBe(300)
    })

    it('rejects a declaration that needs more base units than the handout holds', async () => {
      const tooMany = await declare(pack3TplId, 7) // 21 units > 20 held
      expect(tooMany.status).toBe(400)
      expect((await prisma.wmsHandoutLine.findFirstOrThrow({ where: { handoutId, variantId: c.baseId } })).qtyPrepacked).toBe(300)
    })

    it('reserves one Pack ×3 bag for an order ×3, and the label says which bag to take', async () => {
      const order = await makeOrder(c, 'B1', [{ variantId: c.offer3Id, quantity: 1, title: 'Ski Wax - 3 pièces' }])
      await confirm(c, order.id)
      const allocations = await allocationsOf(order.id)
      expect(allocations).toHaveLength(1)
      expect(allocations[0]!.templateId).toBe(pack3TplId)
      const queue = await as(c, 'GET', `/inventory/wms/etiquetage/queue?warehouseId=${c.warehouseId}`)
      const item = (queue.body.items as Array<{ orderId: string; bags: Array<{ code: string; qty: number; packQty: number | null }> }>).find(
        (i) => i.orderId === order.id,
      )
      expect(item?.bags).toEqual([expect.objectContaining({ code: pack3Code, qty: 1, packQty: 3 })])
    })

    it('two offer lines of the same product reserve their own bag each: 1 × Pack ×3 + 1 × Pack ×2', async () => {
      const pack2 = await prisma.wmsPackTemplate.findFirstOrThrow({ where: { tenantId: c.tenantId, signature: `${c.baseId}:2` } })
      expect((await declare(pack2.id, 1)).status).toBe(201) // 2 base units from the 20 held
      const order = await makeOrder(c, 'B1b', [
        { variantId: c.baseId, quantity: 3, title: 'Ski Wax' },
        { variantId: c.baseId, quantity: 2, title: 'Ski Wax' },
      ])
      await confirm(c, order.id)
      const allocations = await allocationsOf(order.id)
      expect(allocations.map((a) => a.templateId).sort()).toEqual([pack3TplId, pack2.id].sort())
      const queue = await as(c, 'GET', `/inventory/wms/etiquetage/queue?warehouseId=${c.warehouseId}`)
      const item = (queue.body.items as Array<{ orderId: string; bags: Array<{ qty: number; packQty: number | null }> }>).find(
        (i) => i.orderId === order.id,
      )
      expect(item?.bags).toHaveLength(2)
      expect(item?.bags).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ qty: 1, packQty: 3 }),
          expect.objectContaining({ qty: 1, packQty: 2 }),
        ]),
      )
    })

    it('falls back to N single bags when no Pack ×N is free, and shows "3 × Unité"', async () => {
      expect((await declare(unitTplId, 6)).status).toBe(201) // 6 base units from the 20 held
      // Drain every free Pack ×3 bag.
      await prisma.wmsPrepackStock.updateMany({ where: { templateId: pack3TplId }, data: { qtyReserved: 100 } })
      const order = await makeOrder(c, 'B2', [{ variantId: c.offer3Id, quantity: 1, title: 'Ski Wax - 3 pièces' }])
      await confirm(c, order.id)
      const allocations = await allocationsOf(order.id)
      expect(allocations).toHaveLength(3)
      expect(allocations.every((a) => a.templateId === unitTplId)).toBe(true)
      const queue = await as(c, 'GET', `/inventory/wms/etiquetage/queue?warehouseId=${c.warehouseId}`)
      const item = (queue.body.items as Array<{ orderId: string; bags: Array<{ qty: number; packQty: number | null }> }>).find(
        (i) => i.orderId === order.id,
      )
      expect(item?.bags).toEqual([expect.objectContaining({ qty: 3, packQty: 1 })])
    })

    it('puts the order in Awaiting parcel when neither exists, without holding a partial set, then promotes it FIFO', async () => {
      // 3 single bags left free: a ×3 order took 3, so 3 remain. Take 2 → 1 free (< 3 needed).
      const hog = await makeOrder(c, 'B3', [{ variantId: c.baseId, quantity: 2, title: 'Ski Wax - 1 pièce' }])
      await confirm(c, hog.id)
      expect(await allocationsOf(hog.id)).toHaveLength(2)

      const waiting = await makeOrder(c, 'B4', [{ variantId: c.offer3Id, quantity: 1, title: 'Ski Wax - 3 pièces' }])
      await confirm(c, waiting.id)
      expect((await prisma.order.findUniqueOrThrow({ where: { id: waiting.id } })).status).toBe(OrderStatus.AWAITING_PARCEL)
      // The 1 free single bag is NOT held by the waiting ×3 order.
      expect(await allocationsOf(waiting.id)).toHaveLength(0)
      const single = await prisma.wmsPrepackStock.findFirstOrThrow({ where: { templateId: unitTplId } })
      expect(single.qtyParcels - single.qtyReserved).toBe(1)

      // New bags declared → FIFO promotion takes the order.
      expect((await declare(unitTplId, 4)).status).toBe(201)
      const promoted = await waitFor(async () => {
        const o = await prisma.order.findUniqueOrThrow({ where: { id: waiting.id } })
        return o.status === OrderStatus.CONFIRMED
      })
      expect(promoted).toBe(true)
      expect(await allocationsOf(waiting.id)).toHaveLength(3)
    })
  })
})
