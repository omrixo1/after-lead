import { Injectable, Logger } from '@nestjs/common'
import { OrderStatus, Prisma } from '@prisma/client'

import { parseStatusSlaHours, statusSlaHoursMap } from '../confirmation/status-sla'
import { PrismaService } from '../prisma/prisma.service'
import { orderToCollectMillimes, TO_COLLECT_STATUSES } from '../finance/finance-math'

export type AttentionTile = { count: number; oldestAgeHours: number | null }

export type DashboardAttention = {
  toConfirm: AttentionTile
  rescheduledDueToday: AttentionTile
  awaitingStock: AttentionTile
  readyToShip: AttentionTile
  late: AttentionTile
  failedDelivery: AttentionTile
}

export type DashboardSeriesPoint = {
  day: string
  orders: number
  confirmed: number
  pending: number
  cancelled: number
  delivered: number
  /** @deprecated alias of pending+non-terminal leftovers for older clients */
  other: number
  revenue: number
  toCollect: number
  collected: number
}

const TIMING = process.env.DASHBOARD_TIMING === '1'

export type DateBase = 'created' | 'action'
export type PeriodPreset = 'today' | '7d' | '30d' | 'month' | 'lastMonth' | 'custom'

export type DashboardFilters = {
  preset: PeriodPreset
  from: Date
  to: Date
  dateBase: DateBase
  memberIds: string[]
  connectionId: string | null
  provider: string | null
  /** Filtre produit (Analytique Confirmations). */
  productId?: string | null
  /** Exclure leads tagués doublon / faux numéro (dénominateurs). */
  excludeDupFake?: boolean
}

const DAY_MS = 86_400_000

/** Résout une période + la période précédente équivalente (pour les deltas). */
export function resolvePeriod(
  preset: PeriodPreset,
  customFrom?: Date | null,
  customTo?: Date | null,
  now: Date = new Date(),
): { from: Date; to: Date; prevFrom: Date; prevTo: Date } {
  const startOfDay = (d: Date) => {
    const c = new Date(d)
    c.setHours(0, 0, 0, 0)
    return c
  }
  let from: Date
  let to: Date
  switch (preset) {
    case 'today':
      from = startOfDay(now)
      to = new Date(from.getTime() + DAY_MS)
      break
    case '7d':
      to = new Date(startOfDay(now).getTime() + DAY_MS)
      from = new Date(to.getTime() - 7 * DAY_MS)
      break
    case '30d':
      to = new Date(startOfDay(now).getTime() + DAY_MS)
      from = new Date(to.getTime() - 30 * DAY_MS)
      break
    case 'month':
      from = new Date(now.getFullYear(), now.getMonth(), 1)
      to = new Date(now.getFullYear(), now.getMonth() + 1, 1)
      break
    case 'lastMonth':
      from = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      to = new Date(now.getFullYear(), now.getMonth(), 1)
      break
    default:
      from = customFrom ? startOfDay(customFrom) : startOfDay(now)
      to = customTo ? new Date(startOfDay(customTo).getTime() + DAY_MS) : new Date(from.getTime() + DAY_MS)
  }
  const duration = to.getTime() - from.getTime()
  return { from, to, prevFrom: new Date(from.getTime() - duration), prevTo: from }
}

export function rate(num: number, den: number): number | null {
  if (!den) return null
  return Math.round((num / den) * 1000) / 10
}

/** Delta % ; `null` si la période précédente est vide (l’UI affiche « Nouveau » / « — »). */
export function deltaPct(current: number, previous: number): number | null {
  if (!previous) return null
  return Math.round(((current - previous) / previous) * 1000) / 10
}

const SHIPPED_STATUSES: OrderStatus[] = [
  OrderStatus.AT_FULFILLMENT,
  OrderStatus.SHIPPED,
  OrderStatus.OUT_FOR_DELIVERY,
  OrderStatus.DELIVERY_FAILED,
  OrderStatus.DELIVERED,
  OrderStatus.PAID,
  OrderStatus.PARTIALLY_DELIVERED,
  OrderStatus.RETURN_IN_TRANSIT,
  OrderStatus.RETURNED,
]
const DELIVERED_STATUSES: OrderStatus[] = [
  OrderStatus.DELIVERED,
  OrderStatus.PAID,
  OrderStatus.PARTIALLY_DELIVERED,
]
const PENDING_STATUSES: OrderStatus[] = [
  OrderStatus.PENDING,
  OrderStatus.AWAITING_STOCK,
  OrderStatus.POSTPONED,
  OrderStatus.UNREACHABLE,
]

type OrderRow = {
  id: string
  status: OrderStatus
  total: Prisma.Decimal | number
  codCollectedAmount: Prisma.Decimal | number | null
  deliveryFee: Prisma.Decimal | number | null
  shippingTotalCost?: Prisma.Decimal | number | null
  deliveryFeeSource?: string | null
  customerPhone: string
  shippingGov: string | null
  carrier: string | null
  fulfillmentAccountId: string | null
  tags: string[]
  lines: Prisma.JsonValue
  createdAt: Date
  confirmedAt: Date | null
}

const ATTENTION_REUSE_MS = 5_000

const num = (v: Prisma.Decimal | number | null | undefined) => (v == null ? 0 : Number(v))
const dayKey = (d: Date) => d.toISOString().slice(0, 10)

