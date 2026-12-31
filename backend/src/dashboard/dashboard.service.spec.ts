import { OrderStatus } from '@prisma/client'

import { zonedDateTime, zonedParts } from '../confirmation/confirmation-schedule'
import { computePl } from '../finance/finance-math'
import {
  DashboardService,
  DEFAULT_DASHBOARD_TZ,
  addZonedCalendarDays,
  deltaPct,
  rate,
  resolvePeriod,
  resolveQueryPeriod,
  startOfZonedDay,
} from './dashboard.service'

const TZ = DEFAULT_DASHBOARD_TZ

describe('resolvePeriod / rate / deltaPct', () => {
  it('today at 10:00 compares to yesterday 00:00–10:00', () => {
    const now = zonedDateTime(TZ, 2026, 10, 22, 10, 0)
    const p = resolvePeriod('today', null, null, now, TZ)
    expect(p.from.getTime()).toBe(zonedDateTime(TZ, 2026, 10, 22, 0, 0).getTime())
    expect(p.to.getTime()).toBe(now.getTime())
    expect(p.prevFrom.getTime()).toBe(zonedDateTime(TZ, 2026, 10, 21, 0, 0).getTime())
    expect(p.prevTo.getTime()).toBe(zonedDateTime(TZ, 2026, 10, 21, 10, 0).getTime())
  })

  it('server in UTC still gives Tunis day boundaries', () => {
    // 2026-10-21 23:30 UTC = 2026-10-22 00:30 Africa/Tunis
    const now = new Date('2026-10-21T23:30:00.000Z')
    const p = resolvePeriod('today', null, null, now, TZ)
    const fromParts = zonedParts(p.from, TZ)
    expect(fromParts).toMatchObject({ year: 2026, month: 10, day: 22, hour: 0, minute: 0 })
    expect(p.to.getTime()).toBe(now.getTime())
    const prevFromParts = zonedParts(p.prevFrom, TZ)
    expect(prevFromParts).toMatchObject({ year: 2026, month: 10, day: 21, hour: 0, minute: 0 })
    const prevToParts = zonedParts(p.prevTo, TZ)
    expect(prevToParts).toMatchObject({ year: 2026, month: 10, day: 21, hour: 0, minute: 30 })
  })

  it('month on the 31st clamps previous to last day of a 30-day month', () => {
    // March 31 → February 2026 has 28 days
    const now = zonedDateTime(TZ, 2026, 3, 31, 15, 0)
    const p = resolvePeriod('month', null, null, now, TZ)
    expect(p.from.getTime()).toBe(zonedDateTime(TZ, 2026, 3, 1, 0, 0).getTime())
    expect(p.to.getTime()).toBe(now.getTime())
    expect(p.prevFrom.getTime()).toBe(zonedDateTime(TZ, 2026, 2, 1, 0, 0).getTime())
    expect(p.prevTo.getTime()).toBe(zonedDateTime(TZ, 2026, 2, 28, 15, 0).getTime())
  })

  it('7d = like-for-like window shifted back 7 calendar days', () => {
    const now = zonedDateTime(TZ, 2026, 10, 22, 15, 0)
    const p = resolvePeriod('7d', null, null, now, TZ)
    expect(p.to.getTime()).toBe(now.getTime())
    expect(p.from.getTime()).toBe(startOfZonedDay(addZonedCalendarDays(now, TZ, -6), TZ).getTime())
    expect(p.prevTo.getTime()).toBe(addZonedCalendarDays(now, TZ, -7).getTime())
    expect(p.prevFrom.getTime()).toBe(addZonedCalendarDays(p.from, TZ, -7).getTime())
    expect(p.to.getTime() - p.from.getTime()).toBe(p.prevTo.getTime() - p.prevFrom.getTime())
  })

  it('yesterday = previous calendar day 00:00→00:00', () => {
    const now = zonedDateTime(TZ, 2026, 10, 22, 15, 0)
    const p = resolvePeriod('yesterday', null, null, now, TZ)
    expect(p.from.getTime()).toBe(zonedDateTime(TZ, 2026, 10, 21, 0, 0).getTime())
    expect(p.to.getTime()).toBe(zonedDateTime(TZ, 2026, 10, 22, 0, 0).getTime())
    expect(p.prevFrom.getTime()).toBe(zonedDateTime(TZ, 2026, 10, 20, 0, 0).getTime())
    expect(p.prevTo.getTime()).toBe(p.from.getTime())
  })

  it('90d = like-for-like window shifted back 90 calendar days', () => {
    const now = zonedDateTime(TZ, 2026, 10, 22, 15, 0)
    const p = resolvePeriod('90d', null, null, now, TZ)
    expect(p.to.getTime()).toBe(now.getTime())
    expect(p.from.getTime()).toBe(startOfZonedDay(addZonedCalendarDays(now, TZ, -89), TZ).getTime())
    expect(p.prevTo.getTime()).toBe(addZonedCalendarDays(now, TZ, -90).getTime())
  })

  it('mois dernier = mois calendaire complet (TZ)', () => {
    const p = resolvePeriod('lastMonth', null, null, zonedDateTime(TZ, 2026, 10, 22, 12, 0), TZ)
    expect(zonedParts(p.from, TZ)).toMatchObject({ year: 2026, month: 9, day: 1 })
    expect(zonedParts(p.to, TZ)).toMatchObject({ year: 2026, month: 10, day: 1, hour: 0 })
  })

  it('from/to YYYY-MM-DD uses the same-length window right before', () => {
    const now = zonedDateTime(TZ, 2026, 12, 24, 12, 0)
    const p = resolveQueryPeriod('today', '2026-12-08', '2026-12-17', now, TZ)
    expect(zonedParts(p.from, TZ)).toMatchObject({ year: 2026, month: 12, day: 8, hour: 0 })
    expect(zonedParts(p.to, TZ)).toMatchObject({ year: 2026, month: 12, day: 18, hour: 0 })
    expect(p.to.getTime() - p.from.getTime()).toBe(p.prevTo.getTime() - p.prevFrom.getTime())
    expect(p.prevTo.getTime()).toBe(p.from.getTime())
  })

  it('23:30 Tunis still belongs to that calendar day', () => {
    const now = new Date('2026-12-24T22:30:00.000Z')
    const p = resolvePeriod('today', null, null, now, TZ)
    expect(zonedParts(p.from, TZ)).toMatchObject({ year: 2026, month: 12, day: 24, hour: 0 })
  })

  it('taux et deltas', () => {
    expect(rate(1, 4)).toBe(25)
    expect(rate(1, 0)).toBeNull()
    expect(deltaPct(150, 100)).toBe(50)
    expect(deltaPct(0, 0)).toBeNull()
    // Période précédente vide → null (UI : « Nouveau » / « — », jamais +100 %).
    expect(deltaPct(10, 0)).toBeNull()
  })
})

