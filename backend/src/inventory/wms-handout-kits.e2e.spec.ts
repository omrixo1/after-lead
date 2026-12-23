process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, StockLayerSourceType, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { OrderTransitionService } from '../orders/order-transition.service'
import { InventoryConsistencyService } from './inventory-consistency.service'
import { WmsLocationService } from './wms-location.service'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'HandoutKit!2026Aa'

type Body = Record<string, unknown>

describe('Dotations — kits are assembled from components', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let warehouseId = ''
  let locationId = ''
  let ownerId = ''
  let workerId = ''
  let token = ''
  let gelulesId = ''
  let gelId = ''
  let pack2Id = ''
  let pack2Sku = ''
  let unconfiguredId = ''
  let seq = 0

  async function call(method: string, path: string, body?: unknown) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, body: (text ? JSON.parse(text) : {}) as Body }
  }

  async function stock(variantId: string, qty: number) {
    await prisma.inventoryLevel.create({
      data: { variantId, warehouseId, locationId, onHand: qty, reserved: 0 },
    })
    await prisma.stockLayer.create({
      data: {
        tenantId,
        variantId,
        warehouseId,
        locationId,
        receivedAt: new Date('2026-10-01T08:00:00Z'),
        sourceType: StockLayerSourceType.MIGRATION,
        qtyReceived: qty,
        qtyRemaining: qty,
      },
    })
  }

  async function makeOrder(variantId: string, quantity = 1) {
    seq += 1
    return prisma.order.create({
      data: {
        tenantId,
        warehouseId,
        source: 'manual',
        externalId: `hk-${seq}-${stamp}`,
        externalNumber: `#HK${seq}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 40,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client HK',
        customerPhone: '+21690111000',
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue HK',
        shippingGov: 'Tunis',
        lines: [{ variantId, quantity, unitPrice: 40, title: 'Pack 2' }],
      },
    })
  }

  const confirm = (orderId: string) =>
    app.get(OrderTransitionService).transition(orderId, OrderStatus.CONFIRMED, {
      tenantId,
      actorUserId: ownerId,
      source: 'system',
    })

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

    tenantId = (await prisma.tenant.create({ data: { name: `HK ${stamp}`, slug: `hk-${stamp}` } })).id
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
        tradeName: 'HK Test SARL',
        phone: '+21671123456',
        address: '1 rue Test',
        city: 'Tunis',
        governorate: 'Tunis',
        taxId: '1234567/A/M/000',
      },
    })
    await prisma.tenantShippingSettings.create({ data: { tenantId, defaultCarrierAccountId: null } })

    const hash = await bcrypt.hash(password, 4)
    const owner = await prisma.user.create({
      data: {
        email: `hk.owner.${stamp}@example.com`,
        passwordHash: hash,
        status: UserStatus.ACTIVE,
        tenantId,
        fullName: 'HK Owner',
      },
    })
    ownerId = owner.id
    const worker = await prisma.user.create({
      data: {
        email: `hk.worker.${stamp}@example.com`,
        passwordHash: hash,
        status: UserStatus.ACTIVE,
        tenantId,
        fullName: 'HK Packer',
      },
    })
    workerId = worker.id
    await prisma.membership.createMany({
      data: [
        { userId: ownerId, tenantId, role: MembershipRole.OWNER },
        { userId: workerId, tenantId, role: MembershipRole.PREPARATEUR },
      ],
    })

    warehouseId = (
      await prisma.warehouse.create({ data: { tenantId, name: 'Entrepôt HK', code: `HK-${stamp}`, isDefault: true } })
    ).id
    await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
    locationId = await app.get(WmsLocationService).defaultLocationId(tenantId, warehouseId)

    const gelules = await prisma.product.create({ data: { tenantId, title: 'Gélules' } })
    gelulesId = (
      await prisma.variant.create({
        data: { tenantId, productId: gelules.id, title: '', sku: `GELU-${stamp}`, barcode: `GELU${stamp}` },
      })
    ).id
    const gel = await prisma.product.create({ data: { tenantId, title: 'Gel' } })
    gelId = (
      await prisma.variant.create({
        data: { tenantId, productId: gel.id, title: '', sku: `GEL-${stamp}`, barcode: `GEL${stamp}` },
      })
    ).id
    pack2Sku = `PACK2-${stamp}`
    const pack = await prisma.product.create({ data: { tenantId, title: 'Pack 2' } })
    pack2Id = (
      await prisma.variant.create({
        data: { tenantId, productId: pack.id, title: '', sku: pack2Sku, barcode: `P2${stamp}` },
      })
    ).id
    const pending = await prisma.product.create({ data: { tenantId, title: 'Pack Shopify' } })
    unconfiguredId = (
      await prisma.variant.create({
        data: {
          tenantId,
          productId: pending.id,
          title: '',
          sku: `PACKX-${stamp}`,
          kitPendingShopify: true,
        },
      })
    ).id

    await stock(gelulesId, 40)
    await stock(gelId, 20)

    const login = await call('POST', '/auth/login', {
      email: `hk.owner.${stamp}@example.com`,
      password,
      cfTurnstileToken: 'test',
    })
    expect(login.status).toBeLessThan(400)
    token = String(login.body.access_token)

    const defined = await call('POST', '/inventory/packs/define', {
      variantId: pack2Id,
      components: [
        { componentVariantId: gelulesId, qty: 2 },
        { componentVariantId: gelId, qty: 1 },
      ],
    })
    expect(defined.status).toBeLessThan(400)
  })

  afterAll(async () => {
    await prisma.wmsPrepackAllocation.deleteMany({ where: { tenantId } })
    await prisma.wmsPrepackBatch.deleteMany({ where: { tenantId } })
    await prisma.wmsPrepackStock.deleteMany({ where: { tenantId } })
    await prisma.inventoryMovement.deleteMany({ where: { tenantId } })
    await prisma.wmsHandout.deleteMany({ where: { tenantId } })
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.bundleComponent.deleteMany({ where: { bundleVariant: { tenantId } } })
    await prisma.stockLayer.deleteMany({ where: { tenantId } })
    await prisma.inventoryLevel.deleteMany({ where: { warehouseId } })
    await prisma.warehouseLocation.deleteMany({ where: { tenantId } })
    await prisma.warehouseZone.deleteMany({ where: { tenantId } })
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.variant.deleteMany({ where: { tenantId } })
    await prisma.product.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { tenantId } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  it('the kit is not searchable in the handout picker; the API rejects a kit line', async () => {
    const kitSearch = await call(
      'GET',
      `/inventory/variants/search?q=${encodeURIComponent('Pack 2')}&warehouseId=${warehouseId}&stockable=1`,
    )
    expect(kitSearch.status).toBe(200)
    expect((kitSearch.body as unknown as Array<{ id: string }>).map((v) => v.id)).not.toContain(pack2Id)
    const gelSearch = await call(
      'GET',
      `/inventory/variants/search?q=${encodeURIComponent('Gélules')}&warehouseId=${warehouseId}&stockable=1`,
    )
    expect((gelSearch.body as unknown as Array<{ id: string }>).map((v) => v.id)).toContain(gelulesId)

    const scan = await call('GET', `/inventory/wms/resolve-barcode?q=${encodeURIComponent(pack2Sku)}&stockable=1`)
    expect(scan.status).toBe(200)
    expect(scan.body.variant).toBeNull()

    const rejected = await call('POST', '/inventory/wms/handouts', {
      warehouseId,
      workerUserId: workerId,
      lines: [{ variantId: pack2Id, qty: 1, fromLocationId: locationId }],
    })
    expect(rejected.status).toBe(400)
    expect(rejected.body.messageCode).toBe('handout.kitNotPhysical')
    expect(String(rejected.body.message)).toContain('pack')
    expect(await prisma.wmsHandoutLine.count({ where: { variantId: pack2Id } })).toBe(0)
    expect(await prisma.inventoryLevel.count({ where: { variantId: pack2Id } })).toBe(0)
  })

  it('3 orders of Pack 2 propose 6 Gélules + 3 Gel and 3 × Pack 2', async () => {
    for (let i = 0; i < 3; i++) {
      const o = await makeOrder(pack2Id)
      await confirm(o.id)
      expect((await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe(OrderStatus.AWAITING_PARCEL)
    }
    const waiting = await call('GET', `/inventory/wms/handouts/prepack/waiting?warehouseId=${warehouseId}`)
    expect(waiting.status).toBe(200)
    const suggestion = waiting.body.suggestion as { lines: Array<{ variantId: string; qty: number }>; packPlanMixed: Array<{ templateId: string; parcels: number }> }
    const qty = new Map(suggestion.lines.map((l) => [l.variantId, l.qty]))
    expect(qty.get(gelulesId)).toBe(6)
    expect(qty.get(gelId)).toBe(3)
    expect(suggestion.packPlanMixed).toEqual([expect.objectContaining({ parcels: 3 })])
    const kit = (waiting.body.formats as Body[]).find((f) => f.kind === 'kit')
    expect(kit).toMatchObject({ bags: 3, name: expect.stringMatching(/Pack 2/) })
  })

  it('declaring 3 Pack 2 parcels at Retour consumes exactly 6 Gélules + 3 Gel', async () => {
    const waiting = await call('GET', `/inventory/wms/handouts/prepack/waiting?warehouseId=${warehouseId}`)
    const mixed = (waiting.body.suggestion as { packPlanMixed: Array<{ templateId: string; parcels: number }> }).packPlanMixed
    const opened = await call('POST', '/inventory/wms/handouts', {
      warehouseId,
      workerUserId: workerId,
      lines: [
        { variantId: gelulesId, qty: 6, fromLocationId: locationId },
        { variantId: gelId, qty: 3, fromLocationId: locationId },
      ],
      packPlanMixed: mixed,
    })
    expect(opened.status).toBe(201)
    expect(opened.body.packPlanMixed).toEqual([
      expect.objectContaining({ parcels: 3, templateId: mixed[0]!.templateId }),
    ])

    const finish = await call('POST', `/inventory/wms/handouts/${opened.body.id}/finish`, {
      lines: [
        { variantId: gelulesId, bags: [], good: 0, damaged: 0 },
        { variantId: gelId, bags: [], good: 0, damaged: 0 },
      ],
      mixedBags: [{ templateId: mixed[0]!.templateId, parcels: 3 }],
      close: true,
    })
    expect(finish.status).toBe(201)
    const lines = finish.body.lines as Array<Body>
    const g = lines.find((l) => l.variantId === gelulesId)!
    const e = lines.find((l) => l.variantId === gelId)!
    expect(g).toMatchObject({ taken: 6, prepacked: 6, held: 0 })
    expect(e).toMatchObject({ taken: 3, prepacked: 3, held: 0 })
    expect(Number(g.taken)).toBe(Number(g.prepacked) + Number(g.returnedGood) + Number(g.returnedDamaged) + Number(g.lost) + Number(g.held))
    expect(Number(e.taken)).toBe(Number(e.prepacked) + Number(e.returnedGood) + Number(e.returnedDamaged) + Number(e.lost) + Number(e.held))
  })

  it('an unconfigured pack order shows Pack non configuré', async () => {
    const o = await makeOrder(unconfiguredId)
    await prisma.order.update({
      where: { id: o.id },
      data: {
        status: OrderStatus.AWAITING_PARCEL,
        confirmedAt: new Date(),
        parcelWaitJson: [{ templateId: null, name: 'Pack Shopify', qty: 1, reason: 'NO_TEMPLATE', variantId: unconfiguredId }],
      },
    })
    const waiting = await call('GET', `/inventory/wms/handouts/prepack/waiting?warehouseId=${warehouseId}`)
    const row = (waiting.body.formats as Body[]).find((f) => f.kind === 'unconfigured' && f.kitVariantId === unconfiguredId)
    expect(row).toMatchObject({ kind: 'unconfigured', packable: 0 })
    const rejected = await call('POST', '/inventory/wms/handouts', {
      warehouseId,
      workerUserId: workerId,
      lines: [{ variantId: unconfiguredId, qty: 1, fromLocationId: locationId }],
    })
    expect(rejected.status).toBe(400)
    expect(rejected.body.messageCode).toBe('handout.kitUnconfigured')
  })

  it('handed-out components must cover planned packs', async () => {
    const kit = await prisma.variant.findUniqueOrThrow({ where: { id: pack2Id }, select: { packTemplateId: true } })
    const short = await call('POST', '/inventory/wms/handouts', {
      warehouseId,
      workerUserId: workerId,
      lines: [
        { variantId: gelulesId, qty: 5, fromLocationId: locationId },
        { variantId: gelId, qty: 3, fromLocationId: locationId },
      ],
      packPlanMixed: [{ templateId: kit.packTemplateId, parcels: 3 }],
    })
    expect(short.status).toBe(400)
    expect(short.body.messageCode).toBe('handout.packPlanShort')
  })

  it('a composition change keeps old parcels valid', async () => {
    const kit = await prisma.variant.findUniqueOrThrow({ where: { id: pack2Id }, select: { packTemplateId: true } })
    const oldTpl = kit.packTemplateId!
    const packed = await call('POST', '/inventory/wms/handouts', {
      warehouseId,
      workerUserId: workerId,
      lines: [
        { variantId: gelulesId, qty: 4, fromLocationId: locationId },
        { variantId: gelId, qty: 2, fromLocationId: locationId },
      ],
    })
    expect(packed.status).toBe(201)
    const made = await call('POST', `/inventory/wms/handouts/${packed.body.id}/finish`, {
      lines: [
        { variantId: gelulesId, bags: [], good: 0, damaged: 0 },
        { variantId: gelId, bags: [], good: 0, damaged: 0 },
      ],
      mixedBags: [{ templateId: oldTpl, parcels: 2 }],
      close: true,
    })
    expect(made.status).toBe(201)
    const before = await prisma.wmsPrepackStock.findUnique({
      where: { warehouseId_templateId: { warehouseId, templateId: oldTpl } },
    })
    expect(before?.qtyParcels).toBeGreaterThanOrEqual(2)

    const heldOrder = await makeOrder(pack2Id)
    await confirm(heldOrder.id)
    const reserved = await prisma.wmsPrepackAllocation.findMany({
      where: { orderId: heldOrder.id, status: 'RESERVED' },
    })
    expect(reserved).toEqual([expect.objectContaining({ templateId: oldTpl })])

    const updated = await call('PATCH', `/inventory/packs/${pack2Id}`, {
      applyToOpenOrders: false,
      components: [
        { componentVariantId: gelulesId, qty: 3 },
        { componentVariantId: gelId, qty: 1 },
      ],
    })
    expect(updated.status).toBeLessThan(400)
    const after = await prisma.variant.findUniqueOrThrow({ where: { id: pack2Id }, select: { packTemplateId: true } })
    expect(after.packTemplateId).not.toBe(oldTpl)
    const oldStock = await prisma.wmsPrepackStock.findUnique({
      where: { warehouseId_templateId: { warehouseId, templateId: oldTpl } },
    })
    expect(oldStock?.qtyParcels).toBe(before?.qtyParcels)
    expect(oldStock?.qtyReserved).toBeGreaterThanOrEqual(1)
    const still = await prisma.wmsPrepackAllocation.findMany({
      where: { orderId: heldOrder.id, status: 'RESERVED' },
    })
    expect(still).toEqual([expect.objectContaining({ templateId: oldTpl })])

    const fresh = await makeOrder(pack2Id)
    await confirm(fresh.id)
    const freshRow = await prisma.order.findUniqueOrThrow({ where: { id: fresh.id } })
    expect(freshRow.status).toBe(OrderStatus.AWAITING_PARCEL)
    expect(freshRow.parcelWaitJson).toEqual([expect.objectContaining({ templateId: after.packTemplateId })])

    const pack = await call('GET', `/inventory/packs/${pack2Id}?warehouseId=${warehouseId}`)
    expect(Number(pack.body.oldCompositionParcels)).toBeGreaterThan(0)
  })

  it('inventory-consistency flags a level row on a kit variant', async () => {
    await prisma.inventoryLevel.create({
      data: { variantId: pack2Id, warehouseId, locationId, onHand: 2, reserved: 0 },
    })
    const report = await app.get(InventoryConsistencyService).checkTenant(tenantId)
    expect(report.byKind.kitLevel).toBeGreaterThanOrEqual(1)
    await prisma.inventoryLevel.deleteMany({ where: { variantId: pack2Id } })
  })
})