@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name)
  private readonly cache = new Map<string, { at: number; data: unknown }>()
  private readonly attentionShared = new Map<string, { at: number; promise: Promise<DashboardAttention> }>()

  constructor(private readonly prisma: PrismaService) {}

  private async timed<T>(label: string, fn: () => Promise<T>): Promise<T> {
    if (!TIMING) return fn()
    const t0 = Date.now()
    const out = await fn()
    this.logger.log(`[timing] ${label}: ${Date.now() - t0} ms`)
    return out
  }

  /**
   * Fast Accueil KPI tiles only (no period aggregates / series).
   * Home paints these first; overview loads the chart afterward.
   */
  async getAttention(args: {
    tenantId: string
    filters: DashboardFilters
    actorUserId: string
    actorRole: string | null
  }) {
    const restricted = args.actorRole === 'AGENT'
    const filters = restricted
      ? { ...args.filters, memberIds: [args.actorUserId] }
      : args.filters
    const attention = await this.sharedAttention(args.tenantId, filters)
    return { attention, generatedAt: new Date().toISOString(), restricted }
  }

  async getOverview(args: {
    tenantId: string
    filters: DashboardFilters
    actorUserId: string
    actorRole: string | null
  }) {
    const restricted = args.actorRole === 'AGENT'
    const filters = restricted
      ? { ...args.filters, memberIds: [args.actorUserId] }
      : args.filters
    const cacheKey = JSON.stringify([args.tenantId, filters, restricted ? args.actorUserId : 'all'])
    const hit = this.cache.get(cacheKey)
    if (hit && Date.now() - hit.at < 60_000) return hit.data

    const { from, to } = filters
    const duration = to.getTime() - from.getTime()
    const prevFrom = new Date(from.getTime() - duration)
    // Sequential periods: parallel computePeriod fan-out (6+ queries each × 2 + attention)
    // exhausted Supabase session/txn pools (Accueil → pool timeout / EMAXCONNSESSION).
    // Attention is also available via GET /dashboard/attention for fast Accueil cards.
    const period = await this.computePeriod(args.tenantId, filters, from, to)
    const [previous, attention] = await Promise.all([
      this.computePeriod(args.tenantId, filters, prevFrom, from, true),
      this.sharedAttention(args.tenantId, filters),
    ])

    const kpi = (
      value: number,
      prev: number,
      money = false,
    ): { value: number; delta: number | null } => ({
      value: money ? Math.round(value * 100) / 100 : value,
      delta: deltaPct(value, prev),
    })

    const data = {
      period: { from: from.toISOString(), to: to.toISOString(), prevFrom: prevFrom.toISOString() },
      dateBase: filters.dateBase,
      restricted,
      kpis: {
        orders: kpi(period.counts.orders, previous.counts.orders),
        ordersAmount: kpi(period.counts.ordersAmount, previous.counts.ordersAmount, true),
        realOrders: kpi(period.counts.realOrders, previous.counts.realOrders),
        duplicatesRemoved: period.counts.duplicates + period.counts.testOrders,
        confirmed: kpi(period.counts.confirmed, previous.counts.confirmed),
        // Aligné docs/METRICS.md § Confirmations : confirmation globale = confirmées / prospects.
        confirmationRate: rate(period.counts.confirmed, period.counts.orders),
        shipped: kpi(period.counts.shipped, previous.counts.shipped),
        delivered: kpi(period.counts.delivered, previous.counts.delivered),
        // Livraison globale = livrées / confirmées.
        deliveryRate: rate(period.counts.delivered, period.counts.confirmed),
        returned: kpi(period.counts.returned, previous.counts.returned),
        returnRate: rate(period.counts.returned, period.counts.shipped),
        cancelled: kpi(period.counts.cancelled, previous.counts.cancelled),
        pending: period.counts.pending,
        revenue: kpi(period.counts.revenue, previous.counts.revenue, true),
        collected: kpi(period.counts.collected, previous.counts.collected, true),
        toCollect: kpi(period.counts.toCollect, previous.counts.toCollect, true),
        avgBasket: kpi(period.counts.avgBasket, previous.counts.avgBasket, true),
        deliveryCostPerSale: kpi(
          period.counts.deliveryCostPerSale,
          previous.counts.deliveryCostPerSale,
          true,
        ),
        deliveryCost: period.counts.deliveryCost,
        deliveryCostKnown: period.counts.deliveryCostKnown,
        deliveryCostEstimated: period.counts.deliveryCostEstimated,
        conversionRate: rate(period.counts.delivered, period.counts.orders),
      },
      rates: {
        confirmation: {
          value: rate(period.counts.confirmed, period.counts.orders),
          num: period.counts.confirmed,
          den: period.counts.orders,
        },
        delivery: {
          value: rate(period.counts.delivered, period.counts.confirmed),
          num: period.counts.delivered,
          den: period.counts.confirmed,
        },
        returns: {
          value: rate(period.counts.returned, period.counts.shipped),
          num: period.counts.returned,
          den: period.counts.shipped,
        },
        conversion: {
          value: rate(period.counts.delivered, period.counts.orders),
          num: period.counts.delivered,
          den: period.counts.orders,
        },
      },
      series: period.series,
      attention,
      calls: period.calls,
      agents: period.agents,
      logistics: period.logistics,
      topProducts: period.topProducts,
      topGovernorates: period.topGovernorates,
      customers: period.customers,
      team: period.team,
      filtersData: period.filtersData,
      generatedAt: new Date().toISOString(),
    }
    this.cache.set(cacheKey, { at: Date.now(), data })
    return data
  }

  private baseOrderWhere(
    tenantId: string,
    f: DashboardFilters,
  ): Prisma.OrderWhereInput {
    const where: Prisma.OrderWhereInput = { tenantId }
    if (f.connectionId) where.connectionId = f.connectionId
    if (f.provider) {
      where.OR = [{ source: f.provider }, { connection: { provider: f.provider } }]
    }
    if (f.memberIds.length) where.assignedUserId = { in: f.memberIds }
    return where
  }

  /** Filtres boutique/canal/membres sous forme de fragments SQL (requêtes chaudes en brut). */
  private filterSql(f: DashboardFilters, alias = 'o'): Prisma.Sql {
    const parts: Prisma.Sql[] = []
    if (f.connectionId) {
      parts.push(Prisma.sql`AND ${Prisma.raw(`"${alias}"."connectionId"`)} = ${f.connectionId}`)
    }
    if (f.provider) {
      parts.push(
        Prisma.sql`AND (${Prisma.raw(`"${alias}"."source"`)} = ${f.provider} OR ${Prisma.raw(
          `"${alias}"."connectionId"`,
        )} IN (SELECT "id" FROM "AppConnection" WHERE "provider" = ${f.provider}))`,
      )
    }
    if (f.memberIds.length) {
      parts.push(
        Prisma.sql`AND ${Prisma.raw(`"${alias}"."assignedUserId"`)} IN (${Prisma.join(f.memberIds)})`,
      )
    }
    return parts.length > 0 ? Prisma.join(parts, ' ') : Prisma.empty
  }

  /** Liste de statuts en littéraux SQL (valeurs d'enum internes, jamais d'entrée utilisateur). */
  private statusIn(statuses: OrderStatus[]): Prisma.Sql {
    return Prisma.raw(`(${statuses.map((s) => `'${s}'`).join(', ')})`)
  }

  /** Ids des commandes doublons / tests de la fenêtre (tag ou issue d'appel), en une requête jointe. */
  private async fetchFlagIds(
    tenantId: string,
    f: DashboardFilters,
    from: Date,
    to: Date,
  ): Promise<{ dupIds: Set<string>; testIds: Set<string> }> {
    const window_ = Prisma.sql`o."tenantId" = ${tenantId} AND o."createdAt" >= ${from} AND o."createdAt" < ${to}`
    const rows = await this.prisma.$queryRaw<Array<{ id: string; kind: string }>>(Prisma.sql`
      SELECT o."id" AS "id", 'duplicate' AS "kind" FROM "Order" o
      WHERE ${window_} AND 'duplicate' = ANY(o."tags") ${this.filterSql(f)}
      UNION
      SELECT o."id" AS "id", 'test' AS "kind" FROM "Order" o
      WHERE ${window_} AND 'test' = ANY(o."tags") ${this.filterSql(f)}
      UNION
      SELECT a."orderId" AS "id", CASE WHEN a."outcome" = 'duplicate' THEN 'duplicate' ELSE 'test' END AS "kind"
      FROM "ConfirmationAttempt" a
      JOIN "Order" o ON o."id" = a."orderId"
      WHERE a."tenantId" = ${tenantId} AND a."outcome" IN ('duplicate', 'test_order') AND a."undoneAt" IS NULL
        AND o."createdAt" >= ${from} AND o."createdAt" < ${to} ${this.filterSql(f)}
    `)
    const dupIds = new Set<string>()
    const testIds = new Set<string>()
    for (const r of rows) (r.kind === 'duplicate' ? dupIds : testIds).add(r.id)
    return { dupIds, testIds }
  }

  /**
   * Compteurs seuls (période précédente, pour les deltas) : tout est agrégé en SQL,
   * aucune ligne de commande n'est rapatriée — c'est le chemin qui tient la cible perf.
   */
  private async computeCountsOnly(
    tenantId: string,
    f: DashboardFilters,
    from: Date,
    to: Date,
  ) {
    const shippedIn = this.statusIn(SHIPPED_STATUSES)
    const deliveredIn = this.statusIn(DELIVERED_STATUSES)
    const toCollectIn = this.statusIn([...TO_COLLECT_STATUSES] as OrderStatus[])
    type Agg = {
      orders: number; ordersAmount: number; confirmed: number; shipped: number
      delivered: number; returned: number; cancelled: number; revenue: number
      collected: number; toCollect: number; deliveryCost: number; deliveryCostKnown: number; deliveryCostEstimated: number
      pending: number
    }
    const pendingIn = this.statusIn(PENDING_STATUSES)
    const [aggRows, { dupIds, testIds }] = await Promise.all([
      this.prisma.$queryRaw<Agg[]>(Prisma.sql`
        SELECT COUNT(*)::int AS "orders",
          COALESCE(SUM(o."total"), 0)::float8 AS "ordersAmount",
          COUNT(*) FILTER (WHERE o."confirmedAt" IS NOT NULL OR o."status" IN ${shippedIn}
            OR o."status" IN ('CONFIRMED', 'PACKING', 'READY_TO_SHIP'))::int AS "confirmed",
          COUNT(*) FILTER (WHERE o."status" IN ${shippedIn})::int AS "shipped",
          COUNT(*) FILTER (WHERE o."status" IN ${deliveredIn})::int AS "delivered",
          COUNT(*) FILTER (WHERE o."status" = 'RETURNED')::int AS "returned",
          COUNT(*) FILTER (WHERE o."status" = 'CANCELLED')::int AS "cancelled",
          COALESCE(SUM(o."total") FILTER (WHERE o."status" IN ${deliveredIn}), 0)::float8 AS "revenue",
          COALESCE(SUM(COALESCE(o."codCollectedAmount", o."total")) FILTER (WHERE o."status" = 'PAID'), 0)::float8 AS "collected",
          COALESCE(SUM(o."total") FILTER (WHERE o."status" IN ${toCollectIn}), 0)::float8 AS "toCollect",
          COALESCE(SUM(COALESCE(o."shippingTotalCost", o."deliveryFee")) FILTER (WHERE o."status" IN ${shippedIn} AND COALESCE(o."shippingTotalCost", o."deliveryFee") IS NOT NULL), 0)::float8 AS "deliveryCost",
          COUNT(*) FILTER (WHERE o."status" IN ${shippedIn} AND COALESCE(o."shippingTotalCost", o."deliveryFee") IS NOT NULL)::int AS "deliveryCostKnown",
          COUNT(*) FILTER (WHERE o."status" IN ${shippedIn} AND o."deliveryFee" IS NOT NULL AND (o."deliveryFeeSource" IS NULL OR o."deliveryFeeSource" = 'ESTIMATE'))::int AS "deliveryCostEstimated",
          (SELECT COUNT(*) FROM "Order" o WHERE o."tenantId" = ${tenantId} AND o."status" IN ${pendingIn}
            ${this.filterSql(f)})::int AS "pending"
        FROM "Order" o
        WHERE o."tenantId" = ${tenantId} AND o."createdAt" >= ${from} AND o."createdAt" < ${to}
          ${this.filterSql(f)}
      `),
      this.fetchFlagIds(tenantId, f, from, to),
    ])
    const agg = aggRows[0]

    let { confirmed, shipped, delivered, returned, cancelled, revenue, collected, toCollect, deliveryCost, deliveryCostKnown, deliveryCostEstimated } = agg
    if (f.dateBase === 'action') {
      const grouped = await this.prisma.$queryRaw<Array<{ s: OrderStatus; n: number }>>(Prisma.sql`
        SELECT h."toStatus" AS "s", COUNT(DISTINCT h."orderId")::int AS "n"
        FROM "OrderStatusHistory" h
        JOIN "Order" o ON o."id" = h."orderId"
        WHERE h."enteredAt" >= ${from} AND h."enteredAt" < ${to} AND o."tenantId" = ${tenantId}
          ${this.filterSql(f)}
        GROUP BY 1
      `)
      const nOf = (ss: OrderStatus[]) =>
        grouped.filter((g) => ss.includes(g.s)).reduce((sum, g) => sum + Number(g.n), 0)
      confirmed = nOf([OrderStatus.CONFIRMED])
      shipped = nOf([OrderStatus.AT_FULFILLMENT, OrderStatus.SHIPPED, OrderStatus.OUT_FOR_DELIVERY])
      delivered = nOf(DELIVERED_STATUSES)
      returned = nOf([OrderStatus.RETURNED])
      cancelled = nOf([OrderStatus.CANCELLED])
      const handedIn = this.statusIn([OrderStatus.AT_FULFILLMENT, OrderStatus.SHIPPED, OrderStatus.OUT_FOR_DELIVERY])
      const sumOver = async (select: string, statuses: Prisma.Sql) =>
        Number(
          (
            await this.prisma.$queryRaw<Array<{ v: number }>>(Prisma.sql`
              SELECT ${Prisma.raw(select)} AS "v" FROM "Order" o
              WHERE o."id" IN (
                SELECT DISTINCT h."orderId" FROM "OrderStatusHistory" h
                JOIN "Order" oo ON oo."id" = h."orderId"
                WHERE h."enteredAt" >= ${from} AND h."enteredAt" < ${to} AND oo."tenantId" = ${tenantId}
                  AND h."toStatus" IN ${statuses} ${this.filterSql(f, 'oo')}
              )
            `)
          )[0]?.v ?? 0,
        )
      revenue = await sumOver('COALESCE(SUM(o."total"), 0)::float8', deliveredIn)
      collected = await sumOver(
        `COALESCE(SUM(COALESCE(o."codCollectedAmount", o."total")), 0)::float8`,
        this.statusIn([OrderStatus.PAID]),
      )
      toCollect = await sumOver(
        `COALESCE(SUM(o."total") FILTER (WHERE o."status" IN (${TO_COLLECT_STATUSES.map((st) => `'${st}'`).join(', ')})), 0)::float8`,
        deliveredIn,
      )
      deliveryCost = await sumOver(
        `COALESCE(SUM(COALESCE(o."shippingTotalCost", o."deliveryFee")), 0)::float8`,
        handedIn,
      )
      deliveryCostKnown = Math.round(
        await sumOver(
          `COUNT(*) FILTER (WHERE COALESCE(o."shippingTotalCost", o."deliveryFee") IS NOT NULL)::float8`,
          handedIn,
        ),
      )
      deliveryCostEstimated = Math.round(
        await sumOver(
          `COUNT(*) FILTER (WHERE o."deliveryFee" IS NOT NULL AND (o."deliveryFeeSource" IS NULL OR o."deliveryFeeSource" = 'ESTIMATE'))::float8`,
          handedIn,
        ),
      )
    }

    const pending = Number(agg.pending ?? 0)
    const duplicates = dupIds.size
    const testOrders = [...testIds].filter((id) => !dupIds.has(id)).length
    return {
      orders: agg.orders,
      ordersAmount: agg.ordersAmount,
      duplicates,
      testOrders,
      realOrders: agg.orders - duplicates - testOrders,
      confirmed,
      shipped,
      delivered,
      returned,
      cancelled,
      treated: confirmed + cancelled,
      pending,
      revenue,
      collected,
      toCollect,
      avgBasket: (() => {
        const real = agg.orders - duplicates - testOrders
        return real > 0 ? agg.ordersAmount / real : 0
      })(),
      deliveryCost,
      deliveryCostKnown,
      deliveryCostEstimated: deliveryCostEstimated ?? 0,
      deliveryCostPerSale: shipped ? deliveryCost / shipped : 0,
    }
  }

  /**
   * Accueil asks /dashboard/attention and /dashboard/overview together: both share one
   * computation (concurrent callers + a short reuse window), never stale beyond a few seconds.
   */
  private sharedAttention(tenantId: string, f: DashboardFilters): Promise<DashboardAttention> {
    const now = Date.now()
    const key = JSON.stringify([tenantId, f.connectionId, f.provider, f.memberIds])
    const hit = this.attentionShared.get(key)
    if (hit && now - hit.at < ATTENTION_REUSE_MS) return hit.promise
    for (const [k, v] of this.attentionShared) if (now - v.at >= ATTENTION_REUSE_MS) this.attentionShared.delete(k)
    const promise = this.computeAttention(tenantId, f)
    this.attentionShared.set(key, { at: now, promise })
    promise.catch(() => this.attentionShared.delete(key))
    return promise
  }

  /** File opérationnelle « Needs attention » (état actuel, hors période). */
  private async computeAttention(
    tenantId: string,
    f: DashboardFilters,
  ): Promise<DashboardAttention> {
    const now = new Date()
    const endOfToday = new Date(now)
    endOfToday.setHours(23, 59, 59, 999)
    const ageHours = (oldest: Date | null | undefined) =>
      oldest ? Math.max(0, Math.round((now.getTime() - oldest.getTime()) / 3_600_000)) : null

    const base = this.baseOrderWhere(tenantId, f)
    type Queue = { n: number; oldest: Date | null }
    type QueueRow = Record<'toConfirm' | 'rescheduled' | 'awaitingStock' | 'readyToShip' | 'failedDelivery', Queue>

    // Queue counts in one grouped query; SLA settings and open histories alongside.
    const [queueRows, confSettings, openHistories] = await Promise.all([
      this.prisma.$queryRaw<QueueRow[]>(Prisma.sql`
        SELECT
          json_build_object('n', COUNT(*) FILTER (WHERE o."status" = 'PENDING'),
            'oldest', (MIN(o."createdAt") FILTER (WHERE o."status" = 'PENDING')) AT TIME ZONE 'UTC') AS "toConfirm",
          json_build_object('n', COUNT(*) FILTER (WHERE o."status" = 'POSTPONED' AND o."callbackAt" <= ${endOfToday}),
            'oldest', (MIN(o."callbackAt") FILTER (WHERE o."status" = 'POSTPONED' AND o."callbackAt" <= ${endOfToday})) AT TIME ZONE 'UTC') AS "rescheduled",
          json_build_object('n', COUNT(*) FILTER (WHERE o."status" IN ('AWAITING_STOCK', 'AWAITING_PARCEL')),
            'oldest', (MIN(o."createdAt") FILTER (WHERE o."status" IN ('AWAITING_STOCK', 'AWAITING_PARCEL'))) AT TIME ZONE 'UTC') AS "awaitingStock",
          json_build_object('n', COUNT(*) FILTER (WHERE o."status" = 'READY_TO_SHIP'),
            'oldest', (MIN(o."createdAt") FILTER (WHERE o."status" = 'READY_TO_SHIP')) AT TIME ZONE 'UTC') AS "readyToShip",
          json_build_object('n', COUNT(*) FILTER (WHERE o."status" = 'DELIVERY_FAILED'),
            'oldest', (MIN(o."createdAt") FILTER (WHERE o."status" = 'DELIVERY_FAILED')) AT TIME ZONE 'UTC') AS "failedDelivery"
        FROM "Order" o
        WHERE o."tenantId" = ${tenantId}
          AND o."status" IN ('PENDING', 'POSTPONED', 'AWAITING_STOCK', 'AWAITING_PARCEL', 'READY_TO_SHIP', 'DELIVERY_FAILED')
          ${this.filterSql(f)}
      `),
      // Late = open status history past per-status SLA (tenant overrides → lifecycle defaults).
      this.prisma.tenantConfirmationSettings.findUnique({
        where: { tenantId },
        select: { statusSlaHours: true },
      }),
      this.prisma.orderStatusHistory.findMany({
        where: {
          exitedAt: null,
          order: { ...base },
        },
        select: {
          enteredAt: true,
          toStatus: true,
          order: { select: { status: true } },
        },
        take: 5_000,
        orderBy: { enteredAt: 'asc' },
      }),
    ])
    const queue = (key: keyof QueueRow) => {
      const q = queueRows[0]?.[key]
      return { count: Number(q?.n ?? 0), oldest: q?.oldest ? new Date(q.oldest) : null }
    }
    const toConfirm = queue('toConfirm')
    const rescheduled = queue('rescheduled')
    const awaitingStock = queue('awaitingStock')
    const readyToShip = queue('readyToShip')
    const failedDelivery = queue('failedDelivery')
    const slaHours = statusSlaHoursMap(parseStatusSlaHours(confSettings?.statusSlaHours))
    let lateCount = 0
    let lateOldest: Date | null = null
    const nowMs = now.getTime()
    for (const row of openHistories) {
      if (row.order.status !== row.toStatus) continue
      const hours = slaHours.get(row.toStatus)
      if (hours == null) continue
      if (nowMs - row.enteredAt.getTime() < hours * 3_600_000) continue
      lateCount += 1
      if (!lateOldest || row.enteredAt < lateOldest) lateOldest = row.enteredAt
    }

    return {
      toConfirm: { count: toConfirm.count, oldestAgeHours: ageHours(toConfirm.oldest) },
      rescheduledDueToday: { count: rescheduled.count, oldestAgeHours: ageHours(rescheduled.oldest) },
      awaitingStock: { count: awaitingStock.count, oldestAgeHours: ageHours(awaitingStock.oldest) },
      readyToShip: { count: readyToShip.count, oldestAgeHours: ageHours(readyToShip.oldest) },
      late: {
        count: lateCount,
        oldestAgeHours: ageHours(lateOldest),
      },
      failedDelivery: { count: failedDelivery.count, oldestAgeHours: ageHours(failedDelivery.oldest) },
    }
  }

  private async computePeriod(
    tenantId: string,
    f: DashboardFilters,
    from: Date,
    to: Date,
    light = false,
  ) {
    if (light) {
      // Période précédente : agrégats SQL seuls (voir computeCountsOnly).
      const counts = await this.computeCountsOnly(tenantId, f, from, to)
      return {
        counts,
        series: [],
        calls: { total: 0, ordersTreated: 0, tiles: [] },
        agents: [],
        logistics: [],
        topProducts: [],
        topGovernorates: [],
        customers: { total: 0, new: 0, returning: 0, returnRate: null },
        team: [],
        filtersData: { shops: [], channels: [], members: [] },
      } as {
        counts: typeof counts
        series: never[]
        calls: { total: number; ordersTreated: number; tiles: never[] }
        agents: never[]
        logistics: never[]
        topProducts: never[]
        topGovernorates: never[]
        customers: { total: number; new: number; returning: number; returnRate: null }
        team: never[]
        filtersData: { shops: never[]; channels: never[]; members: never[] }
      }
    }
    const base = this.baseOrderWhere(tenantId, f)
    // Cap concurrency: do not open 6+ pool connections at once (Accueil pool timeout).
    const orders = await this.timed('orders', () =>
      this.prisma.$queryRaw<OrderRow[]>(Prisma.sql`
        SELECT o."id", o."status", o."total"::float8 AS "total",
               o."codCollectedAmount"::float8 AS "codCollectedAmount",
               o."deliveryFee"::float8 AS "deliveryFee",
               o."shippingTotalCost"::float8 AS "shippingTotalCost",
               o."deliveryFeeSource"::text AS "deliveryFeeSource",
               o."customerPhone", o."shippingGov", o."carrier", o."fulfillmentAccountId",
               o."tags", o."createdAt", o."confirmedAt"
        FROM "Order" o
        WHERE o."tenantId" = ${tenantId}
          AND o."createdAt" >= ${from} AND o."createdAt" < ${to}
          ${this.filterSql(f)}
        LIMIT 20000
      `),
    )
    const [{ dupIds, testIds }, history] = await Promise.all([
      this.timed('flagAttempts', () => this.fetchFlagIds(tenantId, f, from, to)),
      this.timed('history', () =>
        this.prisma.$queryRaw<
          Array<{ orderId: string; toStatus: OrderStatus; enteredAt: Date; actorUserId: string | null }>
        >(Prisma.sql`
          SELECT h."orderId", h."toStatus", h."enteredAt", h."actorUserId"
          FROM "OrderStatusHistory" h
          JOIN "Order" o ON o."id" = h."orderId"
          WHERE h."enteredAt" >= ${from} AND h."enteredAt" < ${to}
            AND o."tenantId" = ${tenantId}
            ${this.filterSql(f)}
          LIMIT 50000
        `),
      ),
    ])
    const attemptsP = this.timed('attempts', () => this.prisma.confirmationAttempt.findMany({
      where: {
        tenantId,
        createdAt: { gte: from, lt: to },
        undoneAt: null,
        ...(f.memberIds.length ? { agentUserId: { in: f.memberIds } } : {}),
      },
      select: { outcome: true, agentUserId: true, orderId: true },
      take: 50_000,
    }))
    const productRowsP = this.prisma.$queryRaw<
      Array<{ title: string | null; sku: string | null; qty: number; revenue: number; orders: number; returnedOrders: number }>
    >(Prisma.sql`
      SELECT elem->>'title' AS "title", elem->>'sku' AS "sku",
             COALESCE(SUM((elem->>'quantity')::numeric), 0)::float8 AS "qty",
             COALESCE(SUM((elem->>'quantity')::numeric * COALESCE((elem->>'unitPrice')::numeric, 0)), 0)::float8 AS "revenue",
             COUNT(DISTINCT o."id")::int AS "orders",
             COUNT(DISTINCT o."id") FILTER (WHERE o."status" = 'RETURNED')::int AS "returnedOrders"
      FROM "Order" o,
           jsonb_array_elements(CASE WHEN jsonb_typeof(o."lines") = 'array' THEN o."lines" ELSE '[]'::jsonb END) AS elem
      WHERE o."tenantId" = ${tenantId}
        AND o."createdAt" >= ${from} AND o."createdAt" < ${to}
        AND o."status" <> 'CANCELLED'
        ${this.filterSql(f)}
      GROUP BY 1, 2
      ORDER BY "qty" DESC
      LIMIT 8
    `)
    const custRowsP = this.timed('customersBefore', () =>
      this.prisma.$queryRaw<Array<{ total: number; returning: number }>>(Prisma.sql`
        WITH period_phones AS (
          SELECT DISTINCT o."customerPhone" AS phone FROM "Order" o
          WHERE o."tenantId" = ${tenantId} AND o."createdAt" >= ${from} AND o."createdAt" < ${to}
            AND o."customerPhone" <> '' ${this.filterSql(f)}
        )
        SELECT (SELECT COUNT(*) FROM period_phones)::int AS "total",
               (SELECT COUNT(*) FROM period_phones pp WHERE EXISTS (
                  SELECT 1 FROM "Order" prev
                  WHERE prev."tenantId" = ${tenantId} AND prev."customerPhone" = pp.phone
                    AND prev."createdAt" < ${from}
               ))::int AS "returning"
      `),
    )

    const distinct = (statuses: OrderStatus[]) => {
      const set = new Set<string>()
      for (const h of history) if (statuses.includes(h.toStatus)) set.add(h.orderId)
      return set
    }

    const byId = new Map(orders.map((o) => [o.id, o]))
    let confirmed: number
    let shipped: number
    let delivered: number
    let returned: number
    let cancelled: number
    let deliveredOrders: OrderRow[]
    let shippedOrders: OrderRow[]
    let collected = 0

    if (f.dateBase === 'action') {
      const confirmedIds = distinct([OrderStatus.CONFIRMED])
      const shippedIds = distinct([
        OrderStatus.AT_FULFILLMENT,
        OrderStatus.SHIPPED,
        OrderStatus.OUT_FOR_DELIVERY,
      ])
      const deliveredIds = distinct(DELIVERED_STATUSES)
      const returnedIds = distinct([OrderStatus.RETURNED])
      const cancelledIds = distinct([OrderStatus.CANCELLED])
      confirmed = confirmedIds.size
      shipped = shippedIds.size
      delivered = deliveredIds.size
      returned = returnedIds.size
      cancelled = cancelledIds.size
      const extra = await this.fetchOrdersByIds(tenantId, [
        ...deliveredIds,
        ...shippedIds,
        ...distinct([OrderStatus.PAID]),
      ])
      for (const o of extra) byId.set(o.id, o)
      deliveredOrders = [...deliveredIds].map((id) => byId.get(id)).filter(Boolean) as OrderRow[]
      shippedOrders = [...shippedIds].map((id) => byId.get(id)).filter(Boolean) as OrderRow[]
      // Encaissé (action) : commandes passées PAID dans la période.
      collected = [...distinct([OrderStatus.PAID])].reduce((sum, id) => {
        const o = byId.get(id)
        return sum + (o ? num(o.codCollectedAmount) || num(o.total) : 0)
      }, 0)
    } else {
      confirmed = orders.filter(
        (o) => o.confirmedAt != null || SHIPPED_STATUSES.includes(o.status) || o.status === OrderStatus.CONFIRMED || o.status === OrderStatus.PACKING || o.status === OrderStatus.READY_TO_SHIP,
      ).length
      shippedOrders = orders.filter((o) => SHIPPED_STATUSES.includes(o.status))
      shipped = shippedOrders.length
      deliveredOrders = orders.filter((o) => DELIVERED_STATUSES.includes(o.status))
      delivered = deliveredOrders.length
      returned = orders.filter((o) => o.status === OrderStatus.RETURNED).length
      cancelled = orders.filter((o) => o.status === OrderStatus.CANCELLED).length
      collected = orders
        .filter((o) => o.status === OrderStatus.PAID)
        .reduce((sum, o) => sum + (num(o.codCollectedAmount) || num(o.total)), 0)
    }

    const pending = await this.timed('pending', () => this.prisma.order.count({
      where: { ...base, status: { in: PENDING_STATUSES } },
    }))

    const duplicates = orders.filter((o) => dupIds.has(o.id)).length
    const testOrders = orders.filter((o) => testIds.has(o.id) && !dupIds.has(o.id)).length
    const realOrders = orders.length - duplicates - testOrders
    const revenue = deliveredOrders.reduce((s, o) => s + num(o.total), 0)
    const toCollect = deliveredOrders.reduce((s, o) => s + orderToCollectMillimes(o) / 1000, 0)
    const effectiveFee = (o: OrderRow) =>
      o.shippingTotalCost != null ? num(o.shippingTotalCost) : o.deliveryFee != null ? num(o.deliveryFee) : null
    const deliveryCostRows = shippedOrders.filter((o) => effectiveFee(o) != null)
    const deliveryCost = deliveryCostRows.reduce((s, o) => s + (effectiveFee(o) ?? 0), 0)
    const deliveryCostEstimated = deliveryCostRows.filter(
      (o) => o.deliveryFeeSource == null || o.deliveryFeeSource === 'ESTIMATE',
    ).length

    const counts = {
      orders: orders.length,
      ordersAmount: orders.reduce((s, o) => s + num(o.total), 0),
      duplicates,
      testOrders,
      realOrders,
      confirmed,
      shipped,
      delivered,
      returned,
      cancelled,
      treated: confirmed + cancelled,
      pending,
      revenue,
      collected,
      toCollect,
      avgBasket: realOrders > 0 ? orders.reduce((s, o) => s + num(o.total), 0) / realOrders : 0,
      deliveryCost,
      deliveryCostKnown: deliveryCostRows.length,
      deliveryCostEstimated,
      deliveryCostPerSale: shipped ? deliveryCost / shipped : 0,
    }

    // Séries quotidiennes (stacked orders + à encaisser vs encaissé).
    const isConfirmedStatus = (o: OrderRow) =>
      o.confirmedAt != null ||
      SHIPPED_STATUSES.includes(o.status) ||
      o.status === OrderStatus.CONFIRMED ||
      o.status === OrderStatus.PACKING ||
      o.status === OrderStatus.READY_TO_SHIP
    const days = new Map<string, DashboardSeriesPoint>()
    for (let t = from.getTime(); t < to.getTime(); t += DAY_MS) {
      const key = dayKey(new Date(t))
      days.set(key, {
        day: key,
        orders: 0,
        confirmed: 0,
        pending: 0,
        cancelled: 0,
        delivered: 0,
        other: 0,
        revenue: 0,
        toCollect: 0,
        collected: 0,
      })
    }
    for (const o of orders) {
      const row = days.get(dayKey(o.createdAt))
      if (!row) continue
      row.orders += 1
      row.toCollect += orderToCollectMillimes(o) / 1000
      if (DELIVERED_STATUSES.includes(o.status)) row.delivered += 1
      else if (o.status === OrderStatus.CANCELLED) row.cancelled += 1
      else if (isConfirmedStatus(o)) row.confirmed += 1
      else {
        row.pending += 1
        row.other += 1
      }
    }
    const deliveredTotalById = new Map(deliveredOrders.map((o) => [o.id, num(o.total)]))
    const paidAmountById = new Map<string, number>()
    for (const o of byId.values()) {
      if (o.status === OrderStatus.PAID) {
        paidAmountById.set(o.id, num(o.codCollectedAmount) || num(o.total))
      }
    }
    for (const h of history) {
      if (DELIVERED_STATUSES.includes(h.toStatus)) {
        const row = days.get(dayKey(h.enteredAt))
        const total = deliveredTotalById.get(h.orderId)
        if (row && total != null) row.revenue += total
      }
      if (h.toStatus === OrderStatus.PAID) {
        const row = days.get(dayKey(h.enteredAt))
        const amount = paidAmountById.get(h.orderId)
        if (row && amount != null) row.collected += amount
      }
    }
    // Fallback: if history did not attribute any PAID, bucket PAID by created day.
    const collectedViaHistory = [...days.values()].reduce((s, d) => s + d.collected, 0)
    if (collectedViaHistory === 0) {
      for (const o of orders) {
        if (o.status !== OrderStatus.PAID) continue
        const row = days.get(dayKey(o.createdAt))
        if (row) row.collected += num(o.codCollectedAmount) || num(o.total)
      }
    }
    const series = [...days.values()]

    // Centre d’appels.
    const attempts = await attemptsP
    const bucketOf = (outcome: string) => {
      if (outcome === 'confirmed') return 'confirmed'
      if (['cancelled', 'rejected', 'price_refuse', 'delivery_refuse', 'do_not_call'].includes(outcome)) return 'cancelled'
      if (['no_answer', 'busy', 'phone_off'].includes(outcome)) return 'unreachable'
      if (['recall', 'hesitant', 'postpone'].includes(outcome)) return 'recall'
      return 'other'
    }
    const callBuckets = { confirmed: 0, cancelled: 0, unreachable: 0, recall: 0, other: 0 }
    for (const a of attempts) callBuckets[bucketOf(a.outcome)] += 1
    const callsTotal = attempts.length
    const calls = {
      total: callsTotal,
      ordersTreated: new Set(attempts.map((a) => a.orderId)).size,
      tiles: (['confirmed', 'cancelled', 'unreachable', 'recall', 'other'] as const).map((k) => ({
        key: k,
        count: callBuckets[k],
        pct: callsTotal ? Math.round((callBuckets[k] / callsTotal) * 1000) / 10 : 0,
      })),
    }

    // Agents.
    const agentIds = [...new Set(attempts.map((a) => a.agentUserId))]
    const confirmedByAgent = new Map<string, Set<string>>()
    for (const h of history) {
      if (h.toStatus !== OrderStatus.CONFIRMED || !h.actorUserId) continue
      if (!confirmedByAgent.has(h.actorUserId)) confirmedByAgent.set(h.actorUserId, new Set())
      confirmedByAgent.get(h.actorUserId)!.add(h.orderId)
    }
    const allConfirmedIds = [...new Set([...confirmedByAgent.values()].flatMap((s) => [...s]))]
    const statusById = new Map<string, OrderStatus>()
    if (allConfirmedIds.length) {
      const rows = await this.prisma.order.findMany({
        where: { tenantId, id: { in: allConfirmedIds } },
        select: { id: true, status: true },
      })
      for (const r of rows) statusById.set(r.id, r.status)
    }
    const agentsMap = new Map<string, { calls: number; confirmed: number; cancelled: number; unreachable: number; recall: number }>()
    for (const a of attempts) {
      const row = agentsMap.get(a.agentUserId) ?? { calls: 0, confirmed: 0, cancelled: 0, unreachable: 0, recall: 0 }
      row.calls += 1
      const b = bucketOf(a.outcome)
      if (b === 'confirmed') row.confirmed += 1
      else if (b === 'cancelled') row.cancelled += 1
      else if (b === 'unreachable') row.unreachable += 1
      else if (b === 'recall') row.recall += 1
      agentsMap.set(a.agentUserId, row)
    }
    const userNames = await this.namesFor([...agentIds, ...confirmedByAgent.keys()])
    const agents = [...agentsMap.entries()].map(([userId, row]) => {
      const confirmedOrders = confirmedByAgent.get(userId) ?? new Set<string>()
      const deliveredCount = [...confirmedOrders].filter((id) =>
        DELIVERED_STATUSES.includes(statusById.get(id) ?? OrderStatus.PENDING),
      ).length
      const confRate = rate(row.confirmed, row.calls)
      return {
        userId,
        name: userNames.get(userId) ?? userId,
        ...row,
        delivered: deliveredCount,
        confirmedOrders: confirmedOrders.size,
        deliveryRateOfConfirmed: rate(deliveredCount, confirmedOrders.size),
        tier: confRate == null ? null : confRate >= 60 ? 'gold' : confRate >= 40 ? 'silver' : confRate >= 25 ? 'bronze' : null,
      }
    })

    // Logistique par transporteur.
    const carrierKey = (o: OrderRow) =>
      o.carrier && o.carrier !== 'none' ? o.carrier : o.fulfillmentAccountId ? 'shipper' : 'internal'
    const byCarrier = new Map<string, OrderRow[]>()
    for (const o of shippedOrders) {
      const k = carrierKey(o)
      byCarrier.set(k, [...(byCarrier.get(k) ?? []), o])
    }
    const shippedAt = new Map<string, Date>()
    const deliveredAt = new Map<string, Date>()
    const shippedTransitions: OrderStatus[] = [
      OrderStatus.AT_FULFILLMENT,
      OrderStatus.SHIPPED,
      OrderStatus.OUT_FOR_DELIVERY,
    ]
    for (const h of history) {
      if (shippedTransitions.includes(h.toStatus) && !shippedAt.has(h.orderId)) {
        shippedAt.set(h.orderId, h.enteredAt)
      }
      if (DELIVERED_STATUSES.includes(h.toStatus) && !deliveredAt.has(h.orderId)) {
        deliveredAt.set(h.orderId, h.enteredAt)
      }
    }
    const logistics = [...byCarrier.entries()].map(([carrier, rows]) => {
      const deliveredRows = rows.filter((o) => DELIVERED_STATUSES.includes(o.status))
      const returnedRows = rows.filter((o) => o.status === OrderStatus.RETURNED)
      const delays = rows
        .map((o) => {
          const s = shippedAt.get(o.id)
          const d = deliveredAt.get(o.id)
          return s && d ? (d.getTime() - s.getTime()) / 3_600_000 : null
        })
        .filter((v): v is number => v != null && v >= 0)
      return {
        carrier,
        handed: rows.length,
        inProgress: rows.filter((o) =>
          SHIPPED_STATUSES.includes(o.status) &&
          !DELIVERED_STATUSES.includes(o.status) &&
          o.status !== OrderStatus.RETURNED,
        ).length,
        delivered: deliveredRows.length,
        returned: returnedRows.length,
        deliveryRate: rate(deliveredRows.length, rows.length),
        avgDeliveryHours: delays.length
          ? Math.round((delays.reduce((a, b) => a + b, 0) / delays.length) * 10) / 10
          : null,
      }
    })

    // Top produits : agrégat jsonb côté Postgres (évite de rapatrier les lignes des 50k commandes).
    const productRows = await productRowsP
    const topProducts = productRows.map((p) => ({
      title: p.title ?? '—',
      sku: p.sku,
      qty: Number(p.qty),
      revenue: Math.round(Number(p.revenue) * 100) / 100,
      orders: Number(p.orders),
      returnedOrders: Number(p.returnedOrders),
      returnRate: rate(Number(p.returnedOrders), Number(p.orders)),
    }))

    const govMap = new Map<string, number>()
    for (const o of orders) if (o.shippingGov) govMap.set(o.shippingGov, (govMap.get(o.shippingGov) ?? 0) + 1)
    const topGovernorates = [...govMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, count]) => ({ name, count, pct: orders.length ? Math.round((count / orders.length) * 1000) / 10 : 0 }))

    // Clients : nouveaux = aucun achat avant la période (tout le tenant), calculé en SQL.
    const custRows = await custRowsP
    const custTotal = Number(custRows[0]?.total ?? 0)
    const custReturning = Number(custRows[0]?.returning ?? 0)
    const returnedPhones = new Set(
      orders.filter((o) => o.status === OrderStatus.RETURNED).map((o) => o.customerPhone),
    )
    const customers = {
      total: custTotal,
      new: custTotal - custReturning,
      returning: custReturning,
      returnRate: rate(returnedPhones.size, custTotal),
    }

    // Équipe (activité + présence).
    const audit = await this.timed('auditTeam', () => this.prisma.auditLog.groupBy({
      by: ['userId'],
      where: { tenantId, createdAt: { gte: from, lt: to } },
      _count: { _all: true },
    }))
    const presences = await this.prisma.agentPresence.findMany({
      where: { tenantId },
      select: { userId: true, status: true },
    })
    const presenceByUser = new Map(presences.map((p) => [p.userId, p.status]))
    const teamUserIds = audit.map((a) => a.userId).filter(Boolean) as string[]
    const teamNames = await this.namesFor(teamUserIds)
    const team = audit
      .filter((a) => a.userId)
      .map((a) => ({
        userId: a.userId as string,
        name: teamNames.get(a.userId as string) ?? (a.userId as string),
        actions: a._count._all,
        presence: presenceByUser.get(a.userId as string) ?? 'OFFLINE',
      }))
      .sort((a, b) => b.actions - a.actions)
      .slice(0, 10)

    const filtersData = await this.filtersData(tenantId)

    return { counts, series, calls, agents, logistics, topProducts, topGovernorates, customers, team, filtersData }
  }

  private async fetchOrdersByIds(tenantId: string, ids: string[]): Promise<OrderRow[]> {
    if (!ids.length) return []
    return (await this.prisma.order.findMany({
      where: { tenantId, id: { in: [...new Set(ids)] } },
      select: {
        id: true, status: true, total: true, codCollectedAmount: true, deliveryFee: true,
        customerPhone: true, shippingGov: true, carrier: true, fulfillmentAccountId: true,
        tags: true, createdAt: true, confirmedAt: true,
      },
    })) as OrderRow[]
  }

  private async namesFor(userIds: string[]): Promise<Map<string, string>> {
    const map = new Map<string, string>()
    const ids = [...new Set(userIds)].filter(Boolean)
    if (!ids.length) return map
    const users = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, fullName: true, email: true },
    })
    for (const u of users) map.set(u.id, u.fullName ?? u.email)
    return map
  }

  private async filtersData(tenantId: string) {
    const [connections, memberships] = await Promise.all([
      this.prisma.appConnection.findMany({
        where: { tenantId },
        select: { id: true, name: true, provider: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.membership.findMany({
        where: { tenantId },
        select: { user: { select: { id: true, fullName: true, email: true } }, role: true },
      }),
    ])
    return {
      shops: connections.map((c) => ({ id: c.id, name: c.name, provider: c.provider })),
      channels: [
        ...new Set([...connections.map((c) => c.provider), 'manual', 'pos']),
      ],
      members: memberships.map((m) => ({
        id: m.user.id,
        name: m.user.fullName ?? m.user.email,
        role: m.role,
      })),
    }
  }
}
