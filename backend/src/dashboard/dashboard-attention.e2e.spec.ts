process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { OrderStatus, PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { DashboardService } from './dashboard.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

/** Accueil « À traiter » tiles: all queue counts + oldest ages come from one grouped query. */
describe('DashboardService.getAttention', () => {
  let app: INestApplication
  let tenantId = ''

  function order(status: OrderStatus, ageHours: number, extra: Record<string, unknown> = {}) {
    return prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        status,
        currency: 'TND',
        total: 10,
        shippingFee: 7,
        isCod: true,
        customerName: 'Attention Test',
        customerPhone: '+21620000000',
        shippingCity: 'La Marsa',
        shippingAddress: 'Centre',
        shippingGov: 'Tunis',
        lines: [],
        createdAt: new Date(Date.now() - ageHours * 3_600_000),
        ...extra,
      },
    })
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()
    tenantId = (await prisma.tenant.create({ data: { name: `AT ${stamp}`, slug: `at-${stamp}` } })).id
  })

  afterAll(async () => {
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  it('counts each queue and reports the oldest age in hours', async () => {
    await order(OrderStatus.PENDING, 30)
    await order(OrderStatus.PENDING, 5)
    await order(OrderStatus.POSTPONED, 10, { callbackAt: new Date(Date.now() - 2 * 3_600_000) })
    await order(OrderStatus.POSTPONED, 10, { callbackAt: new Date(Date.now() + 5 * 24 * 3_600_000) })
    await order(OrderStatus.AWAITING_STOCK, 48)
    await order(OrderStatus.AWAITING_PARCEL, 12)
    await order(OrderStatus.READY_TO_SHIP, 3)
    await order(OrderStatus.DELIVERY_FAILED, 72)
    await order(OrderStatus.DELIVERED, 100)

    const res = await app.get(DashboardService).getAttention({
      tenantId,
      filters: { preset: '7d', from: new Date(), to: new Date(), dateBase: 'created', memberIds: [], connectionId: null, provider: null },
      actorUserId: 'u',
      actorRole: 'OWNER',
    })
    expect(res.attention).toMatchObject({
      toConfirm: { count: 2, oldestAgeHours: 30 },
      rescheduledDueToday: { count: 1, oldestAgeHours: 2 },
      awaitingStock: { count: 2, oldestAgeHours: 48 },
      readyToShip: { count: 1, oldestAgeHours: 3 },
      failedDelivery: { count: 1, oldestAgeHours: 72 },
    })
    // Home cards are generated from the stages with the same figures as GET /orders/counts.
    expect(res.attention.counts).toMatchObject({
      all: 9,
      byStatus: { PENDING: 2, POSTPONED: 2, AWAITING_STOCK: 1, AWAITING_PARCEL: 1, READY_TO_SHIP: 1, DELIVERY_FAILED: 1, DELIVERED: 1 },
      confirmedUnreleased: 0,
      confirmedReleased: 0,
      releaseBlocked: 0,
      oldestAgeHoursByStatus: { PENDING: 30, AWAITING_STOCK: 48, DELIVERY_FAILED: 72 },
    })
  })

  it('overview runs end to end with the folded pending count and shared attention', async () => {
    const from = new Date(Date.now() - 7 * 24 * 3_600_000)
    const overview = (await app.get(DashboardService).getOverview({
      tenantId,
      filters: { preset: '7d', from, to: new Date(Date.now() + 3_600_000), dateBase: 'created', memberIds: [], connectionId: null, provider: null },
      actorUserId: 'u',
      actorRole: 'OWNER',
    })) as { kpis: { orders: { value: number; delta: number | null }; pending: number }; attention: { toConfirm: { count: number } } }
    expect(overview.kpis.orders.value).toBe(9)
    // Open: PENDING ×2, POSTPONED ×2, AWAITING_STOCK ×1 (AWAITING_PARCEL is not in the pending set).
    expect(overview.kpis.pending).toBe(5)
    expect(overview.attention.toConfirm.count).toBe(2)
  })
})
