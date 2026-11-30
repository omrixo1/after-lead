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
const password = 'MultiLoc!2026Aa'
const ownerEmail = `ml.owner.${stamp}@example.com`

type Body = Record<string, unknown>

/**
 * WMS ON, stock put away in bins, STOCK-GENERAL empty.
 * Reserve / count / ship / transfer must work across ALL locations of the warehouse
 * (FIFO by layer age), not only on the default location STOCK-GENERAL.
 */
describe('Stock across all locations of a warehouse (WMS ON, stock in bins)', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let ownerId = ''
  let ownerToken = ''
  let warehouseId = ''
  let otherWarehouseId = ''
  let defaultLocId = ''
  let binA = ''
  let binB = ''
  let seq = 0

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
    return { status: response.status, body: parsed }
  }
  const owner = (method: string, path: string, body?: unknown) => call(ownerToken, method, path, body)

  /** New variant with 12 units in bin A-01 (older) and 8 in B-02 (newer); nothing in STOCK-GENERAL. */
  async function variantInBins(): Promise<string> {
    seq += 1
    const product = await prisma.product.create({ data: { tenantId, title: `Article ${seq}` } })
    const variant = await prisma.variant.create({
      data: {
        tenantId,
        productId: product.id,
        title: 'Default',
        sku: `ML-${seq}-${stamp}`,
        barcode: `ML${seq}${stamp}`,
      },
    })
    for (const [locationId, qty, receivedAt] of [
      [binA, 12, new Date('2026-10-01T08:00:00Z')],
      [binB, 8, new Date('2026-10-05T08:00:00Z')],
    ] as const) {
      await prisma.inventoryLevel.create({
        data: { variantId: variant.id, warehouseId, locationId, onHand: qty, reserved: 0 },
      })
      await prisma.stockLayer.create({
        data: {
          tenantId,
          variantId: variant.id,
          warehouseId,
          locationId,
          receivedAt,
          sourceType: StockLayerSourceType.MIGRATION,
          qtyReceived: qty,
          qtyRemaining: qty,
        },
      })
    }
    return variant.id
  }

  async function at(variantId: string, locationId: string) {
    const lvl = await prisma.inventoryLevel.findFirst({
      where: { variantId, locationId },
      select: { onHand: true, reserved: true },
    })
    return lvl ?? { onHand: 0, reserved: 0 }
  }

  async function totals(variantId: string, wh = warehouseId) {
    const rows = await prisma.inventoryLevel.findMany({ where: { variantId, warehouseId: wh } })
    return {
      onHand: rows.reduce((n, r) => n + r.onHand, 0),
      reserved: rows.reduce((n, r) => n + r.reserved, 0),
    }
  }

  async function layers(variantId: string, locationId: string) {
    const rows = await prisma.stockLayer.findMany({ where: { variantId, locationId } })
    return rows.reduce((n, r) => n + r.qtyRemaining, 0)
  }

  async function order(lines: Array<[string, number]>) {
    seq += 1
    return prisma.order.create({
      data: {
        tenantId,
        warehouseId,
        source: 'manual',
        externalId: `ml-${seq}-${stamp}`,
        externalNumber: `#ML${seq}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 27,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client ML',
        customerPhone: '+21690111222',
        shippingCity: 'La Marsa',
        shippingAddress: '10 rue ML',
        shippingGov: 'Tunis',
        lines: lines.map(([variantId, quantity]) => ({ title: 'Article', quantity, unitPrice: 10, variantId })),
      },
    })
  }

  const confirm = (orderId: string) =>
    app.get(OrderTransitionService).transition(orderId, OrderStatus.CONFIRMED, {
      tenantId,
      actorUserId: ownerId,
      source: 'system',
    })

  const status = async (orderId: string) =>
    (await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status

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

    tenantId = (await prisma.tenant.create({ data: { name: `ML ${stamp}`, slug: `ml-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({
      data: { tenantId, wmsEnabled: true, wmsPackVerify: false, reservationMode: 'SHELF' },
    })
    const user = await prisma.user.create({
      data: {
        email: ownerEmail,
        passwordHash: await bcrypt.hash(password, 4),
        status: UserStatus.ACTIVE,
        tenantId,
        fullName: 'ML Owner',
      },
    })
    ownerId = user.id
    await prisma.membership.create({ data: { userId: ownerId, tenantId, role: MembershipRole.OWNER } })

    warehouseId = (
      await prisma.warehouse.create({ data: { tenantId, name: 'Entrepôt ML', code: `ML-${stamp}`, isDefault: true } })
    ).id
    otherWarehouseId = (
      await prisma.warehouse.create({ data: { tenantId, name: 'Entrepôt ML 2', code: `ML2-${stamp}` } })
    ).id
    const locations = app.get(WmsLocationService)
    await locations.seedWarehouse(tenantId, warehouseId)
    await locations.seedWarehouse(tenantId, otherWarehouseId)
    defaultLocId = await locations.defaultLocationId(tenantId, warehouseId)
    const storage = await prisma.warehouseZone.findFirstOrThrow({ where: { warehouseId, type: 'STORAGE' } })
    const mkBin = (code: string, sortOrder: number) =>
      prisma.warehouseLocation.create({
        data: {
          tenantId,
          warehouseId,
          zoneId: storage.id,
          code,
          barcode: `${code}-${stamp}`,
          pickable: true,
          active: true,
          sortOrder,
        },
      })
    binA = (await mkBin('A-01', 10)).id
    binB = (await mkBin('B-02', 20)).id

    const login = await call('', 'POST', '/auth/login', { email: ownerEmail, password, cfTurnstileToken: 'test' })
    expect(login.status).toBeLessThan(400)
    ownerToken = String(login.body.access_token)
  })

  afterAll(async () => {
    await prisma.inventoryMovement.deleteMany({ where: { tenantId } })
    await prisma.pickTask.deleteMany({ where: { tenantId } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.stockLayer.deleteMany({ where: { tenantId } })
    await prisma.inventoryLevel.deleteMany({ where: { warehouse: { tenantId } } })
    await prisma.warehouseLocation.deleteMany({ where: { tenantId } })
    await prisma.warehouseZone.deleteMany({ where: { tenantId } })
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.variant.deleteMany({ where: { tenantId } })
    await prisma.product.deleteMany({ where: { tenantId } })
    await prisma.tenantInventorySettings.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { tenantId } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  it('RESERVE: an order for stock that sits in bins is confirmed (not « Attente stock »)', async () => {
    const v = await variantInBins()
    const o = await order([[v, 5]])
    await confirm(o.id)
    expect(await status(o.id)).toBe(OrderStatus.CONFIRMED)
    expect(await totals(v)).toEqual({ onHand: 20, reserved: 5 })
  })

  it('RESERVE: more than the warehouse holds (all bins together) still goes to « Attente stock »', async () => {
    const v = await variantInBins()
    const o = await order([[v, 21]])
    await confirm(o.id)
    expect(await status(o.id)).toBe(OrderStatus.AWAITING_STOCK)
    expect(await totals(v)).toEqual({ onHand: 20, reserved: 0 })
  })

  it('RESERVE counts the whole warehouse: 12 + 8 reservable across two bins (20 in one order)', async () => {
    const v = await variantInBins()
    const o = await order([[v, 20]])
    await confirm(o.id)
    expect(await status(o.id)).toBe(OrderStatus.CONFIRMED)
  })

  it('COUNT (−): a count that removes units takes them FIFO from the bins, never below zero at STOCK-GENERAL', async () => {
    const v = await variantInBins()
    const res = await owner('POST', '/inventory/adjust', {
      lines: [{ variantId: v, qty: -14 }],
      reason: 'Comptage',
      warehouseId,
    })
    expect(res.status).toBe(201)
    // Oldest layer first: A-01 (12) emptied, then 2 from B-02.
    expect(await at(v, binA)).toMatchObject({ onHand: 0 })
    expect(await at(v, binB)).toMatchObject({ onHand: 6 })
    expect(await at(v, defaultLocId)).toMatchObject({ onHand: 0 })
    expect(await layers(v, binA)).toBe(0)
    expect(await layers(v, binB)).toBe(6)
    expect((await totals(v)).onHand).toBe(6)
  })

  it('COUNT (−) beyond what the warehouse physically holds is refused and nothing moves', async () => {
    const v = await variantInBins()
    const res = await owner('POST', '/inventory/adjust', {
      lines: [{ variantId: v, qty: -25 }],
      reason: 'Erreur',
      warehouseId,
    })
    expect(res.status).toBe(400)
    expect(await totals(v)).toEqual({ onHand: 20, reserved: 0 })
    expect(await at(v, defaultLocId)).toMatchObject({ onHand: 0 })
  })

  it('COUNT (+) still lands on STOCK-GENERAL (location unknown) and totals add up', async () => {
    const v = await variantInBins()
    const res = await owner('POST', '/inventory/adjust', {
      lines: [{ variantId: v, qty: 3 }],
      reason: 'Trouvé',
      warehouseId,
    })
    expect(res.status).toBe(201)
    expect(await at(v, defaultLocId)).toMatchObject({ onHand: 3 })
    expect((await totals(v)).onHand).toBe(23)
  })

  it('SHIP (no pick task): debits the bins FIFO and releases the reservation; STOCK-GENERAL stays at 0', async () => {
    const v = await variantInBins()
    const o = await order([[v, 14]])
    await confirm(o.id)
    expect(await status(o.id)).toBe(OrderStatus.CONFIRMED)
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: o.id } })
    await app.get(StockService).shipOrder({ tenantId, orderId: o.id, lines: stored.lines as never })
    expect(await at(v, binA)).toMatchObject({ onHand: 0 })
    expect(await at(v, binB)).toMatchObject({ onHand: 6 })
    expect(await at(v, defaultLocId)).toMatchObject({ onHand: 0, reserved: 0 })
    expect(await totals(v)).toEqual({ onHand: 6, reserved: 0 })
    expect(await layers(v, binA)).toBe(0)
    expect(await layers(v, binB)).toBe(6)
  })

  it('RELEASE: cancelling a reserved order gives the units back (nothing physical changes)', async () => {
    const v = await variantInBins()
    const o = await order([[v, 7]])
    await confirm(o.id)
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: o.id } })
    await app.get(StockService).releaseOrder({ tenantId, orderId: o.id, lines: stored.lines as never })
    expect(await totals(v)).toEqual({ onHand: 20, reserved: 0 })
  })

  it('TRANSFER: moves units out of the bins (FIFO) into the other warehouse', async () => {
    const v = await variantInBins()
    const res = await owner('POST', '/inventory/transfer', {
      fromWarehouseId: warehouseId,
      toWarehouseId: otherWarehouseId,
      lines: [{ variantId: v, qty: 15 }],
    })
    expect(res.status).toBe(201)
    expect(await at(v, binA)).toMatchObject({ onHand: 0 })
    expect(await at(v, binB)).toMatchObject({ onHand: 5 })
    expect(await at(v, defaultLocId)).toMatchObject({ onHand: 0 })
    expect((await totals(v)).onHand).toBe(5)
    expect((await totals(v, otherWarehouseId)).onHand).toBe(15)
  })

  it('TRANSFER cannot take reserved units even if they sit in bins', async () => {
    const v = await variantInBins()
    const o = await order([[v, 10]])
    await confirm(o.id)
    const res = await owner('POST', '/inventory/transfer', {
      fromWarehouseId: warehouseId,
      toWarehouseId: otherWarehouseId,
      lines: [{ variantId: v, qty: 15 }],
    })
    expect(res.status).toBe(400)
    expect((await totals(v)).onHand).toBe(20)
  })
})
