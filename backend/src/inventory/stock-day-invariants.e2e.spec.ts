process.env.E2E_SKIP_WEBHOOK_BOOT = '1'
process.env.SCAN_SEND_DELAY_MS = '0'
process.env.SCAN_SEND_RETRY_MS = '0'
const stamp = `${Date.now()}`
process.env.MOCK_CARRIER_TENANTS = `day-${stamp}`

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
import { StockService } from './stock.service'
import { WmsLocationService } from './wms-location.service'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const password = 'StockDay!2026Aa'
const email = `day.owner.${stamp}@example.com`

type Body = Record<string, unknown>
type Snapshot = {
  onHand: number
  inBags: number
  inExpedition?: number
  withPacker: number
  reserved: number
  available: number
}

/**
 * One full day in « Colis prêts uniquement » (default rules: deduct at shipping). After every step:
 * En main, in bags, with the packer, engaged, disponible, the Shopify push value — and the nightly consistency check
 * reports 0 mismatches.
 */
describe('Stock invariants — a full day', () => {
  let app: INestApplication
  let base = ''
  let token = ''
  let tenantId = ''
  let warehouseId = ''
  let variantId = ''
  let ownerId = ''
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

  async function step(name: string, want: Snapshot) {
    const r = await call('GET', `/inventory/stock/variants?warehouseId=${warehouseId}&pageSize=50`)
    const row = (r.body.items as Body[]).find((i) => i.variantId === variantId) as Body
    const pushValue = await app.get(StockPushService).sellableFor(tenantId, warehouseId, variantId)
    const report = await app.get(InventoryConsistencyService).checkTenant(tenantId)
    const got = {
      step: name,
      onHand: row.onHand,
      inBags: row.inBags,
      ...(want.inExpedition !== undefined ? { inExpedition: row.inExpedition ?? 0 } : {}),
      withPacker: row.withPacker,
      reserved: row.reserved,
      available: row.available,
      push: pushValue,
      mismatches: report.mismatches,
      samples: report.samples,
    }
    log.push(
      `${name.padEnd(34)} onHand=${got.onHand} inBags=${got.inBags} inExpedition=${row.inExpedition ?? 0} withPacker=${got.withPacker} reserved=${got.reserved} available=${got.available} push=${pushValue} consistency=${report.mismatches}`,
    )
    expect(got).toEqual({ step: name, ...want, push: Math.max(0, want.available), mismatches: 0, samples: [] })
  }
  const log: string[] = []

  const move = (orderId: string, to: OrderStatus, source: TransitionSource = 'system') =>
    app.get(OrderTransitionService).transition(orderId, to, { tenantId, actorUserId: ownerId, source })

  async function order(qty: number) {
    seq += 1
    const o = await prisma.order.create({
      data: {
        tenantId,
        warehouseId,
        source: 'manual',
        externalId: `day-${stamp}-${seq}`,
        externalNumber: `#DAY${seq}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 27,
        shippingFee: 7,
        isCod: true,
        customerName: `Client ${seq}`,
        customerPhone: `+2169022${String(1000 + seq).slice(-4)}`,
        shippingCity: 'La Marsa',
        shippingAddress: '10 rue Day',
        shippingGov: 'Tunis',
        lines: [{ title: 'Article', quantity: qty, unitPrice: 20, variantId }],
      },
    })
    return o.id
  }

  async function staging() {
    const level = await prisma.inventoryLevel.findFirst({
      where: { variantId, warehouseId, location: { code: 'STAGING-OUT' } },
    })
    return level?.onHand ?? 0
  }

  /** Print (provisional number) → « Scanner les colis » → send to the test carrier → units in STAGING-OUT. */
  async function printScanSend(orderId: string, stagedAfter: number) {
    expect((await call('POST', '/shipping/print-jobs/labels', { orderIds: [orderId] })).status).toBeLessThan(300)
    expect((await call('POST', '/shipping/labels/mark-printed', { orderIds: [orderId] })).status).toBeLessThan(300)
    const provisional = (await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).trackingNumber!
    expect((await call('POST', '/shipping/scan-dispatch/scan', { barcode: provisional })).body).toMatchObject({ result: 'ok' })
    const sent = await call('POST', '/shipping/scan-dispatch/send', {})
    expect(sent.status).toBeLessThan(300)
    const jobId = String(sent.body.jobId)
    await app.get(ShipmentPrepareQueueService).processUntilIdle(jobId)
    for (let i = 0; i < 60; i += 1) {
      if ((await prisma.shipmentPrepareJob.findUniqueOrThrow({ where: { id: jobId } })).status === 'COMPLETED') break
      await new Promise((r) => setTimeout(r, 100))
    }
    await app.get(ScanDispatchService).flushAudit()
    expect(await prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true, carrier: true } })).toEqual({
      status: OrderStatus.READY_TO_SHIP,
      carrier: 'test',
    })
    for (let i = 0; i < 100 && (await staging()) !== stagedAfter; i++) await new Promise((r) => setTimeout(r, 100))
    expect(await staging()).toBe(stagedAfter)
    await app.get(ScanDispatchService).close(tenantId, ownerId, { discard: true }).catch(() => undefined)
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

    tenantId = (await prisma.tenant.create({ data: { name: `Day ${stamp}`, slug: `day-${stamp}` } })).id
    // Offers exist only where configured: these suites exercise ×2 / ×3 offers, so the workspace sets them explicitly.
    await prisma.tenantOfferDefault.createMany({
      data: [
        { tenantId, units: 2, discountPct: 20 },
        { tenantId, units: 3, discountPct: 30 },
      ],
    })
    await prisma.tenantInventorySettings.create({
      data: { tenantId, wmsEnabled: true, wmsPackVerify: true, reservationMode: 'PARCEL_ONLY', warehouseReleaseMode: 'AUTO_ON_CONFIRM' },
    })
    app.get(TenantMetaCacheService).invalidatePrefix(TenantMetaCacheService.settingsKey(tenantId))
    await prisma.tenantCompany.create({
      data: { tenantId, tradeName: 'Day SARL', phone: '+21671123456', address: '1 rue Test', city: 'Tunis', governorate: 'Tunis', taxId: '1234567/A/M/000' },
    })
    const carrier = await prisma.carrierAccount.create({
      data: { tenantId, carrierKey: 'test', name: 'Transporteur test', credentialsEnc: '', active: true },
    })
    await prisma.tenantShippingSettings.create({ data: { tenantId, defaultCarrierAccountId: carrier.id } })
    const owner = await prisma.user.create({
      data: { email, passwordHash: await bcrypt.hash(password, 4), status: UserStatus.ACTIVE, tenantId, fullName: 'Owner Day' },
    })
    ownerId = owner.id
    await prisma.membership.create({ data: { userId: ownerId, tenantId, role: MembershipRole.OWNER } })
    warehouseId = (await prisma.warehouse.create({ data: { tenantId, name: 'Entrepôt Day', code: `DAY-${stamp}`, isDefault: true } })).id
    await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
    const product = await prisma.product.create({ data: { tenantId, title: 'Crème Day' } })
    variantId = (
      await prisma.variant.create({ data: { tenantId, productId: product.id, title: 'Default', sku: `DAY-${stamp}`, barcode: `DAY${stamp}` } })
    ).id
    const login = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, cfTurnstileToken: 'test' }),
    })
    token = String(((await login.json()) as Body).access_token)
  })

  afterAll(async () => {
    // eslint-disable-next-line no-console
    console.log(`Full day — position after each step:\n${log.join('\n')}`)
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
    await prisma.putawayTask.deleteMany({ where: { tenantId } }).catch(() => undefined)
    await prisma.orderEvent.deleteMany({ where: { tenantId } }).catch(() => undefined)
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
    await prisma.stockRule.deleteMany({ where: { tenantId } })
    await prisma.tenantShippingSettings.deleteMany({ where: { tenantId } })
    await prisma.carrierAccount.deleteMany({ where: { tenantId } })
    await prisma.tenantCompany.deleteMany({ where: { tenantId } })
    await prisma.tenantInventorySettings.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { OR: [{ email }, { tenantId }] } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await prisma.user.deleteMany({ where: { email: { endsWith: '@packer.staff.afterlead.local' }, memberships: { none: {} } } })
    await app.close()
    await prisma.$disconnect()
  })

  it('receive → dotation → close → orders → send → deliver, cancel after send, return: every invariant holds', async () => {
    // Receive 10 (lands in reception, like a real receipt).
    await app.get(StockService).applyOnHandDelta({
      tenantId,
      variantId,
      delta: 10,
      reason: 'Réception',
      type: 'RECEIVE',
      warehouseId,
      skipPutaway: true,
    })
    const receiving = await app.get(WmsLocationService).receivingLocationId(tenantId, warehouseId)
    await step('receive 10', { onHand: 10, inBags: 0, withPacker: 0, reserved: 0, available: 10 })

    // Dotation 6, plan 2 × Unité + 1 × Pack ×2.
    const packer = await call('POST', '/team/employees', { fullName: 'Ahmed Day', phone: '+21629300111' })
    expect(packer.status).toBe(201)
    const opened = await call('POST', '/inventory/wms/handouts', {
      warehouseId,
      workerUserId: String(packer.body.userId),
      lines: [{ variantId, qty: 6, fromLocationId: receiving, packPlan: [{ size: 1, bags: 2 }, { size: 2, bags: 1 }] }],
    })
    expect(opened.status).toBe(201)
    await step('dotation 6 (2×Unité + 1×Pack ×2)', { onHand: 4, inBags: 0, withPacker: 6, reserved: 0, available: 4 })

    // Close: 4 packed (2 Unité + 1 Pack ×2), 1 returned good, 1 damaged.
    const closed = await call('POST', `/inventory/wms/handouts/${String(opened.body.id)}/finish`, {
      lines: [
        {
          variantId,
          bags: [
            { size: 1, count: 2 },
            { size: 2, count: 1 },
          ],
          good: 1,
          damaged: 1,
          damageReason: 'BROKEN',
        },
      ],
    })
    expect(closed.body.status).toBe('CLOSED')
    await step('close (4 packed, 1 back, 1 damaged)', { onHand: 10, inBags: 4, withPacker: 0, reserved: 0, available: 9 })

    // Order for 2 units → reserves the Pack ×2 bag.
    const a = await order(2)
    await move(a, OrderStatus.CONFIRMED)
    expect(
      await prisma.wmsPrepackAllocation.findMany({ where: { orderId: a }, select: { status: true, template: { select: { lines: { select: { qty: true } } } } } }),
    ).toEqual([{ status: 'RESERVED', template: { lines: [{ qty: 2 }] } }])
    await step('confirm ×2 (Pack ×2 reserved)', { onHand: 10, inBags: 4, withPacker: 0, reserved: 2, available: 7 })

    await printScanSend(a, 2)
    await step('print → scan → send', { onHand: 10, inBags: 2, inExpedition: 2, withPacker: 0, reserved: 2, available: 7 })

    await move(a, OrderStatus.SHIPPED, 'shipping')
    await step('shipped (stock out)', { onHand: 8, inBags: 2, inExpedition: 0, withPacker: 0, reserved: 0, available: 7 })
    await move(a, OrderStatus.DELIVERED, 'shipping')
    await step('delivered', { onHand: 8, inBags: 2, inExpedition: 0, withPacker: 0, reserved: 0, available: 7 })

    // Cancel after send: carrier cancel, the bag comes back to Colis prêts with « Étiquette à retirer ».
    const b = await order(1)
    await move(b, OrderStatus.CONFIRMED)
    await step('confirm ×1 (Unité reserved)', { onHand: 8, inBags: 2, withPacker: 0, reserved: 1, available: 6 })
    await printScanSend(b, 1)
    await step('print → scan → send', { onHand: 8, inBags: 1, inExpedition: 1, withPacker: 0, reserved: 1, available: 6 })
    await move(b, OrderStatus.CANCELLED, 'table')
    expect(await staging()).toBe(0)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: b } })).trackingNumber).toBeNull()
    await step('cancel after send', { onHand: 8, inBags: 2, inExpedition: 0, withPacker: 0, reserved: 0, available: 7 })

    // Return: shipped, then back intact → the bag is back in Colis prêts.
    const c = await order(1)
    await move(c, OrderStatus.CONFIRMED)
    await printScanSend(c, 1)
    await step('3rd order sent', { onHand: 8, inBags: 1, inExpedition: 1, withPacker: 0, reserved: 1, available: 6 })
    await move(c, OrderStatus.SHIPPED, 'shipping')
    await step('shipped', { onHand: 7, inBags: 1, inExpedition: 0, withPacker: 0, reserved: 0, available: 6 })
    await move(c, OrderStatus.RETURN_IN_TRANSIT, 'shipping')
    await step('return in transit', { onHand: 7, inBags: 1, inExpedition: 0, withPacker: 0, reserved: 0, available: 6 })
    await move(c, OrderStatus.RETURNED, 'shipping')
    await step('returned intact', { onHand: 8, inBags: 2, inExpedition: 0, withPacker: 0, reserved: 0, available: 7 })
  })
})