const D = (s: string) => new Date(`${s}T10:00:00`)
function order(partial: Record<string, unknown>) {
  return {
    id: 'o?',
    status: OrderStatus.PENDING,
    total: 0,
    codCollectedAmount: null,
    deliveryFee: null,
    customerPhone: 'P0',
    shippingGov: null,
    carrier: null,
    fulfillmentAccountId: null,
    tags: [],
    lines: [],
    createdAt: D('2026-10-10'),
    confirmedAt: null,
    ...partial,
  }
}

const ORDERS = [
  order({ id: 'o1', status: OrderStatus.DELIVERED, total: 100, customerPhone: 'P1', shippingGov: 'Tunis', carrier: 'intigo', deliveryFee: 7, confirmedAt: D('2026-10-03'), lines: [{ title: 'Produit A', sku: 'A', quantity: 2, unitPrice: 50 }] }),
  order({ id: 'o2', status: OrderStatus.PAID, total: 200, codCollectedAmount: 180, customerPhone: 'P2', shippingGov: 'Ariana', confirmedAt: D('2026-10-03'), lines: [{ title: 'Produit A', sku: 'A', quantity: 1, unitPrice: 50 }] }),
  order({ id: 'o3', status: OrderStatus.RETURNED, total: 50, customerPhone: 'P1', shippingGov: 'Tunis', confirmedAt: D('2026-10-04'), lines: [{ title: 'Produit B', sku: 'B', quantity: 1, unitPrice: 50 }] }),
  order({ id: 'o4', status: OrderStatus.CANCELLED, total: 80, tags: ['duplicate'] }),
  order({ id: 'o5', status: OrderStatus.CANCELLED, total: 80 }),
  order({ id: 'o6', status: OrderStatus.PENDING, total: 30 }),
  order({ id: 'o7', status: OrderStatus.CONFIRMED, total: 60, customerPhone: 'P3', confirmedAt: D('2026-10-05') }),
  order({ id: 'o8', status: OrderStatus.SHIPPED, total: 40, customerPhone: 'P4', carrier: 'intigo', deliveryFee: 7, confirmedAt: D('2026-10-06') }),
]

