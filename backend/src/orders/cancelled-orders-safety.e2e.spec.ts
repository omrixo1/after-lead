process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import {
  InventoryMovementType,
  MembershipRole,
  OrderStatus,
  PrismaClient,
  StockLayerSourceType,
  UpsellPointKind,
  UpsellPointStatus,
  UserStatus,
} from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { forceDeleteAuditLogs } from '../activity/audit-log-test-cleanup'
import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { DashboardService } from '../dashboard/dashboard.service'
import { InventoryConsistencyService } from '../inventory/inventory-consistency.service'
import { ProductsService } from '../inventory/products.service'
import { WmsLocationService } from '../inventory/wms-location.service'
import { WmsPrepackService } from '../inventory/wms-prepack.service'
import { MockCarrierAdapter } from '../shipping/carrier/adapters/mock-carrier.adapter'
import { OrderTransitionService } from './order-transition.service'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
process.env.MOCK_CARRIER_TENANTS = `cx-s-${stamp},cx-p-${stamp}`
const password = 'CancelSafe!2026Aa'

type Body = Record<string, unknown>

/** getOverview cache is stored as unknown; e2e reads the KPI fields the dashboard returns. */
type OverviewSnap = {
  kpis: {
    orders: { value: number }
    pending: number
    revenue: { value: number }
    toCollect: { value: number }
  }
  attention: {
    toConfirm: { count: number }
    counts: { byStatus?: Record<string, number> }
  }
}

/**
 * After cancel: shelf reserved restored, ready bags freed, kit components released,
 * transmitted shipments cancelled (or blocked if the carrier refuses), dashboard
 * money/points ignore the order, Commandes still counts it.
 */
