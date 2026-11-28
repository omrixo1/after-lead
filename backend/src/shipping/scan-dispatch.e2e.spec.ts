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
import { ShipmentPrepareQueueService } from './shipment-prepare-queue.service'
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
 * « À étiqueter » → scan → send to the carrier → bordereau (PARCEL_ONLY), on the sandbox « test » carrier:
 * print keeps À étiqueter, the scan builds a draft batch, the send creates one shipment per order (never twice),
 * the orders move to « Prêt à expédier » with their tracking, failures stay in the batch, one bordereau per send.
 */
describe('Scan → send → bordereau (PARCEL_ONLY)', () => {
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
        shippingCity: 'Tunis',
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

  /** Print = bordereau + mark-printed (what the app does after the print dialog). */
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
          carriers: Array<{ id: string; testMode: boolean }>
        },
    )

  /** Sends the batch and runs the background job to its end (cron does this in production). */
  async function sendAndDrain(path: 'send' | 'retry', body: Body = {}) {
    const res = await owner('POST', `/shipping/scan-dispatch/${path}`, { carrierAccountId: carrierId, ...body })
    expect(res.status).toBeLessThan(300)
    const jobId = String(res.body.jobId)
    await app.get(ShipmentPrepareQueueService).processUntilIdle(jobId)
    // The bordereau is created when the job completes (possibly by the 50 ms kick): wait for it.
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

  async function reserveBags() {
    const packer = await owner('POST', '/team/employees', { fullName: 'Prep LV', phone: '+21620002222' })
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

  it('print → scan 2 of 3 → missing shows 1 → send → 2 ready with tracking + one bordereau', async () => {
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
    expect(empty.carriers).toEqual([expect.objectContaining({ id: carrierId, testMode: true })])
    expect(empty.carrierAccountId).toBe(carrierId)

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
    await sendAndDrain('send')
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

    // 8 · One bordereau BRD-YYYYMMDD-001 with the two orders, 2 parcels, COD total.
    const after = await state()
    expect(after.items.map((i) => i.status)).toEqual(['SENT', 'SENT'])
    expect(after.bordereaux).toHaveLength(1)
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis' }).format(new Date()).replace(/-/g, '')
    expect(after.bordereaux[0]).toMatchObject({ code: `BRD-${day}-001`, orderCount: 2 })
    const sheet = await owner('GET', `/shipping/manifests/${after.bordereaux[0]!.id}/print-data`)
    expect(sheet.status).toBeLessThan(300)
    expect(sheet.body).toMatchObject({
      code: `BRD-${day}-001`,
      carrierName: 'Transporteur test',
      totalParcels: 2,
      totalCod: '54.000 TND',
      bordereau: { totalPieces: 2 },
    })
    expect((sheet.body.rows as Body[]).map((r) => r.parcels)).toEqual([1, 1])
    const listed = await owner('GET', '/shipping/scan-dispatch/bordereaux')
    expect((listed.body.items as Body[]).map((i) => i.code)).toEqual([`BRD-${day}-001`])

    // 9 · Idempotent: sending an order already at the carrier reuses its shipment (no second parcel).
    const again = await app.get(ShipmentService).sendScannedOrder(tenantId, a!, {
      carrierAccountId: carrierId,
      actorUserId: ownerId,
    })
    expect(again).toMatchObject({ trackingNumber: sentA.trackingNumber, created: false })
    expect((await orderOf(a!)).trackingNumber).toBe(sentA.trackingNumber)

    // 10 · Activity: scan, send and bordereau are in the order's history.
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

    // 10b · Printing the bordereau is written to the history of each order on it.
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

    await sendAndDrain('send')
    const mid = await state()
    const byId = new Map(mid.items.map((i) => [i.orderId, i]))
    expect(byId.get(g)).toMatchObject({ status: 'SENT' })
    expect(byId.get(h)).toMatchObject({ status: 'FAILED', lastError: 'Refus simulé (transporteur test)' })
    expect((await orderOf(g)).status).toBe(OrderStatus.READY_TO_SHIP)
    expect((await orderOf(h)).status).toBe(OrderStatus.CONFIRMED)
    expect(mid.bordereaux.map((b) => b.orderCount)).toEqual([1])

    // The failed line cannot be removed while sending, but can be while failed; fix it and retry.
    await prisma.order.update({ where: { id: h }, data: { shippingNotes: null } })
    await sendAndDrain('retry', { orderId: h })
    const end = await state()
    expect(end.items.map((i) => i.status)).toEqual(['SENT', 'SENT'])
    expect((await orderOf(h)).status).toBe(OrderStatus.READY_TO_SHIP)
    expect((await orderOf(h)).trackingNumber).toMatch(/^TST/)
    // One bordereau per send: the retry has its own (the failed order was not on the first one).
    expect(end.bordereaux.map((b) => b.orderCount)).toEqual([1, 1])
    await app.get(ScanDispatchService).flushAudit()
    const failedLog = await prisma.auditLog.findFirst({
      where: { tenantId, entityId: h, summaryKey: 'activity.action.shipping.send.failed' },
    })
    expect(failedLog).toBeTruthy()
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
})
