import { Injectable, Logger } from '@nestjs/common'
import { OrderStatus, Prisma } from '@prisma/client'
import {
  confirmationRatePct,
  countConfirmationRate,
  isConfirmationConfirmed,
  isConfirmationTreated,
  isCountedAgentConfirmation,
  rateDeltaPoints,
  type ConfirmationRateOrder,
} from '@afterlead/shared'

import { zonedDateTime, zonedParts } from '../confirmation/confirmation-schedule'
import { parseStatusSlaHours, statusSlaHoursMap } from '../confirmation/status-sla'
import { displayProductTitle } from '../confirmation/confirmation.types'
import { addDays, scheduleToday } from '../orders/scheduled-delivery'
import { PrismaService } from '../prisma/prisma.service'
import { ordersVersion } from '../orders/orders-events.service'
import { orderSeriesBucket } from './order-series-bucket'
import { orderToCollectMillimes, TO_COLLECT_STATUSES } from '../finance/finance-math'
import {
  isUnprocessedLead,
  kpiAmountSql,
  kpiOrderAmount,
  orderSourceSql,
  processedOrderSql,
  unprocessedLeadPredSql,
  type KpiOrderSource,
} from '../orders/lead-import-kpi'
import { liveOrderSql, liveOrderWhere } from '../orders/order-live'

export type AttentionTile = { count: number; oldestAgeHours: number | null }
export type AttentionCounts = {
  all: number
  returns: number
  byStatus: Record<string, number>
  byStage: Record<string, number>
  releaseBlocked: number
  confirmedUnreleased: number
  confirmedReleased: number
  /** Confirmed « livrer plus tard » orders not released yet (out of `confirmedUnreleased`). */
  scheduled: number
  /** Of those, the ones delivered within the next 7 days (Home « Programmées cette semaine »). */
  scheduledThisWeek: number
  /** Oldest open order per status (hours) — the age shown on the Home cards. */
  oldestAgeHoursByStatus: Record<string, number>
}

export type DashboardAttention = {
  toConfirm: AttentionTile
  rescheduledDueToday: AttentionTile
  awaitingStock: AttentionTile
  readyToShip: AttentionTile
  late: AttentionTile
  failedDelivery: AttentionTile
  /** Variants whose available stock is below zero (reservations beyond on-hand). */
  negativeStock: { count: number }
  /**
   * Same shape as GET /orders/counts, under the Accueil filters: the Home cards are generated from the
   * order stages with the exact numbers the Orders tabs show.
   */
  counts: AttentionCounts
}

export type DashboardSeriesPoint = {
  day: string
  orders: number
  /** Sum of order totals created that day (for panier moyen sparklines). */
  ordersAmount: number
  confirmed: number
  /** Confirmed for the rate (incl. Attente stock), excluding duplicates / tests. */
  confirmedForRate: number
  /** Final confirmation decisions (confirmed + cancelled/refused), excluding pending / retries / dups / tests. */
  treated: number
  pending: number
  awaitingStock: number
  cancelled: number
  delivered: number
  returned: number
  /** @deprecated alias of pending+non-terminal leftovers for older clients */
  other: number
  revenue: number
  toCollect: number
  collected: number
}

const TIMING = process.env.DASHBOARD_TIMING === '1'

export type DateBase = 'created' | 'action'
export type PeriodPreset =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | '90d'
  | 'month'
  | 'lastMonth'
  | 'custom'

export type DashboardFilters = {
  preset: PeriodPreset
  from: Date
  to: Date
  dateBase: DateBase
  memberIds: string[]
  connectionId: string | null
  provider: string | null
  /** Store scope (StoreAccessService.resolve): undefined/null = every store; [] = none. */
  boutiqueIds?: string[] | null
  /** Filtre produit (Analytique Confirmations). */
  productId?: string | null
  /** Exclure leads tagués doublon / faux numéro (dénominateurs). */
  excludeDupFake?: boolean
  /** Like-for-like previous window (from resolvePeriod). */
  prevFrom?: Date
  prevTo?: Date
  /** Workspace timezone for day/hour series buckets (default Africa/Tunis). */
  timeZone?: string
  /** Commandes KPI Source: all | shop | leads. Default all. */
  orderSource?: KpiOrderSource | null
}

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000
export const DEFAULT_DASHBOARD_TZ = 'Africa/Tunis'

const pad2 = (n: number) => String(n).padStart(2, '0')

/** Start of calendar day in `timeZone`. */
export function startOfZonedDay(d: Date, timeZone: string): Date {
  const p = zonedParts(d, timeZone)
  return zonedDateTime(timeZone, p.year, p.month, p.day, 0, 0)
}

/** Shift a zoned instant by whole calendar days, keeping clock time. */
export function addZonedCalendarDays(d: Date, timeZone: string, days: number): Date {
  const p = zonedParts(d, timeZone)
  const noon = zonedDateTime(timeZone, p.year, p.month, p.day, 12, 0)
  const shifted = new Date(noon.getTime() + days * DAY_MS)
  const s = zonedParts(shifted, timeZone)
  return zonedDateTime(timeZone, s.year, s.month, s.day, p.hour, p.minute)
}

function daysInZonedMonth(year: number, month: number, timeZone: string): number {
  const nextMonth = month === 12 ? 1 : month + 1
  const nextYear = month === 12 ? year + 1 : year
  const firstNext = zonedDateTime(timeZone, nextYear, nextMonth, 1, 12, 0)
  return zonedParts(new Date(firstNext.getTime() - DAY_MS), timeZone).day
}

/** Bucket key in workspace TZ — day `YYYY-MM-DD` or hour `YYYY-MM-DDTHH:00`. */
export function seriesBucketKey(d: Date, timeZone: string, mode: 'day' | 'hour'): string {
  const p = zonedParts(d, timeZone)
  const day = `${p.year}-${pad2(p.month)}-${pad2(p.day)}`
  return mode === 'hour' ? `${day}T${pad2(p.hour)}:00` : day
}

/**
 * Like-for-like period up to `now` in the workspace timezone.
 * Previous window mirrors the same clock length (today → yesterday to same time, etc.).
 */
export function resolvePeriod(
  preset: PeriodPreset,
  customFrom?: Date | null,
  customTo?: Date | null,
  now: Date = new Date(),
  timeZone: string = DEFAULT_DASHBOARD_TZ,
): { from: Date; to: Date; prevFrom: Date; prevTo: Date } {
  const tz = timeZone || DEFAULT_DASHBOARD_TZ
  const sod = (d: Date) => startOfZonedDay(d, tz)
  let from: Date
  let to: Date
  let prevFrom: Date
  let prevTo: Date

  switch (preset) {
    case 'today': {
      from = sod(now)
      to = now
      prevFrom = addZonedCalendarDays(from, tz, -1)
      prevTo = addZonedCalendarDays(to, tz, -1)
      break
    }
    case 'yesterday': {
      const todayStart = sod(now)
      from = addZonedCalendarDays(todayStart, tz, -1)
      to = todayStart
      prevFrom = addZonedCalendarDays(from, tz, -1)
      prevTo = from
      break
    }
    case '7d':
    case '30d':
    case '90d': {
      const n = preset === '7d' ? 7 : preset === '90d' ? 90 : 30
      to = now
      from = sod(addZonedCalendarDays(now, tz, -(n - 1)))
      prevTo = addZonedCalendarDays(to, tz, -n)
      prevFrom = addZonedCalendarDays(from, tz, -n)
      break
    }
    case 'month': {
      const p = zonedParts(now, tz)
      from = zonedDateTime(tz, p.year, p.month, 1, 0, 0)
      to = now
      const prevMonthAnchor = addZonedCalendarDays(from, tz, -1)
      const pm = zonedParts(prevMonthAnchor, tz)
      prevFrom = zonedDateTime(tz, pm.year, pm.month, 1, 0, 0)
      const dim = daysInZonedMonth(pm.year, pm.month, tz)
      const day = Math.min(p.day, dim)
      prevTo = zonedDateTime(tz, pm.year, pm.month, day, p.hour, p.minute)
      break
    }
    case 'lastMonth': {
      const p = zonedParts(now, tz)
      const thisMonthStart = zonedDateTime(tz, p.year, p.month, 1, 0, 0)
      to = thisMonthStart
      const prevMonthAnchor = addZonedCalendarDays(thisMonthStart, tz, -1)
      const pm = zonedParts(prevMonthAnchor, tz)
      from = zonedDateTime(tz, pm.year, pm.month, 1, 0, 0)
      const duration = to.getTime() - from.getTime()
      prevFrom = new Date(from.getTime() - duration)
      prevTo = from
      break
    }
    default: {
      from = customFrom ? sod(customFrom) : sod(now)
      to = customTo ? new Date(sod(customTo).getTime() + DAY_MS) : new Date(from.getTime() + DAY_MS)
      const duration = to.getTime() - from.getTime()
      prevFrom = new Date(from.getTime() - duration)
      prevTo = from
      break
    }
  }
  return { from, to, prevFrom, prevTo }
}