const HISTORY = [
  { orderId: 'o1', toStatus: OrderStatus.CONFIRMED, enteredAt: D('2026-10-03'), actorUserId: 'a1' },
  { orderId: 'o7', toStatus: OrderStatus.CONFIRMED, enteredAt: D('2026-10-05'), actorUserId: 'a1' },
  { orderId: 'o1', toStatus: OrderStatus.DELIVERED, enteredAt: D('2026-10-05'), actorUserId: null },
  { orderId: 'o2', toStatus: OrderStatus.DELIVERED, enteredAt: D('2026-10-06'), actorUserId: null },
  { orderId: 'o2', toStatus: OrderStatus.PAID, enteredAt: D('2026-10-07'), actorUserId: null },
  { orderId: 'o8', toStatus: OrderStatus.SHIPPED, enteredAt: D('2026-10-06'), actorUserId: null },
]

const ATTEMPTS = [
  { outcome: 'confirmed', agentUserId: 'a1', orderId: 'o7' },
  { outcome: 'no_answer', agentUserId: 'a1', orderId: 'o6' },
  { outcome: 'cancelled', agentUserId: 'a2', orderId: 'o4' },
  { outcome: 'recall', agentUserId: 'a2', orderId: 'o3' },
]

const SHIPPED = ['AT_FULFILLMENT', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED', 'DELIVERED', 'PAID', 'PARTIALLY_DELIVERED', 'RETURN_IN_TRANSIT', 'RETURNED']
const DELIVERED = ['DELIVERED', 'PAID', 'PARTIALLY_DELIVERED']
const sumOf = (rows: typeof ORDERS, pick: (o: (typeof ORDERS)[number]) => number) => rows.reduce((s, o) => s + pick(o), 0)
const iso = (d: Date | null) => (d ? d.toISOString() : null)

// SQL aggregate row of the fixture (what the statements compute server-side).
function aggregate() {
  return {
    pending: 3,
    orders: ORDERS.length,
    ordersAmount: sumOf(ORDERS, (o) => Number(o.total)),
    confirmed: ORDERS.filter((o) => o.confirmedAt || SHIPPED.includes(o.status) || ['CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL', 'PACKING', 'READY_TO_SHIP'].includes(o.status)).length,
    rateConfirmed: ORDERS.filter((o) => !['o4', 'o5'].includes(o.id) && (o.confirmedAt || SHIPPED.includes(o.status) || ['CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL', 'PACKING', 'READY_TO_SHIP'].includes(o.status))).length,
    treated: ORDERS.filter((o) => !['o4', 'o5'].includes(o.id) && (o.confirmedAt || SHIPPED.includes(o.status) || ['CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL', 'PACKING', 'READY_TO_SHIP'].includes(o.status) || String(o.status) === 'CANCELLED')).length,
    shipped: ORDERS.filter((o) => SHIPPED.includes(o.status)).length,
    delivered: ORDERS.filter((o) => DELIVERED.includes(o.status)).length,
    returned: ORDERS.filter((o) => String(o.status) === 'RETURNED').length,
    cancelled: ORDERS.filter((o) => String(o.status) === 'CANCELLED').length,
    revenue: sumOf(ORDERS.filter((o) => DELIVERED.includes(o.status)), (o) => Number(o.total)),
    collected: sumOf(ORDERS.filter((o) => String(o.status) === 'PAID'), (o) => Number(o.codCollectedAmount ?? o.total)),
    toCollect: sumOf(ORDERS.filter((o) => ['DELIVERED', 'PARTIALLY_DELIVERED'].includes(o.status)), (o) => Number(o.total)),
    deliveryCost: sumOf(ORDERS.filter((o) => SHIPPED.includes(o.status) && o.deliveryFee != null), (o) => Number(o.deliveryFee)),
    deliveryCostKnown: ORDERS.filter((o) => SHIPPED.includes(o.status) && o.deliveryFee != null).length,
    deliveryCostEstimated: ORDERS.filter((o) => SHIPPED.includes(o.status) && o.deliveryFee != null).length,
  }
}

const FLAGS = [
  { id: 'o4', kind: 'duplicate' },
  { id: 'o5', kind: 'test' },
]

const USERS = [
  { id: 'a1', fullName: 'Agent Un', email: 'a1@x.tn' },
  { id: 'a2', fullName: 'Agent Deux', email: 'a2@x.tn' },
]

function makeService() {
  const prisma = {
    // The overview runs on raw statements only; no model delegate is mocked on purpose (a stray
    // Prisma call would fail the test).
    $queryRaw: jest.fn(async (query: unknown) => {
      const text = JSON.stringify(query)
      // 1 — current period bundle (orders, history, attempts, products, customers, names…).
      if (text.includes('period_phones')) {
        return [
          {
            b: {
              orders: ORDERS.map((o) => ({ ...o, createdAt: iso(o.createdAt), confirmedAt: iso(o.confirmedAt) })),
              history: HISTORY.map((h) => ({ ...h, enteredAt: iso(h.enteredAt) })),
              flags: FLAGS,
              attempts: ATTEMPTS,
              products: [],
              customers: { total: 4, returning: 1 },
              confirmedStatus: ORDERS.map((o) => ({ id: o.id, status: o.status })),
              extra: [],
              audit: [{ userId: 'a1', n: 12 }],
              presence: [{ userId: 'a1', status: 'ONLINE' }],
              names: USERS,
              pending: 3,
              connections: [{ id: 'c1', name: 'Boutique', provider: 'shopify' }],
              members: [{ ...USERS[0], role: 'AGENT' }],
            },
          },
        ]
      }
      // 2 — attention queue + SLA settings + open stays.
      if (text.includes('statusSlaHours')) {
        const q = (status: OrderStatus) => {
          const rows = ORDERS.filter((o) => o.status === status)
          return { n: rows.length, oldest: iso(rows[0]?.createdAt ?? null) }
        }
        return [
          {
            b: {
              queue: {
                toConfirm: q(OrderStatus.PENDING),
                rescheduled: { n: 0, oldest: null },
                awaitingStock: { n: 0, oldest: null },
                readyToShip: q(OrderStatus.READY_TO_SHIP),
                failedDelivery: q(OrderStatus.DELIVERY_FAILED),
              },
              sla: {},
              open: [],
            },
          },
        ]
      }
      // 3 — previous-period spark series.
      if (text.includes('spark_series')) {
        return ORDERS.map((o) => ({
          createdAt: o.createdAt,
          status: o.status,
          confirmedAt: o.confirmedAt,
        }))
      }
      // 4 — previous-period counts.
      return [{ b: { agg: aggregate(), flags: FLAGS, sums: null } }]
    }),
    tenantConfirmationSettings: {
      findUnique: jest.fn(async () => ({ timezone: TZ })),
    },
  }
  return new DashboardService(prisma as never)
}

describe('DashboardService — définitions métriques (fixture)', () => {
  it('KPI commandes / réelles / taux / argent conformes à docs/METRICS.md', async () => {
    const service = makeService()
    const data = (await service.getOverview({
      tenantId: 't1',
      filters: {
        preset: 'custom',
        from: D('2026-10-01'),
        to: D('2026-11-01'),
        dateBase: 'created',
        memberIds: [],
        connectionId: null,
        provider: null,
      },
      actorUserId: 'owner1',
      actorRole: 'OWNER',
    })) as {
      kpis: Record<string, { value: number; delta: number | null } | number>
      rates: Record<string, { value: number | null; num: number; den: number }>
      calls: { total: number; ordersTreated: number }
      agents: Array<{ userId: string; deliveryRateOfConfirmed: number | null; tier: string | null }>
      series: Array<{ orders: number; toCollect: number }>
    }

    expect(data.kpis.orders).toMatchObject({ value: 8 })
    expect(data.kpis.ordersAmount).toMatchObject({ value: 640 })
    expect(data.kpis.realOrders).toMatchObject({ value: 6 })
    expect(data.kpis.duplicatesRemoved).toBe(2)
    expect(data.kpis.confirmed).toMatchObject({ value: 5 })
    // Taux de confirmation = confirmées ÷ traitées (5 / 5, o4 doublon et o5 test exclus, o6 en attente hors dénominateur)
    expect(data.rates.confirmation).toMatchObject({ value: 100, num: 5, den: 5 })
    expect(data.kpis.shipped).toMatchObject({ value: 4 })
    expect(data.kpis.delivered).toMatchObject({ value: 2 })
    // Livraison globale = livrées / confirmées → 40 %
    expect(data.rates.delivery).toMatchObject({ value: 40, num: 2, den: 5 })
    expect(data.rates.returns).toMatchObject({ value: 25, num: 1, den: 4 })
    expect(data.rates.conversion).toMatchObject({ value: 25, num: 2, den: 8 })
    expect(data.kpis.revenue).toMatchObject({ value: 300 })
    expect(data.kpis.collected).toMatchObject({ value: 180 })
    // À encaisser = même définition que Finance (computePl) : livrées non PAID.
    const financeToCollect =
      computePl({ orders: ORDERS, expensesMillimes: 0, payrollMillimes: 0 }).toCollectMillimes / 1000
    expect(financeToCollect).toBe(100)
    expect(data.kpis.toCollect).toMatchObject({ value: financeToCollect })
    expect(data.series.reduce((s, d) => s + d.toCollect, 0)).toBe(financeToCollect)
    // Panier moyen = montant commandes / commandes réelles (640 / 6)
    expect(data.kpis.avgBasket).toMatchObject({ value: Math.round((640 / 6) * 100) / 100 })
    expect(data.kpis.deliveryCostPerSale).toMatchObject({ value: 3.5 })
    expect(data.kpis.pending).toBe(3)
    expect(data.calls.total).toBe(4)
    expect(data.series.reduce((s, d) => s + d.orders, 0)).toBe(8)

    const a1 = data.agents.find((a) => a.userId === 'a1')
    expect(a1?.deliveryRateOfConfirmed).toBe(50)
    expect(a1?.tier).toBe('silver')
  })

  it('un AGENT est restreint à ses propres statistiques', async () => {
    const service = makeService()
    const data = (await service.getOverview({
      tenantId: 't1',
      filters: {
        preset: 'custom',
        from: D('2026-10-01'),
        to: D('2026-11-01'),
        dateBase: 'created',
        memberIds: [],
        connectionId: null,
        provider: null,
      },
      actorUserId: 'a1',
      actorRole: 'AGENT',
    })) as { restricted: boolean }
    expect(data.restricted).toBe(true)
  })
})
