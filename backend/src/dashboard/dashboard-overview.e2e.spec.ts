process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { OrderStatus, PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { PrismaService } from '../prisma/prisma.service'
import { DashboardService } from './dashboard.service'

jest.setTimeout(180_000)
const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const H = 3_600_000
const D = (days: number, hour = 10) => new Date(Date.UTC(2026, 9, 1 + days, hour))

/**
 * Accueil overview: a cold call is 3 statements (period bundle, previous-period counts,
 * attention). The numbers below were captured from the previous multi-query implementation
 * on this same fixture (created + action modes, member filter), so any drift is a regression.
 */
it('overview: same numbers as the multi-query version, in 3 statements', async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(TurnstileService)
    .useValue({ verifyTurnstileToken: async () => true })
    .compile()
  const app: INestApplication = moduleRef.createNestApplication()
  await app.init()
  const tenantId = (await prisma.tenant.create({ data: { name: `OV ${stamp}`, slug: `ov-${stamp}` } })).id
  const mkUser = (n: string) =>
    prisma.user.create({ data: { email: `${n}.${stamp}@example.com`, passwordHash: 'x', fullName: `Agent ${n}`, status: 'ACTIVE', tenantId } })
  const a1 = await mkUser('a1')
  const a2 = await mkUser('a2')
  await prisma.membership.create({ data: { userId: a1.id, tenantId, role: 'AGENT' } })
  await prisma.membership.create({ data: { userId: a2.id, tenantId, role: 'AGENT' } })
  await prisma.agentPresence.create({ data: { tenantId, userId: a1.id, status: 'ONLINE' } }).catch(() => undefined)
  const conn = await prisma.appConnection.create({ data: { tenantId, name: 'Boutique', provider: 'shopify' } as never }).catch(() => null)

  type Spec = { key: string; status: OrderStatus; total: number; phone: string; gov?: string; carrier?: string; fee?: number; feeSource?: string; shipCost?: number; cod?: number; tags?: string[]; day: number; confirmed?: number; lines?: unknown[]; assigned?: string }
  const specs: Spec[] = [
    { key: 'o1', status: OrderStatus.DELIVERED, total: 100, phone: 'P1', gov: 'Tunis', carrier: 'intigo', fee: 7, feeSource: 'ESTIMATE', day: 9, confirmed: 3, lines: [{ title: 'Produit A', sku: 'A', quantity: 2, unitPrice: 50 }] },
    { key: 'o2', status: OrderStatus.PAID, total: 200, phone: 'P2', gov: 'Ariana', cod: 180, day: 9, confirmed: 3, lines: [{ title: 'Produit A', sku: 'A', quantity: 1, unitPrice: 50 }] },
    { key: 'o3', status: OrderStatus.RETURNED, total: 50, phone: 'P1', gov: 'Tunis', day: 9, confirmed: 4, lines: [{ title: 'Produit B', sku: 'B', quantity: 1, unitPrice: 50 }] },
    { key: 'o4', status: OrderStatus.CANCELLED, total: 80, phone: 'P0', tags: ['duplicate'], day: 9 },
    { key: 'o5', status: OrderStatus.CANCELLED, total: 80, phone: 'P0', day: 9 },
    { key: 'o6', status: OrderStatus.PENDING, total: 30, phone: 'P0', day: 9 },
    { key: 'o7', status: OrderStatus.CONFIRMED, total: 60, phone: 'P3', day: 9, confirmed: 5 },
    { key: 'o8', status: OrderStatus.SHIPPED, total: 40, phone: 'P4', carrier: 'intigo', fee: 7, shipCost: 6.5, day: 9, confirmed: 6 },
    { key: 'o9', status: OrderStatus.DELIVERED, total: 90, phone: 'P5', gov: 'Sfax', day: 12, confirmed: 12, tags: ['test'] },
    { key: 'p1', status: OrderStatus.DELIVERED, total: 70, phone: 'P1', gov: 'Tunis', carrier: 'intigo', fee: 7, day: -3, confirmed: -4 }, // previous period
    { key: 'p2', status: OrderStatus.PAID, total: 55, phone: 'P6', cod: 55, day: -5, confirmed: -6 },
    { key: 'p3', status: OrderStatus.PENDING, total: 20, phone: 'P7', day: -2 },
    { key: 'e1', status: OrderStatus.DELIVERED, total: 33, phone: 'P8', gov: 'Tunis', carrier: 'intigo', fee: 5, day: -10, confirmed: -9 }, // created before the previous period, acted in-period
  ]
  const ids: Record<string, string> = {}
  for (const s of specs) {
    const o = await prisma.order.create({
      data: {
        tenantId, source: 'manual', status: s.status, currency: 'TND', total: s.total, shippingFee: 7, isCod: true,
        customerName: 'N', customerPhone: s.phone, shippingCity: 'La Marsa', shippingAddress: 'x', shippingGov: s.gov ?? 'Tunis',
        carrier: s.carrier ?? null, deliveryFee: s.fee ?? null, deliveryFeeSource: (s.feeSource as never) ?? null, shippingTotalCost: s.shipCost ?? null,
        codCollectedAmount: s.cod ?? null, tags: s.tags ?? [], lines: (s.lines ?? []) as object[], createdAt: D(s.day),
        confirmedAt: s.confirmed != null ? D(s.confirmed) : null, assignedUserId: s.key === 'o7' ? a1.id : null,
        connectionId: conn?.id ?? null,
      } as never,
    })
    ids[s.key] = o.id
  }
  const hist = (key: string, toStatus: OrderStatus, day: number, actor: string | null) =>
    prisma.orderStatusHistory.create({ data: { orderId: ids[key], toStatus, enteredAt: D(day), actorUserId: actor } as never })
  await hist('o1', OrderStatus.CONFIRMED, 3, a1.id); await hist('o1', OrderStatus.DELIVERED, 5, null)
  await hist('o7', OrderStatus.CONFIRMED, 5, a1.id); await hist('o2', OrderStatus.DELIVERED, 6, null)
  await hist('o2', OrderStatus.PAID, 7, null); await hist('o8', OrderStatus.SHIPPED, 6, null)
  await hist('o3', OrderStatus.CONFIRMED, 4, a2.id); await hist('e1', OrderStatus.DELIVERED, 8, null)
  await hist('e1', OrderStatus.SHIPPED, 7, null); await hist('o9', OrderStatus.DELIVERED, 13, null)
  await hist('p1', OrderStatus.DELIVERED, -3, null); await hist('p2', OrderStatus.PAID, -4, null)
  await hist('p3', OrderStatus.PENDING, -2, null)
  const att = (key: string, outcome: string, agent: string) => prisma.confirmationAttempt.create({ data: { tenantId, orderId: ids[key], agentUserId: agent, outcome, previousStatus: OrderStatus.PENDING, previousAttemptCount: 0, createdAt: D(9) } as never })
  await att('o7', 'confirmed', a1.id); await att('o6', 'no_answer', a1.id); await att('o4', 'duplicate', a2.id); await att('o3', 'recall', a2.id)
  await prisma.auditLog.create({ data: { tenantId, userId: a1.id, action: 'x', createdAt: D(9) } as never }).catch(() => undefined)
  await prisma.tenantConfirmationSettings.upsert({ where: { tenantId }, create: { tenantId } as never, update: {} }).catch(() => undefined)

  const svc = app.get(DashboardService)
  const db = app.get(PrismaService)
  const rawSpy = jest.spyOn(db, '$queryRaw')
  const modelSpies: jest.SpyInstance[] = []
  for (const [model, methods] of Object.entries({
    order: ['findMany', 'count', 'aggregate', 'groupBy'],
    user: ['findMany'],
    membership: ['findMany'],
    appConnection: ['findMany'],
    auditLog: ['groupBy'],
    agentPresence: ['findMany'],
    confirmationAttempt: ['findMany'],
    orderStatusHistory: ['findMany'],
    tenantConfirmationSettings: ['findUnique'],
  })) {
    for (const m of methods) modelSpies.push(jest.spyOn((db as never)[model], m))
  }
  const run = async (dateBase: 'created' | 'action', memberIds: string[]) => {
    const filters = { preset: 'custom' as const, from: D(0, 0), to: D(15, 0), dateBase, memberIds, connectionId: null, provider: null }
    return (await svc.getOverview({ tenantId, filters, actorUserId: 'owner', actorRole: 'OWNER' })) as any
  }

  const created = await run('created', [])
  // Four statements: bundle + previous-period counts + previous spark series + attention.
  // Nothing else touches the DB via Prisma model delegates.
  expect(rawSpy).toHaveBeenCalledTimes(4)
  expect(modelSpies.reduce((n, spy) => n + spy.mock.calls.length, 0)).toBe(0)
  expect(created.kpis).toMatchObject({
    orders: { value: 9, delta: 125 },
    realOrders: { value: 7, delta: 75 },
    duplicatesRemoved: 2,
    confirmed: { value: 6, delta: 100 },
    shipped: { value: 5, delta: 66.7 },
    delivered: { value: 3, delta: 0 },
    returned: { value: 1, delta: null },
    cancelled: { value: 2, delta: null },
    pending: 2,
    revenue: { value: 390, delta: 146.8 },
    collected: { value: 180, delta: 227.3 },
    toCollect: { value: 190, delta: 84.5 },
    avgBasket: { value: 104.29, delta: 134.3 },
    deliveryCost: 13.5,
  })
  expect(created.calls.total).toBe(4)
  expect(created.agents.find((a: any) => a.userId === a1.id)).toMatchObject({ name: 'Agent a1', calls: 2, confirmedOrders: 2, delivered: 1, tier: 'silver' })
  expect(created.team).toEqual([{ userId: a1.id, name: 'Agent a1', actions: 1, presence: 'ONLINE' }])
  expect(created.topProducts[0]).toMatchObject({ title: 'Produit A', qty: 3, revenue: 150, orders: 2 })
  expect(created.customers).toEqual({ total: 6, new: 5, returning: 1, returnRate: 16.7 })
  expect(created.filtersData.members.map((m: any) => m.name).sort()).toEqual(['Agent a1', 'Agent a2'])

  // « Action » date base: events counted in the window (history), previous period from its own history.
  const action = await run('action', [])
  expect(action.kpis).toMatchObject({
    confirmed: { value: 3, delta: null },
    shipped: { value: 2, delta: null },
    delivered: { value: 4, delta: 100 },
    revenue: { value: 423, delta: 238.4 },
    collected: { value: 180, delta: 227.3 },
    toCollect: { value: 223, delta: 218.6 },
    deliveryCost: 12,
  })
  expect(action.logistics[0]).toMatchObject({ carrier: 'intigo', handed: 2, delivered: 1, avgDeliveryHours: 24 })

  const mine = await run('created', [a1.id])
  expect(mine.kpis).toMatchObject({ orders: { value: 1 }, confirmed: { value: 1 }, confirmationRate: 100 })
  expect(mine.agents).toHaveLength(1)

  // Home paints /dashboard/attention and /dashboard/overview together: one shared computation.
  rawSpy.mockClear()
  const filters = { preset: 'custom' as const, from: D(0, 0), to: D(15, 0), dateBase: 'created' as const, memberIds: [], connectionId: null, provider: null }
  const both = await Promise.all([
    svc.getAttention({ tenantId, filters: { ...filters, memberIds: [a2.id] }, actorUserId: 'o', actorRole: 'OWNER' }),
    svc.getAttention({ tenantId, filters: { ...filters, memberIds: [a2.id] }, actorUserId: 'o', actorRole: 'OWNER' }),
  ])
  expect(rawSpy).toHaveBeenCalledTimes(1)
  expect(both[0].attention.toConfirm.count).toBe(0)

  // AuditLog is append-only on purpose: its tenant (and users) stay behind in the test DB.
  for (const cleanup of [
    () => prisma.confirmationAttempt.deleteMany({ where: { tenantId } }),
    () => prisma.orderStatusHistory.deleteMany({ where: { orderId: { in: Object.values(ids) } } }),
    () => prisma.auditLog.deleteMany({ where: { tenantId } }),
    () => prisma.order.deleteMany({ where: { tenantId } }),
    () => prisma.appConnection.deleteMany({ where: { tenantId } }),
    () => prisma.agentPresence.deleteMany({ where: { tenantId } }),
    () => prisma.membership.deleteMany({ where: { tenantId } }),
    () => prisma.user.deleteMany({ where: { tenantId } }),
    () => prisma.tenant.delete({ where: { id: tenantId } }),
  ]) await cleanup().catch(() => undefined)
  await app.close()
  await prisma.$disconnect()
})