/** Parse `YYYY-MM-DD` as a noon-UTC instant so zoned start-of-day stays on that calendar date. */
export function parseYmdQuery(raw?: string | null): Date | null {
  if (!raw) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return new Date(`${raw}T12:00:00.000Z`)
  const d = new Date(raw)
  return Number.isNaN(d.getTime()) ? null : d
}

/** When `from` and `to` are present, the window is those calendar days (same-length previous). */
export function resolveQueryPeriod(
  preset: PeriodPreset,
  fromRaw?: string | null,
  toRaw?: string | null,
  now: Date = new Date(),
  timeZone: string = DEFAULT_DASHBOARD_TZ,
) {
  const fromDay = parseYmdQuery(fromRaw)
  const toDay = parseYmdQuery(toRaw)
  if (fromDay && toDay) return resolvePeriod('custom', fromDay, toDay, now, timeZone)
  return resolvePeriod(preset, fromDay, toDay, now, timeZone)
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
  isFree?: boolean
  isLead?: boolean
}

/** Order row as it comes out of the JSON bundle (timestamps are ISO strings with an offset). */
type OrderJson = Omit<OrderRow, 'createdAt' | 'confirmedAt'> & { createdAt: string; confirmedAt: string | null }

function reviveOrder(o: OrderJson): OrderRow {
  return { ...o, createdAt: new Date(o.createdAt), confirmedAt: o.confirmedAt ? new Date(o.confirmedAt) : null }
}

type PeriodBundle = {
  orders: OrderJson[]
  history: Array<{ orderId: string; toStatus: string; enteredAt: string; actorUserId: string | null }>
  flags: Array<{ id: string; kind: string }>
  attempts: Array<{ outcome: string; nextStatus?: string | null; agentUserId: string; orderId: string }>
  products: Array<{
    groupKey?: string | null
    title: string | null
    variantTitle?: string | null
    sku: string | null
    variantId?: string | null
    qty: number
    revenue: number
    orders: number
    returnedOrders: number
  }>
  customers: { total: number; returning: number }
  confirmedStatus: Array<{ id: string; status: string }>
  extra: OrderJson[]
  audit: Array<{ userId: string | null; n: number }>
  presence: Array<{ userId: string; status: string }>
  names: Array<{ id: string; fullName: string | null; email: string }>
  pending: number
  connections: Array<{ id: string; name: string; provider: string }>
  members: Array<{ id: string; fullName: string | null; email: string; role: string }>
}

const ATTENTION_REUSE_MS = 5_000
/** Only absorbs bursts (Home asks twice, several tabs): any order event drops the entry at once. */
const OVERVIEW_TTL_MS = 5_000

const num = (v: Prisma.Decimal | number | null | undefined) => (v == null ? 0 : Number(v))

function emptySeriesPoint(day: string): DashboardSeriesPoint {
  return {
    day,
    orders: 0,
    ordersAmount: 0,
    confirmed: 0,
    confirmedForRate: 0,
    treated: 0,
    pending: 0,
    awaitingStock: 0,
    cancelled: 0,
    delivered: 0,
    returned: 0,
    other: 0,
    revenue: 0,
    toCollect: 0,
    collected: 0,
  }
}

/** Empty series skeleton for the window (hourly for `today`, else daily). */
export function emptySeriesBuckets(
  from: Date,
  to: Date,
  preset: PeriodPreset,
  timeZone: string,
): Map<string, DashboardSeriesPoint> {
  const tz = timeZone || DEFAULT_DASHBOARD_TZ
  const days = new Map<string, DashboardSeriesPoint>()
  if (preset === 'today') {
    const start = startOfZonedDay(from, tz)
    for (let h = 0; h < 24; h++) {
      const instant = new Date(start.getTime() + h * HOUR_MS)
      const key = seriesBucketKey(instant, tz, 'hour')
      days.set(key, emptySeriesPoint(key))
    }
    return days
  }
  const start = startOfZonedDay(from, tz)
  const endMs = Math.max(to.getTime(), start.getTime() + 1)
  for (let t = start.getTime(); t < endMs; t += DAY_MS) {
    const key = seriesBucketKey(new Date(t), tz, 'day')
    if (!days.has(key)) days.set(key, emptySeriesPoint(key))
  }
  // Ensure the partial last day is present when `to` is mid-day.
  const lastKey = seriesBucketKey(new Date(Math.max(to.getTime() - 1, start.getTime())), tz, 'day')
  if (!days.has(lastKey)) days.set(lastKey, emptySeriesPoint(lastKey))
  return days
}

