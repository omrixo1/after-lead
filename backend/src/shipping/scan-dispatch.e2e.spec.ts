process.env.E2E_SKIP_WEBHOOK_BOOT = '1'
process.env.SCAN_SEND_DELAY_MS = '0'
process.env.SCAN_SEND_RETRY_MS = '0'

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
import { WmsLocationService } from '../inventory/wms-location.service'
import { MockCarrierAdapter } from './carrier/adapters/mock-carrier.adapter'
import { ShipmentPrepareQueueService } from './shipment-prepare-queue.service'
import { OrderCarrierBackfillService } from './order-carrier-backfill.service'
import { ScanTokenService } from '../scan/scan-token.service'
import { ScanDispatchService } from './scan-dispatch.service'
import { ShipmentService } from './shipment.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
// The test carrier only exists for allowlisted workspaces: ours is one of them for this run.
process.env.MOCK_CARRIER_TENANTS = `lv-${stamp}`
const password = 'LabelVer!2026Aa'
const ownerEmail = `lv.owner.${stamp}@example.com`

type Body = Record<string, unknown>

/**
 * « À étiqueter » → scan → send to the carrier → manifest (PARCEL_ONLY), on the sandbox « test » carrier:
 * print keeps À étiqueter, the scan builds a draft batch, the send creates one shipment per order (never twice),
 * the orders move to « Prêt à expédier » with their tracking, failures stay in the batch, one manifest per send.
 */
