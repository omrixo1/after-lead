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
const password = 'ParcelStation!2026Aa'
const email = `pos.owner.${stamp}@example.com`

type Body = Record<string, unknown>

/**
 * PARCEL_ONLY station: confirming a Gel order reserves 1 Gel bag (free −1, no shelf reserve);
 * with no bag left the order lands in Manque de colis.
 */
describe('PARCEL_ONLY À étiqueter station', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let warehouseId = ''
  let ownerId = ''
  let token = ''
  let variantId = ''
  let templateId = ''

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

  async function makeGelOrder() {
    return prisma.order.create({
      data: {
        tenantId,
        warehouseId,
        source: 'manual',
        externalId: `gel-${stamp}-${Math.random().toString(36).slice(2, 8)}`,
        externalNumber: `#GEL${Date.now()}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 20,
        shippingFee: 0,
        isCod: true,
        customerName: 'Client Gel',
        customerPhone: '+21690111222',
        shippingCity: 'La Marsa',
        shippingAddress: '10 rue Gel',
        shippingGov: 'Tunis',
        lines: [{ variantId, quantity: 1, unitPrice: 10, title: 'Gel' }],
      },
    })
  }

  const transitions = () => app.get(OrderTransitionService)
  const confirm = (orderId: string, source: 'queue' | 'system' = 'queue') =>
    transitions().transition(orderId, OrderStatus.CONFIRMED, { tenantId, actorUserId: ownerId, source })

  async function setFree(n: number) {
    const existing = await prisma.wmsPrepackStock.findFirst({ where: { templateId, warehouseId } })
    if (existing) {
      await prisma.wmsPrepackStock.update({
        where: { id: existing.id },
        data: { qtyParcels: existing.qtyReserved + n },
      })
    } else {
      await prisma.wmsPrepackStock.create({ data: { tenantId, warehouseId, templateId, qtyParcels: n } })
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

    tenantId = (await prisma.tenant.create({ data: { name: `POS ${stamp}`, slug: `pos-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({
      data: { tenantId, wmsEnabled: true, reservationMode: 'PARCEL_ONLY', allowConfirmWithoutParcel: true },
    })
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(password, 4),
        status: UserStatus.ACTIVE,
        tenantId,
        fullName: 'POS Owner',
      },
    })
    ownerId = user.id
    await prisma.membership.create({ data: { userId: ownerId, tenantId, role: MembershipRole.OWNER } })
    warehouseId = (
      await prisma.warehouse.create({
        data: { tenantId, name: 'Entrepôt POS', code: `POS-${stamp}`, isDefault: true, address: '1 rue Entrepôt' },
      })
    ).id
    await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
    const locationId = await app.get(WmsLocationService).defaultLocationId(tenantId, warehouseId)
    const productId = (await prisma.product.create({ data: { tenantId, title: 'Gel' } })).id
    variantId = (
      await prisma.variant.create({
        data: { tenantId, productId, title: 'Default', sku: `GEL-${stamp}`, barcode: `GEL${stamp}` },
      })
    ).id
    await prisma.inventoryLevel.create({ data: { variantId, warehouseId, locationId, onHand: 40, reserved: 0 } })
    await prisma.stockLayer.create({
      data: {
        tenantId,
        variantId,
        warehouseId,
        locationId,
        receivedAt: new Date('2026-10-01T08:00:00Z'),
        sourceType: StockLayerSourceType.MIGRATION,
        qtyReceived: 40,
        qtyRemaining: 40,
      },
    })
    const prepack = app.get(WmsPrepackService)
    await prepack.syncFormats(tenantId, [variantId])
    const formats = (await prepack.packFormatsOf(tenantId, [variantId])).get(variantId) ?? []
    const unit = formats.find((f) => f.size === 1)
    expect(unit).toBeTruthy()
    templateId = unit!.templateId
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
    await prisma.tenantInventorySettings.deleteMany({ where: { tenantId: t } })
    await prisma.membership.deleteMany({ where: { tenantId: t } })
    await prisma.user.deleteMany({ where: { OR: [{ email }, { tenantId: t }] } })
    await prisma.tenant.deleteMany({ where: { id: t } })
    await app?.close()
    await prisma.$disconnect()
  })

  it('confirming a Gel order reserves 1 Gel bag, free −1, no shelf movement', async () => {
    await setFree(2)
    const beforeStock = await prisma.wmsPrepackStock.findFirstOrThrow({ where: { templateId, warehouseId } })
    const beforeLevel = await prisma.inventoryLevel.findFirstOrThrow({ where: { variantId, warehouseId } })
    const beforeMoves = await prisma.inventoryMovement.count({ where: { tenantId } })
    const order = await makeGelOrder()
    await confirm(order.id)
    const row = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(row.status).toBe(OrderStatus.CONFIRMED)
    expect(await prisma.wmsPrepackAllocation.count({ where: { orderId: order.id, status: 'RESERVED' } })).toBe(1)
    const afterStock = await prisma.wmsPrepackStock.findFirstOrThrow({ where: { templateId, warehouseId } })
    expect(afterStock.qtyReserved).toBe(beforeStock.qtyReserved + 1)
    expect(afterStock.qtyParcels - afterStock.qtyReserved).toBe(beforeStock.qtyParcels - beforeStock.qtyReserved - 1)
    const afterLevel = await prisma.inventoryLevel.findFirstOrThrow({ where: { variantId, warehouseId } })
    expect(afterLevel.reserved).toBe(beforeLevel.reserved)
    expect(afterLevel.onHand).toBe(beforeLevel.onHand)
    expect(await prisma.inventoryMovement.count({ where: { tenantId } })).toBe(beforeMoves)

    const station = await call('GET', `/inventory/wms/etiquetage/station?warehouseId=${warehouseId}`)
    expect(station.status).toBe(200)
    const items = station.body.items as Array<{ orderId: string; bags: Array<{ templateId: string }> }>
    expect(items.some((i) => i.orderId === order.id && i.bags.some((b) => b.templateId === templateId))).toBe(true)
    expect((station.body.counters as { toLabel: number }).toLabel).toBeGreaterThanOrEqual(1)
  })

  it('with no bag left the confirmed order lands in Manque de colis', async () => {
    await setFree(0)
    const order = await makeGelOrder()
    await confirm(order.id)
    const row = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(row.status).toBe(OrderStatus.AWAITING_PARCEL)
    expect(await prisma.wmsPrepackAllocation.count({ where: { orderId: order.id, status: 'RESERVED' } })).toBe(0)

    const station = await call('GET', `/inventory/wms/etiquetage/station?warehouseId=${warehouseId}`)
    expect(station.status).toBe(200)
    expect((station.body.counters as { shortageOrders: number }).shortageOrders).toBeGreaterThanOrEqual(1)
    const shortages = station.body.shortages as Array<{ templateId: string | null; bags: number }>
    expect(shortages.some((f) => f.templateId === templateId && f.bags >= 1)).toBe(true)

    const waiting = await call('GET', `/inventory/wms/handouts/prepack/waiting?warehouseId=${warehouseId}`)
    expect(waiting.status).toBe(200)
    const ids = (waiting.body.orders as Array<{ id: string }>).map((o) => o.id)
    expect(ids).toContain(order.id)
  })
})