describe('Cancelled orders — stock, carrier, dashboard safety', () => {
  let app: INestApplication
  let base = ''

  async function boot() {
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
  }

  async function call(token: string, method: string, path: string, body?: unknown) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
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

  async function seedOwner(tenantId: string, email: string) {
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(password, 4),
        status: UserStatus.ACTIVE,
        tenantId,
        fullName: 'Cancel Owner',
      },
    })
    await prisma.membership.create({ data: { userId: user.id, tenantId, role: MembershipRole.OWNER } })
    const login = await call('', 'POST', '/auth/login', { email, password, cfTurnstileToken: 'test' })
    expect(login.status).toBeLessThan(400)
    return { ownerId: user.id, token: String(login.body.access_token) }
  }

  async function stockIn(tenantId: string, warehouseId: string, locationId: string, variantId: string, qty: number) {
    await prisma.inventoryLevel.create({ data: { variantId, warehouseId, locationId, onHand: qty, reserved: 0 } })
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

  async function reservedOf(variantId: string, warehouseId: string) {
    const rows = await prisma.inventoryLevel.findMany({ where: { variantId, warehouseId } })
    return rows.reduce((n, r) => n + r.reserved, 0)
  }

  const transitions = () => app.get(OrderTransitionService)

  beforeAll(async () => {
    await boot()
  })

  afterAll(async () => {
    await app?.close()
    await prisma.$disconnect()
  })

  describe('SHELF: confirmed order cancelled restores reserved and writes a release', () => {
    let tenantId = ''
    let ownerId = ''
    let warehouseId = ''
    let locationId = ''
    let variantId = ''

    beforeAll(async () => {
      tenantId = (await prisma.tenant.create({ data: { name: `CX S ${stamp}`, slug: `cx-s-${stamp}` } })).id
      await prisma.tenantInventorySettings.create({
        data: { tenantId, wmsEnabled: true, reservationMode: 'SHELF' },
      })
      const owner = await seedOwner(tenantId, `cx.s.${stamp}@example.com`)
      ownerId = owner.ownerId
      warehouseId = (
        await prisma.warehouse.create({ data: { tenantId, name: 'Entrepôt CX', code: `CXS-${stamp}`, isDefault: true } })
      ).id
      await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
      locationId = await app.get(WmsLocationService).defaultLocationId(tenantId, warehouseId)
      const product = await prisma.product.create({ data: { tenantId, title: 'Article CX' } })
      variantId = (
        await prisma.variant.create({
          data: { tenantId, productId: product.id, title: 'Default', sku: `CXS-${stamp}`, barcode: `CXS${stamp}` },
        })
      ).id
      await stockIn(tenantId, warehouseId, locationId, variantId, 20)
    })

    afterAll(async () => {
      await forceDeleteAuditLogs(prisma, { tenantId })
      await prisma.tenantAuditChain.deleteMany({ where: { tenantId } })
      await prisma.upsellPointLedger.deleteMany({ where: { tenantId } })
      await prisma.upsellPointsRuleSet.deleteMany({ where: { tenantId } })
      await prisma.carrierAccount.deleteMany({ where: { tenantId } })
      await prisma.inventoryMovement.deleteMany({ where: { tenantId } })
      await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
      await prisma.order.deleteMany({ where: { tenantId } })
      await prisma.bundleComponent.deleteMany({ where: { bundleVariant: { tenantId } } })
      await prisma.wmsPackTemplateLine.deleteMany({ where: { template: { tenantId } } })
      await prisma.wmsPackTemplate.deleteMany({ where: { tenantId } })
      await prisma.stockLayer.deleteMany({ where: { tenantId } })
      await prisma.inventoryLevel.deleteMany({ where: { warehouseId } })
      await prisma.warehouseLocation.deleteMany({ where: { tenantId } })
      await prisma.warehouseZone.deleteMany({ where: { tenantId } })
      await prisma.warehouse.deleteMany({ where: { tenantId } })
      await prisma.variant.deleteMany({ where: { tenantId } })
      await prisma.product.deleteMany({ where: { tenantId } })
      await prisma.tenantInventorySettings.deleteMany({ where: { tenantId } })
      await prisma.membership.deleteMany({ where: { tenantId } })
      await prisma.user.deleteMany({ where: { tenantId } })
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
    })

    async function makeOrder(lines: Array<{ variantId: string; quantity: number; title: string }>, total = 65) {
      return prisma.order.create({
        data: {
          tenantId,
          warehouseId,
          source: 'manual',
          externalId: `cxs-${stamp}-${Math.random().toString(36).slice(2, 8)}`,
          externalNumber: `#CXS${Date.now()}`,
          status: OrderStatus.PENDING,
          currency: 'TND',
          total,
          shippingFee: 7,
          isCod: true,
          customerName: 'Client CX',
          customerPhone: '+21690111001',
          shippingCity: 'La Marsa',
          shippingAddress: '10 rue CX',
          shippingGov: 'Tunis',
          lines: lines.map((l) => ({ ...l, unitPrice: 20, mappingStatus: 'MAPPED' })),
        },
      })
    }

    const confirm = (orderId: string) =>
      transitions().transition(orderId, OrderStatus.CONFIRMED, {
        tenantId,
        actorUserId: ownerId,
        actorRole: 'OWNER',
        source: 'table',
      })

    const cancel = (orderId: string) =>
      transitions().transition(orderId, OrderStatus.CANCELLED, {
        tenantId,
        actorUserId: ownerId,
        actorRole: 'OWNER',
        source: 'table',
        cancelReason: 'CUSTOMER',
        reason: 'CUSTOMER',
      })

    it('SHELF: cancelling a confirmed order puts reserved back and writes RELEASE', async () => {
      const before = await reservedOf(variantId, warehouseId)
      const order = await makeOrder([{ variantId, quantity: 3, title: 'Article CX' }])
      await confirm(order.id)
      expect(await reservedOf(variantId, warehouseId)).toBe(before + 3)
      await cancel(order.id)
      expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(OrderStatus.CANCELLED)
      expect(await reservedOf(variantId, warehouseId)).toBe(before)
      const release = await prisma.inventoryMovement.findFirst({
        where: { tenantId, orderId: order.id, type: InventoryMovementType.RELEASE, variantId },
      })
      expect(release).toBeTruthy()
      expect(release?.reasonCode).toBe('releaseCancel')
    })

    it('kit Pack 2: cancelling releases both components', async () => {
      const gelulesP = await prisma.product.create({ data: { tenantId, title: 'Gélules' } })
      const gelulesId = (
        await prisma.variant.create({
          data: { tenantId, productId: gelulesP.id, title: '', sku: `GELU-${stamp}`, barcode: `GELU${stamp}` },
        })
      ).id
      const gelP = await prisma.product.create({ data: { tenantId, title: 'Gel' } })
      const gelId = (
        await prisma.variant.create({
          data: { tenantId, productId: gelP.id, title: '', sku: `GEL-${stamp}`, barcode: `GEL${stamp}` },
        })
      ).id
      await stockIn(tenantId, warehouseId, locationId, gelulesId, 20)
      await stockIn(tenantId, warehouseId, locationId, gelId, 20)
      const packP = await prisma.product.create({ data: { tenantId, title: 'Pack 2' } })
      const packId = (
        await prisma.variant.create({
          data: {
            tenantId,
            productId: packP.id,
            title: '',
            sku: `P2-${stamp}`,
            isBundle: true,
            inventoryTracked: false,
          },
        })
      ).id
      await app.get(ProductsService).setBundleComponents({
        tenantId,
        bundleVariantId: packId,
        components: [
          { componentVariantId: gelulesId, qty: 2 },
          { componentVariantId: gelId, qty: 1 },
        ],
        source: 'MANUAL',
      })
      const beforeG = await reservedOf(gelulesId, warehouseId)
      const beforeL = await reservedOf(gelId, warehouseId)
      const order = await makeOrder([{ variantId: packId, quantity: 1, title: 'Pack 2' }], 40)
      await confirm(order.id)
      expect(await reservedOf(gelulesId, warehouseId)).toBe(beforeG + 2)
      expect(await reservedOf(gelId, warehouseId)).toBe(beforeL + 1)
      await cancel(order.id)
      expect(await reservedOf(gelulesId, warehouseId)).toBe(beforeG)
      expect(await reservedOf(gelId, warehouseId)).toBe(beforeL)
      const releases = await prisma.inventoryMovement.findMany({
        where: { tenantId, orderId: order.id, type: InventoryMovementType.RELEASE },
      })
      expect(releases.map((m) => m.variantId).sort()).toEqual([gelId, gelulesId].sort())
    })

    it('transmitted shipment: cancel also cancels the carrier parcel, or blocks if the carrier refuses', async () => {
      const account = await prisma.carrierAccount.create({
        data: { tenantId, carrierKey: 'test', name: 'Livreur test', credentialsEnc: '', active: true },
      })
      const mock = app.get(MockCarrierAdapter)
      mock.refuseCancel = true
      const blocked = await makeOrder([{ variantId, quantity: 1, title: 'Article CX' }])
      await confirm(blocked.id)
      await prisma.order.update({
        where: { id: blocked.id },
        data: {
          carrier: 'test',
          carrierAccountId: account.id,
          trackingNumber: 'TSTBLOCK1',
          shipmentSyncedAt: new Date(),
        },
      })
      await expect(cancel(blocked.id)).rejects.toThrow(/livreur|courier|موصّل/i)
      expect((await prisma.order.findUniqueOrThrow({ where: { id: blocked.id } })).status).toBe(OrderStatus.CONFIRMED)

      mock.refuseCancel = false
      const ok = await makeOrder([{ variantId, quantity: 1, title: 'Article CX' }])
      await confirm(ok.id)
      await prisma.order.update({
        where: { id: ok.id },
        data: {
          carrier: 'test',
          carrierAccountId: account.id,
          trackingNumber: 'TSTOK1',
          shipmentSyncedAt: new Date(),
        },
      })
      await cancel(ok.id)
      const row = await prisma.order.findUniqueOrThrow({ where: { id: ok.id } })
      expect(row.status).toBe(OrderStatus.CANCELLED)
      expect(row.trackingNumber).toBeNull()
      expect(row.shipmentSyncedAt).toBeNull()
    })

    it('dashboard: Commandes still counts a cancelled order; pending, revenue, toCollect and badges do not; agent points are cancelled', async () => {
      const dash = app.get(DashboardService)
      const filters = {
        preset: '7d' as const,
        from: new Date(Date.now() - 6 * 86_400_000),
        to: new Date(Date.now() + 3_600_000),
        dateBase: 'created' as const,
        memberIds: [] as string[],
        connectionId: null,
        provider: null,
      }
      const before = (await dash.getOverview({
        tenantId,
        filters,
        actorUserId: ownerId,
        actorRole: 'OWNER',
      })) as OverviewSnap
      const pending = await makeOrder([{ variantId, quantity: 1, title: 'Article CX' }], 30)
      const live = await makeOrder([{ variantId, quantity: 1, title: 'Article CX' }], 50)
      await confirm(live.id)
      const delivered = await makeOrder([{ variantId, quantity: 1, title: 'Article CX' }], 80)
      await prisma.order.update({
        where: { id: delivered.id },
        data: { status: OrderStatus.DELIVERED, confirmedAt: new Date() },
      })

      const rule = await prisma.upsellPointsRuleSet.create({ data: { tenantId } })
      await prisma.upsellPointLedger.create({
        data: {
          tenantId,
          orderId: live.id,
          agentUserId: ownerId,
          ruleSetId: rule.id,
          kind: UpsellPointKind.QUANTITY_UPSELL,
          points: 5,
          status: UpsellPointStatus.VALIDATED,
          validatedAt: new Date(),
        },
      })

      await cancel(pending.id)
      await cancel(live.id)

      const after = (await dash.getOverview({
        tenantId,
        filters,
        actorUserId: ownerId,
        actorRole: 'OWNER',
      })) as OverviewSnap
      expect(after.kpis.orders.value).toBe(before.kpis.orders.value + 3)
      expect(after.kpis.pending).toBe(before.kpis.pending)
      expect(after.kpis.revenue.value).toBe(before.kpis.revenue.value + 80)
      expect(after.kpis.toCollect.value).toBe(before.kpis.toCollect.value + 80)
      expect(after.attention.toConfirm.count).toBe(before.attention.toConfirm.count)
      expect(after.attention.counts.byStatus?.CANCELLED ?? 0).toBeGreaterThanOrEqual(2)
      expect(after.attention.counts.byStatus?.PENDING ?? 0).toBe(before.attention.counts.byStatus?.PENDING ?? 0)

      let points = await prisma.upsellPointLedger.findFirstOrThrow({ where: { orderId: live.id } })
      for (let i = 0; i < 20 && points.status !== UpsellPointStatus.CANCELLED; i += 1) {
        await new Promise((r) => setTimeout(r, 50))
        points = await prisma.upsellPointLedger.findFirstOrThrow({ where: { orderId: live.id } })
      }
      expect(points.status).toBe(UpsellPointStatus.CANCELLED)
    })

    it('consistency flags a reservation still held by a cancelled order', async () => {
      const order = await makeOrder([{ variantId, quantity: 2, title: 'Article CX' }])
      await confirm(order.id)
      await cancel(order.id)
      await prisma.inventoryMovement.create({
        data: {
          tenantId,
          variantId,
          warehouseId,
          type: InventoryMovementType.RESERVE,
          qty: -2,
          orderId: order.id,
          reserveCycle: 99,
        },
      })
      const level = await prisma.inventoryLevel.findFirstOrThrow({ where: { variantId, warehouseId } })
      await prisma.inventoryLevel.update({
        where: { id: level.id },
        data: { reserved: { increment: 2 } },
      })
      const report = await app.get(InventoryConsistencyService).checkTenant(tenantId)
      expect(report.byKind.cancelledOrderReservation ?? 0).toBeGreaterThanOrEqual(1)
    })
  })

  describe('PARCEL_ONLY: cancelling frees the reserved ready bag', () => {
    let tenantId = ''
    let ownerId = ''
    let warehouseId = ''
    let variantId = ''
    let templateId = ''

    beforeAll(async () => {
      tenantId = (await prisma.tenant.create({ data: { name: `CX P ${stamp}`, slug: `cx-p-${stamp}` } })).id
      await prisma.tenantInventorySettings.create({
        data: { tenantId, wmsEnabled: true, reservationMode: 'PARCEL_ONLY', allowConfirmWithoutParcel: true },
      })
      const owner = await seedOwner(tenantId, `cx.p.${stamp}@example.com`)
      ownerId = owner.ownerId
      warehouseId = (
        await prisma.warehouse.create({
          data: { tenantId, name: 'Entrepôt CXP', code: `CXP-${stamp}`, isDefault: true },
        })
      ).id
      await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
      const locationId = await app.get(WmsLocationService).defaultLocationId(tenantId, warehouseId)
      const product = await prisma.product.create({ data: { tenantId, title: 'Gel' } })
      variantId = (
        await prisma.variant.create({
          data: { tenantId, productId: product.id, title: 'Default', sku: `CXP-${stamp}`, barcode: `CXP${stamp}` },
        })
      ).id
      await stockIn(tenantId, warehouseId, locationId, variantId, 40)
      const prepack = app.get(WmsPrepackService)
      await prepack.syncFormats(tenantId, [variantId])
      const formats = (await prepack.packFormatsOf(tenantId, [variantId])).get(variantId) ?? []
      templateId = formats.find((f) => f.size === 1)!.templateId
      const existing = await prisma.wmsPrepackStock.findFirst({ where: { templateId, warehouseId } })
      if (existing) {
        await prisma.wmsPrepackStock.update({
          where: { id: existing.id },
          data: { qtyParcels: existing.qtyReserved + 2 },
        })
      } else {
        await prisma.wmsPrepackStock.create({ data: { tenantId, warehouseId, templateId, qtyParcels: 2 } })
      }
    })

    afterAll(async () => {
      await forceDeleteAuditLogs(prisma, { tenantId })
      await prisma.tenantAuditChain.deleteMany({ where: { tenantId } })
      await prisma.wmsPrepackAllocation.deleteMany({ where: { tenantId } })
      await prisma.wmsPrepackBatch.deleteMany({ where: { tenantId } })
      await prisma.wmsPrepackStock.deleteMany({ where: { tenantId } })
      await prisma.inventoryMovement.deleteMany({ where: { tenantId } })
      await prisma.wmsPackTemplate.deleteMany({ where: { tenantId } })
      await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
      await prisma.order.deleteMany({ where: { tenantId } })
      await prisma.stockLayer.deleteMany({ where: { tenantId } })
      await prisma.inventoryLevel.deleteMany({ where: { warehouseId } })
      await prisma.warehouseLocation.deleteMany({ where: { tenantId } })
      await prisma.warehouseZone.deleteMany({ where: { tenantId } })
      await prisma.warehouse.deleteMany({ where: { tenantId } })
      await prisma.variant.deleteMany({ where: { tenantId } })
      await prisma.product.deleteMany({ where: { tenantId } })
      await prisma.tenantInventorySettings.deleteMany({ where: { tenantId } })
      await prisma.membership.deleteMany({ where: { tenantId } })
      await prisma.user.deleteMany({ where: { tenantId } })
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
    })

    it('PARCEL_ONLY: cancelling an order holding a bag puts the bag back to free', async () => {
      const order = await prisma.order.create({
        data: {
          tenantId,
          warehouseId,
          source: 'manual',
          externalId: `cxp-${stamp}`,
          externalNumber: `#CXP1`,
          status: OrderStatus.PENDING,
          currency: 'TND',
          total: 20,
          shippingFee: 0,
          isCod: true,
          customerName: 'Client Gel',
          customerPhone: '+21690111222',
          shippingCity: 'La Marsa',
          shippingAddress: '10 rue Gel',
          shippingGov: 'Tunis',
          lines: [{ variantId, quantity: 1, unitPrice: 10, title: 'Gel' }],
        },
      })
      await transitions().transition(order.id, OrderStatus.CONFIRMED, {
        tenantId,
        actorUserId: ownerId,
        actorRole: 'OWNER',
        source: 'table',
      })
      expect(await prisma.wmsPrepackAllocation.count({ where: { orderId: order.id, status: 'RESERVED' } })).toBe(1)
      const held = await prisma.wmsPrepackStock.findFirstOrThrow({ where: { templateId, warehouseId } })
      expect(held.qtyReserved).toBeGreaterThanOrEqual(1)

      await transitions().transition(order.id, OrderStatus.CANCELLED, {
        tenantId,
        actorUserId: ownerId,
        actorRole: 'OWNER',
        source: 'table',
        cancelReason: 'CUSTOMER',
        reason: 'CUSTOMER',
      })
      expect(await prisma.wmsPrepackAllocation.count({ where: { orderId: order.id, status: 'RESERVED' } })).toBe(0)
      expect(await prisma.wmsPrepackAllocation.count({ where: { orderId: order.id, status: 'RELEASED' } })).toBe(1)
      const free = await prisma.wmsPrepackStock.findFirstOrThrow({ where: { templateId, warehouseId } })
      expect(free.qtyReserved).toBe(held.qtyReserved - 1)
      expect(free.qtyParcels - free.qtyReserved).toBe(held.qtyParcels - held.qtyReserved + 1)
    })
  })
})
