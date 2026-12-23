process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { OrderStatus, PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import { OrderIngestService } from '../apps/core/order-ingest.service'
import { TurnstileService } from '../auth/turnstile.service'
import { OrdersEventsService } from '../orders/orders-events.service'
import { OrderTransitionService } from '../orders/order-transition.service'
import { DashboardService } from './dashboard.service'

jest.setTimeout(180_000)
const prisma = new PrismaClient()
const stamp = `${Date.now()}`

/** The overview is cached for bursts only: an order event must never be answered with old figures. */
it('overview follows an ingested order and its status at once, within the cache window', async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(TurnstileService)
    .useValue({ verifyTurnstileToken: async () => true })
    .compile()
  const app: INestApplication = moduleRef.createNestApplication()
  await app.init()
  try {
    const tenantId = (await prisma.tenant.create({ data: { name: `LIVE ${stamp}`, slug: `live-${stamp}` } })).id
    const connection = await prisma.appConnection.create({
      data: { tenantId, name: 'Boutique', provider: 'shopify', externalAccountId: `live-${stamp}.myshopify.com`, credentialsEnc: 'x' } as never,
    })
    const dashboard = app.get(DashboardService)
    // Same filters on every call: without the change-aware cache the later reads would be stale hits.
    const from = new Date(Date.now() - 3_600_000)
    const to = new Date(Date.now() + 3_600_000)
    const read = async () => {
      const data = (await dashboard.getOverview({
        tenantId,
        filters: { preset: 'custom', from, to, dateBase: 'created', memberIds: [], connectionId: null, provider: null },
        actorUserId: 'owner',
        actorRole: 'OWNER',
      })) as { kpis: { orders: { value: number }; cancelled: { value: number }; pending: number } }
      return { orders: data.kpis.orders.value, pending: data.kpis.pending, cancelled: data.kpis.cancelled.value }
    }

    expect(await read()).toEqual({ orders: 0, pending: 0, cancelled: 0 })

    const ingest = app.get(OrderIngestService)
    const result = await ingest.upsertFromNormalized({
      tenantId,
      connectionId: connection.id,
      source: 'shopify',
      order: {
        externalId: `live-${stamp}`,
        externalNumber: '1003',
        createdAt: new Date(),
        currency: 'TND',
        total: 30,
        shippingFee: 0,
        isCod: true,
        customer: { name: 'Cliente Live', phone: '+21622100192' },
        shipping: { city: 'La Marsa', address: 'Centre', governorate: 'Tunis' },
        lines: [{ title: 'Article', quantity: 1, unitPrice: 30 }],
        cancelled: false,
      },
    })
    expect(app.get(OrdersEventsService).connectedClientsFor(tenantId)).toBe(0)
    expect(await read()).toEqual({ orders: 1, pending: 1, cancelled: 0 })

    await app.get(OrderTransitionService).transition(result.order.id, OrderStatus.CANCELLED, {
      tenantId,
      source: 'system',
      reason: 'e2e',
    })
    // The transition is announced by the outbox dispatch it starts after commit.
    const deadline = Date.now() + 2_000
    let after = await read()
    while (after.cancelled === 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100))
      after = await read()
    }
    expect(after).toEqual({ orders: 1, pending: 0, cancelled: 1 })
  } finally {
    await app.close()
    await prisma.$disconnect()
  }
})
