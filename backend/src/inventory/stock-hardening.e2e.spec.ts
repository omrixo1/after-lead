process.env.E2E_SKIP_WEBHOOK_BOOT = '1'
process.env.SCAN_SEND_DELAY_MS = '0'
process.env.SCAN_SEND_RETRY_MS = '0'
const stamp = `${Date.now()}`
process.env.MOCK_CARRIER_TENANTS = `sh-p-${stamp}`

import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { TenantMetaCacheService } from '../common/tenant/tenant-meta-cache.service'
import { OrderTransitionService } from '../orders/order-transition.service'
import type { TransitionSource } from '../orders/order-transition.types'
import { ScanDispatchService } from '../shipping/scan-dispatch.service'
import { ShipmentPrepareQueueService } from '../shipping/shipment-prepare-queue.service'
import { InventoryConsistencyService } from './inventory-consistency.service'
import { StockPushService } from './stock-push.service'
import { StockRuleService } from './stock-rule.service'
import { StockService } from './stock.service'
import { WmsLocationService } from './wms-location.service'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const password = 'StockHard!2026Aa'

type Body = Record<string, unknown>

type Ws = {
  tenantId: string
  warehouseId: string
  defaultLocId: string
  variantId: string
  ownerId: string
  token: string
  email: string
}

/**
 * Stock / packing hardening:
 *  1. « Colis prêts uniquement » + deduct at delivery: a scanned bag stays engaged until its units leave STAGING-OUT.
 *  2. Cancel after the scan: carrier cancel, bags back to Colis prêts (label to remove), STAGING-OUT empty again.
 *  4. « Compter »: loose units per location + bags per format → ADJUST; STAGING-OUT / « Chez … » refused.
 *  5. « Étagère » dotation never takes units reserved for orders without an explicit override.
 *  6. Dotations open after their shift are reported (never closed automatically).
 * After every step the nightly consistency check reports 0 mismatches.
 */
