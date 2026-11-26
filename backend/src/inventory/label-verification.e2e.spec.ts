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
import { LabelVerificationService } from './label-verification.service'
import { WmsLocationService } from './wms-location.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'LabelVer!2026Aa'
const ownerEmail = `lv.owner.${stamp}@example.com`

type Body = Record<string, unknown>

/**
 * Label verification gate: printing keeps « À étiqueter » and makes a batch; the scan moves the order to
 * « Prêt à expédier » (or refuses it with the reason); « Vérifier par scan » OFF moves it at print time.
 */
describe('Label verification scan (PARCEL_ONLY)', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let warehouseId = ''
  let defaultLocId = ''
  let ownerToken = ''
  let ownerId = ''
  let workerId = ''
  let variantId = ''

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
    return marked.body as { updated: number; batch: { id: string; number: number; orderCount: number } | null; verifyByScan: boolean; movedToReady: number }
  }
  const statusOf = async (id: string) => (await prisma.order.findUniqueOrThrow({ where: { id } })).status
  const trackingOf = async (id: string) => (await prisma.order.findUniqueOrThrow({ where: { id } })).trackingNumber!
  const scan = (barcode: string, batchId: string | null) =>
    owner('POST', '/inventory/wms/etiquetage/verify/scan', { barcode, batchId }).then((r) => r.body as Body & { progress: { scanned: number; total: number } })

  it('print keeps À étiqueter and creates numbered batches; the scan is the gate', async () => {
    const packer = await owner('POST', '/inventory/wms/handouts/workers', { name: 'Prep LV', phone: '+21620002222' })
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

    const [a, b, c, d, e, f] = await Promise.all(['A', 'B', 'C', 'D', 'E', 'F'].map(confirmedOrder))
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

    // 1 · Printing: stage unchanged, « Lot #1 », printCount 1.
    const first = await printBatch([a!, b!, c!, d!])
    expect(first).toMatchObject({ updated: 4, verifyByScan: true, movedToReady: 0 })
    expect(first.batch).toMatchObject({ number: 1, orderCount: 4 })
    for (const id of [a!, b!, c!, d!]) expect(await statusOf(id)).toBe(OrderStatus.CONFIRMED)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: a! } })).printCount).toBe(1)

    // 2 · Reprint A alone: new batch, printCount 2.
    const second = await printBatch([a!])
    expect(second.batch).toMatchObject({ number: 2, orderCount: 1 })
    expect((await prisma.order.findUniqueOrThrow({ where: { id: a! } })).printCount).toBe(2)

    const third = await printBatch([e!])
    expect(third.batch).toMatchObject({ number: 3 })

    const list = await owner('GET', '/inventory/wms/etiquetage/verify/batches')
    expect((list.body.items as Body[]).map((i) => i.number)).toEqual([3, 2, 1])

    const batch1 = first.batch!.id

    // 3 · OK: moves to Prêt à expédier, tells the packer the bag format.
    const ok = await scan(await trackingOf(b!), batch1)
    expect(ok).toMatchObject({ result: 'ok', orderId: b!, progress: { scanned: 1, total: 4 } })
    expect((ok.bags as Body[])[0]).toMatchObject({ packQty: 1, qty: 1 })
    expect(ok.titles).toEqual(['Sac LV'])
    expect(await statusOf(b!)).toBe(OrderStatus.READY_TO_SHIP)

    // 4 · Duplicate label: no change, tells when.
    const dup = await scan(await trackingOf(b!), batch1)
    expect(dup).toMatchObject({ result: 'duplicate', orderId: b! })
    expect(typeof dup.scannedAt).toBe('string')
    expect(await statusOf(b!)).toBe(OrderStatus.READY_TO_SHIP)

    // 5 · Refusals: nothing changes.
    expect(await scan('NOPE-0000', batch1)).toMatchObject({ result: 'unknown', barcode: 'NOPE-0000' })
    expect(await scan(await trackingOf(e!), batch1)).toMatchObject({ result: 'rejected', reason: 'not_in_batch', batchNumbers: [3] })
    expect(await statusOf(e!)).toBe(OrderStatus.CONFIRMED)
    expect(await scan('#LVF', batch1)).toMatchObject({ result: 'rejected', reason: 'not_printed' })
    expect(await scan('#LVG', batch1)).toMatchObject({ result: 'rejected', reason: 'stage' })
    await app.get(OrderTransitionService).transition(d!, OrderStatus.CANCELLED, {
      tenantId,
      actorUserId: ownerId,
      source: 'system',
      reason: 'test',
    })
    expect(await scan(await trackingOf(d!), batch1)).toMatchObject({ result: 'rejected', reason: 'cancelled' })

    // 6 · « Toutes les étiquettes imprimées »: any batch is fine.
    expect(await scan(await trackingOf(e!), null)).toMatchObject({ result: 'ok', orderId: e! })

    // 7 · Terminer: A (reprinted, never scanned) and C are missing from batch 1; D is cancelled so not expected.
    const missing = await owner('GET', `/inventory/wms/etiquetage/verify/missing?batchId=${batch1}`)
    expect((missing.body.items as Body[]).map((i) => i.orderId).sort()).toEqual([a!, c!].sort())
    const progress = await owner('GET', `/inventory/wms/etiquetage/verify/progress?batchId=${batch1}`)
    expect(progress.body).toEqual({ scanned: 1, total: 3 })
    const left = await owner('POST', '/inventory/wms/etiquetage/verify/leave', { orderIds: [c!] })
    expect(left.body).toEqual({ left: 1 })
    expect(await statusOf(c!)).toBe(OrderStatus.CONFIRMED)

    // 8 · Every scan is in the order's activity (who, when, result).
    await app.get(LabelVerificationService).flushAudit()
    const logs = await prisma.auditLog.findMany({
      where: { tenantId, action: 'shipping.label_scan', entityId: b! },
      orderBy: { occurredAt: 'asc' },
    })
    expect(logs.map((l) => l.summaryKey)).toEqual([
      'activity.action.shipping.label_scan.ok',
      'activity.action.shipping.label_scan.duplicate',
    ])
    expect(logs[0]).toMatchObject({ actorUserId: ownerId, entityType: 'Order', entityRef: '#LVB' })
    const refused = await prisma.auditLog.findMany({ where: { tenantId, action: 'shipping.label_scan', entityId: null } })
    expect(refused.map((l) => l.summaryKey)).toContain('activity.action.shipping.label_scan.unknown')
    const leftLog = await prisma.auditLog.findFirst({ where: { tenantId, action: 'shipping.label_scan', entityId: c! , summaryKey: 'activity.action.shipping.label_scan.left' } })
    expect(leftLog).toBeTruthy()

    // 9 · Refused scans never touched the other orders.
    expect(await statusOf(f!)).toBe(OrderStatus.CONFIRMED)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: pending.id } })).status).toBe(OrderStatus.PENDING)
  })

  it('« Vérifier par scan » OFF: printing moves the orders straight to Prêt à expédier', async () => {
    const off = await owner('PATCH', '/shipping/settings', { verifyLabelsByScan: false })
    expect(off.status).toBeLessThan(300)
    expect(off.body.verifyByScan ?? off.body.verifyLabelsByScan).toBe(false)
    const h = await confirmedOrder('H')
    const result = await printBatch([h])
    expect(result).toMatchObject({ updated: 1, verifyByScan: false, movedToReady: 1 })
    expect(result.batch).toMatchObject({ orderCount: 1 })
    expect(await statusOf(h)).toBe(OrderStatus.READY_TO_SHIP)
    await owner('PATCH', '/shipping/settings', { verifyLabelsByScan: true })
  })
})