describe('Scan → send → manifest (PARCEL_ONLY)', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let warehouseId = ''
  let defaultLocId = ''
  let ownerToken = ''
  let ownerId = ''
  let workerId = ''
  let variantId = ''
  let carrierId = ''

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

    tenantId = (await prisma.tenant.create({ data: { name: `LV ${stamp}`, slug: `lv-${stamp}` } })).id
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
        tradeName: 'LV Test SARL',
        phone: '+21671123456',
        address: '1 rue Test',
        city: 'Tunis',
        governorate: 'Tunis',
        taxId: '1234567/A/M/000',
      },
    })
    await prisma.tenantShippingSettings.create({
      data: { tenantId, defaultCarrierAccountId: null },
    })
    carrierId = (
      await prisma.carrierAccount.create({
        data: { tenantId, carrierKey: 'test', name: 'Transporteur test', credentialsEnc: '', active: true },
      })
    ).id
    // « Transporteur par défaut »: every confirmed order gets this carrier unless a rule or a choice says otherwise.
    await prisma.tenantShippingSettings.update({ where: { tenantId }, data: { defaultCarrierAccountId: carrierId } })

    const hash = await bcrypt.hash(password, 4)
    const ownerUser = await prisma.user.create({
      data: {
        email: ownerEmail,
        passwordHash: hash,
        status: UserStatus.ACTIVE,
        tenantId,
        fullName: 'LV Owner',
      },
    })
    ownerId = ownerUser.id
    await prisma.membership.create({
      data: { userId: ownerId, tenantId, role: MembershipRole.OWNER },
    })

    warehouseId = (
      await prisma.warehouse.create({
        data: { tenantId, name: 'Entrepôt LV', code: `LV-${stamp}`, isDefault: true },
      })
    ).id
    await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
    defaultLocId = await app.get(WmsLocationService).defaultLocationId(tenantId, warehouseId)

    const product = await prisma.product.create({ data: { tenantId, title: 'Sac LV' } })
    variantId = (
      await prisma.variant.create({
        data: {
          tenantId,
          productId: product.id,
          title: 'Default',
          sku: `LV-${stamp}`,
          barcode: `LV${stamp}`,
        },
      })
    ).id
    await prisma.inventoryLevel.create({
      data: {
        variantId,
        warehouseId,
        locationId: defaultLocId,
        onHand: 200,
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
        qtyReceived: 200,
        qtyRemaining: 200,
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
    await prisma.shipmentScanBatch.deleteMany({ where: { tenantId } })
    await prisma.shipmentPrepareJobItem.deleteMany({ where: { tenantId } })
    await prisma.shipmentPrepareJob.deleteMany({ where: { tenantId } })
    await prisma.shippingManifestItem.deleteMany({ where: { manifest: { tenantId } } })
    await prisma.shippingManifest.deleteMany({ where: { tenantId } })
    await prisma.wmsPrepackAllocation.deleteMany({ where: { tenantId } })
    await prisma.wmsPrepackBatch.deleteMany({ where: { tenantId } })
    await prisma.wmsPrepackStock.deleteMany({ where: { tenantId } })
    await prisma.inventoryMovement.deleteMany({ where: { tenantId } })
    await prisma.wmsHandout.deleteMany({ where: { tenantId } })
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId } })
    await prisma.labelPrintBatch.deleteMany({ where: { tenantId } })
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
    await prisma.carrierAccount.deleteMany({ where: { tenantId } })
    await prisma.tenantShippingSettings.deleteMany({ where: { tenantId } })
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


  async function confirmedOrder(n: string) {
    const order = await prisma.order.create({
      data: {
        tenantId,
        warehouseId,
        source: 'manual',
        externalId: `lv-${stamp}-${n}`,
        externalNumber: `#LV${n}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 27,
        shippingFee: 7,
        isCod: true,
        customerName: `Client ${n}`,
        customerPhone: '+21690111222',
        shippingCity: 'La Marsa',
        shippingAddress: '10 rue LV',
        shippingGov: 'Tunis',
        lines: [{ title: 'Sac LV', quantity: 1, unitPrice: 20, variantId }],
      },
    })
    await app.get(OrderTransitionService).transition(order.id, OrderStatus.CONFIRMED, {
      tenantId,
      actorUserId: ownerId,
      source: 'system',
    })
    return order.id
  }

  /** Print = manifest + mark-printed (what the app does after the print dialog). */
  async function printBatch(ids: string[]) {
    const print = await owner('POST', '/shipping/print-jobs/labels', { orderIds: ids })
    expect(print.status).toBeLessThan(300)
    const marked = await owner('POST', '/shipping/labels/mark-printed', { orderIds: ids })
    expect(marked.status).toBeLessThan(300)
  }
  const orderOf = (id: string) => prisma.order.findUniqueOrThrow({ where: { id } })
  const trackingOf = async (id: string) => (await orderOf(id)).trackingNumber!
  const scan = (barcode: string) =>
    owner('POST', '/shipping/scan-dispatch/scan', { barcode }).then(
      (r) => r.body as Body & { printedCount: number; scannedCount: number },
    )
  const state = () =>
    owner('GET', '/shipping/scan-dispatch').then(
      (r) =>
        r.body as Body & {
          items: Array<Body & { orderId: string; status: string; lastError: string | null; trackingNumber: string | null }>
          printedCount: number
          scannedCount: number
          bordereaux: Array<{ id: string; code: string; orderCount: number }>
          carriers: Array<{ id: string; name: string; carrierKey: string }>
          filterCarrierAccountId: string | null
        },
    )

  /** Sends the batch and runs the background job to its end (cron does this in production). */
  async function sendAndDrain(body: Body = {}) {
    const res = await owner('POST', '/shipping/scan-dispatch/send', { ...body })
    expect(res.status).toBeLessThan(300)
    const jobId = String(res.body.jobId)
    await app.get(ShipmentPrepareQueueService).processUntilIdle(jobId)
    // The manifest is created when the job completes (possibly by the 50 ms kick): wait for it.
    for (let i = 0; i < 60; i += 1) {
      const job = await prisma.shipmentPrepareJob.findUniqueOrThrow({ where: { id: jobId } })
      const okCount = job.okCount
      const made = await prisma.shippingManifest.count({ where: { tenantId, scanBatchId: String(job.scanBatchId) } })
      if (job.status === 'COMPLETED' && (okCount === 0 || made > 0)) break
      await new Promise((r) => setTimeout(r, 100))
    }
    await app.get(ScanDispatchService).flushAudit()
    return jobId
  }

  async function reserveBags(phone = '+21620002222') {
    const packer = await owner('POST', '/team/employees', { fullName: 'Prep LV', phone })
    expect(packer.status).toBe(201)
    const opened = await owner('POST', '/inventory/wms/handouts', {
      warehouseId,
      workerUserId: String(packer.body.userId),
      lines: [{ variantId, qty: 12, fromLocationId: defaultLocId }],
    })
    expect(opened.status).toBe(201)
    const tpl = await prisma.wmsPackTemplate.findFirstOrThrow({ where: { tenantId, signature: `${variantId}:1` } })
    const declared = await owner('POST', `/inventory/wms/handouts/${String(opened.body.id)}/prepack`, {
      templateId: tpl.id,
      parcels: 10,
    })
    expect(declared.status).toBe(201)
  }

  it('print → scan 2 of 3 → missing shows 1 → send → 2 ready with tracking + one manifest', async () => {
    await reserveBags()
    const [a, b, c, e, f] = await Promise.all(['A', 'B', 'C', 'E', 'F'].map(confirmedOrder))
    const d = await confirmedOrder('D')
    const pending = await prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        externalId: `lv-${stamp}-G`,
        externalNumber: '#LVG',
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 10,
        isCod: true,
        customerName: 'Client G',
        customerPhone: '+21690111222',
        lines: [],
      },
    })

    // 1 · Printing keeps « À étiqueter »; the provisional After Lead number is on the label, the carrier is not called.
    await printBatch([a!, b!, c!, d!])
    for (const id of [a!, b!, c!, d!]) {
      const o = await orderOf(id)
      expect(o.status).toBe(OrderStatus.CONFIRMED)
      expect(o.labelPrintedAt).toBeTruthy()
      expect(o.carrier).toBe('none')
    }
    expect((await orderOf(e!)).labelPrintedAt).toBeNull()
    const provisionalA = await trackingOf(a!)

    // 2 · The modal state: nothing scanned yet, the test carrier is offered and marked « Mode test ».
    const empty = await state()
    expect(empty).toMatchObject({ scannedCount: 0, printedCount: 4, requireScan: true, sending: false })
    expect(empty.carriers).toEqual([expect.objectContaining({ id: carrierId, carrierKey: 'test' })])
    expect(empty.filterCarrierAccountId).toBeNull()

    // 3 · Scans: OK adds to the list with the bag format; duplicate / unknown / refusals are not counted.
    const ok = await scan(provisionalA)
    expect(ok).toMatchObject({ result: 'ok', scannedCount: 1, printedCount: 4 })
    expect((ok.item as Body).bags).toEqual([expect.objectContaining({ packQty: 1, qty: 1 })])
    expect(ok.titles).toEqual(['Sac LV'])
    expect(await scan(provisionalA)).toMatchObject({ result: 'duplicate', scannedCount: 1 })
    expect(await scan('NOPE-0000')).toMatchObject({ result: 'unknown' })
    expect(await scan('#LVE')).toMatchObject({ result: 'rejected', reason: 'not_printed' })
    expect(await scan('#LVG')).toMatchObject({ result: 'rejected', reason: 'stage' })
    await app.get(OrderTransitionService).transition(d!, OrderStatus.CANCELLED, {
      tenantId,
      actorUserId: ownerId,
      source: 'system',
      reason: 'test',
    })
    expect(await scan('#LVD')).toMatchObject({ result: 'rejected', reason: 'cancelled' })
    expect(await scan('#LVB')).toMatchObject({ result: 'ok', scannedCount: 2 })

    // 4 · ✕ removes a line; scanning it again puts it back. « Voir les manquants » = printed, not scanned.
    expect((await owner('DELETE', `/shipping/scan-dispatch/items/${b!}`)).status).toBeLessThan(300)
    expect((await state()).items.map((i) => i.orderId)).toEqual([a!])
    expect(await scan('#LVB')).toMatchObject({ result: 'ok', scannedCount: 2 })
    const missing = await owner('GET', '/shipping/scan-dispatch/missing')
    expect((missing.body.items as Body[]).map((i) => i.orderId)).toEqual([c!])
    expect(missing.body.total).toBe(1)

    // 5 · The batch is server side: a fresh read (refresh / reopen) gives the same list.
    expect((await state()).items.map((i) => i.orderId).sort()).toEqual([a!, b!].sort())

    // 6 · Add-all is refused while the scan is required.
    expect((await owner('POST', '/shipping/scan-dispatch/add-printed')).status).toBe(400)

    // 7 · Send: the test carrier creates one shipment per order, they move to « Prêt à expédier » with their tracking.
    await sendAndDrain()
    const sentA = await orderOf(a!)
    const sentB = await orderOf(b!)
    for (const o of [sentA, sentB]) {
      expect(o.status).toBe(OrderStatus.READY_TO_SHIP)
      expect(o.carrier).toBe('test')
      expect(o.carrierAccountId).toBe(carrierId)
      expect(o.trackingNumber).toMatch(/^TST/)
    }
    expect(sentA.trackingNumber).not.toBe(provisionalA)
    expect((await orderOf(c!)).status).toBe(OrderStatus.CONFIRMED)

    // 7b · The units of the two sent bags left « Colis prêts » for « Staging out » BEFORE the send answered
    // (never « sent » while the units still sit with the ready parcels).
    const unitsAt = async (code: string) =>
      (
        await prisma.inventoryLevel.aggregate({
          _sum: { onHand: true },
          where: { variantId, location: { tenantId, code } },
        })
      )._sum.onHand ?? 0
    expect(await unitsAt('STAGING-OUT')).toBe(2)
    expect(await unitsAt('COLIS-PRETS')).toBe(8)

    // 8 · One manifest BRD-YYYYMMDD-001 with the two orders, 2 parcels, COD total.
    const after = await state()
    expect(after.items.map((i) => i.status)).toEqual(['SENT', 'SENT'])
    expect(after.bordereaux).toHaveLength(1)
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis' }).format(new Date()).replace(/-/g, '')
    expect(after.bordereaux[0]).toMatchObject({ code: `MAN-${day}-001`, orderCount: 2 })
    const sheet = await owner('GET', `/shipping/manifests/${after.bordereaux[0]!.id}/print-data`)
    expect(sheet.status).toBeLessThan(300)
    expect(sheet.body).toMatchObject({
      code: `MAN-${day}-001`,
      carrierName: 'Transporteur test',
      totalParcels: 2,
      totalCod: '54,000 TND',
      sheet: { totalPieces: 2 },
    })
    expect((sheet.body.rows as Body[]).map((r) => r.parcels)).toEqual([1, 1])
    const listed = await owner('GET', '/shipping/scan-dispatch/bordereaux')
    expect((listed.body.items as Body[]).map((i) => i.code)).toEqual([`MAN-${day}-001`])

    // 8b · The manifest belongs to the orders' warehouse (never « Sans entrepôt »); an empty open manifest is not listed.
    const ordersWarehouse = (await orderOf(a!)).warehouseId
    expect(ordersWarehouse).toBe(warehouseId)
    const stored = await prisma.shippingManifest.findUnique({ where: { id: after.bordereaux[0]!.id }, select: { warehouseId: true } })
    expect(stored?.warehouseId).toBe(warehouseId)
    const emptyManifest = await prisma.shippingManifest.create({
      data: { tenantId, code: `EMPTY-${day}`, status: 'OPEN', scanTokenHash: `empty-${day}-${Date.now()}` },
      select: { id: true },
    })
    const manifests = await owner('GET', '/shipping/manifests')
    const listedIds = (manifests.body.items as Body[]).map((m) => m.id)
    expect(listedIds).toContain(after.bordereaux[0]!.id)
    expect((manifests.body.items as Body[]).find((m) => m.id === after.bordereaux[0]!.id)).toMatchObject({ warehouse: { id: warehouseId } })
    expect(listedIds).not.toContain(String(emptyManifest.id))
    // Closed and empty (an emptied old manifest) is not listed either: 0-parcel manifests are noise.
    const closedEmpty = await prisma.shippingManifest.create({
      data: { tenantId, code: `EMPTYC-${day}`, status: 'CLOSED', locked: true, scanTokenHash: `emptyc-${day}-${Date.now()}` },
      select: { id: true },
    })
    const manifests2 = await owner('GET', '/shipping/manifests')
    expect((manifests2.body.items as Body[]).map((m) => m.id)).not.toContain(String(closedEmpty.id))
    await prisma.shippingManifest.delete({ where: { id: String(closedEmpty.id) } })
    await prisma.shippingManifest.delete({ where: { id: String(emptyManifest.id) } })

    // 9 · Idempotent: sending an order already at the carrier reuses its shipment (no second parcel).
    const again = await app.get(ShipmentService).sendScannedOrder(tenantId, a!, {
      carrierAccountId: carrierId,
      actorUserId: ownerId,
    })
    expect(again).toMatchObject({ trackingNumber: sentA.trackingNumber, created: false })
    expect((await orderOf(a!)).trackingNumber).toBe(sentA.trackingNumber)

    // 10 · Activity: scan, send and manifest are in the order's history.
    const logs = await prisma.auditLog.findMany({
      where: { tenantId, entityId: a!, action: { in: ['shipping.scan', 'shipping.send', 'shipping.bordereau'] } },
      orderBy: { occurredAt: 'asc' },
    })
    expect(logs.map((l) => l.summaryKey)).toEqual([
      'activity.action.shipping.scan.ok',
      'activity.action.shipping.scan.duplicate',
      'activity.action.shipping.send.ok',
      'activity.action.shipping.bordereau.created',
    ])
    expect(logs[0]).toMatchObject({ actorUserId: ownerId, entityType: 'Order', entityRef: '#LVA' })
    expect(logs[3]!.metadata).toMatchObject({ manifestId: after.bordereaux[0]!.id })
    const refused = await prisma.auditLog.findMany({ where: { tenantId, action: 'shipping.scan', entityId: null } })
    expect(refused.map((l) => l.summaryKey)).toContain('activity.action.shipping.scan.unknown')

    // 10b · Printing the manifest is written to the history of each order on it.
    const printed = await owner('POST', `/shipping/scan-dispatch/bordereaux/${after.bordereaux[0]!.id}/printed`)
    expect(printed.body).toMatchObject({ logged: 2 })
    await app.get(ScanDispatchService).flushAudit()
    const printLog = await prisma.auditLog.findFirst({
      where: { tenantId, entityId: a!, action: 'shipping.bordereau', summaryKey: 'activity.action.shipping.bordereau.printed' },
    })
    expect(printLog).toMatchObject({ actorUserId: ownerId })
    expect(printLog!.metadata).toMatchObject({ manifestId: after.bordereaux[0]!.id })

    // 11 · Nothing else moved.
    expect((await orderOf(e!)).status).toBe(OrderStatus.CONFIRMED)
    expect((await orderOf(f!)).status).toBe(OrderStatus.CONFIRMED)
    expect((await orderOf(pending.id)).status).toBe(OrderStatus.PENDING)
  })

  it('a carrier refusal stays in the batch with its message; the others go out; retry sends it once fixed', async () => {
    const g = await confirmedOrder('G2')
    const h = await confirmedOrder('H2')
    await prisma.order.update({ where: { id: h }, data: { shippingNotes: '[test-carrier-fail]' } })
    await printBatch([g, h])
    expect(await scan('#LVG2')).toMatchObject({ result: 'ok' })
    expect(await scan('#LVH2')).toMatchObject({ result: 'ok' })

    // Same confirmation key for both sends (the page keeps it until « Terminer »): the retry must still be sent.
    await sendAndDrain({ sendKey: 'k-refusal' })
    const mid = await state()
    const byId = new Map(mid.items.map((i) => [i.orderId, i]))
    expect(byId.get(g)).toMatchObject({ status: 'SENT' })
    expect(byId.get(h)).toMatchObject({ status: 'FAILED', lastError: 'Refus simulé (livreur test)' })
    expect((await orderOf(g)).status).toBe(OrderStatus.READY_TO_SHIP)
    expect((await orderOf(h)).status).toBe(OrderStatus.CONFIRMED)
    // The sent parcel went into today's lot of its livreur; the refused one is in no lot.
    const lotG = (await orderOf(g)).lotId
    expect(lotG).toBeTruthy()
    expect((await orderOf(h)).lotId).toBeNull()
    expect(mid.bordereaux).toHaveLength(1)

    // The failed line cannot be removed while sending, but can be while failed; fix it and retry.
    await prisma.order.update({ where: { id: h }, data: { shippingNotes: null } })
    // « Réessayer » only makes the line ready again; the next confirmation sends it (the carrier is asked first).
    expect((await owner('POST', '/shipping/scan-dispatch/retry', { orderId: h })).body).toMatchObject({ reset: 1 })
    expect((await state()).items.find((i) => i.orderId === h)).toMatchObject({ status: 'SCANNED', lastError: null })
    await sendAndDrain({ sendKey: 'k-refusal' })
    const end = await state()
    expect(end.items.map((i) => i.status)).toEqual(['SENT', 'SENT'])
    expect((await orderOf(h)).status).toBe(OrderStatus.READY_TO_SHIP)
    expect((await orderOf(h)).trackingNumber).toMatch(/^TST/)
    // One lot per livreur and per day: the retry joins the lot (and the manifest) that the first send created.
    expect((await orderOf(h)).lotId).toBe(lotG)
    expect(end.bordereaux).toHaveLength(1)
    expect(await prisma.shipmentLot.count({ where: { tenantId, carrierAccountId: carrierId, createdAt: { gte: new Date(Date.now() - 86_400_000) } } })).toBe(1)
    await app.get(ScanDispatchService).flushAudit()
    const failedLog = await prisma.auditLog.findFirst({
      where: { tenantId, entityId: h, summaryKey: 'activity.action.shipping.send.failed' },
    })
    expect(failedLog).toBeTruthy()
  })

  type StateItem = Body & {
    orderId: string
    status: string
    lastError: string | null
    issue: { code: string; severity: string } | null
  }
  const stateItems = async () => (await state()).items as unknown as StateItem[]
  const issueOf = async (id: string) => (await stateItems()).find((i) => i.orderId === id)?.issue?.code ?? null

  it('validates at scan time: wrong phone / zone are red, an empty street is sendable, an order cancelled mid-batch is red, red lines are never sent, totals = sent only', async () => {
    await app.get(ScanDispatchService).close(tenantId, ownerId, { discard: true })
    await reserveBags('+21620003333')
    const [v1, v2, v3, v4, v5, v6] = await Promise.all(['V1', 'V2', 'V3', 'V4', 'V5', 'V6'].map(confirmedOrder))
    await prisma.order.update({ where: { id: v2! }, data: { shippingGov: 'Atlantis', shippingCity: 'Nowhere' } })
    await prisma.order.update({ where: { id: v3! }, data: { customerPhone: '123' } })
    await prisma.order.update({ where: { id: v5! }, data: { shippingAddress: '  ' } })
    await prisma.order.update({ where: { id: v6! }, data: { total: 0, shippingFee: 0 } })
    await printBatch([v1!, v2!, v3!, v4!, v5!, v6!])

    // Each scan is checked right away: green for V1, one plain reason for the others.
    const results = new Map<string, Body>()
    for (const ref of ['V1', 'V2', 'V3', 'V4', 'V5', 'V6']) {
      results.set(ref, (await scan(`#LV${ref}`)) as Body)
      expect(results.get(ref)).toMatchObject({ result: 'ok' })
    }
    const issueCode = (ref: string) => ((results.get(ref)!.item as Body).issue as Body | null)?.code ?? null
    expect(issueCode('V1')).toBeNull()
    expect(issueCode('V2')).toBe('zone')
    expect(issueCode('V3')).toBe('phone')
    expect(issueCode('V5')).toBeNull()
    expect(issueCode('V6')).toBe('cod')

    // The order list tells everybody the order sits in someone's open batch.
    const list = await owner('GET', '/orders?pageSize=100')
    const rows = list.body.items as Array<Body & { id: string; scanLock: { by: string } | null }>
    expect(rows.find((r) => r.id === v1)?.scanLock).toMatchObject({ by: 'LV Owner' })

    // An agent cancels V4 while it sits in the batch: its line turns red on the next read.
    await app.get(OrderTransitionService).transition(v4!, OrderStatus.CANCELLED, {
      tenantId,
      actorUserId: ownerId,
      source: 'system',
      reason: 'test',
    })
    expect(await issueOf(v4!)).toBe('cancelled')
    // V1's address is edited elsewhere: still sendable, but flagged (orange).
    await prisma.order.update({ where: { id: v1! }, data: { shippingAddress: '12 rue Modifiée' } })
    expect(await stateItems().then((l) => l.find((i) => i.orderId === v1)?.issue)).toMatchObject({
      code: 'changed',
      severity: 'warn',
    })

    // « Corriger » fixes V3 in place: green again.
    const fixed = await owner('PATCH', `/shipping/scan-dispatch/items/${v3}`, { customerPhone: '90111222' })
    expect(fixed.status).toBeLessThan(300)
    expect((fixed.body.item as Body).issue).toBeNull()


    // Confirm: V1 (orange), V3 (fixed) and V5 (empty street) go; the three red lines stay in the batch, untouched.
    const res = await owner('POST', '/shipping/scan-dispatch/send', { sendKey: 'k-validate' })
    expect(res.status).toBeLessThan(300)
    expect(res.body).toMatchObject({ total: 3, skipped: 3 })
    await app.get(ShipmentPrepareQueueService).processUntilIdle(String(res.body.jobId))
    for (let i = 0; i < 60; i += 1) {
      const made = await prisma.shippingManifest.count({ where: { tenantId, scanBatchId: String((await state()).batchId) } })
      if (made > 0) break
      await new Promise((r) => setTimeout(r, 100))
    }
    await app.get(ScanDispatchService).flushAudit()
    expect((await orderOf(v1!)).status).toBe(OrderStatus.READY_TO_SHIP)
    expect((await orderOf(v3!)).status).toBe(OrderStatus.READY_TO_SHIP)
    expect((await orderOf(v5!)).status).toBe(OrderStatus.READY_TO_SHIP)
    for (const id of [v2!, v6!]) expect((await orderOf(id)).status).toBe(OrderStatus.CONFIRMED)
    expect((await orderOf(v4!)).status).toBe(OrderStatus.CANCELLED)
    const after = await stateItems()
    expect(after.filter((i) => i.status === 'SENT')).toHaveLength(3)
    expect(after.filter((i) => i.status === 'SCANNED').map((i) => i.issue?.code).sort()).toEqual(
      ['cancelled', 'cod', 'zone'],
    )

    // The manifest counts the three sent orders only, never the red lines.
    const st = await state()
    const sheet = await owner('GET', `/shipping/manifests/${st.bordereaux[0]!.id}/print-data`)
    // (the day's lot of the livreur also holds the parcels of the earlier sends)
    const refs = (sheet.body.rows as Body[]).map((r) => r.ref)
    expect(refs).toEqual(expect.arrayContaining(['#LVV1', '#LVV3', '#LVV5']))
    expect(refs).not.toEqual(expect.arrayContaining(['#LVV2']))
    expect(refs).not.toEqual(expect.arrayContaining(['#LVV4']))
  })

  it('a carrier timeout never creates a parcel twice; a double click sends once; the work survives a refresh', async () => {
    await app.get(ScanDispatchService).close(tenantId, ownerId, { discard: true })
    await reserveBags('+21620004444')
    const mock = app.get(MockCarrierAdapter)
    const [t1, t2, t3] = await Promise.all(['T1', 'T2', 'T3'].map(confirmedOrder))
    // T1 loses the carrier's answer once, T3 three times (= every attempt); both parcels exist at the carrier.
    await prisma.order.update({ where: { id: t1! }, data: { shippingNotes: '[test-carrier-timeout]' } })
    await prisma.order.update({ where: { id: t3! }, data: { shippingNotes: '[test-carrier-timeout:3]', total: 100 } })
    await printBatch([t1!, t2!, t3!])
    for (const ref of ['T1', 'T2', 'T3']) expect(await scan(`#LV${ref}`)).toMatchObject({ result: 'ok' })
    const before = mock.parcelCount()

    // Refresh mid-batch: a fresh read gives back the same three lines (nothing lives in the browser).
    expect((await stateItems()).map((i) => i.orderId).sort()).toEqual([t1!, t2!, t3!].sort())

    // Double click (and a second tab): one job, one parcel per order.
    const key = { sendKey: 'k-double' }
    const [first, second] = await Promise.all([
      owner('POST', '/shipping/scan-dispatch/send', key),
      owner('POST', '/shipping/scan-dispatch/send', key),
    ])
    const third = await owner('POST', '/shipping/scan-dispatch/send', {})
    for (const r of [first, second, third]) expect(r.status).toBeLessThan(300)
    expect(second.body.jobId).toBe(first.body.jobId)
    expect(third.body.jobId).toBe(first.body.jobId)
    const batchId = String((await state()).batchId)
    expect(await prisma.shipmentPrepareJob.count({ where: { tenantId, scanBatchId: batchId } })).toBe(1)

    // The job runs on the server: T1's lost answer is retried and finds its parcel; T3 runs out of attempts.
    await app.get(ShipmentPrepareQueueService).processUntilIdle(String(first.body.jobId))
    for (let i = 0; i < 60; i += 1) {
      const job = await prisma.shipmentPrepareJob.findUniqueOrThrow({ where: { id: String(first.body.jobId) } })
      if (job.status === 'COMPLETED') break
      await new Promise((r) => setTimeout(r, 100))
    }
    await app.get(ScanDispatchService).flushAudit()
    const mid = await stateItems()
    const byId = new Map(mid.map((i) => [i.orderId, i]))
    expect(byId.get(t1!)).toMatchObject({ status: 'SENT' })
    expect(byId.get(t2!)).toMatchObject({ status: 'SENT' })
    expect(byId.get(t3!)).toMatchObject({ status: 'FAILED' })
    expect(String(byId.get(t3!)!.lastError)).toMatch(/Pas de réponse/)
    expect(String(byId.get(t3!)!.lastError)).not.toMatch(/timeout|api|payload|job/i)
    expect(mock.parcelCount() - before).toBe(3)
    const sendList = (await state()).bordereaux
    expect(sendList).toHaveLength(1)
    // The same key after the end (refresh + click again) is still the same, finished job: nothing is sent again.
    const again = await owner('POST', '/shipping/scan-dispatch/send', key)
    expect(again.body.jobId).toBe(first.body.jobId)
    expect(mock.parcelCount() - before).toBe(3)
    const sheet = await owner('GET', `/shipping/manifests/${sendList[0]!.id}/print-data`)
    const refsT = (sheet.body.rows as Body[]).map((r) => r.ref)
    expect(refsT).toEqual(expect.arrayContaining(['#LVT1', '#LVT2']))
    expect(refsT).not.toEqual(expect.arrayContaining(['#LVT3']))

    // « Terminer »: the sent lines stay in the history, the error line moves to a new, small batch.
    const closed = await owner('POST', '/shipping/scan-dispatch/close', {})
    expect(closed.body).toMatchObject({ closed: true, carried: 1 })
    const carried = await state()
    expect(carried.items.map((i) => i.orderId)).toEqual([t3!])
    expect(carried.items[0]).toMatchObject({ status: 'FAILED' })
    expect(carried.bordereaux).toEqual([])

    // Retry + confirm: the carrier already has T3's parcel, no second one is created.
    expect((await owner('POST', '/shipping/scan-dispatch/retry', { orderId: t3 })).body).toMatchObject({ reset: 1 })
    await sendAndDrain({ sendKey: 'k-retry' })
    expect((await orderOf(t3!)).status).toBe(OrderStatus.READY_TO_SHIP)
    expect((await orderOf(t3!)).trackingNumber).toMatch(/^TST/)
    expect(mock.parcelCount() - before).toBe(3)
    const last = await state()
    expect(last.bordereaux).toHaveLength(1)
    const lastSheet = await owner('GET', `/shipping/manifests/${last.bordereaux[0]!.id}/print-data`)
    // T3 joins the lot (and manifest) of the day, with the parcels already in it.
    expect((lastSheet.body.rows as Body[]).map((r) => r.ref)).toEqual(expect.arrayContaining(['#LVT3']))
  })

  it('the carrier is chosen before printing: label version, filter, one manifest per carrier, old-flow orders refused', async () => {
    await app.get(ScanDispatchService).close(tenantId, ownerId, { discard: true })
    await reserveBags('+21620005555')
    const second = await prisma.carrierAccount.create({
      data: { tenantId, carrierKey: 'test', name: 'Transporteur B', credentialsEnc: '', active: true },
    })
    const [p1, p2, p3, p4] = await Promise.all(['P1', 'P2', 'P3', 'P4'].map(confirmedOrder))

    // Confirmed orders get a carrier on their own (the only / default one) and the list says which.
    const list = await owner('GET', '/orders?pageSize=100')
    const rows = list.body.items as Array<Body & { id: string; assignedCarrier: { id: string } | null; labelStale: boolean }>
    expect(rows.find((r) => r.id === p1)?.assignedCarrier).toMatchObject({ id: expect.any(String) })

    // Change before printing: A for P1, B for P2/P3. No label to reprint yet.
    const to = async (ids: string[], id: string) =>
      owner('POST', '/shipping/orders/carrier', { orderIds: ids, carrierAccountId: id })
    expect((await to([p1!], carrierId)).body).toMatchObject({ reprint: [] })
    expect((await to([p2!, p3!], second.id)).body).toMatchObject({ changed: expect.arrayContaining([p2, p3]), reprint: [] })
    await printBatch([p1!, p2!, p3!, p4!])
    const tracking = async (id: string) => (await orderOf(id)).trackingNumber!
    const t1 = await tracking(p1!)
    const oldP4 = await tracking(p4!)

    // Changing after printing: tracking/label cleared so the new carrier creates its own parcel;
    // the old barcode no longer matches (unknown), labelStale asks for a reprint.
    expect((await to([p4!], second.id)).body).toMatchObject({ changed: [p4], reprint: [p4] })
    expect((await orderOf(p4!)).trackingNumber).toBeNull()
    const p4row = (
      (await owner('GET', '/orders?pageSize=100')).body.items as Array<Body & { id: string; labelStale: boolean }>
    ).find((r) => r.id === p4)
    expect(p4row?.labelStale).toBe(true)
    expect(await scan(oldP4)).toMatchObject({ result: 'unknown' })
    // Reprinting issues a new AL… (version bumped); scan the versioned barcode.
    await printBatch([p4!])
    const p4After = await orderOf(p4!)
    expect(p4After.trackingNumber).toMatch(/^AL/)
    expect(p4After.labelVersion).toBeGreaterThanOrEqual(2)
    expect(await scan(`${p4After.trackingNumber!}~${p4After.labelVersion}`)).toMatchObject({ result: 'ok' })

    // « Ne scanner que » B: the parcel of A is set aside, not added.
    expect((await owner('PUT', '/shipping/scan-dispatch/filter', { carrierAccountId: second.id })).status).toBeLessThan(300)
    expect(await scan(t1)).toMatchObject({ result: 'rejected', reason: 'other_carrier', carrierName: 'Transporteur test' })
    expect((await owner('PUT', '/shipping/scan-dispatch/filter', { carrierAccountId: null })).status).toBeLessThan(300)
    expect(await scan(t1)).toMatchObject({ result: 'ok' })
    expect(await scan('#LVP2')).toMatchObject({ result: 'ok' })
    const items = await stateItems()
    expect(new Map(items.map((i) => [i.orderId, (i.carrier as { id: string } | null)?.id]))).toEqual(
      new Map([[p4!, second.id], [p1!, carrierId], [p2!, second.id]]),
    )

    // One send: each group goes to its own carrier, ONE manifest per carrier.
    await sendAndDrain()
    expect((await orderOf(p1!)).carrierAccountId).toBe(carrierId)
    expect((await orderOf(p2!)).carrierAccountId).toBe(second.id)
    expect((await orderOf(p4!)).carrierAccountId).toBe(second.id)
    const after = await state()
    expect(after.bordereaux).toHaveLength(2)
    const names = await Promise.all(
      after.bordereaux.map(async (b) => (await owner('GET', `/shipping/manifests/${b.id}/print-data`)).body.carrierName),
    )
    expect(names.sort()).toEqual(['Transporteur B', 'Transporteur test'])

    // An order the OLD flow already sent (real carrier shipment) is red « Déjà envoyé », whatever its stage.
    await prisma.order.update({
      where: { id: p3! },
      data: { carrier: 'test', carrierAccountId: second.id, trackingNumber: 'OLDFLOW1', shipmentSyncedAt: new Date() },
    })
    expect(await scan('OLDFLOW1')).toMatchObject({ result: 'rejected', reason: 'sent_carrier', carrierName: 'Transporteur B' })

    // An order with no livreur at all (no account) is never a dead end: « to print » lists it as missing a livreur, and
    // printing gives it « Mes propres livreurs » (created as the default) instead of refusing.
    await prisma.carrierAccount.updateMany({ where: { tenantId }, data: { active: false } })
    const [p5] = await Promise.all(['P5'].map(confirmedOrder))
    // The confirmation hook assigns a livreur in the background (here « Mes propres livreurs », created on the spot):
    // let it settle, then put the order back in the « no livreur at all » state this case is about.
    for (let i = 0; i < 60 && !(await orderOf(p5!)).assignedCarrierAccountId; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    await prisma.carrierAccount.updateMany({ where: { tenantId }, data: { active: false } })
    await prisma.order.update({ where: { id: p5! }, data: { assignedCarrierAccountId: null } })
    const toPrintNow = (await owner('GET', '/shipping/scan-dispatch/to-print')).body as { missingCarrier?: Array<{ orderId: string }> }
    expect(toPrintNow.missingCarrier?.map((m) => m.orderId)).toContain(p5)
    const printedNoCarrier = await owner('POST', '/shipping/print-jobs/labels', { orderIds: [p5!] })
    expect(printedNoCarrier.status).toBeLessThan(300)
    const own = await prisma.carrierAccount.findFirst({ where: { tenantId, carrierKey: 'internal' } })
    expect(own).toMatchObject({ active: true, isDefault: true })
    expect((await orderOf(p5!)).assignedCarrierAccountId).toBe(own!.id)
    await prisma.carrierAccount.updateMany({ where: { tenantId, carrierKey: { not: 'internal' } }, data: { active: true } })
  })

  it('a carrier that needs its own tracking on the parcel is created BEFORE printing, and the send reuses it', async () => {
    await app.get(ScanDispatchService).close(tenantId, ownerId, { discard: true })
    await reserveBags('+21620006666')
    const first = await prisma.carrierAccount.create({
      data: {
        tenantId,
        carrierKey: 'test',
        name: 'Transporteur étiquette',
        credentialsEnc: '',
        active: true,
        settingsJson: { labelFirst: true },
      },
    })
    const q = await confirmedOrder('Q1')
    expect((await owner('POST', '/shipping/orders/carrier', { orderIds: [q], carrierAccountId: first.id })).status).toBeLessThan(300)
    const before = app.get(MockCarrierAdapter).parcelCount()
    await printBatch([q])
    const printed = await orderOf(q)
    // The parcel exists at the carrier already: its tracking (not an After Lead one) is what the label carries.
    expect(printed.trackingNumber).toMatch(/^TST/)
    expect(printed.carrierAccountId).toBe(first.id)
    expect(printed.labelPrecreatedAt).toBeTruthy()
    expect(app.get(MockCarrierAdapter).parcelCount() - before).toBe(1)
    expect(await scan(printed.trackingNumber!)).toMatchObject({ result: 'ok' })
    await sendAndDrain()
    const sent = await orderOf(q)
    expect(sent.status).toBe(OrderStatus.READY_TO_SHIP)
    expect(sent.trackingNumber).toBe(printed.trackingNumber)
    expect(app.get(MockCarrierAdapter).parcelCount() - before).toBe(1)
    await prisma.carrierAccount.update({ where: { id: first.id }, data: { active: false } })
  })

  it('the old paths never create a parcel at a carrier: only the scan send does (and manual manifests are refused)', async () => {
    const id = await confirmedOrder('OLD1')
    const order = await prisma.order.findFirstOrThrow({ where: { id }, include: { warehouse: true } })
    const svc = app.get(ShipmentService) as unknown as {
      sendCreateOnly(tenantId: string, order: unknown, carrierAccountId: string): Promise<unknown>
    }
    await expect(svc.sendCreateOnly(tenantId, order, carrierId)).rejects.toThrow(/Scanner les colis/)
    expect((await orderOf(id)).shipmentSyncedAt).toBeNull()
    // Manual manifest creation / adding is off too.
    const created = await owner('POST', '/shipping/manifests', { orderIds: [id] })
    expect(created.status).toBe(400)
    const batch = await owner('POST', '/shipping/scan/batch', { action: 'add_to_manifest', orderIds: [id] })
    expect(batch.status).toBe(400)
  })

  it('mark-printed records the print in ONE batched transaction (no interactive tx that the pooler can time out)', async () => {
    const ids = await Promise.all(['MP1', 'MP2', 'MP3'].map(confirmedOrder))
    const res = await owner('POST', '/shipping/print-jobs/labels', { orderIds: ids })
    expect(res.status).toBeLessThan(300)
    const prisma2 = app.get(ShipmentService)['prisma'] as { $transaction: (...a: unknown[]) => unknown }
    const spy = jest.spyOn(prisma2, '$transaction')
    const marked = await owner('POST', '/shipping/labels/mark-printed', { orderIds: ids })
    expect(marked.status).toBeLessThan(300)
    // The order updates + one event per order go in a single batched transaction; the only interactive one left is the
    // print-batch number (3 statements), never one INSERT per order.
    const batched = spy.mock.calls.filter(([arg]) => Array.isArray(arg))
    const interactive = spy.mock.calls.filter(([arg]) => !Array.isArray(arg))
    expect(batched).toHaveLength(1)
    expect(interactive.length).toBeLessThanOrEqual(1)
    spy.mockRestore()
    for (const id of ids) {
      const o = await orderOf(id)
      expect(o.labelPrintedAt).not.toBeNull()
      expect(o.printCount).toBeGreaterThanOrEqual(1)
    }
    const events = await prisma.orderEvent.count({ where: { orderId: { in: ids }, type: 'order.label_printed' } })
    expect(events).toBe(ids.length)
  })

  it('label: the matricule fiscal is off the Expéditeur block by default, and only travels when the setting is on', async () => {
    const [id] = await Promise.all(['TX1'].map(confirmedOrder))
    const settingsNow = await owner('GET', '/shipping/settings')
    expect(settingsNow.body.showTaxIdOnLabel).toBe(false)
    const off = await owner('POST', '/shipping/print-jobs/labels', { orderIds: [id] })
    expect(off.status).toBeLessThan(300)
    type LabelsBody = { data: { showTaxId: boolean; sender: { mf: string } } }
    expect((off.body as LabelsBody).data.showTaxId).toBe(false)
    expect((off.body as LabelsBody).data.sender.mf).toBe('')
    expect(JSON.stringify(off.body)).not.toContain('1234567/A/M/000')

    expect((await owner('PATCH', '/shipping/settings', { showTaxIdOnLabel: true })).status).toBeLessThan(300)
    const on = await owner('POST', '/shipping/print-jobs/labels', { orderIds: [id] })
    expect((on.body as LabelsBody).data.showTaxId).toBe(true)
    expect((on.body as LabelsBody).data.sender.mf).toBe('1234567/A/M/000')
    expect((await owner('PATCH', '/shipping/settings', { showTaxIdOnLabel: false })).status).toBeLessThan(300)
  })

  it('backfill: orders confirmed before the carrier feature get the workspace carrier; nothing else is touched', async () => {
    const [a, b] = await Promise.all(['BF1', 'BF2'].map(confirmedOrder))
    // The confirmation assigns the carrier in the background: let it land first, then strip it (the pre-feature state).
    for (let i = 0; i < 40; i += 1) {
      const n = await prisma.order.count({ where: { id: { in: [a!, b!] }, assignedCarrierAccountId: { not: null } } })
      if (n === 2) break
      await new Promise((r) => setTimeout(r, 100))
    }
    await prisma.order.updateMany({ where: { id: { in: [a!, b!] } }, data: { assignedCarrierAccountId: null } })
    const backfill = app.get(OrderCarrierBackfillService)
    // The report (dry run) lists them and writes nothing.
    const plan = await backfill.plan(tenantId)
    expect(plan.eligible).toBeGreaterThanOrEqual(2)
    expect(Object.values(plan.byCarrier).reduce((n, c) => n + c, 0)).toBe(plan.eligible - plan.unresolved)
    expect((await orderOf(a!)).assignedCarrierAccountId).toBeNull()
    expect(await backfill.backfillTenant(tenantId)).toBeGreaterThanOrEqual(2)
    expect((await orderOf(a!)).assignedCarrierAccountId).not.toBeNull()
    expect((await orderOf(b!)).assignedCarrierAccountId).not.toBeNull()
    // Idempotent: a second pass has nothing left to do.
    expect(await backfill.backfillTenant(tenantId)).toBe(0)
  })

  it('« Scan obligatoire avant envoi » OFF: all printed labels can be added without scanning', async () => {
    const off = await owner('PATCH', '/shipping/settings', { verifyLabelsByScan: false })
    expect(off.status).toBeLessThan(300)
    await app.get(ScanDispatchService).close(tenantId, ownerId)
    const j = await confirmedOrder('J2')
    const k = await confirmedOrder('K2')
    await printBatch([j, k])
    const added = await owner('POST', '/shipping/scan-dispatch/add-printed')
    expect(added.body).toMatchObject({ added: expect.any(Number) })
    const st = await state()
    expect(st.items.map((i) => i.orderId)).toEqual(expect.arrayContaining([j, k]))
    await owner('PATCH', '/shipping/settings', { verifyLabelsByScan: true })
  })

  it('short label code: AL + number + version letter, scanned as typed by an AZERTY scanner; « à imprimer » excludes printed labels; a stale version letter is red', async () => {
    await app.get(ScanDispatchService).close(tenantId, ownerId, { discard: true })
    await reserveBags('+21620007777')
    const second = await prisma.carrierAccount.create({
      data: { tenantId, carrierKey: 'test', name: 'Transporteur C', credentialsEnc: '', active: true },
    })
    const numbered = async (n: string, externalNumber: string) => {
      const id = await confirmedOrder(n)
      await prisma.order.update({ where: { id }, data: { externalNumber } })
      return id
    }
    const x1 = await numbered('S1', '#2055')
    const x2 = await numbered('S2', '#2056')
    // Two orders sharing a number cannot share a short code: both fall back to the id-based one (letters + digits).
    const c1 = await numbered('S3', '#2077')
    const c2 = await numbered('S4', '2077')

    // « À imprimer »: everything confirmed and not printed yet, no selection needed.
    const toPrint = async () =>
      (await owner('GET', '/shipping/scan-dispatch/to-print')).body as Body & { orderIds: string[]; newCount: number }
    expect((await toPrint()).orderIds).toEqual(expect.arrayContaining([x1, x2, c1, c2]))

    const printed = await owner('POST', '/shipping/print-jobs/labels', { orderIds: [x1, x2, c1, c2] })
    expect(printed.status).toBeLessThan(300)
    const codes = new Map(
      ((printed.body.data as Body).labels as Array<{ orderId: string; barcodeCode: string }>).map((l) => [l.orderId, l.barcodeCode]),
    )
    expect(codes.get(x1)).toBe('AL2055A')
    expect(codes.get(x2)).toBe('AL2056A')
    for (const id of [c1, c2]) expect(codes.get(id)).toMatch(/^ALX[0-9A-Z]{7}A$/)
    expect(codes.get(c1)).not.toBe(codes.get(c2))
    expect((await owner('POST', '/shipping/labels/mark-printed', { orderIds: [x1, x2, c1, c2] })).status).toBeLessThan(300)
    const after = (await toPrint()).orderIds
    for (const id of [x1, x2, c1, c2]) expect(after).not.toContain(id)

    // Scans: as printed, lower case, and as an AZERTY scanner types the digits (prefix + CR ignored).
    expect(await scan(']C0AL\u00e9\u00e0((A\r')).toMatchObject({ result: 'ok' }) // AL2055A typed on AZERTY
    expect(await scan('al2055a')).toMatchObject({ result: 'duplicate' })
    expect(await scan(codes.get(c1)!)).toMatchObject({ result: 'ok' })

    // A carrier change after printing makes version B the valid one: the old A label is red, the reprinted B is accepted.
    expect((await owner('POST', '/shipping/orders/carrier', { orderIds: [x2], carrierAccountId: second.id })).body).toMatchObject({ reprint: [x2] })
    expect((await toPrint()).orderIds).toContain(x2)
    await app.get(ScanDispatchService).close(tenantId, ownerId, { discard: true })
    expect(await scan('AL2056A')).toMatchObject({ result: 'rejected', reason: 'label_stale' })
    await printBatch([x2])
    expect(await scan('AL2056B')).toMatchObject({ result: 'ok' })
  })

  it('the QR link of the label is accepted like its barcode (any host), an old label QR is stale, another workspace\'s QR is told apart', async () => {
    await app.get(ScanDispatchService).close(tenantId, ownerId, { discard: true })
    await reserveBags('+21620008888')
    const second = await prisma.carrierAccount.create({
      data: { tenantId, carrierKey: 'test', name: 'Transporteur D', credentialsEnc: '', active: true },
    })
    const q1 = await confirmedOrder('Q1')
    const q2 = await confirmedOrder('Q2')
    const printed = await owner('POST', '/shipping/print-jobs/labels', { orderIds: [q1, q2] })
    expect(printed.status).toBeLessThan(300)
    const labels = (printed.body.data as Body).labels as Array<{ orderId: string; qrUrl: string; barcodeCode: string }>
    const qr = new Map(labels.map((l) => [l.orderId, l.qrUrl]))
    // The QR is the public link + the label version, like the barcode.
    expect(qr.get(q1)).toMatch(/\/s\/[A-Za-z0-9_-]{16,}\?v=1$/)
    expect((await owner('POST', '/shipping/labels/mark-printed', { orderIds: [q1, q2] })).status).toBeLessThan(300)

    // Camera / scanner reads the QR: same answer as the barcode, whatever the host.
    const q1Url = qr.get(q1)!
    const otherHost = q1Url.replace(/^https?:\/\/[^/]+/, 'https://old-domain.example')
    expect(await scan(q1Url)).toMatchObject({ result: 'ok', item: { orderId: q1 } })
    expect(await scan(otherHost)).toMatchObject({ result: 'duplicate', orderId: q1 })
    // The same order by its barcode: still the same line (a duplicate), not a second one.
    expect(await scan(labels.find((l) => l.orderId === q1)!.barcodeCode)).toMatchObject({ result: 'duplicate', orderId: q1 })

    // Not ours / unreadable: unknown, the screen shows « Code non reconnu » (never the link as the message).
    expect(await scan('https://example.com/some/page')).toMatchObject({ result: 'unknown' })
    expect(await scan(`https://app.afterlead.io/s/${'x'.repeat(32)}`)).toMatchObject({ result: 'unknown' })
    expect((await scan('https://example.com/some/page')).reason).toBeUndefined()

    // A well-formed QR of ANOTHER workspace.
    const foreignTenant = await prisma.tenant.create({ data: { name: `Foreign ${stamp}`, slug: `foreign-${stamp}` } })
    const foreignOrder = await prisma.order.create({
      data: {
        tenantId: foreignTenant.id,
        source: 'manual',
        externalId: `fo-${stamp}`,
        externalNumber: '#FO1',
        status: OrderStatus.CONFIRMED,
        currency: 'TND',
        total: 10,
        customerName: 'Autre',
        customerPhone: '+21690000000',
        lines: [],
      },
    })
    try {
      const foreign = await app.get(ScanTokenService).ensureForPrint(foreignTenant.id, foreignOrder.id)
      expect(await scan(foreign.url)).toMatchObject({ result: 'unknown', reason: 'other_workspace' })
      const verify = await owner('POST', '/shipping/scan/verify', { raw: foreign.url, context: 'pack' })
      expect(verify.body).toMatchObject({ verification: 'other_workspace' })
      expect(JSON.stringify(verify.body)).not.toContain('Autre')
    } finally {
      await prisma.orderScanToken.deleteMany({ where: { tenantId: foreignTenant.id } })
      await prisma.order.deleteMany({ where: { tenantId: foreignTenant.id } })
      await prisma.tenant.delete({ where: { id: foreignTenant.id } })
    }

    // The other screens read the same QR: « Manifestes » / « Retours » (verify) and the global scanner.
    const q2Url = qr.get(q2)!
    expect(((await owner('POST', '/shipping/scan/verify', { raw: q2Url, context: 'manifest' })).body as Body).orderId).toBe(q2)
    expect(((await owner('POST', '/shipping/scan/returns/verify', { raw: q2Url })).body as Body).orderId).toBe(q2)
    const resolved = await owner('POST', '/scan/resolve', { raw: q2Url, context: 'default' })
    expect(resolved.body).toMatchObject({ kind: 'order', orderId: q2 })
    const lookup = await owner('GET', `/orders/lookup?code=${encodeURIComponent(q2Url)}`)
    expect(lookup.body).toMatchObject({ kind: 'found', labelStale: false })

    // A livreur change after printing: the old sticker's QR (and barcode) is stale, the reprint is accepted.
    expect((await owner('POST', '/shipping/orders/carrier', { orderIds: [q2], carrierAccountId: second.id })).body).toMatchObject({ reprint: [q2] })
    expect(await scan(q2Url)).toMatchObject({ result: 'rejected', reason: 'label_stale', orderId: q2 })
    expect(((await owner('POST', '/shipping/scan/verify', { raw: q2Url, context: 'manifest' })).body as Body).verification).toBe('label_stale')
    expect((await owner('POST', '/scan/resolve', { raw: q2Url, context: 'default' })).body).toMatchObject({ kind: 'label_stale' })
    expect((await owner('GET', `/orders/lookup?code=${encodeURIComponent(q2Url)}`)).body).toMatchObject({ kind: 'found', labelStale: true })
    const reprinted = await owner('POST', '/shipping/print-jobs/labels', { orderIds: [q2] })
    const newUrl = ((reprinted.body.data as Body).labels as Array<{ qrUrl: string }>)[0]!.qrUrl
    expect(newUrl).toMatch(/\?v=2$/)
    expect((await owner('POST', '/shipping/labels/mark-printed', { orderIds: [q2] })).status).toBeLessThan(300)
    expect(await scan(newUrl)).toMatchObject({ result: 'ok', item: { orderId: q2 } })
  })

  it('API carrier (Shipper/Intigo) with AL… tracking only: scan refused (no_carrier_ref)', async () => {
    await app.get(ScanDispatchService).close(tenantId, ownerId, { discard: true })
    await reserveBags('+21620009291')
    const shipperCarrier = await prisma.carrierAccount.create({
      data: { tenantId, carrierKey: 'shipper', name: 'Shipper AL', credentialsEnc: 'x', active: true },
    })
    const id = await confirmedOrder('ALN')
    const assigned = await owner('POST', '/shipping/orders/carrier', {
      orderIds: [id],
      carrierAccountId: shipperCarrier.id,
    })
    expect(assigned.status).toBeLessThan(300)
    await printBatch([id])
    // Print leaves a provisional AL…; API carriers must not be scanned until a real NID exists.
    const o = await orderOf(id)
    expect(o.trackingNumber).toMatch(/^AL/)
    expect(await scan(o.trackingNumber!)).toMatchObject({ result: 'rejected', reason: 'no_carrier_ref' })
    await app.get(ScanDispatchService).close(tenantId, ownerId, { discard: true })
    await prisma.carrierAccount.update({ where: { id: shipperCarrier.id }, data: { active: false } })
  })

  it('Shipper delivery only: a product not created on Shipper is red at the scan (named), nothing is sent; linked → green', async () => {
    await app.get(ScanDispatchService).close(tenantId, ownerId, { discard: true })
    await reserveBags('+21620009292')
    const shipperCarrier = await prisma.carrierAccount.create({
      data: { tenantId, carrierKey: 'shipper', name: 'Shipper', credentialsEnc: 'x', active: true },
    })
    const account = await prisma.fulfillmentAccount.create({
      data: {
        tenantId,
        provider: 'shipper',
        name: 'Shipper',
        credentialsEnc: 'enc:x',
        serviceMode: 'DELIVERY_ONLY',
        divisionsJson: { level1: [], level2: [] },
      },
    })
    await prisma.variant.update({ where: { id: variantId }, data: { sku: `LV-${stamp}` } })
    const id = await confirmedOrder('SH')
    const assigned = await owner('POST', '/shipping/orders/carrier', { orderIds: [id], carrierAccountId: shipperCarrier.id })
    expect(assigned.status).toBeLessThan(300)
    await printBatch([id])
    // Simulate a successful Shipper create-at-print (real barcode + labelPrecreatedAt) so the scan
    // can check product mapping — without labelPrecreatedAt, scan would refuse as « already sent ».
    await prisma.order.update({
      where: { id },
      data: {
        trackingNumber: `SHP-${stamp}`,
        carrierRef: `SHP-${stamp}`,
        carrier: 'shipper',
        carrierAccountId: shipperCarrier.id,
        shipmentSyncedAt: new Date(),
        labelPrecreatedAt: new Date(),
      },
    })

    const red = (await scan(`SHP-${stamp}`)) as Body
    expect(red).toMatchObject({ result: 'ok' })
    expect((red.item as Body).issue).toMatchObject({ code: 'shipper_product', severity: 'error' })
    expect((((red.item as Body).issue as Body).product as string)).toContain('Sac')
    // The red line is never sent.
    const blocked = await owner('POST', '/shipping/scan-dispatch/send', {})
    expect(blocked.status).toBeGreaterThanOrEqual(400)

    // Linked on Shipper (by SKU or by hand): the same line is green on the next read.
    await prisma.fulfillmentProductMapping.create({
      data: { accountId: account.id, externalVariantId: 'ext-sac', externalSku: `LV-${stamp}`, variantId },
    })
    const after = (await state()).items.find((i) => i.orderId === id) as Body | undefined
    expect(after?.issue ?? null).toBeNull()

    await app.get(ScanDispatchService).close(tenantId, ownerId, { discard: true })
    await prisma.fulfillmentAccount.delete({ where: { id: account.id } })
    await prisma.carrierAccount.update({ where: { id: shipperCarrier.id }, data: { active: false } })
  })

  it('carrier preview for the confirmation screen: the carrier an order will go to and whether it needs a délégation', async () => {
    const id = await confirmedOrder('PV')
    const res = await owner('GET', `/shipping/orders/${id}/carrier-preview`)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ carrierId: expect.any(String), requireDelegation: true })
    await owner('PATCH', `/shipping/accounts/${String(res.body.carrierId)}`, { requireDelegation: false })
    const off = await owner('GET', `/shipping/orders/${id}/carrier-preview`)
    expect(off.body).toMatchObject({ requireDelegation: false })
    expect((await owner('GET', '/shipping/orders/does-not-exist/carrier-preview')).status).toBe(404)
  })

  it('manual order: the delivery fee is prefilled from the livreur tariff, never 0', async () => {
    // The livreur's tariff wins: a Tunis delivery costs what the tariff says.
    const fromLivreur = await owner('GET', '/shipping/tariffs/default-fee?governorate=Tunis')
    expect(fromLivreur.status).toBe(200)
    expect(Number(fromLivreur.body.fee)).toBeGreaterThan(0)
    expect(['livreur', 'workspace']).toContain(fromLivreur.body.source)
    // A store with its own fee overrides everything.
    const store = await prisma.boutique.create({
      data: { tenantId, name: `Fee ${stamp}`, shippingFeeOverride: 9.5 },
      select: { id: true },
    })
    const fromStore = await owner('GET', `/shipping/tariffs/default-fee?boutiqueId=${store.id}&governorate=Tunis`)
    expect(fromStore.body).toMatchObject({ fee: 9.5, source: 'store' })
    await prisma.boutique.delete({ where: { id: store.id } })
  })
})
