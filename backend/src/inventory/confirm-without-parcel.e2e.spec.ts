process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { BadRequestException, INestApplication, ValidationPipe } from '@nestjs/common'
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
const password = 'ConfirmNoParcel!2026Aa'
const email = `cnp.owner.${stamp}@example.com`

type Body = Record<string, unknown>

/**
 * « Confirmer sans colis prêt » (Réglages › Stock & entrepôts), on a dedicated test tenant in parcel mode:
 *  - OFF (default): an agent cannot confirm an order whose product × quantity bag is not ready (API too);
 *    the other call results stay possible;
 *  - ON: the order is confirmed and waits as « Colis à préparer »; the oldest waiting confirmed order gets the
 *    next ready bag (declared or freed), and the demand is listed for packers;
 *  - every change of the setting lands in the activity log (who / when / before → after).
 */
describe('Confirmer sans colis prêt', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let warehouseId = ''
  let ownerId = ''
  let token = ''
  let variantId = ''
  const tpl: Record<1 | 2, string> = { 1: '', 2: '' }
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

  /** One line of `quantity` units, or one line per entry of a list (same product on several lines). */
  async function makeOrder(quantity: number | number[]) {
    seq += 1
    const quantities = Array.isArray(quantity) ? quantity : [quantity]
    return prisma.order.create({
      data: {
        tenantId,
        warehouseId,
        source: 'manual',
        externalId: `cnp-${seq}-${stamp}`,
        externalNumber: `#CNP${seq}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 20,
        shippingFee: 0,
        isCod: true,
        customerName: 'Client CNP',
        customerPhone: '+21690111222',
        shippingCity: 'La Marsa',
        shippingAddress: '10 rue CNP',
        shippingGov: 'Tunis',
        lines: quantities.map((q) => ({ variantId, quantity: q, unitPrice: 10, title: 'Ski Wax' })),
      },
    })
  }
  const transitions = () => app.get(OrderTransitionService)
  const transition = (orderId: string, to: OrderStatus, source: 'queue' | 'system' | 'drawer') =>
    transitions().transition(orderId, to, { tenantId, actorUserId: ownerId, source })
  const statusOf = async (orderId: string) => (await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status
  const reservedBags = (orderId: string) => prisma.wmsPrepackAllocation.count({ where: { orderId, status: 'RESERVED' } })
  /** Make exactly `n` bags of a format free (reserved ones stay reserved). */
  async function setFree(size: 1 | 2, n: number) {
    const existing = await prisma.wmsPrepackStock.findFirst({ where: { templateId: tpl[size], warehouseId } })
    if (existing) {
      await prisma.wmsPrepackStock.update({ where: { id: existing.id }, data: { qtyParcels: existing.qtyReserved + n } })
    } else {
      await prisma.wmsPrepackStock.create({ data: { tenantId, warehouseId, templateId: tpl[size], qtyParcels: n } })
    }
  }
  const setting = (on: boolean) => call('PATCH', '/inventory/settings', { allowConfirmWithoutParcel: on })
  async function waitFor(check: () => Promise<boolean>) {
    for (let i = 0; i < 50; i++) {
      if (await check()) return true
      await new Promise((r) => setTimeout(r, 100))
    }
    return false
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

    tenantId = (await prisma.tenant.create({ data: { name: `CNP ${stamp}`, slug: `cnp-${stamp}` } })).id
    await prisma.tenantOfferDefault.create({ data: { tenantId, units: 2, discountPct: 20 } })
    // Default: the new setting is not set → strict.
    await prisma.tenantInventorySettings.create({
      data: { tenantId, wmsEnabled: true, reservationMode: 'PARCEL_ONLY' },
    })
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(password, 4),
        status: UserStatus.ACTIVE,
        tenantId,
        fullName: 'CNP Owner',
      },
    })
    ownerId = user.id
    await prisma.membership.create({ data: { userId: ownerId, tenantId, role: MembershipRole.OWNER } })
    warehouseId = (
      await prisma.warehouse.create({ data: { tenantId, name: 'Entrepôt CNP', code: `CNP-${stamp}`, isDefault: true } })
    ).id
    await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
    const locationId = await app.get(WmsLocationService).defaultLocationId(tenantId, warehouseId)
    const productId = (await prisma.product.create({ data: { tenantId, title: 'Ski Wax' } })).id
    variantId = (
      await prisma.variant.create({
        data: { tenantId, productId, title: 'Default', sku: `CNP-${stamp}`, barcode: `CNP${stamp}` },
      })
    ).id
    await prisma.inventoryLevel.create({ data: { variantId, warehouseId, locationId, onHand: 100, reserved: 0 } })
    await prisma.stockLayer.create({
      data: {
        tenantId,
        variantId,
        warehouseId,
        locationId,
        receivedAt: new Date('2026-10-01T08:00:00Z'),
        sourceType: StockLayerSourceType.MIGRATION,
        qtyReceived: 100,
        qtyRemaining: 100,
      },
    })
    const prepack = app.get(WmsPrepackService)
    await prepack.syncFormats(tenantId, [variantId])
    for (const f of (await prepack.packFormatsOf(tenantId, [variantId])).get(variantId) ?? []) {
      if (f.size === 1 || f.size === 2) tpl[f.size] = f.templateId
    }
    expect(tpl[1] && tpl[2]).toBeTruthy()
    const login = await call('POST', '/auth/login', { email, password, cfTurnstileToken: 'test' })
    expect(login.status).toBeLessThan(400)
    token = String(login.body.access_token)
  })

  afterAll(async () => {
    const t = tenantId
    await forceDeleteAuditLogs(prisma, { tenantId: t })
    await prisma.tenantAuditChain.deleteMany({ where: { tenantId: t } })
    await prisma.wmsPrepackAllocation.deleteMany({ where: { tenantId: t } })
    await prisma.wmsPrepackBatch.deleteMany({ where: { tenantId: t } })
    await prisma.wmsPrepackStock.deleteMany({ where: { tenantId: t } })
    await prisma.inventoryMovement.deleteMany({ where: { tenantId: t } })
    await prisma.wmsHandout.deleteMany({ where: { tenantId: t } })
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId: t } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId: t } } })
    await prisma.order.deleteMany({ where: { tenantId: t } })
    await prisma.stockLayer.deleteMany({ where: { tenantId: t } })
    await prisma.inventoryLevel.deleteMany({ where: { warehouseId } })
    await prisma.warehouseLocation.deleteMany({ where: { tenantId: t } })
    await prisma.warehouseZone.deleteMany({ where: { tenantId: t } })
    await prisma.warehouse.deleteMany({ where: { tenantId: t } })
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

  describe('OFF (default, strict)', () => {
    it('is OFF by default', async () => {
      const res = await call('GET', '/inventory/settings')
      expect(res.status).toBe(200)
      expect(res.body.allowConfirmWithoutParcel).toBe(false)
    })

    it('the confirmation preview carries the setting and the units of a line with no ready bag', async () => {
      await setFree(2, 0)
      await setFree(1, 0)
      const res = await call('POST', '/inventory/stock/preview', {
        lines: [{ title: 'Ski Wax', quantity: 2, unitPrice: 10, variantId, mappingStatus: 'MAPPED' }],
      })
      expect(res.status).toBeLessThan(300)
      expect(res.body).toMatchObject({
        reservationMode: 'PARCEL_ONLY',
        allowConfirmWithoutParcel: false,
        willAwaitStock: true,
        lines: [{ tone: 'red', units: 2 }],
      })
    })

    it('rejects an agent confirmation without a ready bag, with a clear message, and changes nothing', async () => {
      await setFree(2, 0)
      await setFree(1, 0)
      const order = await makeOrder(2)
      let error: unknown
      try {
        await transition(order.id, OrderStatus.CONFIRMED, 'queue')
      } catch (e) {
        error = e
      }
      expect(error).toBeInstanceOf(BadRequestException)
      expect(JSON.stringify((error as BadRequestException).getResponse())).toContain('confirmation.noReadyParcel')
      expect(await statusOf(order.id)).toBe(OrderStatus.PENDING)
      expect(await reservedBags(order.id)).toBe(0)
    })

    it('rejects the same confirmation from the order drawer / table too', async () => {
      const order = await makeOrder(1)
      await expect(transition(order.id, OrderStatus.CONFIRMED, 'drawer')).rejects.toBeInstanceOf(BadRequestException)
      expect(await statusOf(order.id)).toBe(OrderStatus.PENDING)
    })

    it('the other call results stay possible (postponed, unreachable, cancelled)', async () => {
      const order = await makeOrder(2)
      await transition(order.id, OrderStatus.POSTPONED, 'queue')
      expect(await statusOf(order.id)).toBe(OrderStatus.POSTPONED)
      await transition(order.id, OrderStatus.UNREACHABLE, 'queue')
      expect(await statusOf(order.id)).toBe(OrderStatus.UNREACHABLE)
      await transition(order.id, OrderStatus.CANCELLED, 'queue')
      expect(await statusOf(order.id)).toBe(OrderStatus.CANCELLED)
    })

    it('confirms and takes the matching bag when one is ready', async () => {
      await setFree(2, 1)
      const order = await makeOrder(2)
      await transition(order.id, OrderStatus.CONFIRMED, 'queue')
      expect(await statusOf(order.id)).toBe(OrderStatus.CONFIRMED)
      expect(await reservedBags(order.id)).toBe(1)
    })

    it('never blocks automatic sources (sync, jobs)', async () => {
      await setFree(2, 0)
      await setFree(1, 0)
      const order = await makeOrder(2)
      await transition(order.id, OrderStatus.CONFIRMED, 'system')
      expect(await statusOf(order.id)).toBe(OrderStatus.AWAITING_PARCEL)
    })
  })

  describe('ON (flexible)', () => {
    it('turning it ON is saved per workspace and logged with who / when / before → after', async () => {
      const before = Date.now()
      const res = await setting(true)
      expect(res.status).toBe(200)
      expect(res.body.allowConfirmWithoutParcel).toBe(true)
      const row = (await prisma.auditLog.findMany({ where: { tenantId, action: 'settings.inventory.updated' } })).pop()!
      expect(row.actorUserId).toBe(ownerId)
      expect(row.occurredAt.getTime()).toBeGreaterThanOrEqual(before - 1000)
      expect((row.changes as Record<string, unknown>).allowConfirmWithoutParcel).toEqual({ before: false, after: true })
    })

    it('the journal lists the change with the workspace name and its before → after', async () => {
      const res = await call('GET', '/activity?take=20')
      expect(res.status).toBe(200)
      const row = (res.body.items as Array<Body>).find((i) => i.action === 'settings.inventory.updated')
      expect(row).toMatchObject({
        entityLabel: `CNP ${stamp}`,
        changes: { allowConfirmWithoutParcel: { before: false, after: true } },
      })
    })

    it('an unchanged save is not logged again', async () => {
      const count = () => prisma.auditLog.count({ where: { tenantId, action: 'settings.inventory.updated' } })
      const n = await count()
      await setting(true)
      expect(await count()).toBe(n)
    })

    it('confirms without a ready bag: the order waits as « Colis à préparer » and is listed for packers', async () => {
      await setFree(2, 0)
      await setFree(1, 0)
      const first = await makeOrder(2)
      await transition(first.id, OrderStatus.CONFIRMED, 'queue')
      const row = await prisma.order.findUniqueOrThrow({ where: { id: first.id } })
      expect(row.status).toBe(OrderStatus.AWAITING_PARCEL)
      expect(row.confirmedAt).not.toBeNull()
      expect(row.parcelWaitJson).toEqual([expect.objectContaining({ templateId: tpl[2], qty: 1 })])

      const waiting = await call('GET', `/inventory/wms/handouts/prepack/waiting?warehouseId=${warehouseId}`)
      expect(waiting.status).toBe(200)
      const ids = (waiting.body.orders as Array<{ id: string }>).map((o) => o.id)
      expect(ids).toContain(first.id)
      const format = (waiting.body.formats as Array<{ templateId: string; bags: number; orders: number; looseUnits: number }>).find(
        (f) => f.templateId === tpl[2],
      )
      expect(format).toMatchObject({ bags: expect.any(Number), looseUnits: 100 })
    })

    it('the next ready bag goes to the OLDEST waiting confirmed order first', async () => {
      // Clean slate: nothing waiting except the two orders of this test.
      await prisma.order.updateMany({ where: { tenantId, status: OrderStatus.AWAITING_PARCEL }, data: { status: OrderStatus.CANCELLED } })
      await setFree(2, 0)
      const older = await makeOrder(2)
      const newer = await makeOrder(2)
      await transition(older.id, OrderStatus.CONFIRMED, 'queue')
      await new Promise((r) => setTimeout(r, 20))
      await transition(newer.id, OrderStatus.CONFIRMED, 'queue')
      expect(await statusOf(older.id)).toBe(OrderStatus.AWAITING_PARCEL)
      expect(await statusOf(newer.id)).toBe(OrderStatus.AWAITING_PARCEL)

      // One Pack ×2 becomes available (a packer declared it).
      await setFree(2, 1)
      await app.get(WmsPrepackService).promoteAwaitingParcelFifo(tenantId)
      expect(await statusOf(older.id)).toBe(OrderStatus.CONFIRMED)
      expect(await reservedBags(older.id)).toBe(1)
      expect(await statusOf(newer.id)).toBe(OrderStatus.AWAITING_PARCEL)
    })

    it('« Colis à préparer » counts bags per format and DISTINCT orders (one order, same product on two lines)', async () => {
      await prisma.order.updateMany({ where: { tenantId, status: OrderStatus.AWAITING_PARCEL }, data: { status: OrderStatus.CANCELLED } })
      await setFree(2, 0)
      await setFree(1, 0)
      // ×1 + ×1 of the same product: both lines wait for a Unité bag; ×2 waits for one Pack ×2.
      const order = await makeOrder([2, 1, 1])
      await transition(order.id, OrderStatus.CONFIRMED, 'queue')
      expect(await statusOf(order.id)).toBe(OrderStatus.AWAITING_PARCEL)

      const waiting = await call('GET', `/inventory/wms/handouts/prepack/waiting?warehouseId=${warehouseId}`)
      expect(waiting.status).toBe(200)
      const formats = waiting.body.formats as Array<Body>
      expect(formats).toHaveLength(2)
      const x1 = formats.find((f) => f.templateId === tpl[1])
      const x2 = formats.find((f) => f.templateId === tpl[2])
      expect(x1).toMatchObject({ bags: 2, orders: 1, unitsPerBag: 1, productName: 'Ski Wax' })
      expect(x2).toMatchObject({ bags: 1, orders: 1, unitsPerBag: 2, productName: 'Ski Wax' })
      // Loose stock is shared by the product's formats: the plan covers what is waited for, largest first.
      expect(x2?.packPlan).toEqual([
        { unitsPerBag: 2, bags: 1 },
        { unitsPerBag: 1, bags: 2 },
      ])
      const row = (waiting.body.orders as Array<Body>).find((o) => o.id === order.id)
      expect(row?.missing).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ templateId: tpl[1], qty: 2 }),
          expect.objectContaining({ templateId: tpl[2], qty: 1 }),
        ]),
      )
      expect(row?.missing).toHaveLength(2)
    })

    it('a newly packed bag is assigned to the oldest waiting confirmed order', async () => {
      await prisma.order.updateMany({ where: { tenantId, status: OrderStatus.AWAITING_PARCEL }, data: { status: OrderStatus.CANCELLED } })
      await setFree(2, 0)
      await setFree(1, 0)
      const older = await makeOrder(2)
      const newer = await makeOrder(2)
      await transition(older.id, OrderStatus.CONFIRMED, 'queue')
      await new Promise((r) => setTimeout(r, 20))
      await transition(newer.id, OrderStatus.CONFIRMED, 'queue')
      expect(await statusOf(older.id)).toBe(OrderStatus.AWAITING_PARCEL)
      expect(await statusOf(newer.id)).toBe(OrderStatus.AWAITING_PARCEL)

      // Real packing path: a dotation of 2 units, then the packer declares one Pack ×2.
      const opened = await call('POST', '/inventory/wms/handouts', {
        warehouseId,
        workerUserId: ownerId,
        lines: [{ variantId, qty: 2 }],
      })
      expect(opened.status).toBe(201)
      const declared = await call('POST', `/inventory/wms/handouts/${String(opened.body.id)}/prepack`, {
        templateId: tpl[2],
        parcels: 1,
      })
      expect(declared.status).toBe(201)

      expect(await waitFor(async () => (await statusOf(older.id)) === OrderStatus.CONFIRMED)).toBe(true)
      expect(await reservedBags(older.id)).toBe(1)
      expect(await statusOf(newer.id)).toBe(OrderStatus.AWAITING_PARCEL)
      expect(await reservedBags(newer.id)).toBe(0)
    })

    it('a bag freed by a cancelled order is given automatically to the oldest waiting order', async () => {
      await prisma.order.updateMany({ where: { tenantId, status: OrderStatus.AWAITING_PARCEL }, data: { status: OrderStatus.CANCELLED } })
      await setFree(2, 1)
      const holder = await makeOrder(2)
      await transition(holder.id, OrderStatus.CONFIRMED, 'queue')
      expect(await reservedBags(holder.id)).toBe(1)
      const waiting = await makeOrder(2)
      await transition(waiting.id, OrderStatus.CONFIRMED, 'queue')
      expect(await statusOf(waiting.id)).toBe(OrderStatus.AWAITING_PARCEL)

      await transition(holder.id, OrderStatus.CANCELLED, 'queue')
      expect(await waitFor(async () => (await statusOf(waiting.id)) === OrderStatus.CONFIRMED)).toBe(true)
      expect(await reservedBags(waiting.id)).toBe(1)
    })

    it('turning it back OFF is logged as true → false and strict mode is back', async () => {
      // Prior cases in this block may leave the flag either way; pin ON then OFF so the audit is true → false.
      expect((await setting(true)).status).toBe(200)
      const res = await setting(false)
      expect(res.status).toBe(200)
      const row = (
        await prisma.auditLog.findMany({
          where: { tenantId, action: 'settings.inventory.updated' },
          orderBy: { createdAt: 'desc' },
          take: 1,
        })
      )[0]!
      expect((row.changes as Record<string, unknown>).allowConfirmWithoutParcel).toEqual({ before: true, after: false })
      await setFree(2, 0)
      await setFree(1, 0)
      const order = await makeOrder(2)
      await expect(transition(order.id, OrderStatus.CONFIRMED, 'queue')).rejects.toBeInstanceOf(BadRequestException)
    })
  })
})