describe('Stock / packing hardening', () => {
  let app: INestApplication
  let base = ''
  let parcel: Ws
  let shelf: Ws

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

  async function workspace(tag: string, mode: 'SHELF' | 'PARCEL_ONLY'): Promise<Ws> {
    const tenantId = (await prisma.tenant.create({ data: { name: `SH ${tag} ${stamp}`, slug: `sh-${tag}-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({
      data: { tenantId, wmsEnabled: true, wmsPackVerify: true, reservationMode: mode, warehouseReleaseMode: 'AUTO_ON_CONFIRM' },
    })
    app.get(TenantMetaCacheService).invalidatePrefix(TenantMetaCacheService.settingsKey(tenantId))
    await prisma.tenantCompany.create({
      data: {
        tenantId,
        tradeName: `SH ${tag} SARL`,
        phone: '+21671123456',
        address: '1 rue Test',
        city: 'Tunis',
        governorate: 'Tunis',
        taxId: '1234567/A/M/000',
      },
    })
    const carrier = await prisma.carrierAccount.create({
      data: { tenantId, carrierKey: 'test', name: 'Transporteur test', credentialsEnc: '', active: true },
    })
    await prisma.tenantShippingSettings.create({ data: { tenantId, defaultCarrierAccountId: carrier.id } })
    const email = `sh.${tag}.${stamp}@example.com`
    const owner = await prisma.user.create({
      data: { email, passwordHash: await bcrypt.hash(password, 4), status: UserStatus.ACTIVE, tenantId, fullName: `Owner ${tag}` },
    })
    await prisma.membership.create({ data: { userId: owner.id, tenantId, role: MembershipRole.OWNER } })
    const warehouseId = (
      await prisma.warehouse.create({ data: { tenantId, name: `Entrepôt ${tag}`, code: `SH${tag}-${stamp}`, isDefault: true } })
    ).id
    await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
    const defaultLocId = await app.get(WmsLocationService).defaultLocationId(tenantId, warehouseId)
    const product = await prisma.product.create({ data: { tenantId, title: `Article ${tag}` } })
    const variantId = (
      await prisma.variant.create({
        data: { tenantId, productId: product.id, title: 'Default', sku: `SH${tag}-${stamp}`, barcode: `SH${tag}${stamp}` },
      })
    ).id
    const login = await call('', 'POST', '/auth/login', { email, password, cfTurnstileToken: 'test' })
    expect(login.status).toBeLessThan(400)
    return { tenantId, warehouseId, defaultLocId, variantId, ownerId: owner.id, token: String(login.body.access_token), email }
  }

  /** Stock that the ledger knows about (ADJUST lands on the default location). */
  async function stockIn(ws: Ws, qty: number) {
    await app.get(StockService).applyOnHandDelta({
      tenantId: ws.tenantId,
      variantId: ws.variantId,
      delta: qty,
      reason: 'Inventaire',
      type: 'ADJUST',
      warehouseId: ws.warehouseId,
    })
  }

  async function row(ws: Ws) {
    const r = await call(ws.token, 'GET', `/inventory/stock/variants?warehouseId=${ws.warehouseId}&pageSize=50`)
    expect(r.status).toBe(200)
    const found = (r.body.items as Body[]).find((i) => i.variantId === ws.variantId)
    expect(found).toBeDefined()
    return found as Body
  }

  const push = (ws: Ws) => app.get(StockPushService).sellableFor(ws.tenantId, ws.warehouseId, ws.variantId)

  async function expectConsistent(ws: Ws) {
    const report = await app.get(InventoryConsistencyService).checkTenant(ws.tenantId)
    expect({ mismatches: report.mismatches, samples: report.samples }).toEqual({ mismatches: 0, samples: [] })
  }

  async function stagingUnits(ws: Ws) {
    const level = await prisma.inventoryLevel.findFirst({
      where: { variantId: ws.variantId, warehouseId: ws.warehouseId, location: { code: 'STAGING-OUT' } },
    })
    return level?.onHand ?? 0
  }

  /** The post-scan move (COLIS-PRETS → STAGING-OUT) runs right after the HTTP answer. */
  async function waitStaging(ws: Ws, expected: number) {
    for (let i = 0; i < 100; i++) {
      if ((await stagingUnits(ws)) === expected) return
      await new Promise((r) => setTimeout(r, 100))
    }
    expect(await stagingUnits(ws)).toBe(expected)
  }

  let orderSeq = 0
  async function order(ws: Ws, qty: number) {
    orderSeq += 1
    return prisma.order.create({
      data: {
        tenantId: ws.tenantId,
        warehouseId: ws.warehouseId,
        source: 'manual',
        externalId: `sh-${stamp}-${orderSeq}`,
        externalNumber: `#SH${orderSeq}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 27,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client SH',
        customerPhone: `+2169011${String(1000 + orderSeq).slice(-4)}`,
        shippingCity: 'La Marsa',
        shippingAddress: '10 rue SH',
        shippingGov: 'Tunis',
        lines: [{ title: 'Article', quantity: qty, unitPrice: 20, variantId: ws.variantId }],
      },
    })
  }

  const move = (ws: Ws, orderId: string, to: OrderStatus, source: TransitionSource = 'system') =>
    app.get(OrderTransitionService).transition(orderId, to, { tenantId: ws.tenantId, actorUserId: ws.ownerId, source })

  /** Confirm → Étiquetage print (creates the parcel at the test carrier) → scan. */
  async function confirmPrintScan(ws: Ws, orderId: string, stagingAfter: number) {
    await move(ws, orderId, OrderStatus.CONFIRMED)
    expect(await prisma.wmsPrepackAllocation.count({ where: { orderId, status: 'RESERVED' } })).toBeGreaterThan(0)
    expect((await call(ws.token, 'POST', '/inventory/wms/etiquetage/batch-print', { orderIds: [orderId] })).status).toBeLessThan(300)
    expect((await call(ws.token, 'POST', '/shipping/print-jobs/labels', { orderIds: [orderId] })).status).toBeLessThan(300)
    const synced = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    expect(synced.trackingNumber).toBeTruthy()
    const scan = await call(ws.token, 'POST', '/inventory/wms/etiquetage/scan', {
      labelBarcode: synced.trackingNumber,
      warehouseId: ws.warehouseId,
    })
    expect(scan.body).toMatchObject({ ok: true, orderId })
    await waitStaging(ws, stagingAfter)
  }

  /** « Colis prêts » send: print (provisional number) → « Scanner les colis » → send (parcel created at the test carrier). */
  async function confirmPrintSend(ws: Ws, orderId: string, stagingAfter: number) {
    await move(ws, orderId, OrderStatus.CONFIRMED)
    expect((await call(ws.token, 'POST', '/shipping/print-jobs/labels', { orderIds: [orderId] })).status).toBeLessThan(300)
    expect((await call(ws.token, 'POST', '/shipping/labels/mark-printed', { orderIds: [orderId] })).status).toBeLessThan(300)
    const provisional = (await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).trackingNumber!
    const scanned = await call(ws.token, 'POST', '/shipping/scan-dispatch/scan', { barcode: provisional })
    expect(scanned.body).toMatchObject({ result: 'ok' })
    const sent = await call(ws.token, 'POST', '/shipping/scan-dispatch/send', {})
    expect(sent.status).toBeLessThan(300)
    const jobId = String(sent.body.jobId)
    await app.get(ShipmentPrepareQueueService).processUntilIdle(jobId)
    for (let i = 0; i < 60; i += 1) {
      const job = await prisma.shipmentPrepareJob.findUniqueOrThrow({ where: { id: jobId } })
      if (job.status === 'COMPLETED') break
      await new Promise((r) => setTimeout(r, 100))
    }
    await app.get(ScanDispatchService).flushAudit()
    const atCarrier = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    expect({ status: atCarrier.status, carrier: atCarrier.carrier }).toEqual({ status: OrderStatus.READY_TO_SHIP, carrier: 'test' })
    await waitStaging(ws, stagingAfter)
    // The modal batch is closed so the next send starts clean.
    await app.get(ScanDispatchService).close(ws.tenantId, ws.ownerId, { discard: true }).catch(() => undefined)
  }

  async function bagStock(ws: Ws) {
    const tpl = await prisma.wmsPackTemplate.findFirstOrThrow({ where: { tenantId: ws.tenantId, signature: `${ws.variantId}:1` } })
    const stock = await prisma.wmsPrepackStock.findUnique({
      where: { warehouseId_templateId: { warehouseId: ws.warehouseId, templateId: tpl.id } },
    })
    return { templateId: tpl.id, parcels: stock?.qtyParcels ?? 0, reserved: stock?.qtyReserved ?? 0, labelsToRemove: stock?.labelsToRemove ?? 0 }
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
    parcel = await workspace('p', 'PARCEL_ONLY')
    shelf = await workspace('s', 'SHELF')
  })

  afterAll(async () => {
    for (const ws of [parcel, shelf].filter(Boolean)) {
      const { tenantId, warehouseId, email } = ws
      await prisma.inventoryConsistencyReport.deleteMany({ where: { tenantId } })
      await prisma.shipmentScanBatchItem.deleteMany({ where: { batch: { tenantId } } }).catch(() => undefined)
      await prisma.shipmentScanBatch.deleteMany({ where: { tenantId } }).catch(() => undefined)
      await prisma.shipmentPrepareJob.deleteMany({ where: { tenantId } }).catch(() => undefined)
      await prisma.shippingManifestItem.deleteMany({ where: { manifest: { tenantId } } })
      await prisma.shippingManifest.deleteMany({ where: { tenantId } })
      await prisma.labelPrintBatchOrder.deleteMany({ where: { batch: { tenantId } } }).catch(() => undefined)
      await prisma.labelPrintBatch.deleteMany({ where: { tenantId } }).catch(() => undefined)
      await prisma.wmsPrepackAllocation.deleteMany({ where: { tenantId } })
      await prisma.wmsPrepackBatch.deleteMany({ where: { tenantId } })
      await prisma.wmsPrepackStock.deleteMany({ where: { tenantId } })
      await prisma.wmsDamageReport.deleteMany({ where: { tenantId } })
      await prisma.inventoryMovement.deleteMany({ where: { tenantId } })
      await prisma.wmsHandout.deleteMany({ where: { tenantId } })
      await prisma.wmsPackTemplate.deleteMany({ where: { tenantId } })
      await prisma.pickTask.deleteMany({ where: { tenantId } })
      await prisma.pickWave.deleteMany({ where: { tenantId } })
      await prisma.orderEvent.deleteMany({ where: { tenantId } }).catch(() => undefined)
      await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
      await prisma.orderScanToken.deleteMany({ where: { tenantId } }).catch(() => undefined)
      await prisma.order.deleteMany({ where: { tenantId } })
      await prisma.stockLayer.deleteMany({ where: { tenantId } })
      await prisma.inventoryLevel.deleteMany({ where: { warehouseId } })
      await prisma.putawayTask.deleteMany({ where: { tenantId } }).catch(() => undefined)
      await prisma.warehouseLocation.deleteMany({ where: { tenantId } })
      await prisma.warehouseZone.deleteMany({ where: { tenantId } })
      await prisma.warehouse.deleteMany({ where: { tenantId } })
      await prisma.variant.deleteMany({ where: { tenantId } })
      await prisma.product.deleteMany({ where: { tenantId } })
      await prisma.stockRule.deleteMany({ where: { tenantId } })
      await prisma.tenantShippingSettings.deleteMany({ where: { tenantId } })
      await prisma.carrierAccount.deleteMany({ where: { tenantId } })
      await prisma.tenantCompany.deleteMany({ where: { tenantId } })
      await prisma.tenantInventorySettings.deleteMany({ where: { tenantId } })
      await prisma.membership.deleteMany({ where: { tenantId } })
      await prisma.user.deleteMany({ where: { OR: [{ email }, { tenantId }] } })
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
    }
    await prisma.user.deleteMany({ where: { email: { endsWith: '@packer.staff.afterlead.local' }, memberships: { none: {} } } })
    await app.close()
    await prisma.$disconnect()
  })

  it('PARCEL_ONLY + deduct at delivery: a shipped bag stays engaged until delivery; cancel after the scan puts it back', async () => {
    const ws = parcel
    await stockIn(ws, 20)
    // Deduct at delivery (declarative rules): the SHIP movement happens at DELIVERED.
    await app.get(StockRuleService).ensureDefaultRules(ws.tenantId)
    await prisma.stockRule.updateMany({ where: { tenantId: ws.tenantId, action: 'DEDUCT' }, data: { triggerStatus: 'DELIVERED' } })

    const packer = await call(ws.token, 'POST', '/team/employees', { fullName: 'Ahmed SH', phone: '+21629100111' })
    expect(packer.status).toBe(201)
    const opened = await call(ws.token, 'POST', '/inventory/wms/handouts', {
      warehouseId: ws.warehouseId,
      workerUserId: String(packer.body.userId),
      lines: [{ variantId: ws.variantId, qty: 10 }],
    })
    expect(opened.status).toBe(201)
    const closed = await call(ws.token, 'POST', `/inventory/wms/handouts/${String(opened.body.id)}/finish`, {
      lines: [{ variantId: ws.variantId, bags: [{ size: 1, count: 6 }], good: 4, damaged: 0 }],
    })
    expect(closed.body.status).toBe('CLOSED')
    expect(await row(ws)).toMatchObject({ onHand: 20, inBags: 6, withPacker: 0, reserved: 0, available: 20 })
    await expectConsistent(ws)

    // ── 1 · ship with deduct at delivery ──
    const o1 = await order(ws, 1)
    await confirmPrintScan(ws, o1.id, 1)
    expect(await row(ws)).toMatchObject({ onHand: 20, reserved: 1, available: 19 })
    expect(await push(ws)).toBe(19)
    await expectConsistent(ws)

    await move(ws, o1.id, OrderStatus.SHIPPED, 'shipping')
    // The units are still in STAGING-OUT (no SHIP movement yet): engaged, not sellable again.
    expect(await stagingUnits(ws)).toBe(1)
    expect(await row(ws)).toMatchObject({ onHand: 20, reserved: 1, available: 19 })
    expect(await push(ws)).toBe(19)
    await expectConsistent(ws)

    await move(ws, o1.id, OrderStatus.OUT_FOR_DELIVERY, 'shipping')
    expect(await row(ws)).toMatchObject({ onHand: 20, reserved: 1, available: 19 })
    expect(await push(ws)).toBe(19)

    await move(ws, o1.id, OrderStatus.DELIVERED, 'shipping')
    expect(await stagingUnits(ws)).toBe(0)
    expect(await row(ws)).toMatchObject({ onHand: 19, reserved: 0, available: 19 })
    expect(await push(ws)).toBe(19)
    await expectConsistent(ws)

    // ── 2 · cancel after the scan (parcel already created at the carrier) ──
    const before = await bagStock(ws)
    const o2 = await order(ws, 1)
    await confirmPrintSend(ws, o2.id, 1)
    expect(await bagStock(ws)).toMatchObject({ parcels: before.parcels - 1, reserved: 0 })
    expect(await row(ws)).toMatchObject({ onHand: 19, reserved: 1, available: 18 })

    const cancelled = await move(ws, o2.id, OrderStatus.CANCELLED, 'table')
    expect(cancelled.appliedStatus).toBe(OrderStatus.CANCELLED)
    const after = await prisma.order.findUniqueOrThrow({ where: { id: o2.id } })
    // Cancelled at the carrier first: the shipment fields are cleared.
    expect({ tracking: after.trackingNumber, synced: after.shipmentSyncedAt }).toEqual({ tracking: null, synced: null })
    expect(await prisma.wmsPrepackAllocation.findMany({ where: { orderId: o2.id }, select: { status: true } })).toEqual([
      { status: 'RELEASED' },
    ])
    // The bag is free again in Colis prêts, flagged « Étiquette à retirer »; STAGING-OUT is empty.
    expect(await bagStock(ws)).toMatchObject({ parcels: before.parcels, reserved: 0, labelsToRemove: 1 })
    expect(await stagingUnits(ws)).toBe(0)
    expect(await row(ws)).toMatchObject({ onHand: 19, inBags: before.parcels, reserved: 0, available: 19 })
    expect(await push(ws)).toBe(19)
    await expectConsistent(ws)

    // The label was taken off: the counter goes down.
    const cleared = await call(ws.token, 'POST', '/inventory/wms/handouts/prepack/labels-removed', {
      warehouseId: ws.warehouseId,
      templateId: before.templateId,
    })
    expect(cleared.body).toMatchObject({ cleared: 1, left: 0 })

    // ── After the handover a person cannot cancel: record the carrier return instead ──
    const o3 = await order(ws, 1)
    await confirmPrintScan(ws, o3.id, 1)
    await move(ws, o3.id, OrderStatus.SHIPPED, 'shipping')
    await expect(move(ws, o3.id, OrderStatus.CANCELLED, 'wms')).rejects.toMatchObject({
      response: expect.objectContaining({ messageCode: 'prepack.bagsAtCarrier' }),
    })
    expect((await prisma.order.findUniqueOrThrow({ where: { id: o3.id } })).status).toBe(OrderStatus.SHIPPED)
    expect(await row(ws)).toMatchObject({ onHand: 19, reserved: 1, available: 18 })
    // The carrier brings it back intact: the bag returns to Colis prêts.
    await move(ws, o3.id, OrderStatus.RETURN_IN_TRANSIT, 'shipping')
    expect(await row(ws)).toMatchObject({ reserved: 1, available: 18 })
    await move(ws, o3.id, OrderStatus.RETURNED, 'shipping')
    expect(await stagingUnits(ws)).toBe(0)
    expect(await row(ws)).toMatchObject({ onHand: 19, reserved: 0, available: 19 })
    expect(await push(ws)).toBe(19)
    await expectConsistent(ws)
  })

  it('« Compter » writes ADJUST per location and per bag format, never STAGING-OUT nor « Chez … »', async () => {
    const ws = parcel
    const sheet = await call(ws.token, 'GET', `/inventory/stock/count-sheet?warehouseId=${ws.warehouseId}&variantId=${ws.variantId}`)
    expect(sheet.status).toBe(200)
    const locs = sheet.body.locations as Array<{ locationId: string; code: string; onHand: number }>
    expect(locs.map((l) => l.code)).not.toContain('STAGING-OUT')
    expect(locs.map((l) => l.code)).not.toContain('COLIS-PRETS')
    const shelfLoc = locs.find((l) => l.locationId === ws.defaultLocId)!
    const bags = sheet.body.bags as Array<{ templateId: string; size: number; parcels: number }>
    const unitBag = bags.find((b) => b.size === 1)!
    const startRow = await row(ws)

    // STAGING-OUT is never counted here.
    const staging = await prisma.warehouseLocation.findFirstOrThrow({ where: { warehouseId: ws.warehouseId, code: 'STAGING-OUT' } })
    const refused = await call(ws.token, 'POST', '/inventory/stock/count', {
      warehouseId: ws.warehouseId,
      variantId: ws.variantId,
      locations: [{ locationId: staging.id, counted: 5 }],
    })
    expect(refused.status).toBe(400)
    expect(refused.body.messageCode).toBe('stockCount.badLocation')

    // 2 loose units missing on the shelf, one more Unité bag found.
    const counted = await call(ws.token, 'POST', '/inventory/stock/count', {
      warehouseId: ws.warehouseId,
      variantId: ws.variantId,
      motive: 'loss',
      locations: [{ locationId: shelfLoc.locationId, counted: shelfLoc.onHand - 2 }],
      bags: [{ templateId: unitBag.templateId, counted: unitBag.parcels + 1 }],
    })
    expect(counted.status).toBe(201)
    expect((counted.body.changes as Body[]).length).toBe(2)
    expect(await row(ws)).toMatchObject({
      onHand: Number(startRow.onHand) - 1,
      inBags: Number(startRow.inBags) + 1,
      available: Number(startRow.available) - 1,
    })
    expect(await push(ws)).toBe(Number(startRow.available) - 1)
    const adjusts = await prisma.inventoryMovement.findMany({
      where: { tenantId: ws.tenantId, type: 'ADJUST', reasonCode: 'stockCountLoss' },
      select: { qty: true },
      orderBy: { createdAt: 'asc' },
    })
    expect(adjusts.map((a) => a.qty).sort()).toEqual([-2, 1])
    await expectConsistent(ws)

    // Reserved bags cannot be counted away.
    const o = await order(ws, 1)
    await move(ws, o.id, OrderStatus.CONFIRMED)
    const below = await call(ws.token, 'POST', '/inventory/stock/count', {
      warehouseId: ws.warehouseId,
      variantId: ws.variantId,
      bags: [{ templateId: unitBag.templateId, counted: 0 }],
    })
    expect(below.status).toBe(400)
    expect(below.body.messageCode).toBe('stockCount.bagsBelowReserved')
    await move(ws, o.id, OrderStatus.CANCELLED, 'table')
    await expectConsistent(ws)
  })

  it('« Étagère » dotation: units reserved for orders need an explicit override; open dotations after their shift are reported', async () => {
    const ws = shelf
    await stockIn(ws, 10)
    const o = await order(ws, 6)
    await move(ws, o.id, OrderStatus.CONFIRMED)
    expect(await row(ws)).toMatchObject({ onHand: 10, reserved: 6, available: 4 })
    await expectConsistent(ws)

    const packer = await call(ws.token, 'POST', '/team/employees', { fullName: 'Ahmed Étagère', phone: '+21629100222' })
    const workerUserId = String(packer.body.userId)
    const taken = await call(ws.token, 'POST', '/inventory/wms/handouts', {
      warehouseId: ws.warehouseId,
      workerUserId,
      lines: [{ variantId: ws.variantId, qty: 6 }],
    })
    expect(taken.status).toBe(409)
    expect(taken.body).toMatchObject({ code: 'HANDOUT_TAKES_RESERVED', reserved: 2, free: 4, messageCode: 'handout.takesReserved' })
    // Nothing moved, no empty dotation left behind.
    expect(await row(ws)).toMatchObject({ onHand: 10, withPacker: 0 })
    expect(await prisma.wmsHandout.count({ where: { tenantId: ws.tenantId } })).toBe(0)

    // Within the free units: no question asked.
    const free = await call(ws.token, 'POST', '/inventory/wms/handouts', {
      warehouseId: ws.warehouseId,
      workerUserId,
      lines: [{ variantId: ws.variantId, qty: 4 }],
    })
    expect(free.status).toBe(201)
    // A top-up beyond what is free asks again; the explicit override goes through.
    const handoutId = String(free.body.id)
    const topUp = await call(ws.token, 'POST', `/inventory/wms/handouts/${handoutId}/lines`, {
      lines: [{ variantId: ws.variantId, qty: 2 }],
    })
    expect(topUp.status).toBe(409)
    const forced = await call(ws.token, 'POST', `/inventory/wms/handouts/${handoutId}/lines`, {
      lines: [{ variantId: ws.variantId, qty: 2 }],
      allowReserved: true,
    })
    expect(forced.status).toBe(201)
    expect(await row(ws)).toMatchObject({ onHand: 4, withPacker: 6, reserved: 6 })
    await expectConsistent(ws)

    // ── 6 · open after its shift ──
    const now = await call(ws.token, 'GET', `/inventory/wms/handouts/overdue?warehouseId=${ws.warehouseId}`)
    expect(now.status).toBe(200)
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    await prisma.wmsHandout.update({ where: { id: handoutId }, data: { shiftDate: new Date(`${yesterday}T00:00:00Z`) } })
    const late = await call(ws.token, 'GET', `/inventory/wms/handouts/overdue?warehouseId=${ws.warehouseId}`)
    expect(late.body.items).toEqual([
      expect.objectContaining({
        handoutId,
        worker: expect.objectContaining({ name: 'Ahmed Étagère' }),
        held: 6,
        previousDay: true,
        date: yesterday,
      }),
    ])
    // Alert only: still open, units still with the packer.
    expect((await prisma.wmsHandout.findUniqueOrThrow({ where: { id: handoutId } })).status).toBe('OPEN')
    await expectConsistent(ws)
  })
})
