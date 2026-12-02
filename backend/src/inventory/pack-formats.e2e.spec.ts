process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, StockLayerSourceType, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { OrderTransitionService } from '../orders/order-transition.service'
import { WmsLocationService } from './wms-location.service'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'PackFormats!2026Aa'

type Body = Record<string, unknown>

/**
 * Packing with EasySell quantity offers (no Shopify offer variants): packers pre-pack bags in the same formats
 * (Unité / Pack ×2 / Pack ×3); an order arrives as ONE line = same variant × qty N and takes 1 bag "Pack ×N",
 * else the fewest bags summing exactly to N, else waits in « Attente colis ».
 */
describe('Pack formats (Unité / Pack ×2 / Pack ×3) with one-line quantity orders', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let warehouseId = ''
  let locationId = ''
  let ownerId = ''
  let token = ''
  let productId = ''
  let variantId = ''
  let handoutId = ''
  const tpl: Record<1 | 2 | 3, string> = { 1: '', 2: '', 3: '' }
  let seq = 0

  async function call(method: string, path: string, body?: unknown) {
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
    return { status: response.status, body: parsed }
  }

  async function makeOrder(quantity: number) {
    seq += 1
    return prisma.order.create({
      data: {
        tenantId,
        warehouseId,
        source: 'manual',
        externalId: `pf-${seq}-${stamp}`,
        externalNumber: `#PF${seq}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 39.92,
        shippingFee: 0,
        isCod: true,
        customerName: 'Client PF',
        customerPhone: '+21690111222',
        shippingCity: 'La Marsa',
        shippingAddress: '10 rue PF',
        shippingGov: 'Tunis',
        // EasySell: ONE line, same variant × N.
        lines: [{ variantId, quantity, unitPrice: 10, title: 'Ski Wax' }],
      },
    })
  }
  const confirm = (orderId: string) =>
    app.get(OrderTransitionService).transition(orderId, OrderStatus.CONFIRMED, {
      tenantId,
      actorUserId: ownerId,
      source: 'system',
    })
  const reserved = (orderId: string) =>
    prisma.wmsPrepackAllocation.findMany({ where: { orderId, status: 'RESERVED' }, orderBy: { reservedAt: 'asc' } })
  const sizesOf = async (orderId: string) => {
    const rows = await reserved(orderId)
    const size = (id: string) => (id === tpl[3] ? 3 : id === tpl[2] ? 2 : 1)
    return rows.map((r) => size(r.templateId)).sort((a, b) => b - a)
  }
  /** Make exactly `n` bags of a format free (parcels = reserved + n). */
  async function setFree(size: 1 | 2 | 3, n: number) {
    const row = await prisma.wmsPrepackStock.findFirstOrThrow({ where: { templateId: tpl[size] } })
    await prisma.wmsPrepackStock.update({ where: { id: row.id }, data: { qtyParcels: row.qtyReserved + n } })
  }
  const stockOf = (size: 1 | 2 | 3) => prisma.wmsPrepackStock.findFirstOrThrow({ where: { templateId: tpl[size] } })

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

    tenantId = (await prisma.tenant.create({ data: { name: `PF ${stamp}`, slug: `pf-${stamp}` } })).id
    // Offers exist only where configured: these suites exercise ×2 / ×3 offers, so the workspace sets them explicitly.
    await prisma.tenantOfferDefault.createMany({
      data: [
        { tenantId, units: 2, discountPct: 20 },
        { tenantId, units: 3, discountPct: 30 },
      ],
    })
    await prisma.tenantInventorySettings.create({
      data: {
        tenantId,
        wmsEnabled: true,
        wmsPackVerify: true,
        reservationMode: 'PARCEL_ONLY',
        warehouseReleaseMode: 'AUTO_ON_CONFIRM',
      },
    })
    await prisma.tenantCompany.create({
      data: {
        tenantId,
        tradeName: 'PF Test SARL',
        phone: '+21671123456',
        address: '1 rue Test',
        city: 'Tunis',
        governorate: 'Tunis',
        taxId: '1234567/A/M/000',
      },
    })
    await prisma.tenantShippingSettings.create({ data: { tenantId, defaultCarrierAccountId: null } })
    const email = `pf.owner.${stamp}@example.com`
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(password, 4),
        status: UserStatus.ACTIVE,
        tenantId,
        fullName: 'PF Owner',
      },
    })
    ownerId = user.id
    await prisma.membership.create({ data: { userId: user.id, tenantId, role: MembershipRole.OWNER } })
    warehouseId = (
      await prisma.warehouse.create({ data: { tenantId, name: 'Entrepôt PF', code: `PF-${stamp}`, isDefault: true } })
    ).id
    await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
    locationId = await app.get(WmsLocationService).defaultLocationId(tenantId, warehouseId)

    productId = (await prisma.product.create({ data: { tenantId, title: 'Ski Wax' } })).id
    variantId = (
      await prisma.variant.create({
        data: { tenantId, productId, title: 'Default', sku: `PF-${stamp}`, barcode: `PF${stamp}` },
      })
    ).id
    await prisma.inventoryLevel.create({ data: { variantId, warehouseId, locationId, onHand: 1000, reserved: 0 } })
    await prisma.stockLayer.create({
      data: {
        tenantId,
        variantId,
        warehouseId,
        locationId,
        receivedAt: new Date('2026-10-01T08:00:00Z'),
        sourceType: StockLayerSourceType.MIGRATION,
        qtyReceived: 1000,
        qtyRemaining: 1000,
      },
    })
    const login = await call('POST', '/auth/login', { email, password, cfTurnstileToken: 'test' })
    expect(login.status).toBeLessThan(400)
    token = String(login.body.access_token)
  })

  afterAll(async () => {
    const t = tenantId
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
    await prisma.inventoryLevel.deleteMany({ where: { warehouseId } })
    await prisma.warehouseLocation.deleteMany({ where: { tenantId: t } })
    await prisma.warehouseZone.deleteMany({ where: { tenantId: t } })
    await prisma.warehouse.deleteMany({ where: { tenantId: t } })
    await prisma.variant.deleteMany({ where: { tenantId: t } })
    await prisma.product.deleteMany({ where: { tenantId: t } })
    await prisma.tenantShippingSettings.deleteMany({ where: { tenantId: t } })
    await prisma.tenantCompany.deleteMany({ where: { tenantId: t } })
    await prisma.tenantInventorySettings.deleteMany({ where: { tenantId: t } })
    await prisma.membership.deleteMany({ where: { tenantId: t } })
    await prisma.user.deleteMany({
      where: { OR: [{ tenantId: t }, { email: { endsWith: '@packer.staff.afterlead.local' } }] },
    })
    await prisma.tenant.deleteMany({ where: { id: t } })
    await app?.close()
    await prisma.$disconnect()
  })

  it('creates the formats Unité / ×2 / ×3 (the default offers) when the product is handed out', async () => {
    const worker = await call('POST', '/team/employees', { fullName: 'Prep PF', phone: '+21620009999' })
    expect(worker.status).toBe(201)
    const opened = await call('POST', '/inventory/wms/handouts', {
      warehouseId,
      workerUserId: String(worker.body.userId),
      lines: [{ variantId, qty: 300, fromLocationId: locationId }],
    })
    expect(opened.status).toBe(201)
    handoutId = String(opened.body.id)

    const formats = await call('GET', `/inventory/wms/handouts/pack-formats?variantIds=${variantId}`)
    const item = (formats.body.items as Array<{ formats: Array<{ templateId: string; size: number; active: boolean }> }>)[0]!
    expect(item.formats.map((f) => [f.size, f.active])).toEqual([
      [1, true],
      [2, true],
      [3, true],
    ])
    for (const f of item.formats) tpl[f.size as 1 | 2 | 3] = f.templateId
  })

  it('declares 300 base units as mixed formats (40 × Pack ×3, 50 × Pack ×2, 80 × Unité); reconciliation stays in base units', async () => {
    const declare = (size: 1 | 2 | 3, parcels: number) =>
      call('POST', `/inventory/wms/handouts/${handoutId}/prepack`, { templateId: tpl[size], parcels })
    expect((await declare(3, 40)).status).toBe(201)
    expect((await declare(2, 50)).status).toBe(201)
    expect((await declare(1, 80)).status).toBe(201)
    expect((await stockOf(3)).qtyParcels).toBe(40)
    expect((await stockOf(2)).qtyParcels).toBe(50)
    expect((await stockOf(1)).qtyParcels).toBe(80)
    const line = await prisma.wmsHandoutLine.findFirstOrThrow({ where: { handoutId, variantId } })
    expect(line.qtyTaken).toBe(300)
    expect(line.qtyPrepacked).toBe(40 * 3 + 50 * 2 + 80) // 300 units in bags
    const detail = await call('GET', `/inventory/wms/handouts/${handoutId}`)
    expect((detail.body.totals as { prepacked: number; held: number }).prepacked).toBe(300)
    expect((detail.body.totals as { held: number }).held).toBe(0)
    // Nothing left to declare: the 301st unit is rejected.
    expect((await declare(1, 1)).status).toBe(400)
  })

  it('qty 2 → ONE Pack ×2 bag (not two units)', async () => {
    const order = await makeOrder(2)
    await confirm(order.id)
    expect(await sizesOf(order.id)).toEqual([2])
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(OrderStatus.CONFIRMED)
  })

  it('qty 3 with a free Pack ×3 → ONE Pack ×3 bag', async () => {
    const order = await makeOrder(3)
    await confirm(order.id)
    expect(await sizesOf(order.id)).toEqual([3])
  })

  /** Confirmation card preview (drives « Confirmer » vs « Confirmer · attente colis »). */
  const preview = async (quantity: number) => {
    const res = await call('POST', '/inventory/stock/preview', {
      lines: [{ title: 'Ski Wax', quantity, unitPrice: 10, variantId, mappingStatus: 'MAPPED' }],
    })
    expect(res.status).toBeLessThan(300)
    return res.body as { willAwaitStock: boolean; reservationMode: string; lines: Array<{ available: number | null; tone: string }> }
  }

  it('qty 3 with only Pack ×2 + Unité free → both bags (1 × ×2 + 1 × ×1)', async () => {
    await setFree(3, 0)
    await setFree(2, 4)
    await setFree(1, 4)
    expect(await preview(3)).toMatchObject({ willAwaitStock: false, reservationMode: 'PARCEL_ONLY' })
    const order = await makeOrder(3)
    await confirm(order.id)
    expect(await sizesOf(order.id)).toEqual([2, 1])
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(OrderStatus.CONFIRMED)
  })

  it('qty 3 with only Pack ×2 free → Awaiting parcel, no partial hold; a new Pack ×3 then promotes it FIFO', async () => {
    await setFree(3, 0)
    await setFree(1, 0)
    await setFree(2, 5)
    // The card says « attente colis » (PARCEL_ONLY) before the agent confirms.
    expect(await preview(3)).toMatchObject({ willAwaitStock: true, reservationMode: 'PARCEL_ONLY' })
    const before = (await stockOf(2)).qtyReserved
    const order = await makeOrder(3)
    await confirm(order.id)
    const row = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(row.status).toBe(OrderStatus.AWAITING_PARCEL)
    expect(await reserved(order.id)).toHaveLength(0)
    expect((await stockOf(2)).qtyReserved).toBe(before)
    // « Attente colis » asks for the exact format: 1 × Pack ×3.
    expect(row.parcelWaitJson).toEqual([expect.objectContaining({ templateId: tpl[3], qty: 1, reason: 'NO_FREE' })])

    // Packers declare 2 more Pack ×3 bags (from fresh units) → same allocation rule, FIFO.
    const topUp = await call('POST', `/inventory/wms/handouts/${handoutId}/lines`, {
      lines: [{ variantId, qty: 6, fromLocationId: locationId }],
    })
    expect(topUp.status).toBeLessThan(300)
    const declared = await call('POST', `/inventory/wms/handouts/${handoutId}/prepack`, { templateId: tpl[3], parcels: 2 })
    expect(declared.status).toBe(201)
    let promoted = false
    for (let i = 0; i < 40 && !promoted; i++) {
      promoted = (await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status === OrderStatus.CONFIRMED
      if (!promoted) await new Promise((r) => setTimeout(r, 100))
    }
    expect(promoted).toBe(true)
    expect(await sizesOf(order.id)).toEqual([3])
  })

  it('agent changes the quantity 3 → 2: the Pack ×3 bag is released and a Pack ×2 is reserved, in one go', async () => {
    await setFree(3, 3)
    await setFree(2, 3)
    await setFree(1, 3)
    const order = await makeOrder(3)
    await confirm(order.id)
    expect(await sizesOf(order.id)).toEqual([3])
    const reservedBefore = { three: (await stockOf(3)).qtyReserved, two: (await stockOf(2)).qtyReserved }

    // What the confirmation screen does on a quantity edit: new lines, then release + re-reserve.
    await prisma.order.update({
      where: { id: order.id },
      data: { lines: [{ variantId, quantity: 2, unitPrice: 10, title: 'Ski Wax' }] },
    })
    await app.get(OrderTransitionService).reReserveAfterLineChange({ tenantId, orderId: order.id, actorUserId: ownerId })
    expect(await sizesOf(order.id)).toEqual([2])
    expect((await stockOf(3)).qtyReserved).toBe(reservedBefore.three - 1)
    expect((await stockOf(2)).qtyReserved).toBe(reservedBefore.two + 1)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(OrderStatus.CONFIRMED)

    // And back up 2 → 3.
    await prisma.order.update({
      where: { id: order.id },
      data: { lines: [{ variantId, quantity: 3, unitPrice: 10, title: 'Ski Wax' }] },
    })
    await app.get(OrderTransitionService).reReserveAfterLineChange({ tenantId, orderId: order.id, actorUserId: ownerId })
    expect(await sizesOf(order.id)).toEqual([3])
  })

  it('stock counters always equal the live reservations per format', async () => {
    for (const size of [1, 2, 3] as const) {
      const live = await prisma.wmsPrepackAllocation.count({ where: { templateId: tpl[size], status: 'RESERVED' } })
      expect((await stockOf(size)).qtyReserved).toBe(live)
    }
  })

  const formatsOf = async () => {
    const res = await call('GET', `/inventory/wms/handouts/pack-formats?variantIds=${variantId}`)
    return (res.body.items as Array<{ formats: Array<{ templateId: string; size: number; active: boolean }> }>)[0]!.formats
  }

  it('formats follow the offers, with no manual step: add a ×4 offer → a ×4 format; remove it → archived, same id', async () => {
    const added = await call('PUT', `/offers/variants/${variantId}`, { offers: [{ units: 4, discountPct: 35 }] })
    expect(added.status).toBe(200)
    const withFour = await formatsOf()
    expect(withFour.filter((f) => f.active).map((f) => f.size)).toEqual([1, 2, 3, 4])
    const four = withFour.find((f) => f.size === 4)!.templateId

    // The ×4 column shows up in the ready-bags board data, even with no ×4 bag yet.
    const board = await call('GET', '/inventory/wms/handouts/prepack/stock')
    const sizes = (board.body.formatSizes as Array<{ variantId: string; sizes: number[] }>).find((r) => r.variantId === variantId)
    expect(sizes?.sizes).toEqual([1, 2, 3, 4])

    // Removing the offer archives the format (never deleted); the offer card no longer lists ×4.
    expect((await call('PUT', `/offers/variants/${variantId}`, { offers: [{ units: 4, reset: true }] })).status).toBe(200)
    const archived = await formatsOf()
    expect(archived.map((f) => [f.size, f.active])).toEqual([
      [1, true],
      [2, true],
      [3, true],
      [4, false],
    ])
    expect(archived.find((f) => f.size === 4)!.templateId).toBe(four)
    expect(await prisma.wmsPackTemplate.count({ where: { id: four } })).toBe(1)

    // Adding it back reactivates the very same format (same internal code).
    expect((await call('PUT', `/offers/variants/${variantId}`, { offers: [{ units: 4, discountPct: 35 }] })).status).toBe(200)
    expect((await formatsOf()).find((f) => f.size === 4)).toMatchObject({ templateId: four, active: true })
  })

  it('an archived format keeps serving orders until its bags are used up', async () => {
    const four = (await formatsOf()).find((f) => f.size === 4)!.templateId
    await prisma.wmsPrepackStock.upsert({
      where: { warehouseId_templateId: { warehouseId, templateId: four } },
      create: { tenantId, warehouseId, templateId: four, qtyParcels: 2 },
      update: { qtyParcels: 2, qtyReserved: 0 },
    })
    await call('PUT', `/offers/variants/${variantId}`, { offers: [{ units: 4, reset: true }] })
    expect((await formatsOf()).find((f) => f.size === 4)!.active).toBe(false)
    await setFree(3, 0)
    await setFree(2, 0)
    await setFree(1, 0)
    const order = await makeOrder(4)
    await confirm(order.id)
    const rows = await reserved(order.id)
    expect(rows.map((r) => r.templateId)).toEqual([four])
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(OrderStatus.CONFIRMED)
  })

  describe('several lines: each line takes its own bag, the order shows the worst status', () => {
    const linesOf = (...qty: number[]) => qty.map((quantity) => ({ variantId, quantity, unitPrice: 10, title: 'Ski Wax' }))
    const previewLines = async (...qty: number[]) => {
      const res = await call('POST', '/inventory/stock/preview', {
        lines: linesOf(...qty).map((l) => ({ ...l, mappingStatus: 'MAPPED' })),
      })
      expect(res.status).toBeLessThan(300)
      return res.body as { willAwaitStock: boolean; lines: Array<{ index: number; tone: string }> }
    }
    async function orderOf(...qty: number[]) {
      const order = await makeOrder(1)
      return prisma.order.update({ where: { id: order.id }, data: { lines: linesOf(...qty) } })
    }

    it('3 units + 2 units, both formats free → one Pack ×3 and one Pack ×2 (a line never borrows another line\'s bag)', async () => {
      await setFree(3, 1)
      await setFree(2, 1)
      await setFree(1, 0)
      expect(await previewLines(3, 2)).toMatchObject({ willAwaitStock: false, lines: [{ tone: 'green' }, { tone: 'green' }] })
      const order = await orderOf(3, 2)
      await confirm(order.id)
      expect(await sizesOf(order.id)).toEqual([3, 2])
      expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(OrderStatus.CONFIRMED)
    })

    it('the preview is cumulative: two lines of 2 with a single free Pack ×2 → the second one waits', async () => {
      await setFree(3, 0)
      await setFree(2, 1)
      await setFree(1, 1)
      // Each line alone would fit; together the second only finds one single bag left.
      const res = await previewLines(2, 2)
      expect(res.willAwaitStock).toBe(true)
      expect(res.lines.map((l) => l.tone)).toEqual(['green', 'red'])
    })

    it('the order badge is the worst of its lines: one line without a bag puts the whole order in Awaiting parcel', async () => {
      await setFree(3, 0)
      await setFree(2, 1)
      await setFree(1, 1)
      const order = await orderOf(2, 2)
      await confirm(order.id)
      const row = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
      expect(row.status).toBe(OrderStatus.AWAITING_PARCEL)
      // « Attente colis » names only what is missing: the 2nd line asks for its own Pack ×2.
      expect(row.parcelWaitJson).toEqual([expect.objectContaining({ templateId: tpl[2], qty: 1 })])
      // The line that found its bag keeps it (one bag per line); only the missing one waits.
      expect(await sizesOf(order.id)).toEqual([2])
    })
  })
})
