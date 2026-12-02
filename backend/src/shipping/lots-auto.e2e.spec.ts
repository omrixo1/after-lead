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
process.env.MOCK_CARRIER_TENANTS = `la-${stamp}`
const password = 'LabelVer!2026Aa'
const ownerEmail = `la.owner.${stamp}@example.com`

type Body = Record<string, unknown>

/**
 * Lots = manifests: one per livreur and per day, created by the sends from « Expédier » (no closing, no
 * capacity, no manual setup). « Remis au livreur » hands the whole lot over; missing parcels move to the next lot.
 */
describe('Lots: automatic per livreur and day', () => {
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

    tenantId = (await prisma.tenant.create({ data: { name: `LA ${stamp}`, slug: `la-${stamp}` } })).id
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
        tradeName: 'LA Test SARL',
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
        fullName: 'LA Owner',
      },
    })
    ownerId = ownerUser.id
    await prisma.membership.create({
      data: { userId: ownerId, tenantId, role: MembershipRole.OWNER },
    })

    warehouseId = (
      await prisma.warehouse.create({
        data: { tenantId, name: 'Entrepôt LA', code: `LA-${stamp}`, isDefault: true },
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
          sku: `LA-${stamp}`,
          barcode: `LA${stamp}`,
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
    await prisma.shipmentLotScanToken.deleteMany({ where: { lot: { tenantId } } })
    await prisma.shipmentLot.deleteMany({ where: { tenantId } })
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
        externalId: `la-${stamp}-${n}`,
        externalNumber: `#LA${n}`,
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

  async function reserveBags(phone = `+2162${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`) {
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


  const lotOf = async (id: string) => (await orderOf(id)).lotId
  /** Confirmed order (livreur: the default A, or B), printed, scanned and sent: it goes into the day's lot of its livreur. */
  async function sendOrders(refs: string[], toCarrierId?: string) {
    const ids = await Promise.all(refs.map(confirmedOrder))
    if (toCarrierId) {
      const changed = await owner('POST', '/shipping/orders/carrier', { orderIds: ids, carrierAccountId: toCarrierId })
      expect(changed.body).toMatchObject({ changed: ids })
    }
    await printBatch(ids)
    for (const r of refs) expect(await scan(`#LA${r}`)).toMatchObject({ result: 'ok' })
    await sendAndDrain()
    // Close the batch (the page does it with « Terminer »): the next send starts a fresh one.
    await owner('POST', '/shipping/scan-dispatch/close', {})
    return ids
  }
  type LotView = {
    id: string
    ref: string
    status: string
    carrierAccountId: string
    carrierName: string
    day: string
    orderCount: number
    totalCod: number
    manifestId: string | null
  }
  const lots = async () => ((await owner('GET', '/shipping/lots')).body.items as LotView[]).filter((l) => l.status !== 'CANCELLED')
  const sheetRefs = async (lotId: string) => {
    const b = await owner('POST', `/shipping/lots/${lotId}/bordereau`)
    expect(b.status).toBeLessThan(300)
    const sheet = await owner('GET', `/shipping/manifests/${String(b.body.manifestId)}/print-data`)
    expect(sheet.status).toBeLessThan(300)
    return { sheet: sheet.body, refs: (sheet.body.rows as Body[]).map((r) => String(r.ref)).sort() }
  }

  it('sends create one lot per livreur and day by themselves; manifest = the lot; hand over moves the lot to En livraison', async () => {
    await reserveBags()
    const second = await prisma.carrierAccount.create({
      data: { tenantId, carrierKey: 'test', name: 'Livreur B', credentialsEnc: '', active: true },
    })

    // 2 parcels to A (default livreur), 1 to B, sent together.
    const idsA = await Promise.all(['A1', 'A2'].map(confirmedOrder))
    const idsB = await Promise.all(['B1'].map(confirmedOrder))
    await owner('POST', '/shipping/orders/carrier', { orderIds: idsB, carrierAccountId: second.id })
    const all = [...idsA, ...idsB]
    await printBatch(all)
    for (const r of ['A1', 'A2', 'B1']) expect(await scan(`#LA${r}`)).toMatchObject({ result: 'ok' })
    expect(await lots()).toHaveLength(0)
    await sendAndDrain()

    // → two lots, created by themselves, one per livreur, dated today (Tunis).
    const created = await lots()
    expect(created).toHaveLength(2)
    const lotA = created.find((l) => l.carrierAccountId === carrierId)!
    const lotB = created.find((l) => l.carrierAccountId === second.id)!
    expect(lotA).toMatchObject({ orderCount: 2, carrierName: 'Transporteur test', status: 'OPEN' })
    expect(lotB).toMatchObject({ orderCount: 1, carrierName: 'Livreur B' })
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis' }).format(new Date())
    expect(lotA.day).toBe(today)
    for (const id of idsA) expect(await lotOf(id)).toBe(lotA.id)
    expect(await lotOf(idsB[0]!)).toBe(lotB.id)

    // The orders list tells the lot (livreur, day, manifest) so the page can group by it.
    const row = ((await owner('GET', '/orders?pageSize=100')).body.items as Array<Body & { id: string; lot: Body | null }>).find((r) => r.id === idsA[0])
    expect(row?.lot).toMatchObject({ id: lotA.id, carrierAccountId: carrierId, day: today })

    // The manifest of a lot lists exactly its parcels (carrier name, totals), the other lot's stay apart.
    const a = await sheetRefs(lotA.id)
    expect(a.refs).toEqual(['#LAA1', '#LAA2'])
    expect(a.sheet).toMatchObject({ carrierName: 'Transporteur test', totalParcels: 2, totalCod: '54,000 TND' })
    const b = await sheetRefs(lotB.id)
    expect(b.refs).toEqual(['#LAB1'])
    expect(b.sheet).toMatchObject({ carrierName: 'Livreur B', totalParcels: 1 })

    // A later send of the same day to the same livreur is added to its lot (no second lot).
    const [a3] = await sendOrders(['A3'])
    expect(await lotOf(a3!)).toBe(lotA.id)
    expect((await lots()).filter((l) => l.carrierAccountId === carrierId)).toHaveLength(1)
    expect((await sheetRefs(lotA.id)).refs).toEqual(['#LAA1', '#LAA2', '#LAA3'])

    // The livreur of a parcel already sent cannot be changed.
    const tryChange = await owner('POST', '/shipping/orders/carrier', { orderIds: [idsA[0]], carrierAccountId: second.id })
    expect(tryChange.body).toMatchObject({ changed: [], skipped: [{ orderId: idsA[0], reason: 'sent' }] })
    expect(await lotOf(idsA[0]!)).toBe(lotA.id)

    // A parcel missing at pickup leaves the lot: still « Prêt à expédier », in the next lot of its livreur.
    const removed = await owner('POST', `/shipping/lots/${lotA.id}/remove`, { orderIds: [idsA[1]] })
    expect(removed.status).toBeLessThan(300)
    expect(removed.body).toMatchObject({ moved: 1 })
    const nextLotId = String(removed.body.lotId)
    expect(nextLotId).not.toBe(lotA.id)
    expect(await lotOf(idsA[1]!)).toBe(nextLotId)
    expect((await orderOf(idsA[1]!)).status).toBe(OrderStatus.READY_TO_SHIP)
    expect((await sheetRefs(lotA.id)).refs).toEqual(['#LAA1', '#LAA3'])
    expect((await sheetRefs(nextLotId)).refs).toEqual(['#LAA2'])
    // A parcel that is not in the lot cannot be taken out of it.
    expect((await owner('POST', `/shipping/lots/${lotA.id}/remove`, { orderIds: [idsB[0]] })).status).toBe(404)

    // « Remis au livreur » on lot A: its 2 parcels move to En livraison; lot B and the removed parcel do not.
    const handed = await owner('POST', `/shipping/lots/${lotA.id}/hand-over`)
    expect(handed.status).toBeLessThan(300)
    expect(handed.body).toMatchObject({ validated: true, handedOver: 2 })
    expect((await orderOf(idsA[0]!)).status).toBe(OrderStatus.SHIPPED)
    expect((await orderOf(a3!)).status).toBe(OrderStatus.SHIPPED)
    expect((await orderOf(idsA[1]!)).status).toBe(OrderStatus.READY_TO_SHIP)
    expect((await orderOf(idsB[0]!)).status).toBe(OrderStatus.READY_TO_SHIP)
    const after = await lots()
    expect(after.find((l) => l.id === lotA.id)).toMatchObject({ status: 'HANDED_OVER' })
    expect(after.find((l) => l.id === lotB.id)).toMatchObject({ status: 'OPEN', orderCount: 1 })
    // Handing the same lot over twice is refused.
    expect((await owner('POST', `/shipping/lots/${lotA.id}/hand-over`)).status).toBe(400)

    // Today's lot of livreur A is now the one holding the removed parcel: the next send joins it.
    const [a4] = await sendOrders(['A4'])
    expect(await lotOf(a4!)).toBe(nextLotId)
    expect((await sheetRefs(nextLotId)).refs).toEqual(['#LAA2', '#LAA4'])

    // A parcel whose sending is cancelled leaves its lot by itself (and its manifest).
    await app.get(OrderTransitionService).transition(a4!, OrderStatus.CONFIRMED, {
      tenantId,
      actorUserId: ownerId,
      source: 'system',
      reason: 'test',
    })
    for (let i = 0; i < 50 && (await lotOf(a4!)); i += 1) await new Promise((r) => setTimeout(r, 100))
    expect(await lotOf(a4!)).toBeNull()
    expect((await sheetRefs(nextLotId)).refs).toEqual(['#LAA2'])
  })

  it('Expédition page: « Envoyer N → » per livreur, today\'s cards + counters, hand-over, previous days', async () => {
    await reserveBags()
    const second = await prisma.carrierAccount.create({
      data: { tenantId, carrierKey: 'test', name: 'Livreur C', credentialsEnc: '', active: true },
    })
    const idsDefault = await Promise.all(['X1', 'X2'].map(confirmedOrder))
    const idsC = await Promise.all(['X3'].map(confirmedOrder))
    expect(
      (await owner('POST', '/shipping/orders/carrier', { orderIds: idsC, carrierAccountId: second.id })).body,
    ).toMatchObject({ changed: idsC })
    await printBatch([...idsDefault, ...idsC])
    for (const r of ['X1', 'X2', 'X3']) expect(await scan(`#LA${r}`)).toMatchObject({ result: 'ok' })

    type Card = {
      lotId: string
      ref: string
      handed: boolean
      handedOverAt: string | null
      carrier: { id: string; name: string } | null
      orderCount: number
      totalCod: number
      scannedCount: number
      remisCount: number
    }
    const today = async () =>
      (await owner('GET', '/shipping/scan-dispatch/today')).body as { cards: Card[]; counters: { sent: number; handedOver: number } }

    // « Envoyer 2 → » of the default livreur: only its two parcels leave; Livreur C's stays scanned.
    await sendAndDrain({ carrierAccountId: carrierId })
    expect((await orderOf(idsDefault[0]!)).status).toBe(OrderStatus.READY_TO_SHIP)
    expect((await orderOf(idsDefault[1]!)).status).toBe(OrderStatus.READY_TO_SHIP)
    expect((await orderOf(idsC[0]!)).status).toBe(OrderStatus.CONFIRMED)
    expect((await state()).items.find((i) => i.orderId === idsC[0])).toMatchObject({ status: 'SCANNED' })

    // Then Livreur C's own send.
    await sendAndDrain({ carrierAccountId: second.id })
    expect((await orderOf(idsC[0]!)).status).toBe(OrderStatus.READY_TO_SHIP)

    // Today: summary cards only (parcels live on GET /lots/:id/parcels); the counters follow.
    const t1 = await today()
    const cardC = t1.cards.find((c) => c.carrier?.id === second.id)!
    expect(cardC).toMatchObject({ orderCount: 1, totalCod: 27, handed: false, carrier: { name: 'Livreur C' }, remisCount: 0 })
    // Default livreur card: summary only — resolve by listing parcels (same route the UI uses).
    const defaultCards = t1.cards.filter((c) => c.carrier?.id === carrierId && !c.handed)
    expect(defaultCards.length).toBeGreaterThanOrEqual(1)
    let cardDefault = defaultCards[0]!
    let parcelsDefault = (await owner('GET', `/shipping/lots/${cardDefault.lotId}/parcels?take=50`)).body as {
      items: Array<{ ref: string }>
      total: number
    }
    for (const c of defaultCards) {
      const page = (await owner('GET', `/shipping/lots/${c.lotId}/parcels?take=50`)).body as {
        items: Array<{ ref: string }>
        total: number
      }
      if (page.items.some((p) => p.ref === '#LAX1')) {
        cardDefault = c
        parcelsDefault = page
        break
      }
    }
    expect(cardDefault).toMatchObject({ handed: false, handedOverAt: null, remisCount: 0 })
    expect(parcelsDefault.items.map((p) => p.ref)).toEqual(expect.arrayContaining(['#LAX1', '#LAX2']))
    expect(cardC.ref.startsWith('MAN-')).toBe(true)
    expect(t1.cards.every((c) => c.orderCount > 0)).toBe(true)
    expect(t1.counters.sent).toBeGreaterThanOrEqual(3)

    // « Remis au livreur » on Livreur C's card: it turns handed, the counters move from « Envoyés » to « Remis ».
    const handed = await owner('POST', `/shipping/lots/${cardC.lotId}/hand-over`)
    expect(handed.body).toMatchObject({ validated: true, handedOver: 1 })
    const t2 = await today()
    expect(t2.cards.find((c) => c.lotId === cardC.lotId)).toMatchObject({ handed: true })
    expect(t2.cards.find((c) => c.lotId === cardC.lotId)!.handedOverAt).toBeTruthy()
    expect(t2.counters.sent).toBe(t1.counters.sent - 1)
    expect(t2.counters.handedOver).toBe(t1.counters.handedOver + 1)

    // Previous days: older manifests (searchable); empty ones are never listed; today's are not « previous ».
    const old = await prisma.shippingManifest.create({
      data: { tenantId, code: 'BRD-20260101-001', carrierAccountId: carrierId, createdAt: new Date('2026-01-01T10:00:00Z') },
    })
    await prisma.shippingManifestItem.create({ data: { manifestId: old.id, orderId: idsDefault[0]! } })
    const older = await prisma.shippingManifest.create({
      data: { tenantId, code: 'BRD-20260103-001', carrierAccountId: carrierId, createdAt: new Date('2026-01-03T10:00:00Z') },
    })
    await prisma.shippingManifestItem.create({ data: { manifestId: older.id, orderId: idsDefault[1]! } })
    await prisma.shippingManifest.create({
      data: { tenantId, code: 'BRD-20260102-EMPTY', carrierAccountId: carrierId, createdAt: new Date('2026-01-02T10:00:00Z') },
    })
    type Hist = { items: Array<{ manifestId: string; code: string; orderCount: number; totalCod: number; carrier: { name: string } | null }>; next: string | null }
    const hist = async (qs = '') => (await owner('GET', `/shipping/scan-dispatch/history${qs}`)).body as Hist
    const all = await hist()
    // Legacy BRD- codes are mapped to MAN- at read time (DB still holds BRD- in this fixture).
    expect(all.items.map((i) => i.code)).toContain('MAN-20260101-001')
    expect(all.items.map((i) => i.code)).not.toContain('BRD-20260102-EMPTY')
    expect(all.items.map((i) => i.code)).not.toContain('MAN-20260102-EMPTY')
    expect(all.items.find((i) => i.code === 'MAN-20260101-001')).toMatchObject({ orderCount: 1, totalCod: 27 })
    // Newest first (search still matches the stored BRD- code).
    expect((await hist('?q=brd-2026')).items.map((i) => i.code)).toEqual(['MAN-20260103-001', 'MAN-20260101-001'])
    expect((await hist('?q=transporteur')).items.map((i) => i.code)).toContain('MAN-20260101-001')
    expect((await hist('?q=zzzz-none')).items).toEqual([])
    // A deep link to one manifest finds it whatever its day.
    expect((await hist(`?manifestId=${cardC.lotId}`)).items).toEqual([])
    const todayManifest = await prisma.shipmentLot.findUniqueOrThrow({ where: { id: cardC.lotId } })
    expect((await hist(`?manifestId=${todayManifest.manifestId}`)).items).toHaveLength(1)
    // Paging: take=1 returns a cursor, the next page starts after it.
    const page1 = await hist('?take=1')
    expect(page1.items.map((i) => i.code)).toEqual(['MAN-20260103-001'])
    expect(page1.next).toBeTruthy()
    const page2 = await hist(`?take=1&before=${encodeURIComponent(page1.next!)}`)
    expect(page2.items.map((i) => i.code)).toEqual(['MAN-20260101-001'])
    expect(page2.next).toBeNull()
  })

  it('migration: parcels « Prêt à expédier » without a lot go into the lot of their livreur for their send day', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const sql = fs
      .readFileSync(path.join(__dirname, '../../prisma/migrations/20261130120000_lots_auto_per_livreur_day/migration.sql'), 'utf8')
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n')
      .split(';')
      .map((x) => x.trim())
      .filter(Boolean)
    const mk = async (n: string, syncedAt: string, extra: Record<string, unknown> = {}) =>
      (
        await prisma.order.create({
          data: {
            tenantId,
            source: 'manual',
            externalId: `la-${stamp}-m${n}`,
            externalNumber: `#LAM${n}`,
            status: OrderStatus.READY_TO_SHIP,
            currency: 'TND',
            total: 27,
            isCod: true,
            customerName: `M ${n}`,
            customerPhone: '+21690111222',
            carrier: 'test',
            carrierAccountId: carrierId,
            trackingNumber: `MIG${n}`,
            shipmentSyncedAt: new Date(syncedAt),
            lines: [],
            ...extra,
          },
        })
      ).id
    // 23:30 UTC on the 1st is 00:30 on the 2nd in Tunis: the lot is the 2nd's.
    const d1 = await mk('1', '2026-03-01T10:00:00Z')
    const d2 = await mk('2', '2026-03-01T11:00:00Z')
    const d3 = await mk('3', '2026-03-01T23:30:00Z')
    const noTracking = await mk('4', '2026-03-01T10:00:00Z', { trackingNumber: null })
    await prisma.$transaction(async (tx) => {
      for (const statement of sql) await tx.$executeRawUnsafe(statement)
    })
    const lot1 = await lotOf(d1)
    expect(lot1).toBeTruthy()
    expect(await lotOf(d2)).toBe(lot1)
    const lot3 = await lotOf(d3)
    expect(lot3).toBeTruthy()
    expect(lot3).not.toBe(lot1)
    expect(await lotOf(noTracking)).toBeNull()
    const l1 = await prisma.shipmentLot.findUniqueOrThrow({ where: { id: lot1! } })
    expect(l1).toMatchObject({ tenantId, carrierAccountId: carrierId, status: 'OPEN', ref: 'MAN-20260301-001' })
    expect((await prisma.shipmentLot.findUniqueOrThrow({ where: { id: lot3! } })).ref).toBe('MAN-20260302-001')
    // Re-running it changes nothing.
    await prisma.$transaction(async (tx) => {
      for (const statement of sql) await tx.$executeRawUnsafe(statement)
    })
    expect(await lotOf(d1)).toBe(lot1)
    expect(await prisma.shipmentLot.count({ where: { tenantId, ref: { startsWith: 'MAN-2026030' } } })).toBe(2)
  })
})
