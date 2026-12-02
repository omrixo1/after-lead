import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, StockLayerSourceType, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { TenantMetaCacheService } from '../common/tenant/tenant-meta-cache.service'
import { WmsLocationService } from './wms-location.service'
import { WmsPickService } from './wms-pick.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'StockPos!2026Aa'
const ownerEmail = `sp.owner.${stamp}@example.com`

type Body = Record<string, unknown>

describe('Stock position after closing a packer dotation', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let warehouseId = ''
  let ownerToken = ''
  let variantId = ''

  async function owner(method: string, path: string, body?: unknown) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${ownerToken}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, body: (text ? JSON.parse(text) : {}) as Body }
  }

  async function row() {
    const r = await owner('GET', `/inventory/stock/variants?warehouseId=${warehouseId}&pageSize=50`)
    expect(r.status).toBe(200)
    const found = (r.body.items as Body[]).find((i) => i.variantId === variantId)
    expect(found).toBeDefined()
    return found as Body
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

    tenantId = (await prisma.tenant.create({ data: { name: `SP ${stamp}`, slug: `sp-${stamp}` } })).id
    // Offers exist only where configured: these suites exercise ×2 / ×3 offers, so the workspace sets them explicitly.
    await prisma.tenantOfferDefault.createMany({
      data: [
        { tenantId, units: 2, discountPct: 20 },
        { tenantId, units: 3, discountPct: 30 },
      ],
    })
    await prisma.tenantInventorySettings.create({
      data: { tenantId, wmsEnabled: true, wmsPackVerify: true, reservationMode: 'PARCEL_ONLY' },
    })
    app.get(TenantMetaCacheService).invalidatePrefix(TenantMetaCacheService.settingsKey(tenantId))
    const user = await prisma.user.create({
      data: {
        email: ownerEmail,
        passwordHash: await bcrypt.hash(password, 4),
        status: UserStatus.ACTIVE,
        tenantId,
        fullName: 'Owner',
      },
    })
    await prisma.membership.create({ data: { userId: user.id, tenantId, role: MembershipRole.OWNER } })
    warehouseId = (
      await prisma.warehouse.create({ data: { tenantId, name: 'Entrepôt SP', code: `SP-${stamp}`, isDefault: true } })
    ).id
    await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
    const locationId = await app.get(WmsLocationService).defaultLocationId(tenantId, warehouseId)
    const product = await prisma.product.create({ data: { tenantId, title: 'Special SP' } })
    variantId = (
      await prisma.variant.create({
        data: { tenantId, productId: product.id, title: 'Default', sku: `SP-${stamp}`, barcode: `SP${stamp}` },
      })
    ).id
    await prisma.inventoryLevel.create({ data: { variantId, warehouseId, locationId, onHand: 10, reserved: 0 } })
    await prisma.stockLayer.create({
      data: {
        tenantId,
        variantId,
        warehouseId,
        locationId,
        receivedAt: new Date('2026-10-01T08:00:00Z'),
        sourceType: StockLayerSourceType.MIGRATION,
        qtyReceived: 10,
        qtyRemaining: 10,
      },
    })
    const login = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: ownerEmail, password, cfTurnstileToken: 'test' }),
    })
    ownerToken = String(((await login.json()) as Body).access_token)
  })

  afterAll(async () => {
    await prisma.wmsPrepackAllocation.deleteMany({ where: { tenantId } })
    await prisma.wmsPrepackBatch.deleteMany({ where: { tenantId } })
    await prisma.wmsPrepackStock.deleteMany({ where: { tenantId } })
    await prisma.wmsDamageReport.deleteMany({ where: { tenantId } })
    await prisma.inventoryMovement.deleteMany({ where: { tenantId } })
    await prisma.wmsHandout.deleteMany({ where: { tenantId } })
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId } })
    await prisma.pickTask.deleteMany({ where: { tenantId } })
    await prisma.pickWave.deleteMany({ where: { tenantId } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.stockLayer.deleteMany({ where: { tenantId } })
    await prisma.inventoryLevel.deleteMany({ where: { warehouseId } })
    await prisma.warehouseLocation.deleteMany({ where: { tenantId } })
    await prisma.warehouseZone.deleteMany({ where: { tenantId } })
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.variant.deleteMany({ where: { tenantId } })
    await prisma.product.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({
      where: { OR: [{ tenantId }, { email: { endsWith: '@packer.staff.afterlead.local' } }] },
    })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  it('open 10 → close with 7 packed / 3 returned / 0 damaged → En main 10, Disponible 10; a reserved ×2 bag engages 2', async () => {
    const packer = await owner('POST', '/team/employees', { fullName: 'Ahmed SP', phone: '+21629000111' })
    expect(packer.status).toBe(201)
    const opened = await owner('POST', '/inventory/wms/handouts', {
      warehouseId,
      workerUserId: String(packer.body.userId),
      lines: [{ variantId, qty: 10 }],
    })
    expect(opened.status).toBe(201)

    // While the dotation is open the 10 units are with the packer: shown apart, not En main, not disponible.
    expect(await row()).toMatchObject({ onHand: 0, withPacker: 10, available: 0, reserved: 0 })

    const closed = await owner('POST', `/inventory/wms/handouts/${String(opened.body.id)}/finish`, {
      lines: [
        {
          variantId,
          bags: [
            { size: 2, count: 2 },
            { size: 3, count: 1 },
          ],
          good: 3,
          damaged: 0,
        },
      ],
    })
    expect({ status: closed.status, body: closed.body.status }).toEqual({ status: 201, body: 'CLOSED' })

    // The detail sheet shows what was declared at closure (not the morning plan).
    const detail = await owner('GET', `/inventory/wms/handouts/${String(opened.body.id)}`)
    expect(((detail.body.lines as Body[])[0] as Body).declared).toEqual([
      { size: 2, bags: 2 },
      { size: 3, bags: 1 },
    ])

    // 10 / 0 / 10: loose (3) + units in bags (7), nothing engaged, nothing with the packer.
    expect(await row()).toMatchObject({ onHand: 10, inBags: 7, withPacker: 0, reserved: 0, available: 10 })

    // An order for 2 units reserves one ×2 bag (« Colis prêts uniquement »): Engagé 2, Disponible 8.
    const order = await prisma.order.create({
      data: {
        tenantId,
        warehouseId,
        source: 'manual',
        externalId: `sp-${stamp}`,
        externalNumber: '#SP1',
        status: OrderStatus.PACKING,
        currency: 'TND',
        total: 20,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client SP',
        customerPhone: '+21690000003',
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue test',
        shippingGov: 'Tunis',
        lines: [{ title: 'Article', quantity: 2, unitPrice: 10, variantId }],
      },
    })
    await app.get(WmsPickService).createPickTasksForOrders(tenantId, [order.id])
    expect(await prisma.wmsPrepackAllocation.findFirst({ where: { orderId: order.id } })).toMatchObject({
      status: 'RESERVED',
    })
    expect(await row()).toMatchObject({ onHand: 10, reserved: 2, reservedBags: 2, available: 8 })
  })
})