@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name)
  private readonly cache = new Map<string, { at: number; version: number; data: unknown }>()
  private readonly attentionShared = new Map<
    string,
    { at: number; version: number; promise: Promise<DashboardAttention> }
  >()
  private readonly tzCache = new Map<string, { at: number; value: string }>()

  constructor(private readonly prisma: PrismaService) {}

  private async timed<T>(label: string, fn: () => Promise<T>): Promise<T> {
    if (!TIMING) return fn()
    const t0 = Date.now()
    const out = await fn()
    this.logger.log(`[timing] ${label}: ${Date.now() - t0} ms`)
    return out
  }

  /** Sync peek — never hits the DB (Accueil overview budget). */
  peekTimezone(tenantId: string): string | null {
    const hit = this.tzCache.get(tenantId)
    if (!hit || Date.now() - hit.at >= 60_000) return null
    return hit.value
  }

  /** Tenant confirmation timezone, else Africa/Tunis. Cached 60s. */
  async tenantTimezone(tenantId: string): Promise<string> {
    const hit = this.peekTimezone(tenantId)
    if (hit) return hit
    const row = await this.prisma.tenantConfirmationSettings.findUnique({
      where: { tenantId },
      select: { timezone: true },
    })
    const tz = row?.timezone?.trim() || DEFAULT_DASHBOARD_TZ
    this.tzCache.set(tenantId, { at: Date.now(), value: tz })
    return tz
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
    // Read before computing: an order changing meanwhile leaves this entry already out of date.
    const version = ordersVersion(args.tenantId)
    if (hit && hit.version === version && Date.now() - hit.at < OVERVIEW_TTL_MS) return hit.data

    const { from, to } = filters
    const resolved =
      filters.prevFrom && filters.prevTo
        ? { prevFrom: filters.prevFrom, prevTo: filters.prevTo }
        : resolvePeriod(filters.preset, from, to, to, filters.timeZone || DEFAULT_DASHBOARD_TZ)
    const prevFrom = resolved.prevFrom
    const prevTo = resolved.prevTo
    // Budget ≤3: current period (1) + previous light (1) + attention (1), all parallel.
    // Each path is a single SQL round-trip after light-merge (counts+spark in one).
    const [period, previous, attention] = await Promise.all([
      this.computePeriod(args.tenantId, filters, from, to),
      this.computePeriod(args.tenantId, filters, prevFrom, prevTo, true),
      this.sharedAttention(args.tenantId, filters),
    ])

    const kpi = (
      value: number,
      prev: number,
      money = false,
    ): { value: number; delta: number | null; previous: number } => ({
      value: money ? Math.round(value * 100) / 100 : value,
      delta: deltaPct(value, prev),
      previous: money ? Math.round(prev * 100) / 100 : prev,
    })
    const rateKpi = (
      value: number | null,
      num: number,
      den: number,
      previous: number | null,
    ): { value: number | null; num: number; den: number; previous: number | null; delta: number | null } => ({
      value,
      num,
      den,
      previous,
      delta: rateDeltaPoints(value, previous),
    })

    const data = {
      period: {
        from: from.toISOString(),
        to: to.toISOString(),
        prevFrom: prevFrom.toISOString(),
        prevTo: prevTo.toISOString(),
      },
      dateBase: filters.dateBase,
      restricted,
      kpis: {
        orders: {
          ...kpi(period.counts.orders, previous.counts.orders),
          shop: period.counts.ordersShop,
          leads: period.counts.ordersLeads,
        },
        ordersAmount: kpi(period.counts.ordersAmount, previous.counts.ordersAmount, true),
        realOrders: kpi(period.counts.realOrders, previous.counts.realOrders),
        duplicatesRemoved: period.counts.duplicates + period.counts.testOrders,
        confirmed: kpi(period.counts.confirmed, previous.counts.confirmed),
        // Confirmées ÷ traitées (confirmées + annulées/refusées ; hors attente / rappel / doublons / tests).
        confirmationRate: confirmationRatePct(
          period.counts.rateConfirmed,
          period.counts.treated,
        ),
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
        conversionRate: rate(period.counts.delivered, period.counts.processedOrders),
      },
      rates: {
        confirmation: rateKpi(
          confirmationRatePct(period.counts.rateConfirmed, period.counts.treated),
          period.counts.rateConfirmed,
          period.counts.treated,
          confirmationRatePct(previous.counts.rateConfirmed, previous.counts.treated),
        ),
        delivery: rateKpi(
          rate(period.counts.delivered, period.counts.confirmed),
          period.counts.delivered,
          period.counts.confirmed,
          rate(previous.counts.delivered, previous.counts.confirmed),
        ),
        returns: rateKpi(
          rate(period.counts.returned, period.counts.shipped),
          period.counts.returned,
          period.counts.shipped,
          rate(previous.counts.returned, previous.counts.shipped),
        ),
        conversion: rateKpi(
          rate(period.counts.delivered, period.counts.processedOrders),
          period.counts.delivered,
          period.counts.processedOrders,
          rate(previous.counts.delivered, previous.counts.processedOrders),
        ),
      },
      series: period.series,
      compareSeries: previous.series,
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
    this.cache.set(cacheKey, { at: Date.now(), version, data })
    return data
  }

  private baseOrderWhere(
    tenantId: string,
    f: DashboardFilters,
  ): Prisma.OrderWhereInput {
    const where: Prisma.OrderWhereInput = { tenantId, ...liveOrderWhere() }
    if (f.connectionId) where.connectionId = f.connectionId
    if (f.boutiqueIds) where.boutiqueId = { in: f.boutiqueIds }
    if (f.provider) {
      where.OR = [{ source: f.provider }, { connection: { provider: f.provider } }]
    }
    if (f.memberIds.length) where.assignedUserId = { in: f.memberIds }
    if (f.orderSource === 'shop') where.isLead = false
    if (f.orderSource === 'leads') where.isLead = true
    return where
  }

  /** Filtres boutique/canal/membres sous forme de fragments SQL (requêtes chaudes en brut). */
  private filterSql(f: DashboardFilters, alias = 'o'): Prisma.Sql {
    const parts: Prisma.Sql[] = []
    if (f.boutiqueIds) {
      parts.push(
        f.boutiqueIds.length
          ? Prisma.sql`AND ${Prisma.raw(`"${alias}"."boutiqueId"`)} IN (${Prisma.join(f.boutiqueIds)})`
          : Prisma.sql`AND FALSE`,
      )
    }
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
    parts.push(orderSourceSql(f.orderSource, alias))
    parts.push(liveOrderSql(alias))
    return parts.length > 0 ? Prisma.join(parts, ' ') : Prisma.empty
  }

  /** Liste de statuts en littéraux SQL (valeurs d'enum internes, jamais d'entrée utilisateur). */
  private statusIn(statuses: OrderStatus[]): Prisma.Sql {
    return Prisma.raw(`(${statuses.map((s) => `'${s}'`).join(', ')})`)
  }

  /** Doublons / tests de la fenêtre (tag ou issue d'appel) : fragment `id, kind`, réutilisé dans les CTE. */
  private flagsSql(tenantId: string, f: DashboardFilters, from: Date, to: Date): Prisma.Sql {
    const window_ = Prisma.sql`o."tenantId" = ${tenantId} AND o."createdAt" >= ${from} AND o."createdAt" < ${to}`
    return Prisma.sql`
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
    `
  }

  /**
   * Toute la période courante en UNE requête (JSON) : commandes, historique, appels, produits,
   * clients, équipe, filtres. Chaque aller-retour coûte la latence du pooler (~0,2 s), donc on ne les enchaîne pas.
   */
  private async fetchPeriodBundle(
    tenantId: string,
    f: DashboardFilters,
    from: Date,
    to: Date,
  ): Promise<PeriodBundle> {
    const filter = this.filterSql(f)
    const connScope = f.boutiqueIds
      ? f.boutiqueIds.length
        ? Prisma.sql`AND c."id" IN (SELECT sc."connectionId" FROM "SalesChannel" sc WHERE sc."tenantId" = ${tenantId} AND sc."boutiqueId" IN (${Prisma.join(f.boutiqueIds)}))`
        : Prisma.sql`AND FALSE`
      : Prisma.empty
    const action = f.dateBase === 'action'
    const pendingIn = this.statusIn(PENDING_STATUSES)
    const actionIn = this.statusIn([
      ...new Set([
        OrderStatus.AT_FULFILLMENT,
        OrderStatus.SHIPPED,
        OrderStatus.OUT_FOR_DELIVERY,
        ...DELIVERED_STATUSES,
      ]),
    ])
    const memberFilter = f.memberIds.length
      ? Prisma.sql`AND a."agentUserId" IN (${Prisma.join(f.memberIds)})`
      : Prisma.empty
    const orderCols = Prisma.sql`o."id", o."status", o."total"::float8 AS "total",
               o."codCollectedAmount"::float8 AS "codCollectedAmount",
               o."deliveryFee"::float8 AS "deliveryFee",
               o."customerPhone", o."shippingGov", o."carrier", o."fulfillmentAccountId",
               o."tags", (o."createdAt" AT TIME ZONE 'UTC') AS "createdAt", (o."confirmedAt" AT TIME ZONE 'UTC') AS "confirmedAt",
               o."isFree", o."isLead"`
    const extraCte = action
      ? Prisma.sql`, extra AS (
          SELECT ${orderCols} FROM "Order" o
          WHERE o."tenantId" = ${tenantId}
            ${liveOrderSql('o')}
            AND o."id" IN (SELECT "orderId" FROM hist WHERE "toStatus" IN ${actionIn})
        )`
      : Prisma.empty
    const extraJson = action
      ? Prisma.sql`(SELECT COALESCE(json_agg(extra), '[]'::json) FROM extra)`
      : Prisma.sql`'[]'::json`

    const rows = await this.prisma.$queryRaw<Array<{ b: PeriodBundle }>>(Prisma.sql`
      WITH
      ord AS (
        SELECT ${orderCols}, o."shippingTotalCost"::float8 AS "shippingTotalCost",
               o."deliveryFeeSource"::text AS "deliveryFeeSource"
        FROM "Order" o
        WHERE o."tenantId" = ${tenantId}
          AND o."createdAt" >= ${from} AND o."createdAt" < ${to}
          ${filter}
        LIMIT 20000
      ),
      hist AS (
        SELECT h."orderId", h."toStatus"::text AS "toStatus", (h."enteredAt" AT TIME ZONE 'UTC') AS "enteredAt", h."actorUserId"
        FROM "OrderStatusHistory" h
        JOIN "Order" o ON o."id" = h."orderId"
        WHERE h."enteredAt" >= ${from} AND h."enteredAt" < ${to}
          AND o."tenantId" = ${tenantId}
          ${filter}
        LIMIT 50000
      ),
      flags AS (${this.flagsSql(tenantId, f, from, to)}),
      att AS (
        SELECT a."outcome", a."nextStatus"::text AS "nextStatus", a."agentUserId", a."orderId" FROM "ConfirmationAttempt" a
        WHERE a."tenantId" = ${tenantId} AND a."createdAt" >= ${from} AND a."createdAt" < ${to}
          AND a."undoneAt" IS NULL ${memberFilter}
        LIMIT 50000
      ),
      prod AS (
        SELECT COALESCE(NULLIF(elem->>'variantId', ''), elem->>'sku', elem->>'title') AS "groupKey",
               (array_agg(elem->>'title' ORDER BY (elem->>'quantity')::numeric DESC NULLS LAST))[1] AS "title",
               (array_agg(elem->>'variantTitle') FILTER (WHERE NULLIF(elem->>'variantTitle', '') IS NOT NULL))[1] AS "variantTitle",
               (array_agg(elem->>'sku') FILTER (WHERE NULLIF(elem->>'sku', '') IS NOT NULL))[1] AS "sku",
               (array_agg(elem->>'variantId') FILTER (WHERE NULLIF(elem->>'variantId', '') IS NOT NULL))[1] AS "variantId",
               COALESCE(SUM((elem->>'quantity')::numeric), 0)::float8 AS "qty",
               COALESCE(SUM((elem->>'quantity')::numeric * COALESCE((elem->>'unitPrice')::numeric, 0)), 0)::float8 AS "revenue",
               COUNT(DISTINCT o."id")::int AS "orders",
               COUNT(DISTINCT o."id") FILTER (WHERE o."status" = 'RETURNED')::int AS "returnedOrders"
        FROM "Order" o,
             jsonb_array_elements(CASE WHEN jsonb_typeof(o."lines") = 'array' THEN o."lines" ELSE '[]'::jsonb END) AS elem
        WHERE o."tenantId" = ${tenantId}
          AND o."createdAt" >= ${from} AND o."createdAt" < ${to}
          AND o."status" <> 'CANCELLED'
          ${processedOrderSql('o')}
          ${filter}
        GROUP BY 1
        ORDER BY "qty" DESC
        LIMIT 8
      ),
      period_phones AS (
        SELECT DISTINCT o."customerPhone" AS phone FROM "Order" o
        WHERE o."tenantId" = ${tenantId} AND o."createdAt" >= ${from} AND o."createdAt" < ${to}
          AND o."customerPhone" <> '' ${processedOrderSql('o')} ${filter}
      ),
      cust AS (
        SELECT (SELECT COUNT(*) FROM period_phones)::int AS "total",
               (SELECT COUNT(*) FROM period_phones pp WHERE EXISTS (
                  SELECT 1 FROM "Order" prev
                  WHERE prev."tenantId" = ${tenantId} AND prev."customerPhone" = pp.phone
                    AND prev."createdAt" < ${from}
               ))::int AS "returning"
      ),
      cstat AS (
        SELECT o."id", o."status"::text AS "status" FROM "Order" o
        WHERE o."tenantId" = ${tenantId}
          AND o."id" IN (SELECT "orderId" FROM hist WHERE "toStatus" IN ('CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL') AND "actorUserId" IS NOT NULL)
      ),
      audit AS (
        SELECT l."userId", COUNT(*)::int AS "n" FROM "AuditLog" l
        WHERE l."tenantId" = ${tenantId} AND l."createdAt" >= ${from} AND l."createdAt" < ${to}
        GROUP BY l."userId"
      ),
      presence AS (
        SELECT p."userId", p."status"::text AS "status" FROM "AgentPresence" p WHERE p."tenantId" = ${tenantId}
      ),
      names AS (
        SELECT u."id", u."fullName", u."email" FROM "User" u
        WHERE u."id" IN (
          SELECT "agentUserId" FROM att
          UNION SELECT "actorUserId" FROM hist WHERE "toStatus" IN ('CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL') AND "actorUserId" IS NOT NULL
          UNION SELECT "userId" FROM audit WHERE "userId" IS NOT NULL
        )
      ),
      conns AS (
        SELECT c."id", c."name", c."provider" FROM "AppConnection" c
        WHERE c."tenantId" = ${tenantId} ${connScope} ORDER BY c."createdAt" ASC
      ),
      members AS (
        SELECT u."id", u."fullName", u."email", m."role"::text AS "role"
        FROM "Membership" m JOIN "User" u ON u."id" = m."userId"
        WHERE m."tenantId" = ${tenantId}
      )
      ${extraCte}
      SELECT json_build_object(
        'orders', (SELECT COALESCE(json_agg(ord), '[]'::json) FROM ord),
        'history', (SELECT COALESCE(json_agg(hist), '[]'::json) FROM hist),
        'flags', (SELECT COALESCE(json_agg(flags), '[]'::json) FROM flags),
        'attempts', (SELECT COALESCE(json_agg(att), '[]'::json) FROM att),
        'products', (SELECT COALESCE(json_agg(prod), '[]'::json) FROM prod),
        'customers', (SELECT row_to_json(cust) FROM cust),
        'confirmedStatus', (SELECT COALESCE(json_agg(cstat), '[]'::json) FROM cstat),
        'extra', ${extraJson},
        'audit', (SELECT COALESCE(json_agg(audit), '[]'::json) FROM audit),
        'presence', (SELECT COALESCE(json_agg(presence), '[]'::json) FROM presence),
        'names', (SELECT COALESCE(json_agg(names), '[]'::json) FROM names),
        'pending', (SELECT COUNT(*)::int FROM "Order" o
                    WHERE o."tenantId" = ${tenantId} AND o."status" IN ${pendingIn} ${filter}),
        'connections', (SELECT COALESCE(json_agg(conns), '[]'::json) FROM conns),
        'members', (SELECT COALESCE(json_agg(members), '[]'::json) FROM members)
      ) AS "b"
    `)
    return rows[0]!.b
  }

  /**
   * Compteurs seuls (période précédente, pour les deltas) : tout est agrégé en SQL en UN aller-retour.
   * When `withSpark`, also returns spark order rows in the same statement.
   */
  private async computeCountsWithSpark(
    tenantId: string,
    f: DashboardFilters,
    from: Date,
    to: Date,
  ) {
    const out = await this.computeCountsOnly(tenantId, f, from, to, true)
    return out as {
      counts: Exclude<typeof out, { sparkOrders: unknown }>
      sparkOrders: Array<{ createdAt: Date; status: OrderStatus; confirmedAt: Date | null; total: number }>
    }
  }

  private async computeCountsOnly(
    tenantId: string,
    f: DashboardFilters,
    from: Date,
    to: Date,
    withSpark = false,
  ) {
    const shippedIn = this.statusIn(SHIPPED_STATUSES)
    const deliveredIn = this.statusIn(DELIVERED_STATUSES)
    const toCollectIn = this.statusIn([...TO_COLLECT_STATUSES] as OrderStatus[])
    const pendingIn = this.statusIn(PENDING_STATUSES)
    const handedIn = this.statusIn([OrderStatus.AT_FULFILLMENT, OrderStatus.SHIPPED, OrderStatus.OUT_FOR_DELIVERY])
    const action = f.dateBase === 'action'
    type Agg = {
      orders: number; ordersShop: number; ordersLeads: number; processedOrders: number; ordersPaid: number; ordersAmount: number; confirmed: number; shipped: number
      delivered: number; returned: number; cancelled: number; revenue: number
      collected: number; toCollect: number; deliveryCost: number; deliveryCostKnown: number; deliveryCostEstimated: number
      pending: number
      rateConfirmed: number
      treated: number
    }
    type ActionSums = {
      grouped: Array<{ s: OrderStatus; n: number }>
      revenue: number; collected: number; toCollect: number
      deliveryCost: number; deliveryCostKnown: number; deliveryCostEstimated: number
    }
    // Mode « action » : commandes ayant atteint un statut dans la fenêtre (historique), un CTE partagé.
    const sumOver = (select: string, statuses: Prisma.Sql) =>
      Prisma.sql`(SELECT ${Prisma.raw(select)} FROM "Order" o
        WHERE o."id" IN (SELECT "orderId" FROM hs WHERE "toStatus" IN ${statuses}))`
    const hsCte = action
      ? Prisma.sql`, hs AS (
          SELECT DISTINCT h."orderId", h."toStatus"::text AS "toStatus" FROM "OrderStatusHistory" h
          JOIN "Order" o ON o."id" = h."orderId"
          WHERE h."enteredAt" >= ${from} AND h."enteredAt" < ${to} AND o."tenantId" = ${tenantId}
            ${this.filterSql(f)}
        )`
      : Prisma.empty
    const sumsJson = action
      ? Prisma.sql`json_build_object(
          'grouped', (SELECT COALESCE(json_agg(json_build_object('s', g."toStatus", 'n', g."n")), '[]'::json)
                      FROM (SELECT "toStatus", COUNT(*)::int AS "n" FROM hs GROUP BY 1) g),
          'revenue', ${sumOver('COALESCE(SUM(o."total") FILTER (WHERE o."isFree" = false), 0)::float8', deliveredIn)},
          'collected', ${sumOver(`COALESCE(SUM(COALESCE(o."codCollectedAmount", o."total")) FILTER (WHERE o."isFree" = false), 0)::float8`, this.statusIn([OrderStatus.PAID]))},
          'toCollect', ${sumOver(
            `COALESCE(SUM(o."total") FILTER (WHERE o."status" IN (${TO_COLLECT_STATUSES.map((st) => `'${st}'`).join(', ')}) AND o."isFree" = false), 0)::float8`,
            deliveredIn,
          )},
          'deliveryCost', ${sumOver(`COALESCE(SUM(COALESCE(o."shippingTotalCost", o."deliveryFee")), 0)::float8`, handedIn)},
          'deliveryCostKnown', ${sumOver(`COUNT(*) FILTER (WHERE COALESCE(o."shippingTotalCost", o."deliveryFee") IS NOT NULL)::float8`, handedIn)},
          'deliveryCostEstimated', ${sumOver(
            `COUNT(*) FILTER (WHERE o."deliveryFee" IS NOT NULL AND (o."deliveryFeeSource" IS NULL OR o."deliveryFeeSource" = 'ESTIMATE'))::float8`,
            handedIn,
          )}
        )`
      : Prisma.sql`NULL::json`

    const sparkJson = withSpark
      ? Prisma.sql`(
          SELECT COALESCE(json_agg(json_build_object(
            'id', o."id",
            'createdAt', o."createdAt",
            'status', o."status",
            'confirmedAt', o."confirmedAt",
            'tags', o."tags",
            'isFree', o."isFree",
            'isLead', o."isLead",
            'total', o."total"::float8
          )), '[]'::json)
          FROM "Order" o
          WHERE o."tenantId" = ${tenantId}
            AND o."createdAt" >= ${from} AND o."createdAt" < ${to}
            ${this.filterSql(f)}
        )`
      : Prisma.sql`NULL::json`

    const [row] = await this.prisma.$queryRaw<
      Array<{
        b: {
          agg: Agg
          flags: Array<{ id: string; kind: string }>
          sums: ActionSums | null
          spark: Array<{
            id: string
            createdAt: string | Date
            status: OrderStatus
            confirmedAt: string | Date | null
            tags: string[] | null
            isFree: boolean | null
            isLead: boolean | null
            total: number
          }> | null
        }
      }>
    >(Prisma.sql`
      WITH flags AS (${this.flagsSql(tenantId, f, from, to)}),
      agg AS (
        SELECT COUNT(*)::int AS "orders",
          COUNT(*) FILTER (WHERE o."isLead" = false)::int AS "ordersShop",
          COUNT(*) FILTER (WHERE o."isLead" = true)::int AS "ordersLeads",
          COUNT(*) FILTER (WHERE NOT ${unprocessedLeadPredSql('o')})::int AS "processedOrders",
          COUNT(*) FILTER (WHERE o."isFree" = false AND NOT ${unprocessedLeadPredSql('o')})::int AS "ordersPaid",
          COALESCE(SUM(${kpiAmountSql('o')}) FILTER (WHERE o."isFree" = false), 0)::float8 AS "ordersAmount",
          COUNT(*) FILTER (WHERE o."isFree" = false AND (o."confirmedAt" IS NOT NULL OR o."status" IN ${shippedIn}
            OR o."status" IN ('CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL', 'PACKING', 'READY_TO_SHIP')))::int AS "confirmed",
          COUNT(*) FILTER (WHERE o."isFree" = false
            AND o."id" NOT IN (SELECT "id" FROM flags)
            AND (o."confirmedAt" IS NOT NULL OR o."status" IN ${shippedIn}
              OR o."status" IN ('CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL', 'PACKING', 'READY_TO_SHIP')))::int AS "rateConfirmed",
          COUNT(*) FILTER (WHERE o."isFree" = false
            AND o."id" NOT IN (SELECT "id" FROM flags)
            AND (
              o."confirmedAt" IS NOT NULL OR o."status" IN ${shippedIn}
              OR o."status" IN ('CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL', 'PACKING', 'READY_TO_SHIP')
              OR o."status" = 'CANCELLED'
            ))::int AS "treated",
          COUNT(*) FILTER (WHERE o."status" IN ${shippedIn})::int AS "shipped",
          COUNT(*) FILTER (WHERE o."status" IN ${deliveredIn})::int AS "delivered",
          COUNT(*) FILTER (WHERE o."status" = 'RETURNED')::int AS "returned",
          COUNT(*) FILTER (WHERE o."status" = 'CANCELLED')::int AS "cancelled",
          COALESCE(SUM(o."total") FILTER (WHERE o."status" IN ${deliveredIn} AND o."isFree" = false), 0)::float8 AS "revenue",
          COALESCE(SUM(COALESCE(o."codCollectedAmount", o."total")) FILTER (WHERE o."status" = 'PAID' AND o."isFree" = false), 0)::float8 AS "collected",
          COALESCE(SUM(o."total") FILTER (WHERE o."status" IN ${toCollectIn} AND o."isFree" = false), 0)::float8 AS "toCollect",
          COALESCE(SUM(COALESCE(o."shippingTotalCost", o."deliveryFee")) FILTER (WHERE o."status" IN ${shippedIn} AND COALESCE(o."shippingTotalCost", o."deliveryFee") IS NOT NULL), 0)::float8 AS "deliveryCost",
          COUNT(*) FILTER (WHERE o."status" IN ${shippedIn} AND COALESCE(o."shippingTotalCost", o."deliveryFee") IS NOT NULL)::int AS "deliveryCostKnown",
          COUNT(*) FILTER (WHERE o."status" IN ${shippedIn} AND o."deliveryFee" IS NOT NULL AND (o."deliveryFeeSource" IS NULL OR o."deliveryFeeSource" = 'ESTIMATE'))::int AS "deliveryCostEstimated",
          (SELECT COUNT(*) FROM "Order" o WHERE o."tenantId" = ${tenantId} AND o."status" IN ${pendingIn}
            ${this.filterSql(f)})::int AS "pending"
        FROM "Order" o
        WHERE o."tenantId" = ${tenantId} AND o."createdAt" >= ${from} AND o."createdAt" < ${to}
          ${this.filterSql(f)}
      )
      ${hsCte}
      SELECT json_build_object(
        'agg', (SELECT row_to_json(agg) FROM agg),
        'flags', (SELECT COALESCE(json_agg(flags), '[]'::json) FROM flags),
        'sums', ${sumsJson},
        'spark', ${sparkJson}
      ) AS "b"
    `)
    const { agg, flags, sums, spark } = row!.b
    const dupIds = new Set<string>()
    const testIds = new Set<string>()
    for (const r of flags) (r.kind === 'duplicate' ? dupIds : testIds).add(r.id)

    let { confirmed, shipped, delivered, returned, cancelled, revenue, collected, toCollect, deliveryCost, deliveryCostKnown, deliveryCostEstimated } = agg
    let rateConfirmed = Number(agg.rateConfirmed ?? 0)
    let treated = Number(agg.treated ?? 0)
    if (action && sums) {
      const nOf = (ss: OrderStatus[]) =>
        sums.grouped.filter((g) => ss.includes(g.s)).reduce((sum, g) => sum + Number(g.n), 0)
      confirmed = nOf([OrderStatus.CONFIRMED])
      shipped = nOf([OrderStatus.AT_FULFILLMENT, OrderStatus.SHIPPED, OrderStatus.OUT_FOR_DELIVERY])
      delivered = nOf(DELIVERED_STATUSES)
      returned = nOf([OrderStatus.RETURNED])
      cancelled = nOf([OrderStatus.CANCELLED])
      rateConfirmed = confirmed
      treated = confirmed + cancelled
      revenue = Number(sums.revenue ?? 0)
      collected = Number(sums.collected ?? 0)
      toCollect = Number(sums.toCollect ?? 0)
      deliveryCost = Number(sums.deliveryCost ?? 0)
      deliveryCostKnown = Math.round(Number(sums.deliveryCostKnown ?? 0))
      deliveryCostEstimated = Math.round(Number(sums.deliveryCostEstimated ?? 0))
    }

    const pending = Number(agg.pending ?? 0)
    const duplicates = dupIds.size
    const testOrders = [...testIds].filter((id) => !dupIds.has(id)).length
    const processedOrders = Number(agg.processedOrders ?? agg.orders)
    const counts = {
      orders: agg.orders,
      ordersShop: Number(agg.ordersShop ?? 0),
      ordersLeads: Number(agg.ordersLeads ?? 0),
      processedOrders,
      ordersPaid: agg.ordersPaid ?? processedOrders,
      ordersAmount: agg.ordersAmount,
      duplicates,
      testOrders,
      realOrders: processedOrders - duplicates - testOrders,
      confirmed,
      rateConfirmed,
      shipped,
      delivered,
      returned,
      cancelled,
      treated,
      pending,
      revenue,
      collected,
      toCollect,
      avgBasket: (() => {
        const paid = agg.ordersPaid ?? agg.orders
        const real = paid - duplicates - testOrders
        return real > 0 ? agg.ordersAmount / real : 0
      })(),
      deliveryCost,
      deliveryCostKnown,
      deliveryCostEstimated: deliveryCostEstimated ?? 0,
      deliveryCostPerSale: shipped ? deliveryCost / shipped : 0,
    }
    if (!withSpark) return counts
    const sparkOrders = (spark ?? []).map((o) => ({
      id: o.id,
      createdAt: o.createdAt instanceof Date ? o.createdAt : new Date(o.createdAt),
      status: o.status,
      confirmedAt: o.confirmedAt
        ? o.confirmedAt instanceof Date
          ? o.confirmedAt
          : new Date(o.confirmedAt)
        : null,
      tags: o.tags ?? [],
      isFree: Boolean(o.isFree),
      isLead: Boolean(o.isLead),
      total: Number(o.total ?? 0),
    }))
    return { counts, sparkOrders }
  }

  /**
   * Accueil asks /dashboard/attention and /dashboard/overview together: both share one
   * computation (concurrent callers + a short reuse window), never stale beyond a few seconds.
   */
  private sharedAttention(tenantId: string, f: DashboardFilters): Promise<DashboardAttention> {
    const now = Date.now()
    const key = JSON.stringify([tenantId, f.connectionId, f.provider, f.memberIds, f.boutiqueIds ?? null, f.orderSource ?? 'all'])
    const hit = this.attentionShared.get(key)
    const version = ordersVersion(tenantId)
    if (hit && hit.version === version && now - hit.at < ATTENTION_REUSE_MS) return hit.promise
    for (const [k, v] of this.attentionShared) if (now - v.at >= ATTENTION_REUSE_MS) this.attentionShared.delete(k)
    const promise = this.computeAttention(tenantId, f)
    this.attentionShared.set(key, { at: now, version, promise })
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
    const scheduledWeekEnd = addDays(scheduleToday(now), 6)
    const ageHours = (oldest: Date | null | undefined) =>
      oldest ? Math.max(0, Math.round((now.getTime() - oldest.getTime()) / 3_600_000)) : null

    type Queue = { n: number; oldest: string | null }
    type QueueRow = Record<'toConfirm' | 'rescheduled' | 'awaitingStock' | 'readyToShip' | 'failedDelivery', Queue>

    // Queue counts, the SLA settings and the open status stays: one statement, one round trip.
    const [row] = await this.prisma.$queryRaw<
      Array<{
        b: {
          queue: QueueRow | null
          counts: {
            all: number
            returns: number
            releaseBlocked: number
            confirmedUnreleased: number
            confirmedReleased: number
            scheduled: number
            scheduledThisWeek: number
            byStatus: Record<string, number> | null
            byStage: Record<string, number> | null
            oldestByStatus: Record<string, string> | null
          } | null
          sla: unknown
          open: Array<{ enteredAt: string; toStatus: string; orderStatus: string }>
          negativeStock: number | null
        }
      }>
    >(Prisma.sql`
      WITH filtered AS (
        SELECT o."status", o."stageId", o."createdAt", o."releasedToWarehouseAt", o."shipmentLastError",
          o."parcelWaitJson", o."deliveryNotBefore", o."scheduleReleasedAt"
        FROM "Order" o
        WHERE o."tenantId" = ${tenantId}
          ${this.filterSql(f)}
      )
      SELECT json_build_object(
        -- Same figures as GET /orders/counts (tabs): the Home cards read them per stage.
        'counts', (SELECT json_build_object(
          'all', COUNT(*)::int,
          'returns', COUNT(*) FILTER (WHERE "status" IN ('RETURN_IN_TRANSIT', 'RETURNED'))::int,
          'releaseBlocked', COUNT(*) FILTER (
            WHERE "releasedToWarehouseAt" IS NULL
              AND "status" IN ('CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL')
              AND (
                "shipmentLastError" IS NOT NULL
                OR (
                  jsonb_typeof("parcelWaitJson") = 'array'
                  AND EXISTS (
                    SELECT 1 FROM jsonb_array_elements("parcelWaitJson") w
                    WHERE w->>'reason' = 'NO_TEMPLATE'
                  )
                )
              )
          )::int,
          'confirmedUnreleased', COUNT(*) FILTER (
            WHERE "status" = 'CONFIRMED' AND "releasedToWarehouseAt" IS NULL
              AND ("deliveryNotBefore" IS NULL OR "scheduleReleasedAt" IS NOT NULL)
          )::int,
          'scheduled', COUNT(*) FILTER (
            WHERE "status" = 'CONFIRMED' AND "deliveryNotBefore" IS NOT NULL AND "scheduleReleasedAt" IS NULL
          )::int,
          'scheduledThisWeek', COUNT(*) FILTER (
            WHERE "status" = 'CONFIRMED' AND "deliveryNotBefore" IS NOT NULL AND "scheduleReleasedAt" IS NULL
              AND "deliveryNotBefore" <= ${scheduledWeekEnd}::date
          )::int,
          'confirmedReleased', COUNT(*) FILTER (WHERE "status" = 'CONFIRMED' AND "releasedToWarehouseAt" IS NOT NULL)::int,
          'byStatus', (SELECT COALESCE(json_object_agg(x."status", x."c"), '{}'::json)
            FROM (SELECT "status"::text AS "status", COUNT(*)::int AS "c" FROM filtered GROUP BY "status") x),
          'byStage', (SELECT COALESCE(json_object_agg(y."stageId", y."c"), '{}'::json)
            FROM (SELECT "stageId", COUNT(*)::int AS "c" FROM filtered WHERE "stageId" IS NOT NULL GROUP BY "stageId") y),
          'oldestByStatus', (SELECT COALESCE(json_object_agg(z."status", z."oldest"), '{}'::json)
            FROM (SELECT "status"::text AS "status", (MIN("createdAt") AT TIME ZONE 'UTC') AS "oldest"
                  FROM filtered GROUP BY "status") z)
        ) FROM filtered),
        'queue', (SELECT row_to_json(q) FROM (
          SELECT
            -- Due now (shared claimable predicate): NULL callbackAt counts as due.
            json_build_object('n', COUNT(*) FILTER (
                WHERE o."status" = 'PENDING'
                  AND (o."callbackAt" IS NULL OR o."callbackAt" <= ${now})
                  AND o."unreachableAt" IS NULL AND o."needsReviewAt" IS NULL
              ),
              'oldest', (MIN(o."createdAt") FILTER (
                WHERE o."status" = 'PENDING'
                  AND (o."callbackAt" IS NULL OR o."callbackAt" <= ${now})
                  AND o."unreachableAt" IS NULL AND o."needsReviewAt" IS NULL
              )) AT TIME ZONE 'UTC') AS "toConfirm",
            json_build_object('n', COUNT(*) FILTER (
                WHERE o."status" = 'POSTPONED'
                  AND (o."callbackAt" IS NULL OR o."callbackAt" <= ${endOfToday})
                  AND o."unreachableAt" IS NULL AND o."needsReviewAt" IS NULL
              ),
              'oldest', (MIN(LEAST(o."callbackAt", o."updatedAt")) FILTER (
                WHERE o."status" = 'POSTPONED'
                  AND (o."callbackAt" IS NULL OR o."callbackAt" <= ${endOfToday})
                  AND o."unreachableAt" IS NULL AND o."needsReviewAt" IS NULL
              )) AT TIME ZONE 'UTC') AS "rescheduled",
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
        ) q),
        -- Late = open status history past per-status SLA (tenant overrides → lifecycle defaults).
        'sla', (SELECT s."statusSlaHours" FROM "TenantConfirmationSettings" s WHERE s."tenantId" = ${tenantId}),
        'open', (SELECT COALESCE(json_agg(x), '[]'::json) FROM (
          SELECT (h."enteredAt" AT TIME ZONE 'UTC') AS "enteredAt", h."toStatus"::text AS "toStatus", o."status"::text AS "orderStatus"
          FROM "OrderStatusHistory" h
          JOIN "Order" o ON o."id" = h."orderId"
          WHERE h."exitedAt" IS NULL AND o."tenantId" = ${tenantId}
            ${this.filterSql(f)}
          ORDER BY h."enteredAt" ASC
          LIMIT 5000
        ) x),
        'negativeStock', (
          SELECT COUNT(*)::int FROM (
            SELECT v.id
            FROM "Variant" v
            JOIN "InventoryLevel" l ON l."variantId" = v.id
            JOIN "Warehouse" w ON w.id = l."warehouseId" AND w."archivedAt" IS NULL
            LEFT JOIN "WarehouseLocation" loc ON loc.id = l."locationId"
            WHERE v."tenantId" = ${tenantId}
              AND (loc.id IS NULL OR loc."heldByUserId" IS NULL)
            GROUP BY v.id
            HAVING SUM(l."onHand") - SUM(l.reserved)
              - SUM(COALESCE(l."qualityControl", 0) + COALESCE(l."damaged", 0) + COALESCE(l."safetyStock", 0)) < 0
          ) s
        )
      ) AS "b"
    `)
    const queueRows = row?.b.queue ? [row.b.queue] : []
    const confSettings = { statusSlaHours: row?.b.sla ?? null }
    const openHistories = (row?.b.open ?? []).map((h) => ({
      enteredAt: new Date(h.enteredAt),
      toStatus: h.toStatus as OrderStatus,
      order: { status: h.orderStatus as OrderStatus },
    }))
    const rawCounts = row?.b.counts
    const oldestAgeHoursByStatus: Record<string, number> = {}
    for (const [status, oldest] of Object.entries(rawCounts?.oldestByStatus ?? {})) {
      const hours = ageHours(new Date(oldest))
      if (hours != null) oldestAgeHoursByStatus[status] = hours
    }
    const counts: AttentionCounts = {
      all: Number(rawCounts?.all ?? 0),
      returns: Number(rawCounts?.returns ?? 0),
      byStatus: Object.fromEntries(
        Object.entries(rawCounts?.byStatus ?? {}).map(([k, v]) => [k, Number(v) || 0]),
      ),
      byStage: Object.fromEntries(
        Object.entries(rawCounts?.byStage ?? {}).map(([k, v]) => [k, Number(v) || 0]),
      ),
      releaseBlocked: Number(rawCounts?.releaseBlocked ?? 0),
      confirmedUnreleased: Number(rawCounts?.confirmedUnreleased ?? 0),
      confirmedReleased: Number(rawCounts?.confirmedReleased ?? 0),
      scheduled: Number(rawCounts?.scheduled ?? 0),
      scheduledThisWeek: Number(rawCounts?.scheduledThisWeek ?? 0),
      oldestAgeHoursByStatus,
    }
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
      negativeStock: { count: Number(row?.b.negativeStock ?? 0) },
      counts,
    }
  }

  /** Minimal order rows for sparkline buckets (previous period) — raw SQL only. */
  private async fetchSparkOrders(
    tenantId: string,
    f: DashboardFilters,
    from: Date,
    to: Date,
  ): Promise<Array<{ id: string; createdAt: Date; status: OrderStatus; confirmedAt: Date | null; tags: string[]; isFree: boolean; total: number }>> {
    const rows = await this.prisma.$queryRaw<
      Array<{ id: string; createdAt: Date; status: OrderStatus; confirmedAt: Date | null; tags: string[]; isFree: boolean; total: number }>
    >(Prisma.sql`
      SELECT o."id", o."createdAt", o."status", o."confirmedAt", o."tags", o."isFree", o."isLead", o."total"::float8 AS total
      FROM "Order" o
      WHERE o."tenantId" = ${tenantId}
        AND o."createdAt" >= ${from} AND o."createdAt" < ${to}
        ${this.filterSql(f)}
      /* spark_series */
    `)
    return rows
  }

  private buildSparkSeries(
    orders: Array<{
      id?: string
      createdAt: Date
      status: OrderStatus
      confirmedAt: Date | null
      tags?: string[]
      isFree?: boolean
      isLead?: boolean | null
      total?: number
    }>,
    from: Date,
    to: Date,
    f: DashboardFilters,
  ): DashboardSeriesPoint[] {
    const tz = f.timeZone || DEFAULT_DASHBOARD_TZ
    const mode: 'day' | 'hour' = f.preset === 'today' ? 'hour' : 'day'
    const days = emptySeriesBuckets(from, to, f.preset, tz)
    for (const o of orders) {
      const row = days.get(seriesBucketKey(o.createdAt, tz, mode))
      if (!row) continue
      row.orders += 1
      row.ordersAmount += kpiOrderAmount(o)
      const bucket = orderSeriesBucket(o)
      if (bucket === 'delivered') row.delivered += 1
      else if (bucket === 'returned') row.returned += 1
      else if (bucket === 'cancelled') row.cancelled += 1
      else if (bucket === 'awaitingStock') row.awaitingStock += 1
      else if (bucket === 'confirmed') row.confirmed += 1
      else {
        row.pending += 1
        row.other += 1
      }
      const rateOrder: ConfirmationRateOrder = {
        status: o.status,
        confirmedAt: o.confirmedAt,
        tags: o.tags,
        isFree: o.isFree,
      }
      if (isConfirmationTreated(rateOrder)) {
        row.treated += 1
        if (isConfirmationConfirmed(rateOrder)) row.confirmedForRate += 1
      }
    }
    return [...days.values()]
  }

  private async computePeriod(
    tenantId: string,
    f: DashboardFilters,
    from: Date,
    to: Date,
    light = false,
  ) {
    if (light) {
      // Previous period: counts + spark rows in ONE round-trip.
      const { counts, sparkOrders } = await this.computeCountsWithSpark(tenantId, f, from, to)
      const series = this.buildSparkSeries(sparkOrders, from, to, f)
      return {
        counts,
        series,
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
        series: DashboardSeriesPoint[]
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
    // Everything this period needs (rows, history, calls, products, customers, team, filters) comes
    // back from ONE statement: each round trip costs the pooler latency, so queries are not chained.
    const b = await this.timed('bundle', () => this.fetchPeriodBundle(tenantId, f, from, to))
    const orders = b.orders.map(reviveOrder)
    const history = b.history.map((h) => ({
      orderId: h.orderId,
      toStatus: h.toStatus as OrderStatus,
      enteredAt: new Date(h.enteredAt),
      actorUserId: h.actorUserId,
    }))
    const dupIds = new Set<string>()
    const testIds = new Set<string>()
    for (const r of b.flags) (r.kind === 'duplicate' ? dupIds : testIds).add(r.id)
    const attempts = b.attempts
    const outcomesByOrder = new Map<string, string[]>()
    for (const a of attempts) {
      const list = outcomesByOrder.get(a.orderId) ?? []
      list.push(a.outcome)
      outcomesByOrder.set(a.orderId, list)
    }
    const toRateOrder = (o: OrderRow): ConfirmationRateOrder => ({
      status: o.status,
      confirmedAt: o.confirmedAt,
      tags: [
        ...(o.tags ?? []),
        ...(dupIds.has(o.id) ? ['duplicate'] : []),
        ...(testIds.has(o.id) ? ['test'] : []),
      ],
      isFree: o.isFree,
      outcomes: outcomesByOrder.get(o.id),
    })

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
      const confirmedIds = distinct([
        OrderStatus.CONFIRMED,
        OrderStatus.AWAITING_STOCK,
        OrderStatus.AWAITING_PARCEL,
      ])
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
      const extra = b.extra.map(reviveOrder)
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
        (o) =>
          !(o as { isFree?: boolean }).isFree &&
          isConfirmationConfirmed({ status: o.status, confirmedAt: o.confirmedAt }),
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

    const pending = b.pending

    const duplicates = orders.filter((o) => dupIds.has(o.id)).length
    const testOrders = orders.filter((o) => testIds.has(o.id) && !dupIds.has(o.id)).length
    const processed = orders.filter((o) => !isUnprocessedLead(o))
    const processedOrders = processed.length
    const realOrders = processedOrders - duplicates - testOrders
    const revenue = deliveredOrders.reduce((s, o) => s + (o.isFree ? 0 : num(o.total)), 0)
    const toCollect = deliveredOrders.reduce((s, o) => s + (o.isFree ? 0 : orderToCollectMillimes(o) / 1000), 0)
    const effectiveFee = (o: OrderRow) =>
      o.shippingTotalCost != null ? num(o.shippingTotalCost) : o.deliveryFee != null ? num(o.deliveryFee) : null
    const deliveryCostRows = shippedOrders.filter((o) => effectiveFee(o) != null)
    const deliveryCost = deliveryCostRows.reduce((s, o) => s + (effectiveFee(o) ?? 0), 0)
    const deliveryCostEstimated = deliveryCostRows.filter(
      (o) => o.deliveryFeeSource == null || o.deliveryFeeSource === 'ESTIMATE',
    ).length

    const ordersAmount = orders.reduce((s, o) => s + kpiOrderAmount(o), 0)
    const ratePool =
      f.dateBase === 'action'
        ? [...new Set([...distinct([OrderStatus.CONFIRMED, OrderStatus.AWAITING_STOCK, OrderStatus.AWAITING_PARCEL]), ...distinct([OrderStatus.CANCELLED])])]
            .map((id) => byId.get(id))
            .filter((o): o is OrderRow => Boolean(o))
        : orders
    const rateCounts = countConfirmationRate(ratePool.map(toRateOrder))
    const counts = {
      orders: orders.length,
      ordersShop: orders.filter((o) => o.isLead !== true).length,
      ordersLeads: orders.filter((o) => o.isLead === true).length,
      processedOrders,
      ordersPaid: processed.filter((o) => !(o as { isFree?: boolean }).isFree).length,
      ordersAmount,
      duplicates,
      testOrders,
      realOrders,
      confirmed,
      rateConfirmed: rateCounts.confirmed,
      shipped,
      delivered,
      returned,
      cancelled,
      treated: rateCounts.treated,
      pending,
      revenue,
      collected,
      toCollect,
      avgBasket: (() => {
        const freeReal = processed.filter(
          (o) => (o as { isFree?: boolean }).isFree && !dupIds.has(o.id) && !testIds.has(o.id),
        ).length
        const den = realOrders - freeReal
        return den > 0 ? ordersAmount / den : 0
      })(),
      deliveryCost,
      deliveryCostKnown: deliveryCostRows.length,
      deliveryCostEstimated,
      deliveryCostPerSale: shipped ? deliveryCost / shipped : 0,
    }

    // Séries (horaire pour « today », sinon quotidienne) — buckets dans le TZ workspace.
    const tz = f.timeZone || DEFAULT_DASHBOARD_TZ
    const seriesMode: 'day' | 'hour' = f.preset === 'today' ? 'hour' : 'day'
    const days = emptySeriesBuckets(from, to, f.preset, tz)
    for (const o of orders) {
      const row = days.get(seriesBucketKey(o.createdAt, tz, seriesMode))
      if (!row) continue
      row.orders += 1
      row.ordersAmount += kpiOrderAmount(o)
      row.toCollect += isUnprocessedLead(o) ? 0 : orderToCollectMillimes(o) / 1000
      const bucket = orderSeriesBucket(o)
      if (bucket === 'delivered') row.delivered += 1
      else if (bucket === 'returned') row.returned += 1
      else if (bucket === 'cancelled') row.cancelled += 1
      else if (bucket === 'awaitingStock') row.awaitingStock += 1
      else if (bucket === 'confirmed') row.confirmed += 1
      else {
        row.pending += 1
        row.other += 1
      }
      const rateOrder = toRateOrder(o)
      if (isConfirmationTreated(rateOrder)) {
        row.treated += 1
        if (isConfirmationConfirmed(rateOrder)) row.confirmedForRate += 1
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
        const row = days.get(seriesBucketKey(h.enteredAt, tz, seriesMode))
        const total = deliveredTotalById.get(h.orderId)
        if (row && total != null) row.revenue += total
      }
      if (h.toStatus === OrderStatus.PAID) {
        const row = days.get(seriesBucketKey(h.enteredAt, tz, seriesMode))
        const amount = paidAmountById.get(h.orderId)
        if (row && amount != null) row.collected += amount
      }
    }
    // Fallback: if history did not attribute any PAID, bucket PAID by created day/hour.
    const collectedViaHistory = [...days.values()].reduce((s, d) => s + d.collected, 0)
    if (collectedViaHistory === 0) {
      for (const o of orders) {
        if (o.status !== OrderStatus.PAID) continue
        const row = days.get(seriesBucketKey(o.createdAt, tz, seriesMode))
        if (row) row.collected += num(o.codCollectedAmount) || num(o.total)
      }
    }
    const series = [...days.values()]

    // Centre d’appels.
    const bucketOf = (attempt: { outcome: string; nextStatus?: string | null }) => {
      if (isCountedAgentConfirmation({ outcome: attempt.outcome, nextStatus: attempt.nextStatus })) {
        return 'confirmed'
      }
      if (attempt.outcome === 'confirmed') return 'other'
      const outcome = attempt.outcome
      if (['cancelled', 'rejected', 'price_refuse', 'delivery_refuse', 'do_not_call'].includes(outcome)) return 'cancelled'
      if (['no_answer', 'busy', 'phone_off'].includes(outcome)) return 'unreachable'
      if (['recall', 'hesitant', 'postpone'].includes(outcome)) return 'recall'
      return 'other'
    }
    const callBuckets = { confirmed: 0, cancelled: 0, unreachable: 0, recall: 0, other: 0 }
    for (const a of attempts) callBuckets[bucketOf(a)] += 1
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
      if (
        !h.actorUserId ||
        (h.toStatus !== OrderStatus.CONFIRMED &&
          h.toStatus !== OrderStatus.AWAITING_STOCK &&
          h.toStatus !== OrderStatus.AWAITING_PARCEL)
      ) {
        continue
      }
      if (!confirmedByAgent.has(h.actorUserId)) confirmedByAgent.set(h.actorUserId, new Set())
      confirmedByAgent.get(h.actorUserId)!.add(h.orderId)
    }
    const allConfirmedIds = [...new Set([...confirmedByAgent.values()].flatMap((s) => [...s]))]
    const statusById = new Map<string, OrderStatus>()
    for (const r of b.confirmedStatus) statusById.set(r.id, r.status as OrderStatus)
    const agentsMap = new Map<string, { calls: number; confirmed: number; cancelled: number; unreachable: number; recall: number }>()
    for (const a of attempts) {
      const row = agentsMap.get(a.agentUserId) ?? { calls: 0, confirmed: 0, cancelled: 0, unreachable: 0, recall: 0 }
      row.calls += 1
      const b = bucketOf(a)
      if (b === 'confirmed') row.confirmed += 1
      else if (b === 'cancelled') row.cancelled += 1
      else if (b === 'unreachable') row.unreachable += 1
      else if (b === 'recall') row.recall += 1
      agentsMap.set(a.agentUserId, row)
    }
    const userNames = new Map(b.names.map((u) => [u.id, u.fullName ?? u.email]))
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

    // Top produits : group by variantId (not raw title/sku) so « Ski Wax — Ski Wax » collapses once.
    const productRows = b.products
    const topProducts = productRows.map((p) => {
      const rawTitle = (p.title ?? '').trim()
      const variantTitle = (p.variantTitle ?? '').trim() || null
      // Strip a trailing « — variant » from the catalog title to recover the product name.
      const productTitle = rawTitle
        .replace(/\s*[—–-]\s*.+$/, '')
        .trim() || rawTitle || null
      const primary = displayProductTitle(productTitle, variantTitle)
      return {
        title: primary,
        productTitle: productTitle || null,
        variantTitle,
        variantId: p.variantId ?? null,
        sku: p.sku,
        qty: Number(p.qty),
        // unitPrice is TND; keep 3 decimals for tables (qty × unitPrice).
        revenue: Math.round(Number(p.revenue) * 1000) / 1000,
        orders: Number(p.orders),
        returnedOrders: Number(p.returnedOrders),
        returnRate: rate(Number(p.returnedOrders), Number(p.orders)),
      }
    })

    const govMap = new Map<string, number>()
    for (const o of processed) if (o.shippingGov) govMap.set(o.shippingGov, (govMap.get(o.shippingGov) ?? 0) + 1)
    const topGovernorates = [...govMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, count]) => ({ name, count, pct: processedOrders ? Math.round((count / processedOrders) * 1000) / 10 : 0 }))

    // Clients : nouveaux = aucun achat avant la période (tout le tenant), calculé en SQL.
    const custRows = [b.customers]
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
    const audit = b.audit.map((a) => ({ userId: a.userId, _count: { _all: a.n } }))
    const presenceByUser = new Map(b.presence.map((p) => [p.userId, p.status]))
    const teamNames = userNames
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

    const filtersData = {
      shops: b.connections.map((c) => ({ id: c.id, name: c.name, provider: c.provider })),
      channels: [...new Set([...b.connections.map((c) => c.provider), 'manual', 'pos'])],
      members: b.members.map((m) => ({ id: m.id, name: m.fullName ?? m.email, role: m.role })),
    }

    return { counts, series, calls, agents, logistics, topProducts, topGovernorates, customers, team, filtersData }
  }
}
