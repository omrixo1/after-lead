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
import { ShipmentService } from '../shipping/shipment.service'
import { StockService } from './stock.service'
import { WmsLocationService } from './wms-location.service'
import { WmsPickService } from './wms-pick.service'

/** Phones are unique login identifiers: one fresh number per packer and per run. */
const uniquePhone = (n: number) => `+2162${String((Date.now() % 1_000_000) * 10 + n).padStart(7, '0').slice(-7)}`

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'WmsOff!2026Aa'

type Body = Record<string, unknown>

/**
 * Workspace with « Emplacements (zones & casiers) » OFF (wmsEnabled=false): stock lives in one place
 * per warehouse (STOCK-GENERAL) and EVERYTHING else keeps working, in both reservation modes:
 *  - Préparation: pick + pack (SHELF), Dotations → Colis prêts → Étiquetage → scan (PARCEL_ONLY)
 *  - Réception (no put-away), Inventaire / comptage per product, reservations
 * Two tenants share one app: SHELF (classic) and PARCEL_ONLY.
 */
describe('WMS OFF — simple stock keeps working', () => {
  let app: INestApplication
  let base = ''

  type Ws = {
    tenantId: string
    ownerId: string
    ownerToken: string
    ownerEmail: string
    warehouseId: string
    locId: string
    variantA: string
    variantB: string
  }
  let shelf: Ws
  let parcel: Ws
  let orderSeq = 0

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

  async function makeWorkspace(
    key: string,
    settings: { reservationMode: 'SHELF' | 'PARCEL_ONLY' },
  ): Promise<Ws> {
    const tenantId = (
      await prisma.tenant.create({ data: { name: `WO ${key} ${stamp}`, slug: `wo-${key}-${stamp}` } })
    ).id
    await prisma.tenantInventorySettings.create({
      data: {
        tenantId,
        wmsEnabled: false,
        wmsPackVerify: false,
        reservationMode: settings.reservationMode,
        warehouseReleaseMode: 'AUTO_ON_CONFIRM',
      },
    })
    await prisma.tenantCompany.create({
      data: {
        tenantId,
        tradeName: `WO ${key} SARL`,
        phone: '+21671123456',
        address: '1 rue Test',
        city: 'Tunis',
        governorate: 'Tunis',
        taxId: '1234567/A/M/000',
      },
    })
    await prisma.tenantShippingSettings.create({ data: { tenantId, defaultCarrierAccountId: null } })

    const ownerEmail = `wo.${key}.${stamp}@example.com`
    const owner = await prisma.user.create({
      data: {
        email: ownerEmail,
        passwordHash: await bcrypt.hash(password, 4),
        status: UserStatus.ACTIVE,
        tenantId,
        fullName: `Owner ${key}`,
      },
    })
    await prisma.membership.create({ data: { userId: owner.id, tenantId, role: MembershipRole.OWNER } })

    const warehouseId = (
      await prisma.warehouse.create({
        data: { tenantId, name: `Entrepôt ${key}`, code: `WO${key}-${stamp}`, isDefault: true },
      })
    ).id
    await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
    const locId = await app.get(WmsLocationService).defaultLocationId(tenantId, warehouseId)

    const product = await prisma.product.create({ data: { tenantId, title: `Article ${key}` } })
    const variants: string[] = []
    for (const t of ['A', 'B']) {
      const v = await prisma.variant.create({
        data: {
          tenantId,
          productId: product.id,
          title: t,
          sku: `WO-${key}-${t}-${stamp}`,
          barcode: `WO${key}${t}${stamp}`,
        },
      })
      variants.push(v.id)
      await prisma.inventoryLevel.create({
        data: { variantId: v.id, warehouseId, locationId: locId, onHand: 100, reserved: 0 },
      })
      await prisma.stockLayer.create({
        data: {
          tenantId,
          variantId: v.id,
          warehouseId,
          locationId: locId,
          receivedAt: new Date('2026-10-01T08:00:00Z'),
          sourceType: StockLayerSourceType.MIGRATION,
          qtyReceived: 100,
          qtyRemaining: 100,
        },
      })
    }

    const login = await call('', 'POST', '/auth/login', {
      email: ownerEmail,
      password,
      cfTurnstileToken: 'test',
    })
    expect(login.status).toBeLessThan(400)
    return {
      tenantId,
      ownerId: owner.id,
      ownerToken: String(login.body.access_token),
      ownerEmail,
      warehouseId,
      locId,
      variantA: variants[0]!,
      variantB: variants[1]!,
    }
  }

  async function dropWorkspace(ws: Ws | undefined) {
    if (!ws) return
    const { tenantId, warehouseId } = ws
    await prisma.shippingManifestItem.deleteMany({ where: { manifest: { tenantId } } })
    await prisma.shippingManifest.deleteMany({ where: { tenantId } })
    await prisma.wmsPrepackAllocation.deleteMany({ where: { tenantId } })
    await prisma.wmsPrepackBatch.deleteMany({ where: { tenantId } })
    await prisma.wmsPrepackStock.deleteMany({ where: { tenantId } })
    await prisma.wmsDamageReport.deleteMany({ where: { tenantId } })
    await prisma.inventoryMovement.deleteMany({ where: { tenantId } })
    await prisma.wmsHandout.deleteMany({ where: { tenantId } })
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId } })
    await prisma.packVerificationLine.deleteMany({ where: { verification: { tenantId } } })
    await prisma.packVerification.deleteMany({ where: { tenantId } })
    await prisma.pickTask.deleteMany({ where: { tenantId } })
    await prisma.pickWave.deleteMany({ where: { tenantId } })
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
      where: { OR: [{ tenantId }, { email: { endsWith: '@packer.staff.afterlead.local' } }] },
    })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
  }

  async function level(ws: Ws, variantId: string, code = 'STOCK-GENERAL') {
    const lvl = await prisma.inventoryLevel.findFirst({
      where: { variantId, location: { warehouseId: ws.warehouseId, code } },
      select: { onHand: true, reserved: true, damaged: true },
    })
    return lvl ?? { onHand: 0, reserved: 0, damaged: 0 }
  }

  async function layersRemaining(ws: Ws, variantId: string) {
    const rows = await prisma.stockLayer.findMany({
      where: { tenantId: ws.tenantId, variantId },
      select: { qtyRemaining: true },
    })
    return rows.reduce((n, r) => n + r.qtyRemaining, 0)
  }

  async function newOrder(ws: Ws, lines: Array<[string, number]>, status: OrderStatus = OrderStatus.PENDING) {
    orderSeq += 1
    return prisma.order.create({
      data: {
        tenantId: ws.tenantId,
        warehouseId: ws.warehouseId,
        source: 'manual',
        externalId: `wo-${orderSeq}-${stamp}`,
        externalNumber: `#WO${orderSeq}`,
        status,
        currency: 'TND',
        total: 27,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client WO',
        customerPhone: '+21690111222',
        shippingCity: 'La Marsa',
        shippingAddress: '10 rue WO',
        shippingGov: 'Tunis',
        lines: lines.map(([variantId, quantity]) => ({ title: 'Article', quantity, unitPrice: 10, variantId })),
      },
    })
  }

  const confirm = (ws: Ws, orderId: string) =>
    app.get(OrderTransitionService).transition(orderId, OrderStatus.CONFIRMED, {
      tenantId: ws.tenantId,
      actorUserId: ws.ownerId,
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

    shelf = await makeWorkspace('s', { reservationMode: 'SHELF' })
    parcel = await makeWorkspace('p', { reservationMode: 'PARCEL_ONLY' })
  })

  afterAll(async () => {
    await dropWorkspace(shelf)
    await dropWorkspace(parcel)
    await app.close()
    await prisma.$disconnect()
  })

  const asShelf = (method: string, path: string, body?: unknown) => call(shelf.ownerToken, method, path, body)
  const asParcel = (method: string, path: string, body?: unknown) => call(parcel.ownerToken, method, path, body)

  describe('Inventaire / comptage (SHELF)', () => {
    it('the workspace really has WMS off and only STOCK-GENERAL holds stock', async () => {
      const settings = await asShelf('GET', '/inventory/settings')
      expect(settings.status).toBe(200)
      expect(settings.body).toMatchObject({ wmsEnabled: false, reservationMode: 'SHELF' })
      const levels = await prisma.inventoryLevel.findMany({ where: { warehouseId: shelf.warehouseId } })
      expect(levels.every((l) => l.locationId === shelf.locId)).toBe(true)
    })

    it('a count that finds MORE adds to STOCK-GENERAL (no RECV-IN, no put-away task), movement + FIFO layer written', async () => {
      const res = await asShelf('POST', '/inventory/adjust', {
        lines: [{ variantId: shelf.variantA, qty: 5 }],
        reason: 'Comptage annuel',
        warehouseId: shelf.warehouseId,
      })
      expect(res.status).toBe(201)
      expect(await level(shelf, shelf.variantA)).toMatchObject({ onHand: 105, reserved: 0 })
      expect(await level(shelf, shelf.variantA, 'RECV-IN')).toMatchObject({ onHand: 0 })
      expect(await prisma.putawayTask.count({ where: { tenantId: shelf.tenantId } })).toBe(0)

      const mv = await prisma.inventoryMovement.findFirst({
        where: { tenantId: shelf.tenantId, variantId: shelf.variantA, type: 'ADJUST' },
        orderBy: { createdAt: 'desc' },
      })
      expect(mv).toMatchObject({ qty: 5, reason: 'Comptage annuel' })
      expect(await layersRemaining(shelf, shelf.variantA)).toBe(105)
    })

    it('a count that finds LESS removes from STOCK-GENERAL and consumes FIFO layers', async () => {
      const res = await asShelf('POST', '/inventory/adjust', {
        lines: [{ variantId: shelf.variantA, qty: -3 }],
        reason: 'Casse constatée',
        warehouseId: shelf.warehouseId,
      })
      expect(res.status).toBe(201)
      expect(await level(shelf, shelf.variantA)).toMatchObject({ onHand: 102 })
      expect(await layersRemaining(shelf, shelf.variantA)).toBe(102)
    })

    it('refuses a reason-less count and a count that would go below zero; stock untouched', async () => {
      const noReason = await asShelf('POST', '/inventory/adjust', {
        lines: [{ variantId: shelf.variantA, qty: 1 }],
        reason: '  ',
      })
      expect(noReason.status).toBe(400)
      const tooLow = await asShelf('POST', '/inventory/adjust', {
        lines: [{ variantId: shelf.variantA, qty: -1000 }],
        reason: 'Erreur de saisie',
        warehouseId: shelf.warehouseId,
      })
      expect(tooLow.status).toBe(400)
      expect(await level(shelf, shelf.variantA)).toMatchObject({ onHand: 102 })
      expect(await layersRemaining(shelf, shelf.variantA)).toBe(102)
    })

    it('reservations stay correct around a count: reserve on confirm, adjust never touches `reserved`', async () => {
      const order = await newOrder(shelf, [[shelf.variantB, 10]])
      await confirm(shelf, order.id)
      expect(await level(shelf, shelf.variantB)).toMatchObject({ onHand: 100, reserved: 10 })

      await asShelf('POST', '/inventory/adjust', {
        lines: [{ variantId: shelf.variantB, qty: -5 }],
        reason: 'Comptage',
        warehouseId: shelf.warehouseId,
      })
      expect(await level(shelf, shelf.variantB)).toMatchObject({ onHand: 95, reserved: 10 })
      await asShelf('POST', '/inventory/adjust', {
        lines: [{ variantId: shelf.variantB, qty: 5 }],
        reason: 'Recomptage',
        warehouseId: shelf.warehouseId,
      })
      expect(await level(shelf, shelf.variantB)).toMatchObject({ onHand: 100, reserved: 10 })

      // The order stays on the shelf path: no pick task, no wave (WMS off).
      const hook = await app.get(WmsPickService).createPickTasksForOrders(shelf.tenantId, [order.id])
      expect(hook).toMatchObject({ skipped: true })
      expect(await prisma.pickTask.count({ where: { orderId: order.id } })).toBe(0)
      expect(await prisma.pickWave.count({ where: { tenantId: shelf.tenantId } })).toBe(0)

      // Shipping consumes both onHand and reserved on STOCK-GENERAL.
      const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
      await app.get(StockService).shipOrder({
        tenantId: shelf.tenantId,
        orderId: order.id,
        lines: stored.lines as never,
      })
      expect(await level(shelf, shelf.variantB)).toMatchObject({ onHand: 90, reserved: 0 })
      expect(await level(shelf, shelf.variantB, 'STAGING-OUT')).toMatchObject({ onHand: 0 })
    })

    it('cancel releases the reservation back to available (onHand unchanged)', async () => {
      const order = await newOrder(shelf, [[shelf.variantB, 4]])
      await confirm(shelf, order.id)
      expect(await level(shelf, shelf.variantB)).toMatchObject({ onHand: 90, reserved: 4 })
      const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
      await app.get(StockService).releaseOrder({
        tenantId: shelf.tenantId,
        orderId: order.id,
        lines: stored.lines as never,
      })
      expect(await level(shelf, shelf.variantB)).toMatchObject({ onHand: 90, reserved: 0 })
    })

    it('a count below what is reserved keeps `reserved` intact (available goes negative — characterised, see report)', async () => {
      const order = await newOrder(shelf, [[shelf.variantA, 50]])
      await confirm(shelf, order.id)
      expect(await level(shelf, shelf.variantA)).toMatchObject({ onHand: 102, reserved: 50 })
      const res = await asShelf('POST', '/inventory/adjust', {
        lines: [{ variantId: shelf.variantA, qty: -60 }],
        reason: 'Comptage sous le réservé',
        warehouseId: shelf.warehouseId,
      })
      // Current behaviour: accepted. onHand=42 < reserved=50. Never touches `reserved`.
      expect(res.status).toBe(201)
      expect(await level(shelf, shelf.variantA)).toMatchObject({ onHand: 42, reserved: 50 })
    })
  })

  describe('Dotations + Colis prêts (WMS off)', () => {
    let handoutId = ''
    let workerId = ''
    let templateId = ''

    it('opens a dotation from STOCK-GENERAL to a named worker', async () => {
      const packer = await asParcel('POST', '/team/employees', {
        fullName: 'Prep WO',
        phone: uniquePhone(1),
      })
      expect(packer.status).toBe(201)
      workerId = String(packer.body.userId)
      const opened = await asParcel('POST', '/inventory/wms/handouts', {
        warehouseId: parcel.warehouseId,
        workerUserId: workerId,
        lines: [{ variantId: parcel.variantA, qty: 10, fromLocationId: parcel.locId }],
      })
      expect(opened.status).toBe(201)
      handoutId = String(opened.body.id)
      expect(opened.body.status).toBe('OPEN')
      expect(await level(parcel, parcel.variantA)).toMatchObject({ onHand: 90 })
    })

    it('declares pre-packed parcels → Colis prêts stock + COLIS-PRETS location', async () => {
      const tpl = await prisma.wmsPackTemplate.findFirst({
        where: { tenantId: parcel.tenantId, signature: `${parcel.variantA}:1` },
      })
      expect(tpl).toBeTruthy()
      templateId = tpl!.id
      const declared = await asParcel('POST', `/inventory/wms/handouts/${handoutId}/prepack`, {
        templateId,
        parcels: 5,
      })
      expect(declared.status).toBe(201)
      expect(
        await prisma.wmsPrepackStock.findUnique({
          where: { warehouseId_templateId: { warehouseId: parcel.warehouseId, templateId } },
        }),
      ).toMatchObject({ qtyParcels: 5, qtyReserved: 0 })
      expect(await level(parcel, parcel.variantA, 'COLIS-PRETS')).toMatchObject({ onHand: 5 })

      const stock = await asParcel('GET', `/inventory/wms/handouts/prepack/stock?warehouseId=${parcel.warehouseId}`)
      expect(stock.status).toBe(200)
      expect(stock.body.unitsByVariant).toEqual([{ variantId: parcel.variantA, qty: 5 }])
    })

    it('unpacks free parcels back to STOCK-GENERAL', async () => {
      const back = await asParcel('POST', '/inventory/wms/handouts/prepack/unpack', {
        warehouseId: parcel.warehouseId,
        templateId,
        parcels: 2,
      })
      expect(back.status).toBe(201)
      expect(await level(parcel, parcel.variantA)).toMatchObject({ onHand: 92 })
      expect(await level(parcel, parcel.variantA, 'COLIS-PRETS')).toMatchObject({ onHand: 3 })
    })
  })

  describe('Étiquetage (PARCEL_ONLY, WMS off)', () => {
    it('a WMS-off workspace may switch TO parcel mode (parcel screens depend on PARCEL_ONLY only)', async () => {
      const preview = await asShelf('GET', '/inventory/settings/reservation-mode/preview?to=PARCEL_ONLY')
      expect(preview.status).toBe(200)
      expect(preview.body.canApply).toBe(true)
      expect(preview.body.blockers as string[]).toEqual([])
    })

    it('dotations / colis prêts are open with locations off in both modes; étiquetage follows PARCEL_ONLY', async () => {
      for (const [call, ws] of [
        [asShelf, shelf],
        [asParcel, parcel],
      ] as const) {
        expect((await call('GET', '/inventory/wms/handouts/templates')).status).toBe(200)
        expect((await call('GET', `/inventory/wms/handouts/prepack/stock?warehouseId=${ws.warehouseId}`)).status).toBe(200)
      }
      // Étiquetage labels reserved parcels: it follows the reservation mode (PARCEL_ONLY), never the locations switch.
      const queue = (ws: typeof shelf) => `/inventory/wms/etiquetage/queue?warehouseId=${ws.warehouseId}`
      expect((await asParcel('GET', queue(parcel))).status).toBe(200)
      expect((await asShelf('GET', queue(shelf))).status).toBe(400)
    })

    it('reserve a parcel on confirm → print label → scan → READY_TO_SHIP → manifest', async () => {
      // The label shows the carrier: the workspace needs a default one before anything can be printed.
      const testCarrier = await prisma.carrierAccount.create({
        data: { tenantId: parcel.tenantId, carrierKey: 'test', name: 'Transporteur test', credentialsEnc: '', active: true },
      })
      await prisma.tenantShippingSettings.update({
        where: { tenantId: parcel.tenantId },
        data: { defaultCarrierAccountId: testCarrier.id },
      })
      const order = await newOrder(parcel, [[parcel.variantA, 1]])
      await confirm(parcel, order.id)
      expect(
        await prisma.wmsPrepackAllocation.findFirst({ where: { orderId: order.id, status: 'RESERVED' } }),
      ).toBeTruthy()

      const queue = await asParcel('GET', `/inventory/wms/etiquetage/queue?warehouseId=${parcel.warehouseId}`)
      expect(queue.status).toBe(200)
      expect(((queue.body.items as Body[]) ?? []).some((i) => i.orderId === order.id)).toBe(true)

      const batch = await asParcel('POST', '/inventory/wms/etiquetage/batch-print', { orderIds: [order.id] })
      expect(batch.status).toBeLessThan(300)
      const print = await asParcel('POST', '/shipping/print-jobs/labels', { orderIds: [order.id] })
      expect(print.status).toBeLessThan(300)

      const synced = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
      expect(synced.trackingNumber).toBeTruthy()
      const scan = await asParcel('POST', '/inventory/wms/etiquetage/scan', {
        labelBarcode: synced.trackingNumber,
        warehouseId: parcel.warehouseId,
      })
      expect(scan.status).toBeLessThan(300)
      expect(scan.body).toMatchObject({ ok: true, orderId: order.id })
      expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
        OrderStatus.READY_TO_SHIP,
      )

      const manifest = await asParcel('POST', '/shipping/manifests', { orderIds: [order.id] })
      expect(manifest.status).toBeLessThan(300)
      const validate = await asParcel('POST', `/shipping/manifests/${String(manifest.body.id)}/validate`, {})
      expect(validate.status).toBeLessThan(300)
      // The parcel's unit left from STAGING-OUT (not from STOCK-GENERAL) once the order shipped.
      expect(await level(parcel, parcel.variantA, 'STAGING-OUT')).toMatchObject({ onHand: 0 })
      expect(await level(parcel, parcel.variantA)).toMatchObject({ onHand: 92 })
    })

    it('Inventaire still works in parcel mode: a count adjusts STOCK-GENERAL and leaves parcel stock alone', async () => {
      const before = await level(parcel, parcel.variantB)
      const res = await asParcel('POST', '/inventory/adjust', {
        lines: [{ variantId: parcel.variantB, qty: 7 }],
        reason: 'Comptage parcel',
        warehouseId: parcel.warehouseId,
      })
      expect(res.status).toBe(201)
      expect(await level(parcel, parcel.variantB)).toMatchObject({ onHand: before.onHand + 7 })
      expect(await level(parcel, parcel.variantB, 'COLIS-PRETS')).toMatchObject({ onHand: 0 })
    })
  })

  describe('SHELF, locations off: dotation → declare, pack an order, structure endpoints', () => {
    it('dotation → declare pre-packed parcels works in classic mode too (STOCK-GENERAL → COLIS-PRETS)', async () => {
      const packer = await asShelf('POST', '/team/employees', { fullName: 'Prep S', phone: uniquePhone(2) })
      expect(packer.status).toBe(201)
      const opened = await asShelf('POST', '/inventory/wms/handouts', {
        warehouseId: shelf.warehouseId,
        workerUserId: String(packer.body.userId),
        lines: [{ variantId: shelf.variantB, qty: 6, fromLocationId: shelf.locId }],
      })
      expect(opened.status).toBe(201)
      const before = await level(shelf, shelf.variantB)
      const tpl = await prisma.wmsPackTemplate.findFirstOrThrow({
        where: { tenantId: shelf.tenantId, signature: `${shelf.variantB}:1` },
      })
      const declared = await asShelf('POST', `/inventory/wms/handouts/${String(opened.body.id)}/prepack`, {
        templateId: tpl.id,
        parcels: 4,
      })
      expect(declared.status).toBe(201)
      expect(await level(shelf, shelf.variantB, 'COLIS-PRETS')).toMatchObject({ onHand: 4 })
      // The dotation took 6 out of STOCK-GENERAL (declare does not touch it again).
      expect((await level(shelf, shelf.variantB)).onHand).toBe(before.onHand)
    })

    it('release goes straight to PACKING (no pick task) → pack scan → READY_TO_SHIP → ship debits STOCK-GENERAL', async () => {
      const order = await newOrder(shelf, [[shelf.variantA, 2]])
      // variantA carries the deliberately over-reserved order of the count test: use fresh stock.
      await asShelf('POST', '/inventory/adjust', {
        lines: [{ variantId: shelf.variantA, qty: 40 }],
        reason: 'Réassort',
        warehouseId: shelf.warehouseId,
      })
      const before = await level(shelf, shelf.variantA)
      await confirm(shelf, order.id)

      const sent = await app.get(ShipmentService).sendToPreparation(shelf.tenantId, [order.id], {
        actorUserId: shelf.ownerId,
      })
      expect(sent.targetStatus).toBe('PACKING')
      expect(sent.ok.map((o) => o.orderId)).toEqual([order.id])
      expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(OrderStatus.PACKING)
      expect(await prisma.pickTask.count({ where: { orderId: order.id } })).toBe(0)

      const variant = await prisma.variant.findUniqueOrThrow({ where: { id: shelf.variantA } })
      const start = await asShelf('POST', `/inventory/wms/pack/${order.id}/start`)
      expect(start.status).toBeLessThan(300)
      for (let i = 0; i < 2; i += 1) {
        const scan = await asShelf('POST', `/inventory/wms/pack/${order.id}/scan`, { code: variant.barcode })
        expect(scan.status).toBeLessThan(300)
      }
      const done = await asShelf('POST', `/inventory/wms/pack/${order.id}/complete`)
      expect(done.status).toBeLessThan(300)
      expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
        OrderStatus.READY_TO_SHIP,
      )

      const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
      await app.get(StockService).shipOrder({ tenantId: shelf.tenantId, orderId: order.id, lines: stored.lines as never })
      expect(await level(shelf, shelf.variantA, 'STAGING-OUT')).toMatchObject({ onHand: 0 })
      expect((await level(shelf, shelf.variantA)).onHand).toBe(before.onHand - 2)
    })

    it('structure endpoints answer 400 with a clear message while locations are off', async () => {
      const wh = shelf.warehouseId
      const calls: Array<[string, string, unknown?]> = [
        ['GET', '/inventory/wms/putaway'],
        ['POST', '/inventory/wms/putaway', { warehouseId: wh }],
        ['POST', '/inventory/wms/move', { fromLocationId: 'a', toLocationId: 'b', variantId: 'v', qty: 1 }],
        ['GET', `/inventory/wms/warehouses/${wh}/layout`],
        ['POST', `/inventory/wms/warehouses/${wh}/layout/publish`, {}],
        ['POST', '/inventory/wms/locations/bulk', { warehouseId: wh, aisle: 'A', rackFrom: 1, rackTo: 1, levelFrom: 1, levelTo: 1 }],
        ['POST', `/inventory/wms/warehouses/${wh}/structure/racks`, {}],
      ]
      for (const [method, path, body] of calls) {
        const res = await asShelf(method, path, body)
        expect(res.status).toBe(400)
        expect(JSON.stringify(res.body)).toMatch(/Emplacements désactivés|locations/i)
      }
      // Reads that other screens rely on stay open.
      expect((await asShelf('GET', `/inventory/wms/warehouses/${wh}/tree`)).status).toBe(200)
    })
  })

  describe.each([
    ['SHELF', () => shelf, (m: string, p: string, b?: unknown) => asShelf(m, p, b)],
    ['PARCEL_ONLY', () => parcel, (m: string, p: string, b?: unknown) => asParcel(m, p, b)],
  ] as const)('%s, locations off: receive and count', (_mode, ws, as) => {
    it('receives 10 units straight into STOCK-GENERAL: no RECV-IN, no put-away task, movement + FIFO layer', async () => {
      const w = ws()
      const before = await level(w, w.variantB)
      const layersBefore = await layersRemaining(w, w.variantB)
      const res = await as('POST', '/inventory/receive', {
        lines: [{ variantId: w.variantB, qty: 10 }],
        reason: 'Réception fournisseur',
        warehouseId: w.warehouseId,
      })
      expect(res.status).toBe(201)
      expect((await level(w, w.variantB)).onHand).toBe(before.onHand + 10)
      expect(await level(w, w.variantB, 'RECV-IN')).toMatchObject({ onHand: 0 })
      expect(await prisma.putawayTask.count({ where: { tenantId: w.tenantId } })).toBe(0)
      expect(await layersRemaining(w, w.variantB)).toBe(layersBefore + 10)
      const mv = await prisma.inventoryMovement.findFirst({
        where: { tenantId: w.tenantId, variantId: w.variantB, type: 'RECEIVE' },
        orderBy: { createdAt: 'desc' },
      })
      expect(mv).toMatchObject({ qty: 10, reason: 'Réception fournisseur' })
    })

    it('counts a product: the per-product adjustment moves STOCK-GENERAL and writes history', async () => {
      const w = ws()
      const before = await level(w, w.variantB)
      const res = await as('POST', '/inventory/adjust', {
        lines: [{ variantId: w.variantB, qty: -4 }],
        reason: 'Comptage produit',
        warehouseId: w.warehouseId,
      })
      expect(res.status).toBe(201)
      expect((await level(w, w.variantB)).onHand).toBe(before.onHand - 4)
      const mv = await prisma.inventoryMovement.findFirst({
        where: { tenantId: w.tenantId, variantId: w.variantB, type: 'ADJUST' },
        orderBy: { createdAt: 'desc' },
      })
      expect(mv).toMatchObject({ qty: -4, reason: 'Comptage produit' })
    })
  })
})
