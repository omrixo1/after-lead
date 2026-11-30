// Manual manifest creation is kept behind FEATURE_LEGACY_MANIFESTS (off in prod): these specs cover its stock/permission rules.
process.env.FEATURE_LEGACY_MANIFESTS = 'true'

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
import { WmsLocationService } from './wms-location.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'ParcelEtq!2026Aa'
const ownerEmail = `pe.owner.${stamp}@example.com`

type Body = Record<string, unknown>

/**
 * PARCEL_ONLY E2E: dotation → declare → confirm → Étiquetage print → scan → handover.
 */
describe('PARCEL_ONLY Étiquetage → handover', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let warehouseId = ''
  let defaultLocId = ''
  let ownerToken = ''
  let ownerId = ''
  let workerId = ''
  let variantId = ''
  let templateId = ''
  let handoutId = ''
  let orderId = ''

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

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    )
    await app.init()
    await app.listen(0)
    const address = app.getHttpServer().address()
    if (!address || typeof address === 'string') throw new Error('Port de test introuvable')
    base = `http://127.0.0.1:${address.port}`

    tenantId = (await prisma.tenant.create({ data: { name: `PE ${stamp}`, slug: `pe-${stamp}` } })).id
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
        tradeName: 'PE Test SARL',
        phone: '+21671123456',
        address: '1 rue Test',
        city: 'Tunis',
        governorate: 'Tunis',
        taxId: '1234567/A/M/000',
      },
    })
    // The label shows the carrier: every confirmed order needs one before it can be printed.
    const testCarrier = await prisma.carrierAccount.create({
      data: { tenantId, carrierKey: 'test', name: 'Transporteur test', credentialsEnc: '', active: true },
    })
    await prisma.tenantShippingSettings.create({
      data: { tenantId, defaultCarrierAccountId: testCarrier.id },
    })

    const hash = await bcrypt.hash(password, 4)
    const ownerUser = await prisma.user.create({
      data: {
        email: ownerEmail,
        passwordHash: hash,
        status: UserStatus.ACTIVE,
        tenantId,
        fullName: 'PE Owner',
      },
    })
    ownerId = ownerUser.id
    await prisma.membership.create({
      data: { userId: ownerId, tenantId, role: MembershipRole.OWNER },
    })

    warehouseId = (
      await prisma.warehouse.create({
        data: { tenantId, name: 'Entrepôt PE', code: `PE-${stamp}`, isDefault: true },
      })
    ).id
    await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
    defaultLocId = await app.get(WmsLocationService).defaultLocationId(tenantId, warehouseId)

    const product = await prisma.product.create({ data: { tenantId, title: 'Sac PE' } })
    variantId = (
      await prisma.variant.create({
        data: {
          tenantId,
          productId: product.id,
          title: 'Default',
          sku: `PE-${stamp}`,
          barcode: `PE${stamp}`,
        },
      })
    ).id
    await prisma.inventoryLevel.create({
      data: {
        variantId,
        warehouseId,
        locationId: defaultLocId,
        onHand: 50,
        reserved: 0,
      },
    })
    await prisma.stockLayer.create({
      data: {
        tenantId,
        variantId,
        warehouseId,
        locationId: defaultLocId,
        receivedAt: new Date('2026-10-01T08:00:00Z'),
        sourceType: StockLayerSourceType.MIGRATION,
        qtyReceived: 50,
        qtyRemaining: 50,
      },
    })

    const login = await call('', 'POST', '/auth/login', {
      email: ownerEmail,
      password,
      cfTurnstileToken: 'test',
    })
    expect(login.status).toBeLessThan(400)
    ownerToken = String(login.body.access_token)
  })

  afterAll(async () => {
    await prisma.shippingManifestItem.deleteMany({ where: { manifest: { tenantId } } })
    await prisma.shippingManifest.deleteMany({ where: { tenantId } })
    await prisma.wmsPrepackAllocation.deleteMany({ where: { tenantId } })
    await prisma.wmsPrepackBatch.deleteMany({ where: { tenantId } })
    await prisma.wmsPrepackStock.deleteMany({ where: { tenantId } })
    await prisma.inventoryMovement.deleteMany({ where: { tenantId } })
    await prisma.wmsHandout.deleteMany({ where: { tenantId } })
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
    await prisma.orderScanToken.deleteMany({ where: { tenantId } }).catch(() => undefined)
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.stockLayer.deleteMany({ where: { tenantId } })
    await prisma.inventoryLevel.deleteMany({ where: { warehouseId } })
    await prisma.warehouseLocation.deleteMany({ where: { tenantId } })
    await prisma.warehouseZone.deleteMany({ where: { tenantId } })
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.variant.deleteMany({ where: { tenantId } })
    await prisma.product.deleteMany({ where: { tenantId } })
    await prisma.tenantShippingSettings.deleteMany({ where: { tenantId } })
    await prisma.carrierAccount.deleteMany({ where: { tenantId } })
    await prisma.tenantCompany.deleteMany({ where: { tenantId } })
    await prisma.tenantInventorySettings.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({
      where: {
        OR: [
          { email: ownerEmail },
          { tenantId },
          { email: { endsWith: '@packer.staff.afterlead.local' } },
        ],
      },
    })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  it('dotation → declare → confirm → print → scan → remise', async () => {
    const packer = await owner('POST', '/team/employees', {
      fullName: 'Prep PE',
      phone: '+21620001111',
    })
    expect(packer.status).toBe(201)
    workerId = String(packer.body.userId)

    const opened = await owner('POST', '/inventory/wms/handouts', {
      warehouseId,
      workerUserId: workerId,
      lines: [{ variantId, qty: 10, fromLocationId: defaultLocId }],
    })
    expect(opened.status).toBe(201)
    handoutId = String(opened.body.id)

    // Handout auto-creates 1× variant model in PARCEL_ONLY.
    const stockTpl = await prisma.wmsPackTemplate.findFirst({
      where: { tenantId, signature: `${variantId}:1` },
    })
    expect(stockTpl).toBeTruthy()
    templateId = stockTpl!.id

    const declared = await owner('POST', `/inventory/wms/handouts/${handoutId}/prepack`, {
      templateId,
      parcels: 5,
    })
    expect(declared.status).toBe(201)
    expect(await prisma.wmsPrepackStock.findUnique({
      where: { warehouseId_templateId: { warehouseId, templateId } },
    })).toMatchObject({ qtyParcels: 5, qtyReserved: 0 })

    const order = await prisma.order.create({
      data: {
        tenantId,
        warehouseId,
        source: 'manual',
        externalId: `pe-${stamp}`,
        externalNumber: `#MPE1`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 27,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client PE',
        customerPhone: '+21690111222',
        shippingCity: 'La Marsa',
        shippingAddress: '10 rue PE',
        shippingGov: 'Tunis',
        lines: [{ title: 'Sac PE', quantity: 1, unitPrice: 20, variantId }],
      },
    })
    orderId = order.id

    await app.get(OrderTransitionService).transition(orderId, OrderStatus.CONFIRMED, {
      tenantId,
      actorUserId: ownerId,
      source: 'system',
    })

    const alloc = await prisma.wmsPrepackAllocation.findFirst({
      where: { orderId, status: 'RESERVED' },
    })
    expect(alloc).toBeTruthy()

    const queue = await owner('GET', `/inventory/wms/etiquetage/queue?warehouseId=${warehouseId}`)
    expect(queue.status).toBe(200)
    expect(((queue.body.items as Body[]) ?? []).some((i) => i.orderId === orderId)).toBe(true)

    const batch = await owner('POST', '/inventory/wms/etiquetage/batch-print', {
      orderIds: [orderId],
    })
    expect(batch.status).toBeLessThan(300)

    const print = await owner('POST', '/shipping/print-jobs/labels', { orderIds: [orderId] })
    expect(print.status).toBeLessThan(300)
    expect(print.body.kind).toBe('labels')
    expect(Number(print.body.count)).toBeGreaterThanOrEqual(1)

    const synced = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    expect(synced.shipmentSyncedAt).toBeTruthy()
    expect(synced.trackingNumber).toBeTruthy()

    const scan = await owner('POST', '/inventory/wms/etiquetage/scan', {
      labelBarcode: synced.trackingNumber,
      warehouseId,
    })
    expect(scan.status).toBeLessThan(300)
    expect(scan.body).toMatchObject({ ok: true, orderId })
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe(
      OrderStatus.READY_TO_SHIP,
    )

    const manifest = await owner('POST', '/shipping/manifests', {
      orderIds: [orderId],
    })
    expect(manifest.status).toBeLessThan(300)
    expect(manifest.body.id).toBeTruthy()
    const validate = await owner('POST', `/shipping/manifests/${String(manifest.body.id)}/validate`, {})
    expect(validate.status).toBeLessThan(300)
  })
})
