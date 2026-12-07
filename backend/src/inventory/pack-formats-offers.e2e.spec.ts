process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, StockLayerSourceType, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { forceDeleteAuditLogs } from '../activity/audit-log-test-cleanup'
import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { OrderTransitionService } from '../orders/order-transition.service'
import { WmsLocationService } from './wms-location.service'
import { WmsPrepackService } from './wms-prepack.service'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'PackFormatsOffers!2026Aa'
const email = `pfo.owner.${stamp}@example.com`

type Body = Record<string, unknown>
type Format = { templateId: string; size: number; active: boolean }
type Wait = { templateId: string; qty: number }

/**
 * Bag formats follow the quantity offers (no typed templates), on a tenant with NO workspace default offers:
 *  - confirming a ×2 offer on the product creates the active ×2 format; removing it archives it (same id);
 *  - an order with the same product on two lines (×2 + ×1, like vea #1062) waits for one ×2 bag + one ×1 bag once
 *    the ×2 offer exists, and is re-planned when the offer is added / removed;
 *  - workspace default offers drive the formats of every product too.
 */
describe('Bag formats from quantity offers', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let warehouseId = ''
  let ownerId = ''
  let token = ''
  let variantId = ''
  let unitTpl = ''
  let x2Tpl = ''
  let orderId = ''

  async function call(method: string, path: string, body?: unknown) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, body: (text ? JSON.parse(text) : {}) as Body }
  }
  const formats = async (): Promise<Format[]> =>
    ((await app.get(WmsPrepackService).packFormatsOf(tenantId, [variantId])).get(variantId) ?? []) as Format[]
  /** Bags the order waits for, summed per format (the stored wait has one entry per order line). */
  async function waitOf(id: string): Promise<Wait[]> {
    const rows = ((await prisma.order.findUniqueOrThrow({ where: { id } })).parcelWaitJson ?? []) as Wait[]
    const byTpl = new Map<string, number>()
    for (const w of rows) byTpl.set(w.templateId, (byTpl.get(w.templateId) ?? 0) + w.qty)
    return sorted([...byTpl].map(([templateId, qty]) => ({ templateId, qty })))
  }
  const sorted = (rows: Wait[]) => [...rows].sort((a, b) => a.templateId.localeCompare(b.templateId))
  async function waitFor(check: () => Promise<boolean>) {
    for (let i = 0; i < 60; i++) {
      if (await check()) return true
      await new Promise((r) => setTimeout(r, 100))
    }
    return false
  }
  async function waitingFormats() {
    const res = await call('GET', `/inventory/wms/handouts/prepack/waiting?warehouseId=${warehouseId}`)
    expect(res.status).toBe(200)
    return (res.body.formats as Array<{ templateId: string; bags: number; unitsPerBag: number }>)
      .map((f) => ({ unitsPerBag: f.unitsPerBag, bags: f.bags }))
      .sort((a, b) => b.unitsPerBag - a.unitsPerBag)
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

    tenantId = (await prisma.tenant.create({ data: { name: `PFO ${stamp}`, slug: `pfo-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({
      data: { tenantId, wmsEnabled: true, reservationMode: 'PARCEL_ONLY', allowConfirmWithoutParcel: true },
    })
    ownerId = (
      await prisma.user.create({
        data: { email, passwordHash: await bcrypt.hash(password, 4), status: UserStatus.ACTIVE, tenantId, fullName: 'PFO Owner' },
      })
    ).id
    await prisma.membership.create({ data: { userId: ownerId, tenantId, role: MembershipRole.OWNER } })
    warehouseId = (
      await prisma.warehouse.create({ data: { tenantId, name: 'Entrepôt PFO', code: `PFO-${stamp}`, isDefault: true } })
    ).id
    await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
    const locationId = await app.get(WmsLocationService).defaultLocationId(tenantId, warehouseId)
    const productId = (await prisma.product.create({ data: { tenantId, title: 'Wax Special' } })).id
    variantId = (
      await prisma.variant.create({ data: { tenantId, productId, title: 'Default', sku: `PFO-${stamp}`, barcode: `PFO${stamp}` } })
    ).id
    await prisma.inventoryLevel.create({ data: { variantId, warehouseId, locationId, onHand: 50, reserved: 0 } })
    await prisma.stockLayer.create({
      data: {
        tenantId,
        variantId,
        warehouseId,
        locationId,
        receivedAt: new Date('2026-10-01T08:00:00Z'),
        sourceType: StockLayerSourceType.MIGRATION,
        qtyReceived: 50,
        qtyRemaining: 50,
      },
    })
    const login = await call('POST', '/auth/login', { email, password, cfTurnstileToken: 'test' })
    expect(login.status).toBeLessThan(400)
    token = String(login.body.access_token)
  })

  afterAll(async () => {
    const t = tenantId
    await forceDeleteAuditLogs(prisma, { tenantId: t })
    await prisma.tenantAuditChain.deleteMany({ where: { tenantId: t } })
    await prisma.wmsPrepackAllocation.deleteMany({ where: { tenantId: t } })
    await prisma.wmsPrepackStock.deleteMany({ where: { tenantId: t } })
    await prisma.inventoryMovement.deleteMany({ where: { tenantId: t } })
    await prisma.variant.updateMany({ where: { tenantId: t }, data: { packTemplateId: null } })
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId: t } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId: t } } })
    await prisma.order.deleteMany({ where: { tenantId: t } })
    await prisma.stockLayer.deleteMany({ where: { tenantId: t } })
    await prisma.inventoryLevel.deleteMany({ where: { warehouseId } })
    await prisma.warehouseLocation.deleteMany({ where: { tenantId: t } })
    await prisma.warehouseZone.deleteMany({ where: { tenantId: t } })
    await prisma.warehouse.deleteMany({ where: { tenantId: t } })
    await prisma.variantOffer.deleteMany({ where: { tenantId: t } })
    await prisma.variant.deleteMany({ where: { tenantId: t } })
    await prisma.product.deleteMany({ where: { tenantId: t } })
    await prisma.tenantOfferDefault.deleteMany({ where: { tenantId: t } })
    await prisma.tenantInventorySettings.deleteMany({ where: { tenantId: t } })
    await prisma.membership.deleteMany({ where: { tenantId: t } })
    await prisma.user.deleteMany({ where: { OR: [{ email }, { tenantId: t }] } })
    await prisma.tenant.deleteMany({ where: { id: t } })
    await app?.close()
    await prisma.$disconnect()
  })

  it('without any offer, the product has the « Unité » format only and a ×2 + ×1 order waits for 3 unit bags', async () => {
    const order = await prisma.order.create({
      data: {
        tenantId,
        warehouseId,
        source: 'manual',
        externalId: `pfo-1062-${stamp}`,
        externalNumber: '#PFO1062',
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 30,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client PFO',
        customerPhone: '+21690333444',
        shippingCity: 'La Marsa',
        shippingAddress: '10 rue PFO',
        shippingGov: 'Tunis',
        lines: [
          { variantId, quantity: 2, unitPrice: 10, title: 'Wax Special' },
          { variantId, quantity: 1, unitPrice: 10, title: 'Wax Special' },
        ],
      },
    })
    orderId = order.id
    await app.get(OrderTransitionService).transition(orderId, OrderStatus.CONFIRMED, { tenantId, actorUserId: ownerId, source: 'queue' })
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe(OrderStatus.AWAITING_PARCEL)

    const fs = await formats()
    expect(fs.map((f) => f.size)).toEqual([1])
    unitTpl = fs[0]!.templateId
    expect(await waitOf(orderId)).toEqual([{ templateId: unitTpl, qty: 3 }])
    expect(await waitingFormats()).toEqual([{ unitsPerBag: 1, bags: 3 }])
  })

  it('confirming a ×2 offer creates the ×2 format; the waiting order then asks for one ×2 bag + one ×1 bag', async () => {
    const res = await call('PUT', `/offers/variants/${variantId}`, { offers: [{ units: 2, discountPct: 10 }] })
    expect(res.status).toBe(200)
    const x2 = (await formats()).find((f) => f.size === 2)
    expect(x2).toMatchObject({ active: true })
    x2Tpl = x2!.templateId

    const expected = sorted([
      { templateId: x2Tpl, qty: 1 },
      { templateId: unitTpl, qty: 1 },
    ])
    expect(await waitFor(async () => JSON.stringify(await waitOf(orderId)) === JSON.stringify(expected))).toBe(true)
    expect(await waitingFormats()).toEqual([
      { unitsPerBag: 2, bags: 1 },
      { unitsPerBag: 1, bags: 1 },
    ])
  })

  it('removing the offer archives the ×2 format (never deleted) and the order goes back to unit bags', async () => {
    const res = await call('PUT', `/offers/variants/${variantId}`, { offers: [{ units: 2, reset: true }] })
    expect(res.status).toBe(200)
    const x2 = (await formats()).find((f) => f.size === 2)
    expect(x2).toMatchObject({ templateId: x2Tpl, active: false })
    expect(await prisma.wmsPackTemplate.count({ where: { id: x2Tpl } })).toBe(1)
    expect(
      await waitFor(async () => JSON.stringify(await waitOf(orderId)) === JSON.stringify([{ templateId: unitTpl, qty: 3 }])),
    ).toBe(true)
  })

  it('a workspace default ×2 offer brings the ×2 format back (same template) for every product', async () => {
    const res = await call('PUT', '/offers/defaults', { items: [{ units: 2, discountPct: 15 }] })
    expect(res.status).toBe(200)
    expect(
      await waitFor(async () => (await formats()).some((f) => f.size === 2 && f.active && f.templateId === x2Tpl)),
    ).toBe(true)
    const expected = sorted([
      { templateId: x2Tpl, qty: 1 },
      { templateId: unitTpl, qty: 1 },
    ])
    expect(await waitFor(async () => JSON.stringify(await waitOf(orderId)) === JSON.stringify(expected))).toBe(true)

    await call('PUT', '/offers/defaults', { items: [] })
    expect(await waitFor(async () => (await formats()).some((f) => f.size === 2 && !f.active))).toBe(true)
  })
})
