import { Injectable, Logger } from '@nestjs/common'
import { OrderStatus, Prisma } from '@prisma/client'

import { zonedDateTime, zonedParts } from '../confirmation/confirmation-schedule'
import {
  DashboardService,
  DEFAULT_DASHBOARD_TZ,
  deltaPct,
  rate,
  resolvePeriod,
  startOfZonedDay,
  type DashboardFilters,
  type DateBase,
  type PeriodPreset,
} from '../dashboard/dashboard.service'
import { confirmationRatePct } from '@afterlead/shared'
import { apiHints } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import { buildConfirmationsReport } from './confirmations-report'
import {
  kpiAmountSql,
  orderSourceSql,
  orderSourceWhere,
  processedOrderSql,
  unprocessedLeadWhere,
} from '../orders/lead-import-kpi'
import { liveOrderSql, liveOrderWhere } from '../orders/order-live'

export type AnalyticsCompareMode = 'previous' | 'year' | 'none'

const CACHE_TTL_MS = 60_000

export type AnalyticsReportId =
  | 'orders'
  | 'products'
  | 'agents'
  | 'teams'
  | 'confirmations'
  | 'presence'
  | 'delivery'
  | 'leads'

type CacheEntry = { at: number; data: unknown }

const DELIVERED: OrderStatus[] = [
  OrderStatus.DELIVERED,
  OrderStatus.PAID,
  OrderStatus.PARTIALLY_DELIVERED,
]
const SHIPPED: OrderStatus[] = [
  OrderStatus.AT_FULFILLMENT,
  OrderStatus.SHIPPED,
  OrderStatus.OUT_FOR_DELIVERY,
  OrderStatus.DELIVERY_FAILED,
  ...DELIVERED,
  OrderStatus.RETURN_IN_TRANSIT,
  OrderStatus.RETURNED,
]

const num = (v: Prisma.Decimal | number | null | undefined) => (v == null ? 0 : Number(v))

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name)
  private readonly cache = new Map<string, CacheEntry>()

  constructor(
    private readonly prisma: PrismaService,
    private readonly dashboard: DashboardService,
  ) {}

  private cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key)
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return Promise.resolve(hit.data as T)
    return fn().then((data) => {
      this.cache.set(key, { at: Date.now(), data })
      return data
    })
  }

  private resolveActorFilters(
    filters: DashboardFilters,
    actorUserId: string,
    actorRole: string | null,
  ): { filters: DashboardFilters; restricted: boolean } {
    const restricted = actorRole === 'AGENT'
    return {
      restricted,
      filters: restricted ? { ...filters, memberIds: [actorUserId] } : filters,
    }
  }

  index() {
    return {
      reports: [
        { id: 'orders', path: 'commandes', missingHints: [] },
        {
          id: 'products',
          path: 'produits',
          missingHints: ['costPrice'],
        },
        { id: 'agents', path: 'agents', missingHints: [] },
        { id: 'teams', path: 'equipes', missingHints: [] },
        { id: 'confirmations', path: 'confirmations', missingHints: [] },
        { id: 'presence', path: 'presence', missingHints: [] },
        {
          id: 'delivery',
          path: 'livraison',
          missingHints: ['deliveryFee'],
        },
      ] as Array<{ id: AnalyticsReportId; path: string; missingHints: string[] }>,
    }
  }

  /**
   * Vue d’ensemble dashboard — one payload (overview + prep + presence + timing).
   * Compare: previous period (default), previous year, or none.
   */
  async hub(args: {
    tenantId: string
    actorUserId: string
    actorRole: string | null
    filters: DashboardFilters
    compare?: AnalyticsCompareMode
  }) {
    const compare = args.compare ?? 'previous'
    const { filters, restricted } = this.resolveActorFilters(args.filters, args.actorUserId, args.actorRole)
    const key = JSON.stringify([
      'hub.v2',
      args.tenantId,
      restricted ? args.actorUserId : 'all',
      filters.preset,
      filters.from.toISOString(),
      filters.to.toISOString(),
      filters.dateBase,
      filters.boutiqueIds ?? null,
      compare,
    ])
    return this.cached(key, async () => {
      const t0 = Date.now()
      const actorUserId = restricted ? args.actorUserId : 'system'
      const actorRole = restricted ? 'AGENT' : 'OWNER'

      const yearFilters =
        compare === 'year'
          ? {
              ...filters,
              preset: 'custom' as const,
              from: this.shiftYears(filters.from, -1),
              to: this.shiftYears(filters.to, -1),
            }
          : null

      const [overview, yoyOverview, onlineNow, prep, confirmToShip, callsByDay] = await Promise.all([
        this.overviewBase(args.tenantId, filters, actorUserId, actorRole),
        yearFilters
          ? this.overviewBase(args.tenantId, yearFilters, actorUserId, actorRole)
          : Promise.resolve(null),
        this.prisma.agentPresence.count({
          where: {
            tenantId: args.tenantId,
            status: { not: 'OFFLINE' },
            ...(restricted ? { userId: args.actorUserId } : {}),
          },
        }),
        this.prepHubSummary(args.tenantId, filters.from, filters.to),
        this.confirmToShipSeries(args.tenantId, filters),
        this.callsByDay(args.tenantId, filters, restricted ? args.actorUserId : null),
      ])

      let payload = overview as Record<string, unknown>
      if (compare === 'year' && yoyOverview) {
        payload = this.rebaseOverviewCompare(overview as Record<string, unknown>, yoyOverview as Record<string, unknown>)
      } else if (compare === 'none') {
        payload = this.stripOverviewCompare(overview as Record<string, unknown>)
      }

      const kpis = (payload.kpis ?? {}) as Record<string, { value?: number; delta?: number | null }>
      const rates = (payload.rates ?? {}) as {
        confirmation?: { value: number | null }
        delivery?: { value: number | null }
      }
      const calls = (payload.calls ?? {}) as { total?: number }
      const agents = Array.isArray(payload.agents) ? (payload.agents as unknown[]) : []
      const timingMs = Date.now() - t0
      this.logger.log(`[hub] tenant=${args.tenantId} timingMs=${timingMs} compare=${compare}`)

      return {
        ...payload,
        compare,
        onlineNow,
        prep,
        confirmToShipHours: confirmToShip.avgHours,
        metricSeries: {
          parcels: prep.byDay.map((d) => ({ day: d.day, value: d.parcels })),
          gap: prep.byDay.map((d) => ({ day: d.day, value: d.gap })),
          confirmToShipHours: confirmToShip.byDay,
          calls: callsByDay,
        },
        // Flat headlines (menu cards / legacy)
        orderCount: kpis.orders?.value ?? null,
        confirmationRate: rates.confirmation?.value ?? null,
        callCount: calls.total ?? null,
        activeAgents: agents.length || null,
        deliveryRate: rates.delivery?.value ?? null,
        revenue: kpis.revenue?.value ?? null,
        timingMs,
      }
    })
  }

  private shiftYears(d: Date, years: number): Date {
    const tz = DEFAULT_DASHBOARD_TZ
    const p = zonedParts(d, tz)
    return zonedDateTime(tz, p.year + years, p.month, p.day, p.hour, p.minute)
  }

  private stripOverviewCompare(overview: Record<string, unknown>): Record<string, unknown> {
    const kpis = { ...(overview.kpis as Record<string, unknown>) }
    for (const key of Object.keys(kpis)) {
      const cell = kpis[key]
      if (cell && typeof cell === 'object' && 'delta' in (cell as object)) {
        kpis[key] = { ...(cell as object), delta: null, previous: undefined }
      }
    }
    return { ...overview, kpis, compareSeries: undefined }
  }

  private rebaseOverviewCompare(
    current: Record<string, unknown>,
    previous: Record<string, unknown>,
  ): Record<string, unknown> {
    const curKpis = (current.kpis ?? {}) as Record<string, { value?: number; delta?: number | null; previous?: number }>
    const prevKpis = (previous.kpis ?? {}) as Record<string, { value?: number }>
    const kpis: Record<string, unknown> = {}
    for (const key of Object.keys(curKpis)) {
      const cur = curKpis[key]
      const prevVal = prevKpis[key]?.value
      if (!cur || typeof cur !== 'object' || !('value' in cur)) {
        kpis[key] = cur
        continue
      }
      const value = Number(cur.value ?? 0)
      const previousValue = prevVal == null ? undefined : Number(prevVal)
      kpis[key] = {
        ...cur,
        previous: previousValue,
        delta: previousValue == null ? null : deltaPct(value, previousValue),
      }
    }
    return {
      ...current,
      kpis,
      compareSeries: previous.series,
      period: {
        ...(current.period as object),
        prevFrom: (previous.period as { from?: string } | undefined)?.from,
      },
    }
  }

  /** Lightweight prep KPIs + daily series for overview MetricCards. */
  private async prepHubSummary(tenantId: string, from: Date, to: Date) {
    const fromDay = startOfZonedDay(from, DEFAULT_DASHBOARD_TZ).toISOString().slice(0, 10)
    const toDay = startOfZonedDay(to, DEFAULT_DASHBOARD_TZ).toISOString().slice(0, 10)
    const [totRows, dayRows] = await Promise.all([
      this.prisma.$queryRaw<
        Array<{ parcels: number; taken: number; heldOpen: number; lost: number }>
      >`
        WITH hs AS (
          SELECT h.id, h.status
          FROM "WmsHandout" h
          WHERE h."tenantId" = ${tenantId}
            AND (
              (h."shiftDate" BETWEEN ${fromDay}::date AND ${toDay}::date)
              OR (h.status = 'OPEN' AND h."shiftDate" <= ${toDay}::date)
            )
        ),
        ls AS (
          SELECT
            l."handoutId" AS id,
            SUM(l."qtyTaken")::int AS taken,
            SUM(l."qtyPrepacked")::int AS prepacked,
            SUM(l."qtyReturnedGood")::int AS returned_good,
            SUM(l."qtyReturnedDamaged")::int AS returned_damaged,
            SUM(l."qtyLost")::int AS lost
          FROM "WmsHandoutLine" l
          INNER JOIN hs ON hs.id = l."handoutId"
          GROUP BY l."handoutId"
        ),
        bs AS (
          SELECT b."handoutId" AS id, SUM(b.parcels)::int AS parcels
          FROM "WmsPrepackBatch" b
          INNER JOIN hs ON hs.id = b."handoutId"
          WHERE b.kind = 'PACK'
          GROUP BY b."handoutId"
        )
        SELECT
          COALESCE(SUM(bs.parcels), 0)::int AS parcels,
          COALESCE(SUM(ls.taken), 0)::int AS taken,
          COALESCE(SUM(
            CASE WHEN hs.status = 'OPEN'
              THEN GREATEST(
                COALESCE(ls.taken,0) - COALESCE(ls.prepacked,0) - COALESCE(ls.returned_good,0)
                - COALESCE(ls.returned_damaged,0) - COALESCE(ls.lost,0), 0)
              ELSE 0 END
          ), 0)::int AS "heldOpen",
          COALESCE(SUM(CASE WHEN hs.status <> 'OPEN' THEN COALESCE(ls.lost, 0) ELSE 0 END), 0)::int AS lost
        FROM hs
        LEFT JOIN ls ON ls.id = hs.id
        LEFT JOIN bs ON bs.id = hs.id
      `,
      this.prisma.$queryRaw<Array<{ day: Date; parcels: number; gap: number }>>`
        WITH hs AS (
          SELECT h.id, h.status, h."shiftDate"::date AS day
          FROM "WmsHandout" h
          WHERE h."tenantId" = ${tenantId}
            AND h."shiftDate" BETWEEN ${fromDay}::date AND ${toDay}::date
        ),
        ls AS (
          SELECT
            l."handoutId" AS id,
            SUM(l."qtyTaken")::int AS taken,
            SUM(l."qtyPrepacked")::int AS prepacked,
            SUM(l."qtyReturnedGood")::int AS returned_good,
            SUM(l."qtyReturnedDamaged")::int AS returned_damaged,
            SUM(l."qtyLost")::int AS lost
          FROM "WmsHandoutLine" l
          INNER JOIN hs ON hs.id = l."handoutId"
          GROUP BY l."handoutId"
        ),
        bs AS (
          SELECT b."handoutId" AS id, SUM(b.parcels)::int AS parcels
          FROM "WmsPrepackBatch" b
          INNER JOIN hs ON hs.id = b."handoutId"
          WHERE b.kind = 'PACK'
          GROUP BY b."handoutId"
        )
        SELECT
          hs.day AS day,
          COALESCE(SUM(bs.parcels), 0)::int AS parcels,
          COALESCE(SUM(
            CASE WHEN hs.status = 'OPEN'
              THEN GREATEST(
                COALESCE(ls.taken,0) - COALESCE(ls.prepacked,0) - COALESCE(ls.returned_good,0)
                - COALESCE(ls.returned_damaged,0) - COALESCE(ls.lost,0), 0)
              ELSE COALESCE(ls.lost, 0) END
          ), 0)::int AS gap
        FROM hs
        LEFT JOIN ls ON ls.id = hs.id
        LEFT JOIN bs ON bs.id = hs.id
        GROUP BY hs.day
        ORDER BY hs.day
      `,
    ])
    const r = totRows[0] ?? { parcels: 0, taken: 0, heldOpen: 0, lost: 0 }
    const gap = Number(r.heldOpen) + Number(r.lost)
    const taken = Number(r.taken)
    return {
      parcels: Number(r.parcels),
      taken,
      gap,
      gapPct: taken ? Math.round((gap / taken) * 1000) / 10 : null,
      byDay: dayRows.map((d) => ({
        day: d.day instanceof Date ? d.day.toISOString().slice(0, 10) : String(d.day).slice(0, 10),
        parcels: Number(d.parcels),
        gap: Number(d.gap),
      })),
    }
  }

  private async confirmToShipSeries(tenantId: string, filters: DashboardFilters) {
    const boutique =
      filters.boutiqueIds && filters.boutiqueIds.length
        ? Prisma.sql` AND o."boutiqueId" = ANY(${filters.boutiqueIds})`
        : Prisma.empty
    const [avgRows, dayRows] = await Promise.all([
      this.prisma.$queryRaw<Array<{ hours: number | null }>>`
        SELECT AVG(EXTRACT(EPOCH FROM (h."enteredAt" - o."confirmedAt")) / 3600.0) AS hours
        FROM "Order" o
        INNER JOIN LATERAL (
          SELECT h."enteredAt"
          FROM "OrderStatusHistory" h
          WHERE h."orderId" = o.id AND h."toStatus" = 'SHIPPED'
          ORDER BY h."enteredAt" ASC
          LIMIT 1
        ) h ON true
        WHERE o."tenantId" = ${tenantId}
          AND o."confirmedAt" IS NOT NULL
          AND o."confirmedAt" >= ${filters.from}
          AND o."confirmedAt" < ${filters.to}
          ${boutique}
      `,
      this.prisma.$queryRaw<Array<{ day: Date; hours: number | null }>>`
        SELECT
          (o."confirmedAt" AT TIME ZONE ${DEFAULT_DASHBOARD_TZ})::date AS day,
          AVG(EXTRACT(EPOCH FROM (h."enteredAt" - o."confirmedAt")) / 3600.0) AS hours
        FROM "Order" o
        INNER JOIN LATERAL (
          SELECT h."enteredAt"
          FROM "OrderStatusHistory" h
          WHERE h."orderId" = o.id AND h."toStatus" = 'SHIPPED'
          ORDER BY h."enteredAt" ASC
          LIMIT 1
        ) h ON true
        WHERE o."tenantId" = ${tenantId}
          AND o."confirmedAt" IS NOT NULL
          AND o."confirmedAt" >= ${filters.from}
          AND o."confirmedAt" < ${filters.to}
          ${boutique}
        GROUP BY 1
        ORDER BY 1
      `,
    ])
    const hours = avgRows[0]?.hours
    return {
      avgHours:
        hours == null || !Number.isFinite(Number(hours)) ? null : Math.round(Number(hours) * 10) / 10,
      byDay: dayRows.map((d) => ({
        day: d.day instanceof Date ? d.day.toISOString().slice(0, 10) : String(d.day).slice(0, 10),
        value:
          d.hours == null || !Number.isFinite(Number(d.hours))
            ? null
            : Math.round(Number(d.hours) * 10) / 10,
      })),
    }
  }

  private async callsByDay(tenantId: string, filters: DashboardFilters, agentUserId: string | null) {
    const agent = agentUserId ? Prisma.sql` AND a."agentUserId" = ${agentUserId}` : Prisma.empty
    const rows = await this.prisma.$queryRaw<Array<{ day: Date; n: number }>>`
      SELECT (a."createdAt" AT TIME ZONE ${DEFAULT_DASHBOARD_TZ})::date AS day, COUNT(*)::int AS n
      FROM "ConfirmationAttempt" a
      WHERE a."tenantId" = ${tenantId}
        AND a."createdAt" >= ${filters.from}
        AND a."createdAt" < ${filters.to}
        ${agent}
      GROUP BY 1
      ORDER BY 1
    `
    return rows.map((d) => ({
      day: d.day instanceof Date ? d.day.toISOString().slice(0, 10) : String(d.day).slice(0, 10),
      value: Number(d.n),
    }))
  }

  async report(
    reportId: AnalyticsReportId,
    args: {
      tenantId: string
      filters: DashboardFilters
      actorUserId: string
      actorRole: string | null
      agentId?: string | null
    },
  ) {
    const { filters, restricted } = this.resolveActorFilters(
      args.filters,
      args.actorUserId,
      args.actorRole,
    )
    if (restricted && reportId !== 'agents') {
      // AGENT : uniquement son rapport agent.
      return this.agentsReport(args.tenantId, filters, args.actorUserId, true)
    }
    const cacheKey = JSON.stringify([
      reportId,
      args.tenantId,
      filters,
      args.agentId ?? null,
      restricted ? args.actorUserId : 'all',
    ])
    return this.cached(cacheKey, async () => {
      switch (reportId) {
        case 'orders':
          return this.ordersReport(args.tenantId, filters, restricted)
        case 'products':
          return this.productsReport(args.tenantId, filters, restricted)
        case 'agents':
          return this.agentsReport(
            args.tenantId,
            filters,
            args.agentId || (restricted ? args.actorUserId : null),
            restricted,
          )
        case 'teams':
          return this.teamsReport(args.tenantId, filters, restricted)
        case 'confirmations':
          return this.confirmationsReport(args.tenantId, filters, restricted)
        case 'presence':
          return this.presenceReport(args.tenantId, filters, restricted)
        case 'delivery':
          return this.deliveryReport(args.tenantId, filters, restricted)
        case 'leads':
          return this.leadsReport(args.tenantId, filters)
        default:
          return { error: 'unknown_report' }
      }
    })
  }

  async exportCsv(
    reportId: AnalyticsReportId,
    table: string,
    args: {
      tenantId: string
      filters: DashboardFilters
      actorUserId: string
      actorRole: string | null
      agentId?: string | null
    },
  ): Promise<{ filename: string; csv: string }> {
    const data = (await this.report(reportId, args)) as Record<string, unknown>
    const rows = (data[table] ?? data.rows ?? []) as Array<Record<string, unknown>>
    const csv = toCsv(Array.isArray(rows) ? rows : [])
    return { filename: `analytics-${reportId}-${table}.csv`, csv }
  }

  private async overviewBase(
    tenantId: string,
    filters: DashboardFilters,
    actorUserId: string,
    actorRole: string | null,
  ) {
    return this.dashboard.getOverview({
      tenantId,
      filters,
      actorUserId,
      actorRole,
    }) as Promise<Record<string, unknown>>
  }

  private async ordersReport(tenantId: string, filters: DashboardFilters, restricted: boolean) {
    const t0 = Date.now()
    // One round: overview (KPIs + daily series) in parallel with breakdown SQL.
    const [overview, byChannel, byBoutique, zones] = await Promise.all([
      this.overviewBase(
        tenantId,
        filters,
        filters.memberIds[0] ?? 'system',
        restricted ? 'AGENT' : 'OWNER',
      ),
      this.channelBars(tenantId, filters),
      this.boutiqueBars(tenantId, filters),
      this.zoneIntelligence(tenantId, filters),
    ])
    const kpis = overview.kpis as Record<string, { value: number; delta: number | null }>
    const byGov = zones.map((z) => ({
      name: z.governorate,
      governorate: z.governorate,
      count: z.orders,
      amount: z.revenue ?? 0,
      pct: null as number | null,
      deliveryRate: z.deliveryRate,
      returnRate: z.returnRate,
    }))
    const govTotal = byGov.reduce((s, g) => s + g.count, 0)
    for (const g of byGov) {
      g.pct = govTotal ? Math.round((g.count / govTotal) * 1000) / 10 : null
    }
    const timingMs = Date.now() - t0
    this.logger.log(`[ordersReport] tenant=${tenantId} timingMs=${timingMs}`)

    return {
      report: 'orders',
      generatedAt: new Date().toISOString(),
      period: overview.period,
      restricted: overview.restricted,
      filtersData: overview.filtersData,
      timingMs,
      kpis: {
        orders: kpis.orders,
        ordersAmount: kpis.ordersAmount,
        /** Même définition que Accueil / Finance (livrées non payées). */
        toCollect: kpis.toCollect,
        deliveryRate: rateFromOverview(overview.rates as OverviewRates, 'delivery'),
        returnRate: rateFromOverview(overview.rates as OverviewRates, 'returns'),
        confirmationRate: rateFromOverview(overview.rates as OverviewRates, 'confirmation'),
      },
      byChannel,
      byBoutique,
      byGovernorate: byGov,
      series: overview.series,
      compareSeries: (overview as { compareSeries?: unknown }).compareSeries ?? null,
      ...apiHints([]),
    }
  }

  private async productsReport(tenantId: string, filters: DashboardFilters, restricted: boolean) {
    const t0 = Date.now()
    const [overview, profitability] = await Promise.all([
      this.overviewBase(
        tenantId,
        filters,
        filters.memberIds[0] ?? 'system',
        restricted ? 'AGENT' : 'OWNER',
      ),
      this.productProfitability(tenantId, filters),
    ])
    const topIds = profitability
      .map((p) => p.variantId)
      .filter((id): id is string => Boolean(id))
      .slice(0, 5)
    const emptyProductDaily: { series: Array<Record<string, unknown>>; keys: Array<{ id: string; name: string }> } = {
      series: [],
      keys: [],
    }
    const productDaily = topIds.length
      ? await this.productDailySeries(tenantId, filters, topIds)
      : emptyProductDaily
    const missingCost = profitability.filter((p) => p.costKnown === false).length
    const revenue = profitability.reduce((s, p) => s + p.revenue, 0)
    const profit = profitability.reduce((s, p) => s + (p.profit ?? 0), 0)
    const units = profitability.reduce((s, p) => s + p.units, 0)
    const returnedUnits = profitability.reduce((s, p) => s + (p.returnedUnits ?? 0), 0)
    const deliveredUnits = profitability.reduce((s, p) => s + (p.deliveredUnits ?? 0), 0)
    const delivered = Number(
      (overview.kpis as { delivered?: { value: number } })?.delivered?.value ?? 0,
    )
    const rates = overview.rates as {
      delivery?: { value: number | null }
      returns?: { value: number | null }
    }
    const series = ((overview.series as Array<Record<string, unknown>>) ?? []).map((p) => ({
      ...p,
      units: Number(p.delivered ?? 0) + Number(p.returned ?? 0) || Number(p.orders ?? 0),
    }))
    const timingMs = Date.now() - t0
    this.logger.log(`[productsReport] tenant=${tenantId} timingMs=${timingMs}`)

    return {
      report: 'products',
      generatedAt: new Date().toISOString(),
      period: overview.period,
      filtersData: overview.filtersData,
      timingMs,
      kpis: {
        revenue: { value: revenue, delta: null },
        profit: { value: profit, delta: null },
        margin: {
          value: revenue ? Math.round((profit / revenue) * 1000) / 10 : null,
          delta: null,
        },
        units: { value: units, delta: null },
        returnRate: {
          value: rate(returnedUnits, deliveredUnits + returnedUnits),
          delta: null,
        },
        deliveryRate: { value: rates.delivery?.value ?? null, delta: null },
        avgBasket: {
          value: delivered ? Math.round((revenue / delivered) * 1000) / 1000 : null,
          delta: null,
        },
      },
      series,
      compareSeries: (overview as { compareSeries?: unknown }).compareSeries ?? null,
      topProducts: overview.topProducts,
      productDaily,
      profitability,
      ...apiHints(missingCost ? ['analytics.costPriceMissing'] : []),
    }
  }

  private async agentsReport(
    tenantId: string,
    filters: DashboardFilters,
    agentId: string | null,
    restricted: boolean,
  ) {
    const t0 = Date.now()
    const [overview, added, queueDepth] = await Promise.all([
      this.overviewBase(
        tenantId,
        filters,
        agentId ?? filters.memberIds[0] ?? 'system',
        restricted ? 'AGENT' : 'OWNER',
      ),
      this.prisma.order.groupBy({
        by: ['sellChangeAgentId'],
        where: {
          tenantId,
          ...this.storeWhere(filters),
          sellChangeAgentId: { not: null },
          status: { not: OrderStatus.CANCELLED },
          createdAt: { gte: filters.from, lt: filters.to },
        },
        _sum: { upsellAmount: true, crossSellAmount: true, upgradeAmount: true },
      }),
      this.queueDepth(tenantId, null, filters),
    ])
    const agents = (overview.agents as Array<Record<string, unknown>>) ?? []
    const addedBy = new Map(added.map((r) => [r.sellChangeAgentId as string, r._sum] as const))
    const agentRows: Array<Record<string, unknown>> = agents.map((a) => {
      const calls = Number(a.calls ?? 0)
      const confirmed = Number(a.confirmed ?? 0)
      const sum = addedBy.get(String(a.userId))
      const upsellAmount = num(sum?.upsellAmount)
      const crossSellAmount = num(sum?.crossSellAmount)
      const addedRevenue = upsellAmount + crossSellAmount + num(sum?.upgradeAmount)
      return {
        ...a,
        name: String(a.name ?? '—'),
        confirmationRate: confirmationRatePct(confirmed, confirmed + Number(a.cancelled ?? 0)),
        upsellAmount,
        crossSellAmount,
        addedRevenue,
        score: Math.round(
          (calls ? (confirmed / calls) * 100 : 0) + Number(a.delivered ?? 0) * 0.1 + addedRevenue * 0.01,
        ),
      }
    })
    // Agents with upsell/cross-sell but no confirmation calls still belong on the agents report.
    const seen = new Set(agentRows.map((a) => String(a.userId)))
    for (const [uid, sum] of addedBy) {
      if (seen.has(uid)) continue
      const upsellAmount = num(sum?.upsellAmount)
      const crossSellAmount = num(sum?.crossSellAmount)
      const addedRevenue = upsellAmount + crossSellAmount + num(sum?.upgradeAmount)
      agentRows.push({
        userId: uid,
        name: '—',
        calls: 0,
        confirmed: 0,
        delivered: 0,
        confirmationRate: null,
        upsellAmount,
        crossSellAmount,
        addedRevenue,
        score: Math.round(addedRevenue * 0.01),
      })
    }
    const top5 = [...agentRows].sort((a, b) => Number(b.calls ?? 0) - Number(a.calls ?? 0)).slice(0, 5)
    const topIds = top5.map((a) => String(a.userId))
    const agentDaily = topIds.length
      ? await this.agentDailySeries(tenantId, filters, topIds)
      : { days: [] as string[], series: [] as Array<Record<string, unknown>> }

    const totalCalls = agentRows.reduce((s, a) => s + Number(a.calls ?? 0), 0)
    const totalConfirmed = agentRows.reduce((s, a) => s + Number(a.confirmed ?? 0), 0)
    const totalDelivered = agentRows.reduce((s, a) => s + Number(a.delivered ?? 0), 0)
    const timingMs = Date.now() - t0
    this.logger.log(`[agentsReport] tenant=${tenantId} timingMs=${timingMs}`)

    return {
      report: 'agents',
      generatedAt: new Date().toISOString(),
      period: overview.period,
      filtersData: overview.filtersData,
      timingMs,
      kpis: {
        calls: { value: totalCalls, delta: null },
        confirmed: { value: totalConfirmed, delta: null },
        confirmationRate: {
          value: (overview.rates as OverviewRates)?.confirmation?.value ?? confirmationRatePct(totalConfirmed, totalConfirmed + agentRows.reduce((s, a) => s + Number(a.cancelled ?? 0), 0)),
          delta: (overview.rates as OverviewRates)?.confirmation?.delta ?? null,
        },
        delivered: { value: totalDelivered, delta: null },
        agents: { value: agentRows.length, delta: null },
        queueDepth: { value: queueDepth, delta: null },
      },
      series: overview.series,
      compareSeries: (overview as { compareSeries?: unknown }).compareSeries ?? null,
      agents: agentRows,
      topAgents: top5.map((a) => ({ id: a.userId, name: a.name })),
      agentDaily,
      ...apiHints([]),
    }
  }

  /** Daily calls + confirmed for a small set of agents (top 5 charts). */
  private async agentDailySeries(tenantId: string, filters: DashboardFilters, agentIds: string[]) {
    const callRows = await this.prisma.$queryRaw<
      Array<{ day: Date; agentId: string; calls: bigint; confirmed: bigint }>
    >`
      SELECT date_trunc('day', ca."createdAt" AT TIME ZONE 'Africa/Tunis') AS day,
             ca."agentUserId" AS "agentId",
             COUNT(*)::bigint AS calls,
             COUNT(*) FILTER (
               WHERE ca."outcome" = 'confirmed'
                 AND (ca."nextStatus" IS NULL OR ca."nextStatus" <> 'POSTPONED')
             )::bigint AS confirmed
      FROM "ConfirmationAttempt" ca
      JOIN "Order" o ON o."id" = ca."orderId"
      WHERE o."tenantId" = ${tenantId}
        AND ca."undoneAt" IS NULL
        AND ca."agentUserId" IN (${Prisma.join(agentIds)})
        AND ca."createdAt" >= ${filters.from}
        AND ca."createdAt" < ${filters.to}
        ${this.storeSql(filters)}
      GROUP BY 1, 2
      ORDER BY 1
    `
    const days = [
      ...new Set(
        callRows.map((r) =>
          r.day instanceof Date ? r.day.toISOString().slice(0, 10) : String(r.day).slice(0, 10),
        ),
      ),
    ].sort()
    const series = days.map((day) => {
      const row: Record<string, unknown> = { day }
      for (const id of agentIds) {
        const hit = callRows.find(
          (r) =>
            r.agentId === id &&
            (r.day instanceof Date ? r.day.toISOString().slice(0, 10) : String(r.day).slice(0, 10)) ===
              day,
        )
        row[`calls_${id}`] = hit ? Number(hit.calls) : 0
        row[`confirmed_${id}`] = hit ? Number(hit.confirmed) : 0
      }
      return row
    })
    return { days, series }
  }

  private async teamsReport(tenantId: string, filters: DashboardFilters, restricted: boolean) {
    const t0 = Date.now()
    const [overview, added] = await Promise.all([
      this.overviewBase(
        tenantId,
        filters,
        filters.memberIds[0] ?? 'system',
        restricted ? 'AGENT' : 'OWNER',
      ),
      this.prisma.order.groupBy({
        by: ['sellChangeAgentId'],
        where: {
          tenantId,
          ...this.storeWhere(filters),
          sellChangeAgentId: { not: null },
          status: { not: OrderStatus.CANCELLED },
          createdAt: { gte: filters.from, lt: filters.to },
        },
        _sum: { upsellAmount: true, crossSellAmount: true, upgradeAmount: true },
      }),
    ])
    const addedBy = new Map(added.map((r) => [r.sellChangeAgentId as string, r._sum] as const))
    const members: Array<Record<string, unknown>> = (
      (overview.agents as Array<Record<string, unknown>>) ?? []
    ).map((a) => {
      const calls = Number(a.calls ?? 0)
      const confirmed = Number(a.confirmed ?? 0)
      const sum = addedBy.get(String(a.userId))
      const upsellAmount = num(sum?.upsellAmount)
      return {
        ...a,
        name: String(a.name ?? '—'),
        confirmationRate: confirmationRatePct(confirmed, confirmed + Number(a.cancelled ?? 0)),
        upsellAmount,
        upsell: upsellAmount,
      }
    })
    const totalCalls = members.reduce((s, m) => s + Number(m.calls ?? 0), 0)
    const totalConfirmed = members.reduce((s, m) => s + Number(m.confirmed ?? 0), 0)
    const totalUpsell = members.reduce((s, m) => s + Number(m.upsellAmount ?? 0), 0)
    const timingMs = Date.now() - t0
    this.logger.log(`[teamsReport] tenant=${tenantId} timingMs=${timingMs}`)

    return {
      report: 'teams',
      generatedAt: new Date().toISOString(),
      period: overview.period,
      filtersData: overview.filtersData,
      timingMs,
      kpis: {
        members: { value: members.length, delta: null },
        calls: { value: totalCalls, delta: null },
        confirmed: { value: totalConfirmed, delta: null },
        confirmationRate: {
          value: (overview.rates as OverviewRates)?.confirmation?.value ?? confirmationRatePct(totalConfirmed, totalConfirmed + members.reduce((s, m) => s + Number(m.cancelled ?? 0), 0)),
          delta: (overview.rates as OverviewRates)?.confirmation?.delta ?? null,
        },
        upsell: { value: totalUpsell, delta: null },
        delivered: {
          value: members.reduce((s, m) => s + Number(m.delivered ?? 0), 0),
          delta: null,
        },
      },
      series: overview.series,
      compareSeries: (overview as { compareSeries?: unknown }).compareSeries ?? null,
      members,
      comparison: members.map((m) => ({
        name: m.name,
        confirmationRate: m.confirmationRate ?? 0,
        calls: Number(m.calls ?? 0),
        upsell: Number(m.upsellAmount ?? 0),
      })),
      ...apiHints([]),
    }
  }

  private async confirmationsReport(
    tenantId: string,
    filters: DashboardFilters,
    restricted: boolean,
  ) {
    const t0 = Date.now()
    // Full METRICS builder (counts/rates/upsell/speed/motifs/stages/costs) + overview series/agents.
    const [overview, firstCall, rich] = await Promise.all([
      this.overviewBase(
        tenantId,
        filters,
        filters.memberIds[0] ?? 'system',
        restricted ? 'AGENT' : 'OWNER',
      ),
      this.firstCallDelaySeries(tenantId, filters),
      buildConfirmationsReport(this.prisma, tenantId, filters, restricted),
    ])
    const kpis = overview.kpis as Record<string, { value: number; delta: number | null }>
    const series = (overview.series as Array<Record<string, unknown>>) ?? []
    const compareSeries = (overview as { compareSeries?: unknown }).compareSeries ?? null
    const counts = (rich.counts ?? {}) as Record<string, number>
    const richRates = (rich.rates ?? {}) as Record<string, number | null>
    const agentsExtra = new Map(
      ((rich.agentsExtra as Array<Record<string, unknown>>) ?? []).map((a) => [
        String(a.userId),
        a,
      ]),
    )
    const agents: Array<Record<string, unknown>> = (
      (overview.agents as Array<Record<string, unknown>>) ?? []
    ).map((a) => {
      const userId = String(a.userId ?? a.id ?? '')
      const extra = agentsExtra.get(userId)
      const calls = Number(a.calls ?? extra?.leads ?? 0)
      const confirmed = Number(a.confirmed ?? extra?.confirmed ?? 0)
      return {
        ...a,
        userId,
        name: String(a.name ?? '—'),
        leads: Number(extra?.leads ?? calls),
        confirmed,
        absoluteRate:
          extra?.absoluteRate != null
            ? Number(extra.absoluteRate)
            : calls
              ? Math.round((confirmed / calls) * 10_000) / 100
              : null,
        firstCallMs: extra?.firstCallMs != null ? Number(extra.firstCallMs) : null,
        upsellsDone: Number(extra?.upsellsDone ?? 0),
        deliveryRateOfConfirmed:
          extra?.deliveryRateOfConfirmed != null
            ? Number(extra.deliveryRateOfConfirmed)
            : Number(a.deliveryRateOfConfirmed ?? 0) || null,
        confirmationRate: confirmationRatePct(confirmed, confirmed + Number(a.cancelled ?? extra?.cancelled ?? 0)),
        score: calls
          ? Math.round((confirmed / calls) * 100 + Number(a.delivered ?? 0) * 0.1)
          : 0,
      }
    })
    // Agents that only appear in rich aggregates (no overview row).
    for (const [userId, extra] of agentsExtra) {
      if (agents.some((a) => String(a.userId) === userId)) continue
      const member = (
        (rich.filtersData as { members?: Array<{ id: string; name: string }> })?.members ?? []
      ).find((m) => m.id === userId)
      agents.push({
        userId,
        name: member?.name ?? '—',
        leads: Number(extra.leads ?? 0),
        confirmed: Number(extra.confirmed ?? 0),
        absoluteRate: extra.absoluteRate != null ? Number(extra.absoluteRate) : null,
        firstCallMs: extra.firstCallMs != null ? Number(extra.firstCallMs) : null,
        upsellsDone: Number(extra.upsellsDone ?? 0),
        deliveryRateOfConfirmed:
          extra.deliveryRateOfConfirmed != null ? Number(extra.deliveryRateOfConfirmed) : null,
        confirmationRate: null,
        score: 0,
        calls: Number(extra.leads ?? 0),
        delivered: 0,
        cancelled: 0,
        unreachable: 0,
        recall: 0,
      })
    }
    const timingMs = Date.now() - t0
    this.logger.log(`[confirmationsReport] tenant=${tenantId} timingMs=${timingMs}`)

    return {
      ...rich,
      report: 'confirmations',
      generatedAt: new Date().toISOString(),
      period: overview.period,
      restricted: overview.restricted,
      filtersData: {
        ...((overview.filtersData as Record<string, unknown>) ?? {}),
        ...((rich.filtersData as Record<string, unknown>) ?? {}),
      },
      timingMs,
      kpis: {
        prospects: {
          value: counts.prospects ?? kpis.orders?.value ?? null,
          delta: kpis.orders?.delta ?? null,
        },
        inProgress: { value: counts.inProgress ?? null, delta: null },
        cancelled: {
          value: counts.cancelled ?? kpis.cancelled?.value ?? null,
          delta: kpis.cancelled?.delta ?? null,
        },
        confirmed: {
          value: counts.confirmed ?? kpis.confirmed?.value ?? null,
          delta: kpis.confirmed?.delta ?? null,
        },
        shipped: {
          value: counts.shipped ?? kpis.shipped?.value ?? null,
          delta: kpis.shipped?.delta ?? null,
        },
        outForDelivery: { value: counts.outForDelivery ?? null, delta: null },
        failedOrReturned: { value: counts.failedOrReturned ?? null, delta: null },
        delivered: {
          value: counts.delivered ?? kpis.delivered?.value ?? null,
          delta: kpis.delivered?.delta ?? null,
        },
        confirmationGlobal: { value: richRates.confirmationGlobal ?? null, delta: null },
        confirmationAbsolute: { value: richRates.confirmationAbsolute ?? null, delta: null },
        deliveryGlobal: { value: richRates.deliveryGlobal ?? null, delta: null },
        deliveryAbsolute: { value: richRates.deliveryAbsolute ?? null, delta: null },
        conversionGlobal: { value: richRates.conversionGlobal ?? null, delta: null },
        firstCallHours: {
          value:
            (rich.speed as { avgBeforeFirstCallMs?: number | null } | undefined)
              ?.avgBeforeFirstCallMs != null
              ? Math.round(
                  ((rich.speed as { avgBeforeFirstCallMs: number }).avgBeforeFirstCallMs /
                    3_600_000) *
                    100,
                ) / 100
              : firstCall.avgHours,
          delta: null,
        },
      },
      series: series.map((p) => ({
        ...p,
        firstCallHours: firstCall.byDay.get(String(p.day)) ?? null,
        confirmationRate: confirmationRatePct(
          Number(p.confirmedForRate ?? p.confirmed ?? 0),
          Number(p.treated ?? 0),
          2,
        ),
        deliveryRate:
          Number(p.confirmed ?? 0) > 0
            ? Math.round((Number(p.delivered ?? 0) / Number(p.confirmed)) * 10_000) / 100
            : null,
        conversionRate:
          Number(p.orders ?? 0) > 0
            ? Math.round((Number(p.delivered ?? 0) / Number(p.orders)) * 10_000) / 100
            : null,
      })),
      compareSeries,
      agents,
      firstCallHoursByDay: [...firstCall.byDay.entries()].map(([day, value]) => ({ day, value })),
      ...(counts.prospects === 0 ? apiHints(['analytics.noOrders']) : { emptyHints: [], emptyHintCodes: [] }),
    }
  }

  /** Avg hours to first confirmation attempt, overall + per calendar day (Africa/Tunis). */
  private async firstCallDelaySeries(tenantId: string, filters: DashboardFilters) {
    const rows = await this.prisma.$queryRaw<
      Array<{ day: Date; avg_h: number | null; n: bigint }>
    >`
      SELECT date_trunc('day', o."createdAt" AT TIME ZONE 'Africa/Tunis') AS day,
             AVG(EXTRACT(EPOCH FROM (a."createdAt" - o."createdAt")) / 3600.0) AS avg_h,
             COUNT(*)::bigint AS n
      FROM "Order" o
      INNER JOIN LATERAL (
        SELECT ca."createdAt"
        FROM "ConfirmationAttempt" ca
        WHERE ca."orderId" = o.id AND ca."undoneAt" IS NULL
        ORDER BY ca."createdAt" ASC
        LIMIT 1
      ) a ON true
      WHERE o."tenantId" = ${tenantId}
        AND o."createdAt" >= ${filters.from}
        AND o."createdAt" < ${filters.to}
        ${this.storeSql(filters)}
        ${
          filters.memberIds.length
            ? Prisma.sql`AND o."assignedUserId" IN (${Prisma.join(filters.memberIds)})`
            : Prisma.empty
        }
      GROUP BY 1
      ORDER BY 1
    `
    const byDay = new Map<string, number>()
    let sumH = 0
    let n = 0
    for (const r of rows) {
      const day =
        r.day instanceof Date
          ? r.day.toISOString().slice(0, 10)
          : String(r.day).slice(0, 10)
      if (r.avg_h != null) {
        const v = Math.round(Number(r.avg_h) * 10) / 10
        byDay.set(day, v)
        const count = Number(r.n)
        sumH += v * count
        n += count
      }
    }
    return {
      byDay,
      avgHours: n ? Math.round((sumH / n) * 10) / 10 : null,
    }
  }

  private async presenceReport(tenantId: string, filters: DashboardFilters, restricted: boolean) {
    const t0 = Date.now()
    const [members, logs, presence] = await Promise.all([
      this.prisma.membership.findMany({
        where: { tenantId },
        select: { user: { select: { id: true, fullName: true, email: true } } },
      }),
      this.prisma.agentStatusLog.findMany({
        where: {
          tenantId,
          startedAt: { gte: filters.from, lt: filters.to },
          ...(filters.memberIds.length ? { userId: { in: filters.memberIds } } : {}),
        },
        select: { userId: true, status: true, startedAt: true, endedAt: true },
        orderBy: { startedAt: 'asc' },
        take: 20_000,
      }),
      this.prisma.agentPresence.findMany({
        where: { tenantId },
        select: { userId: true, status: true, since: true },
      }),
    ])

    const nameById = new Map(
      members.map((m) => [m.user.id, m.user.fullName ?? m.user.email] as const),
    )
    const presenceById = new Map(presence.map((p) => [p.userId, p] as const))

    // Hour × weekday heatmap (0=Mon … 6=Sun in Africa/Tunis).
    const heat = new Map<string, number>()
    const byUser = new Map<
      string,
      { online: number; pause: number; days: Set<string>; lastSeen: Date | null }
    >()
    const byDayOnline = new Map<string, number>()

    for (const log of logs) {
      const end = log.endedAt ?? new Date()
      const minutes = Math.max(0, Math.round((end.getTime() - log.startedAt.getTime()) / 60_000))
      if (minutes <= 0) continue
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Tunis',
        weekday: 'short',
        hour: '2-digit',
        hour12: false,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(log.startedAt)
      const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
      const wdMap: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }
      const weekday = wdMap[get('weekday')] ?? 0
      const hour = Number(get('hour')) % 24
      const day = `${get('year')}-${get('month')}-${get('day')}`
      const isOnline = log.status === 'ONLINE'
      const isPause = log.status === 'PAUSE'
      if (isOnline || isPause) {
        const hk = `${weekday}|${hour}`
        heat.set(hk, (heat.get(hk) ?? 0) + minutes)
      }
      let u = byUser.get(log.userId)
      if (!u) {
        u = { online: 0, pause: 0, days: new Set(), lastSeen: null }
        byUser.set(log.userId, u)
      }
      if (isOnline) {
        u.online += minutes
        byDayOnline.set(day, (byDayOnline.get(day) ?? 0) + minutes)
        u.days.add(day)
      } else if (isPause) {
        u.pause += minutes
      }
      if (!u.lastSeen || log.startedAt > u.lastSeen) u.lastSeen = log.startedAt
    }

    const heatmap = [...heat.entries()].map(([k, minutes]) => {
      const [weekday, hour] = k.split('|').map(Number)
      return { weekday: weekday!, hour: hour!, minutes }
    })

    const memberRows = members.map((m) => {
      const id = m.user.id
      const roll = byUser.get(id)
      const cur = presenceById.get(id)
      const onlineMinutes = roll?.online ?? 0
      const daysActive = roll?.days.size ?? 0
      return {
        id,
        name: nameById.get(id) ?? '—',
        status: cur?.status ?? 'OFFLINE',
        onlineMinutes,
        pauseMinutes: roll?.pause ?? 0,
        daysActive,
        avgDailyMinutes: daysActive ? Math.round(onlineMinutes / daysActive) : 0,
        lastSeen: roll?.lastSeen?.toISOString() ?? cur?.since.toISOString() ?? null,
      }
    })

    const onlineNow = presence.filter((p) => p.status !== 'OFFLINE').length
    const totalOnline = memberRows.reduce((s, m) => s + m.onlineMinutes, 0)
    const activeAgents = memberRows.filter((m) => m.onlineMinutes > 0).length
    const totalPause = memberRows.reduce((s, m) => s + m.pauseMinutes, 0)
    const peak = heatmap.reduce(
      (best, c) => (c.minutes > (best?.minutes ?? 0) ? c : best),
      null as { weekday: number; hour: number; minutes: number } | null,
    )

    const seriesDays = [...byDayOnline.keys()].sort()
    const series = seriesDays.map((day) => ({
      day,
      onlineMinutes: byDayOnline.get(day) ?? 0,
      activeAgents: [...byUser.values()].filter((u) => u.days.has(day)).length,
    }))

    const timingMs = Date.now() - t0
    this.logger.log(`[presenceReport] tenant=${tenantId} timingMs=${timingMs}`)

    return {
      report: 'presence',
      generatedAt: new Date().toISOString(),
      period: { from: filters.from.toISOString(), to: filters.to.toISOString() },
      restricted,
      timingMs,
      filtersData: {
        members: members.map((m) => ({
          id: m.user.id,
          name: m.user.fullName ?? m.user.email,
        })),
      },
      kpis: {
        onlineNow: { value: onlineNow, delta: null },
        activeAgents: { value: activeAgents, delta: null },
        totalOnlineMinutes: { value: totalOnline, delta: null },
        avgOnlineMinutes: {
          value: activeAgents ? Math.round(totalOnline / activeAgents) : null,
          delta: null,
        },
        pauseShare: {
          value:
            totalOnline + totalPause > 0
              ? Math.round((totalPause / (totalOnline + totalPause)) * 1000) / 10
              : null,
          delta: null,
        },
        peakHour: { value: peak?.hour ?? null, delta: null },
      },
      series,
      heatmap,
      peak,
      online: presence
        .filter((p) => p.status !== 'OFFLINE')
        .map((p) => ({
          userId: p.userId,
          name: nameById.get(p.userId) ?? '—',
          status: p.status,
          since: p.since.toISOString(),
        })),
      members: memberRows,
      ...apiHints(heatmap.length || onlineNow ? [] : ['analytics.noPresence']),
    }
  }

  /** Carrier key → the workspace's account name(s) (« Intigo Sfax / Intigo Tunis »), never the raw key. */
  private async carrierNamesByKey(tenantId: string) {
    const accounts = await this.prisma.carrierAccount.findMany({
      where: { tenantId },
      select: { carrierKey: true, name: true },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    })
    const names = new Map<string, string[]>()
    for (const a of accounts) names.set(a.carrierKey, [...(names.get(a.carrierKey) ?? []), a.name])
    return new Map([...names].map(([key, list]) => [key, [...new Set(list)].join(' / ')]))
  }

  private async deliveryReport(tenantId: string, filters: DashboardFilters, restricted: boolean) {
    const t0 = Date.now()
    const [overview, carrierNames, feeStats, blocked, zones, sameDay] = await Promise.all([
      this.overviewBase(
        tenantId,
        filters,
        filters.memberIds[0] ?? 'system',
        restricted ? 'AGENT' : 'OWNER',
      ),
      this.carrierNamesByKey(tenantId),
      this.deliveryCostStats(tenantId, filters),
      this.blockedParcels(tenantId, 3, filters),
      this.zoneIntelligence(tenantId, filters),
      this.sameDayShipRate(tenantId, filters),
    ])
    const logistics = ((overview.logistics as Array<Record<string, unknown>>) ?? []).map((row) => ({
      ...row,
      name: String(carrierNames.get(String(row.carrier)) ?? row.carrier ?? '—'),
      carrier: carrierNames.get(String(row.carrier)) ?? row.carrier,
    }))
    const rates = overview.rates as {
      delivery?: { value: number | null }
      returns?: { value: number | null }
    }
    const kpisOv = overview.kpis as Record<string, { value: number; delta: number | null }>
    const series = ((overview.series as Array<Record<string, unknown>>) ?? []).map((p) => {
      const delivered = Number(p.delivered ?? 0)
      const returned = Number(p.returned ?? 0)
      const confirmed = Number(p.confirmed ?? 0)
      const den = confirmed || delivered + returned
      return {
        ...p,
        deliveryRate: den ? Math.round((delivered / den) * 1000) / 10 : null,
        returnRate:
          delivered + returned > 0
            ? Math.round((returned / (delivered + returned)) * 1000) / 10
            : null,
      }
    })
    const timingMs = Date.now() - t0
    this.logger.log(`[deliveryReport] tenant=${tenantId} timingMs=${timingMs}`)

    return {
      report: 'delivery',
      generatedAt: new Date().toISOString(),
      period: overview.period,
      filtersData: overview.filtersData,
      timingMs,
      kpis: {
        delivered: kpisOv.delivered ?? { value: 0, delta: null },
        deliveryRate: { value: rates.delivery?.value ?? null, delta: null },
        returnRate: { value: rates.returns?.value ?? null, delta: null },
        avgCost: { value: feeStats.avgCost, delta: null },
        sameDayShipRate: { value: sameDay, delta: null },
        blockedCount: { value: blocked.length, delta: null },
      },
      series,
      compareSeries: (overview as { compareSeries?: unknown }).compareSeries ?? null,
      carriers: logistics,
      zones: zones.map((z) => ({
        ...z,
        name: z.governorate,
        count: z.orders,
      })),
      blocked,
      ...apiHints(feeStats.known === 0 ? ['analytics.carrierFeesMissing'] : []),
    }
  }

  // ——— helpers ———

  /** Store scope as a SQL fragment (alias '' = bare "Order" table). */
  private storeSql(filters: DashboardFilters, alias = 'o'): Prisma.Sql {
    const col = Prisma.raw(alias ? `${alias}."boutiqueId"` : '"boutiqueId"')
    const store = !filters.boutiqueIds
      ? Prisma.empty
      : filters.boutiqueIds.length
        ? Prisma.sql`AND ${col} IN (${Prisma.join(filters.boutiqueIds)})`
        : Prisma.sql`AND FALSE`
    return Prisma.sql`${store} ${orderSourceSql(filters.orderSource, alias)} ${liveOrderSql(alias)}`
  }

  private storeWhere(filters: DashboardFilters): Prisma.OrderWhereInput {
    return filters.boutiqueIds ? { boutiqueId: { in: filters.boutiqueIds } } : {}
  }

  private orderWhere(tenantId: string, filters: DashboardFilters): Prisma.OrderWhereInput {
    return {
      tenantId,
      ...liveOrderWhere(),
      ...this.storeWhere(filters),
      createdAt: { gte: filters.from, lt: filters.to },
      ...orderSourceWhere(filters.orderSource),
      ...(filters.memberIds.length ? { assignedUserId: { in: filters.memberIds } } : {}),
      ...(filters.connectionId ? { connectionId: filters.connectionId } : {}),
      ...(filters.provider
        ? filters.provider === 'manual' || filters.provider === 'pos'
          ? { source: filters.provider }
          : { connection: { provider: filters.provider } }
        : {}),
    }
  }

  private async statusBreakdown(tenantId: string, filters: DashboardFilters) {
    const rows = await this.prisma.order.groupBy({
      by: ['status'],
      where: this.orderWhere(tenantId, filters),
      _count: { _all: true },
    })
    const total = rows.reduce((s, r) => s + r._count._all, 0)
    return rows
      .map((r) => ({
        status: r.status,
        count: r._count._all,
        pct: total ? Math.round((r._count._all / total) * 1000) / 10 : null,
      }))
      .sort((a, b) => b.count - a.count)
  }

  private async channelBars(tenantId: string, filters: DashboardFilters) {
    const rows = await this.prisma.$queryRaw<
      Array<{
        channel: string
        count: bigint
        amount: Prisma.Decimal
        shipped: bigint
        delivered: bigint
        returned: bigint
      }>
    >`
      SELECT COALESCE("source", '—') AS channel,
             COUNT(*)::bigint AS count,
             COALESCE(SUM(${kpiAmountSql('')}) FILTER (WHERE "isFree" = false), 0) AS amount,
             COUNT(*) FILTER (WHERE status IN (
               'AT_FULFILLMENT','SHIPPED','OUT_FOR_DELIVERY','DELIVERY_FAILED',
               'DELIVERED','PAID','PARTIALLY_DELIVERED','RETURN_IN_TRANSIT','RETURNED'
             ))::bigint AS shipped,
             COUNT(*) FILTER (WHERE status IN ('DELIVERED','PAID','PARTIALLY_DELIVERED'))::bigint AS delivered,
             COUNT(*) FILTER (WHERE status = 'RETURNED')::bigint AS returned
      FROM "Order"
      WHERE "tenantId" = ${tenantId}
        AND "createdAt" >= ${filters.from}
        AND "createdAt" < ${filters.to}
        ${this.storeSql(filters, '')}
      GROUP BY 1
      ORDER BY count DESC
    `
    const total = rows.reduce((s, r) => s + Number(r.count), 0)
    return rows.map((r) => {
      const count = Number(r.count)
      const shipped = Number(r.shipped)
      const delivered = Number(r.delivered)
      const returned = Number(r.returned)
      return {
        channel: r.channel,
        name: r.channel,
        count,
        amount: num(r.amount),
        pct: total ? Math.round((count / total) * 1000) / 10 : null,
        deliveryRate: rate(delivered, shipped),
        returnRate: rate(returned, shipped),
      }
    })
  }

  /** Orders grouped by boutique name (never raw ids in the UI). */
  private async boutiqueBars(tenantId: string, filters: DashboardFilters) {
    const rows = await this.prisma.$queryRaw<
      Array<{
        boutiqueId: string | null
        name: string
        count: bigint
        amount: Prisma.Decimal
        shipped: bigint
        delivered: bigint
        returned: bigint
      }>
    >`
      SELECT o."boutiqueId" AS "boutiqueId",
             COALESCE(b."name", '—') AS name,
             COUNT(*)::bigint AS count,
             COALESCE(SUM(${kpiAmountSql('o')}) FILTER (WHERE o."isFree" = false), 0) AS amount,
             COUNT(*) FILTER (WHERE o.status IN (
               'AT_FULFILLMENT','SHIPPED','OUT_FOR_DELIVERY','DELIVERY_FAILED',
               'DELIVERED','PAID','PARTIALLY_DELIVERED','RETURN_IN_TRANSIT','RETURNED'
             ))::bigint AS shipped,
             COUNT(*) FILTER (WHERE o.status IN ('DELIVERED','PAID','PARTIALLY_DELIVERED'))::bigint AS delivered,
             COUNT(*) FILTER (WHERE o.status = 'RETURNED')::bigint AS returned
      FROM "Order" o
      LEFT JOIN "Boutique" b ON b."id" = o."boutiqueId"
      WHERE o."tenantId" = ${tenantId}
        AND o."createdAt" >= ${filters.from}
        AND o."createdAt" < ${filters.to}
        ${this.storeSql(filters)}
      GROUP BY o."boutiqueId", b."name"
      ORDER BY count DESC
    `
    const total = rows.reduce((s, r) => s + Number(r.count), 0)
    return rows.map((r) => {
      const count = Number(r.count)
      const shipped = Number(r.shipped)
      const delivered = Number(r.delivered)
      const returned = Number(r.returned)
      return {
        boutiqueId: r.boutiqueId,
        name: r.name,
        count,
        amount: num(r.amount),
        pct: total ? Math.round((count / total) * 1000) / 10 : null,
        deliveryRate: rate(delivered, shipped),
        returnRate: rate(returned, shipped),
      }
    })
  }

  private async orderExtremes(tenantId: string, filters: DashboardFilters) {
    const base = { ...this.orderWhere(tenantId, filters), ...unprocessedLeadWhere() }
    const [highest, lowest] = await Promise.all([
      this.prisma.order.findMany({
        where: base,
        orderBy: { total: 'desc' },
        take: 5,
        select: {
          id: true,
          externalNumber: true,
          total: true,
          customerName: true,
          status: true,
        },
      }),
      this.prisma.order.findMany({
        where: base,
        orderBy: { total: 'asc' },
        take: 5,
        select: {
          id: true,
          externalNumber: true,
          total: true,
          customerName: true,
          status: true,
        },
      }),
    ])
    const map = (o: (typeof highest)[0]) => ({
      id: o.id,
      number: o.externalNumber,
      total: num(o.total),
      customer: o.customerName,
      status: o.status,
    })
    return { highest: highest.map(map), lowest: lowest.map(map) }
  }

  private async topCustomers(tenantId: string, filters: DashboardFilters) {
    const rows = await this.prisma.$queryRaw<
      Array<{ phone: string; name: string; orders: bigint; amount: Prisma.Decimal }>
    >`
      SELECT "customerPhone" AS phone,
             MAX("customerName") AS name,
             COUNT(*)::bigint AS orders,
             SUM(${kpiAmountSql('')}) FILTER (WHERE "isFree" = false) AS amount
      FROM "Order"
      WHERE "tenantId" = ${tenantId}
        AND "createdAt" >= ${filters.from}
        AND "createdAt" < ${filters.to}
        ${processedOrderSql('')}
        ${this.storeSql(filters, '')}
      GROUP BY "customerPhone"
      ORDER BY amount DESC
      LIMIT 10
    `
    return rows.map((r) => ({
      phone: r.phone,
      name: r.name,
      orders: Number(r.orders),
      amount: num(r.amount),
    }))
  }

  private async productFunnel(tenantId: string, filters: DashboardFilters) {
    const where = { ...this.orderWhere(tenantId, filters), ...unprocessedLeadWhere() }
    const [created, confirmed, shipped, delivered] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.count({
        where: { ...where, OR: [{ confirmedAt: { not: null } }, { status: { in: SHIPPED } }] },
      }),
      this.prisma.order.count({ where: { ...where, status: { in: SHIPPED } } }),
      this.prisma.order.count({ where: { ...where, status: { in: DELIVERED } } }),
    ])
    const step = (from: number, to: number) =>
      from ? Math.round(((from - to) / from) * 1000) / 10 : null
    return {
      created,
      confirmed,
      shipped,
      delivered,
      dropoffs: {
        createdToConfirmed: step(created, confirmed),
        confirmedToShipped: step(confirmed, shipped),
        shippedToDelivered: step(shipped, delivered),
      },
    }
  }

  private async productProfitability(tenantId: string, filters: DashboardFilters) {
    const deliveredIn = DELIVERED.map((s) => `'${s}'`).join(', ')
    const rows = await this.prisma.$queryRaw<
      Array<{
        variant_id: string | null
        title: string | null
        variant_title: string | null
        sku: string | null
        product_title: string | null
        units: number
        revenue: number
        delivered_units: number
        returned_units: number
        cost: number | null
        cost_known: boolean
      }>
    >`
      SELECT
        elem->>'variantId' AS variant_id,
        MAX(elem->>'title') AS title,
        MAX(NULLIF(elem->>'variantTitle', '')) AS variant_title,
        MAX(NULLIF(elem->>'sku', '')) AS sku,
        MAX(NULLIF(p.title, '')) AS product_title,
        COALESCE(SUM((elem->>'quantity')::numeric), 0)::float8 AS units,
        COALESCE(SUM((elem->>'quantity')::numeric * COALESCE((elem->>'unitPrice')::numeric, 0)), 0)::float8 AS revenue,
        COALESCE(SUM((elem->>'quantity')::numeric) FILTER (WHERE o."status" IN (${Prisma.raw(deliveredIn)})), 0)::float8 AS delivered_units,
        COALESCE(SUM((elem->>'quantity')::numeric) FILTER (WHERE o."status" = 'RETURNED'), 0)::float8 AS returned_units,
        SUM((elem->>'quantity')::numeric * v."costPrice")::float8 AS cost,
        BOOL_AND(v."costPrice" IS NOT NULL) AS cost_known
      FROM "Order" o
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(o."lines") = 'array' THEN o."lines" ELSE '[]'::jsonb END
      ) AS elem
      LEFT JOIN "Variant" v
        ON v.id = NULLIF(elem->>'variantId', '') AND v."tenantId" = ${tenantId}
      LEFT JOIN "Product" p ON p.id = v."productId"
      WHERE o."tenantId" = ${tenantId}
        AND o."createdAt" >= ${filters.from}
        AND o."createdAt" < ${filters.to}
        ${this.storeSql(filters)}
        AND o."status" <> 'CANCELLED'
        ${processedOrderSql('o')}
        ${filters.connectionId ? Prisma.sql`AND o."connectionId" = ${filters.connectionId}` : Prisma.empty}
        ${filters.memberIds.length ? Prisma.sql`AND o."assignedUserId" IN (${Prisma.join(filters.memberIds)})` : Prisma.empty}
        ${filters.productId ? Prisma.sql`AND elem->>'variantId' = ${filters.productId}` : Prisma.empty}
      GROUP BY elem->>'variantId'
      ORDER BY revenue DESC
      LIMIT 50
    `
    return rows.map((p) => {
      const units = Number(p.units)
      const revenue = Math.round(Number(p.revenue) * 1000) / 1000
      const costKnown = Boolean(p.cost_known)
      const cost = p.cost != null ? Number(p.cost) : 0
      const rawTitle = (p.title ?? '').trim()
      const productTitle =
        (p.product_title ?? '').trim() ||
        rawTitle.replace(/\s*[—–-]\s*.+$/, '').trim() ||
        rawTitle
      const variantTitle = (p.variant_title ?? '').trim() || null
      const sku = (p.sku ?? '').trim() || null
      const productLabel = [productTitle, sku].filter(Boolean).join(' · ') || productTitle || '—'
      return {
        variantId: p.variant_id,
        title: rawTitle || p.variant_id || 'unknown',
        variantTitle: variantTitle || '—',
        productTitle: productLabel,
        sku,
        name: variantTitle && variantTitle !== '—' ? variantTitle : productLabel,
        units,
        revenue,
        profit: costKnown ? Math.round((revenue - cost) * 1000) / 1000 : null,
        margin: costKnown && revenue ? Math.round(((revenue - cost) / revenue) * 1000) / 10 : null,
        costKnown,
        deliveredUnits: Number(p.delivered_units),
        returnedUnits: Number(p.returned_units),
        deliveryRate: rate(Number(p.delivered_units), units),
        returnRate: rate(Number(p.returned_units), units),
      }
    })
  }

  private async productDailySeries(
    tenantId: string,
    filters: DashboardFilters,
    variantIds: string[],
  ) {
    if (!variantIds.length) {
      return { series: [], keys: [] }
    }
    const rows = await this.prisma.$queryRaw<
      Array<{ day: string; variant_id: string; units: number; revenue: number; title: string | null }>
    >`
      SELECT to_char((o."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Africa/Tunis')::date, 'YYYY-MM-DD') AS day,
             elem->>'variantId' AS variant_id,
             MAX(elem->>'title') AS title,
             COALESCE(SUM((elem->>'quantity')::numeric), 0)::float8 AS units,
             COALESCE(SUM((elem->>'quantity')::numeric * COALESCE((elem->>'unitPrice')::numeric, 0)), 0)::float8 AS revenue
      FROM "Order" o
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(o."lines") = 'array' THEN o."lines" ELSE '[]'::jsonb END
      ) AS elem
      WHERE o."tenantId" = ${tenantId}
        AND o."createdAt" >= ${filters.from}
        AND o."createdAt" < ${filters.to}
        AND o."status" <> 'CANCELLED'
        AND elem->>'variantId' IN (${Prisma.join(variantIds)})
        ${processedOrderSql('o')}
        ${this.storeSql(filters)}
      GROUP BY 1, 2
      ORDER BY 1 ASC
    `
    const days = new Set<string>()
    const byKey = new Map<string, { units: number; revenue: number; title: string }>()
    for (const r of rows) {
      days.add(r.day)
      byKey.set(`${r.day}|${r.variant_id}`, {
        units: Number(r.units),
        revenue: Number(r.revenue),
        title: r.title ?? r.variant_id,
      })
    }
    const nameById = new Map<string, string>()
    for (const id of variantIds) {
      const hit = rows.find((r) => r.variant_id === id)
      nameById.set(id, hit?.title ?? id)
    }
    const dayList = [...days].sort()
    // Fill empty days between from/to if needed — dayList from data is enough for charts.
    const series = dayList.map((day) => {
      const point: Record<string, string | number | null> = { day }
      for (const id of variantIds) {
        const cell = byKey.get(`${day}|${id}`)
        point[`rev_${id}`] = cell?.revenue ?? 0
        point[`u_${id}`] = cell?.units ?? 0
      }
      return point
    })
    return {
      series,
      keys: variantIds.map((id) => ({ id, name: nameById.get(id) || id })),
    }
  }

  private async agentSellStats(tenantId: string, filters: DashboardFilters, agentId: string) {
    const base = {
      tenantId,
      ...this.storeWhere(filters),
      sellChangeAgentId: agentId,
      status: { not: OrderStatus.CANCELLED },
      createdAt: { gte: filters.from, lt: filters.to },
    }
    const agg = await this.prisma.order.aggregate({
      where: base,
      _sum: {
        upsellAmount: true,
        crossSellAmount: true,
        upgradeAmount: true,
        downSellAmount: true,
      },
      _count: { _all: true },
    })
    const [withUpsell, withCross, withUpgrade, withDown, upsoldReturned, upsoldTotal] =
      await Promise.all([
        this.prisma.order.count({ where: { ...base, upsellAmount: { gt: 0 } } }),
        this.prisma.order.count({ where: { ...base, crossSellAmount: { gt: 0 } } }),
        this.prisma.order.count({ where: { ...base, upgradeAmount: { gt: 0 } } }),
        this.prisma.order.count({ where: { ...base, downSellAmount: { gt: 0 } } }),
        this.prisma.order.count({
          where: {
            ...base,
            status: { in: [OrderStatus.RETURNED, OrderStatus.RETURN_REQUESTED] },
            OR: [
              { upsellAmount: { gt: 0 } },
              { crossSellAmount: { gt: 0 } },
              { upgradeAmount: { gt: 0 } },
            ],
          },
        }),
        this.prisma.order.count({
          where: {
            ...base,
            OR: [
              { upsellAmount: { gt: 0 } },
              { crossSellAmount: { gt: 0 } },
              { upgradeAmount: { gt: 0 } },
            ],
          },
        }),
      ])
    const n = agg._count._all
    const addedRevenue =
      num(agg._sum.upsellAmount) +
      num(agg._sum.crossSellAmount) +
      num(agg._sum.upgradeAmount)
    return {
      count: n,
      upsell: { count: withUpsell, pct: rate(withUpsell, n), amount: num(agg._sum.upsellAmount) },
      crossSell: {
        count: withCross,
        pct: rate(withCross, n),
        amount: num(agg._sum.crossSellAmount),
      },
      upgrade: {
        count: withUpgrade,
        pct: rate(withUpgrade, n),
        amount: num(agg._sum.upgradeAmount),
      },
      downSell: { count: withDown, pct: rate(withDown, n), amount: num(agg._sum.downSellAmount) },
      addedRevenue,
      upsoldReturnRate: rate(upsoldReturned, upsoldTotal),
    }
  }

  private async agentTiming(tenantId: string, filters: DashboardFilters, agentId: string) {
    const rows = await this.prisma.$queryRaw<
      Array<{ first_call_h: number | null; confirm_h: number | null }>
    >`
      SELECT
        AVG(EXTRACT(EPOCH FROM (a."createdAt" - o."createdAt")) / 3600.0) AS first_call_h,
        AVG(EXTRACT(EPOCH FROM (o."confirmedAt" - o."createdAt")) / 3600.0) AS confirm_h
      FROM "Order" o
      LEFT JOIN LATERAL (
        SELECT ca."createdAt"
        FROM "ConfirmationAttempt" ca
        WHERE ca."orderId" = o.id AND ca."undoneAt" IS NULL
        ORDER BY ca."createdAt" ASC
        LIMIT 1
      ) a ON true
      WHERE o."tenantId" = ${tenantId}
        AND o."assignedUserId" = ${agentId}
        AND o."createdAt" >= ${filters.from}
        AND o."createdAt" < ${filters.to}
        ${this.storeSql(filters)}
    `
    return {
      avgHoursToFirstCall: rows[0]?.first_call_h != null ? Math.round(rows[0].first_call_h * 10) / 10 : null,
      avgHoursToConfirm: rows[0]?.confirm_h != null ? Math.round(rows[0].confirm_h * 10) / 10 : null,
    }
  }

  private async queueDepth(tenantId: string, agentId: string | null, filters: DashboardFilters) {
    return this.prisma.order.count({
      where: {
        tenantId,
        ...this.storeWhere(filters),
        status: { in: [OrderStatus.PENDING, OrderStatus.POSTPONED] },
        ...(agentId ? { assignedUserId: agentId } : {}),
      },
    })
  }

  private async confirmationSpeedBuckets(tenantId: string, filters: DashboardFilters) {
    const rows = await this.prisma.$queryRaw<Array<{ bucket: string; n: bigint }>>`
      SELECT bucket, COUNT(*)::bigint AS n FROM (
        SELECT CASE
          WHEN o."confirmedAt" IS NULL THEN 'unconfirmed'
          WHEN EXTRACT(EPOCH FROM (o."confirmedAt" - o."createdAt")) < 3600 THEN '<1h'
          WHEN EXTRACT(EPOCH FROM (o."confirmedAt" - o."createdAt")) < 7200 THEN '1-2h'
          WHEN EXTRACT(EPOCH FROM (o."confirmedAt" - o."createdAt")) < 14400 THEN '2-4h'
          WHEN EXTRACT(EPOCH FROM (o."confirmedAt" - o."createdAt")) < 28800 THEN '4-8h'
          ELSE '8h+'
        END AS bucket
        FROM "Order" o
        WHERE o."tenantId" = ${tenantId}
        AND o."createdAt" >= ${filters.from}
        AND o."createdAt" < ${filters.to}
        ${processedOrderSql('o')}
        ${this.storeSql(filters)}
      ) t
      GROUP BY bucket
    `
    const order = ['<1h', '1-2h', '2-4h', '4-8h', '8h+', 'unconfirmed']
    return order.map((bucket) => ({
      bucket,
      count: Number(rows.find((r) => r.bucket === bucket)?.n ?? 0),
    }))
  }

  private async queueStats(tenantId: string, filters: DashboardFilters) {
    const slaHours = 24
    const cutoff = new Date(Date.now() - slaHours * 3600_000)
    const rows = await this.prisma.$queryRaw<
      Array<{
        depth: number
        oldest_id: string | null
        oldest_at: Date | null
        out_of_sla: number
      }>
    >`
      SELECT
        COUNT(*)::int AS depth,
        (ARRAY_AGG(o."id" ORDER BY o."createdAt" ASC))[1] AS oldest_id,
        MIN(o."createdAt") AS oldest_at,
        COUNT(*) FILTER (WHERE o."createdAt" < ${cutoff})::int AS out_of_sla
      FROM "Order" o
      WHERE o."tenantId" = ${tenantId}
        AND o."status" IN ('PENDING', 'POSTPONED', 'UNREACHABLE')
        ${this.storeSql(filters)}
    `
    const r = rows[0]
    const oldestAt = r?.oldest_at ? new Date(r.oldest_at) : null
    return {
      depth: r?.depth ?? 0,
      oldestOrderId: r?.oldest_id ?? null,
      oldestAgeHours: oldestAt
        ? Math.round(((Date.now() - oldestAt.getTime()) / 3600_000) * 10) / 10
        : null,
      outOfSla: r?.out_of_sla ?? 0,
      slaHours,
    }
  }

  private async agentWorkload(tenantId: string, filters: DashboardFilters) {
    const attempts = await this.prisma.confirmationAttempt.groupBy({
      by: ['agentUserId'],
      where: {
        tenantId,
        createdAt: { gte: filters.from, lt: filters.to },
        undoneAt: null,
      },
      _count: { _all: true },
    })
    const hours = Math.max(1, (filters.to.getTime() - filters.from.getTime()) / 3600_000)
    const names = await this.prisma.user.findMany({
      where: { id: { in: attempts.map((a) => a.agentUserId) } },
      select: { id: true, fullName: true, email: true },
    })
    const nameMap = new Map(names.map((u) => [u.id, u.fullName ?? u.email]))
    return attempts.map((a) => ({
      userId: a.agentUserId,
      name: nameMap.get(a.agentUserId) ?? a.agentUserId,
      calls: a._count._all,
      callsPerHour: Math.round((a._count._all / hours) * 10) / 10,
    }))
  }

  private async deliveryCostStats(tenantId: string, filters: DashboardFilters) {
    const shippedIn = SHIPPED.map((s) => `'${s}'`).join(', ')
    const deliveredIn = DELIVERED.map((s) => `'${s}'`).join(', ')
    const rows = await this.prisma.$queryRaw<
      Array<{ total: number; known: number; wasted: number; revenue: number }>
    >`
      SELECT
        COALESCE(SUM(o."deliveryFee") FILTER (WHERE o."deliveryFee" IS NOT NULL), 0)::float8 AS total,
        COUNT(*) FILTER (WHERE o."deliveryFee" IS NOT NULL)::int AS known,
        COALESCE(SUM(o."deliveryFee") FILTER (WHERE o."deliveryFee" IS NOT NULL AND o."status" = 'RETURNED'), 0)::float8 AS wasted,
        COALESCE(SUM(o."total") FILTER (WHERE o."status" IN (${Prisma.raw(deliveredIn)}) AND o."isFree" = false), 0)::float8 AS revenue
      FROM "Order" o
      WHERE o."tenantId" = ${tenantId}
        AND o."createdAt" >= ${filters.from}
        AND o."createdAt" < ${filters.to}
        ${this.storeSql(filters)}
        AND o."status" IN (${Prisma.raw(shippedIn)})
        ${filters.connectionId ? Prisma.sql`AND o."connectionId" = ${filters.connectionId}` : Prisma.empty}
        ${filters.memberIds.length ? Prisma.sql`AND o."assignedUserId" IN (${Prisma.join(filters.memberIds)})` : Prisma.empty}
    `
    const total = Number(rows[0]?.total ?? 0)
    const known = Number(rows[0]?.known ?? 0)
    const wasted = Number(rows[0]?.wasted ?? 0)
    const revenue = Number(rows[0]?.revenue ?? 0)
    return {
      total: Math.round(total * 1000) / 1000,
      avgCost: known ? Math.round((total / known) * 1000) / 1000 : null,
      costShare: revenue ? rate(total, revenue) : null,
      wasted: Math.round(wasted * 1000) / 1000,
      known,
    }
  }

  private async blockedParcels(tenantId: string, days: number, filters: DashboardFilters) {
    const cutoff = new Date(Date.now() - days * 86_400_000)
    const rows = await this.prisma.order.findMany({
      where: {
        tenantId,
        ...this.storeWhere(filters),
        status: {
          in: [
            OrderStatus.SHIPPED,
            OrderStatus.OUT_FOR_DELIVERY,
            OrderStatus.AT_FULFILLMENT,
            OrderStatus.DELIVERY_FAILED,
          ],
        },
        carrierUpdatedAt: { lt: cutoff },
      },
      select: {
        id: true,
        externalNumber: true,
        status: true,
        carrier: true,
        carrierAccount: { select: { name: true } },
        carrierUpdatedAt: true,
        shipmentLastError: true,
      },
      take: 100,
    })
    return rows.map((r) => ({
      id: r.id,
      number: r.externalNumber,
      status: r.status,
      carrier: r.carrierAccount?.name ?? r.carrier,
      lastUpdate: r.carrierUpdatedAt?.toISOString() ?? null,
      error: r.shipmentLastError,
    }))
  }

  private async blockReasons(tenantId: string, filters: DashboardFilters) {
    const rows = await this.prisma.order.groupBy({
      by: ['shipmentLastError'],
      where: {
        ...this.orderWhere(tenantId, filters),
        shipmentLastError: { not: null },
      },
      _count: { _all: true },
    })
    return rows
      .map((r) => ({
        reason: r.shipmentLastError ?? 'unknown',
        count: r._count._all,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20)
  }

  private async zoneIntelligence(tenantId: string, filters: DashboardFilters) {
    const rows = await this.prisma.$queryRaw<
      Array<{
        gov: string | null
        orders: bigint
        delivered: bigint
        returned: bigint
        amount: Prisma.Decimal
        cost: Prisma.Decimal | null
      }>
    >`
      SELECT COALESCE("shippingGov", '—') AS gov,
             COUNT(*)::bigint AS orders,
             COUNT(*) FILTER (WHERE status IN ('DELIVERED','PAID','PARTIALLY_DELIVERED'))::bigint AS delivered,
             COUNT(*) FILTER (WHERE status = 'RETURNED')::bigint AS returned,
             COALESCE(SUM(${kpiAmountSql('')}) FILTER (WHERE "isFree" = false), 0) AS amount,
             SUM("deliveryFee") AS cost
      FROM "Order"
      WHERE "tenantId" = ${tenantId}
        AND "createdAt" >= ${filters.from}
        AND "createdAt" < ${filters.to}
        ${processedOrderSql('')}
        ${this.storeSql(filters, '')}
      GROUP BY 1
      ORDER BY orders DESC
      LIMIT 40
    `
    return rows.map((r) => {
      const orders = Number(r.orders)
      const delivered = Number(r.delivered)
      const returned = Number(r.returned)
      const amount = num(r.amount)
      const cost = r.cost != null ? num(r.cost) : null
      return {
        governorate: r.gov,
        orders,
        delivered,
        returned,
        deliveryRate: rate(delivered, orders),
        returnRate: rate(returned, orders),
        revenue: amount,
        cost,
        profit: cost != null ? Math.round((amount - cost) * 1000) / 1000 : null,
        bestCarrier: null as string | null,
      }
    })
  }

  private async sameDayShipRate(tenantId: string, filters: DashboardFilters) {
    const rows = await this.prisma.$queryRaw<Array<{ rate: number | null }>>`
      SELECT
        CASE WHEN COUNT(*) FILTER (WHERE o."confirmedAt" IS NOT NULL) = 0 THEN NULL
        ELSE ROUND(
          1000.0 * COUNT(*) FILTER (
            WHERE s."enteredAt" IS NOT NULL
              AND date_trunc('day', s."enteredAt") = date_trunc('day', o."confirmedAt")
          ) / NULLIF(COUNT(*) FILTER (WHERE o."confirmedAt" IS NOT NULL), 0)
        ) / 10.0 END AS rate
      FROM "Order" o
      LEFT JOIN LATERAL (
        SELECT h."enteredAt"
        FROM "OrderStatusHistory" h
        WHERE h."orderId" = o.id
          AND h."toStatus" IN ('SHIPPED','AT_FULFILLMENT','OUT_FOR_DELIVERY')
        ORDER BY h."enteredAt" ASC
        LIMIT 1
      ) s ON true
      WHERE o."tenantId" = ${tenantId}
        AND o."createdAt" >= ${filters.from}
        AND o."createdAt" < ${filters.to}
        ${this.storeSql(filters)}
    `
    return rows[0]?.rate ?? null
  }

  private async leadsReport(tenantId: string, filters: DashboardFilters) {
    const batches = await this.prisma.leadImportBatch.findMany({
      where: {
        tenantId,
        createdAt: { gte: filters.from, lt: filters.to },
        ...(filters.boutiqueIds ? { boutiqueId: { in: filters.boutiqueIds } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { boutique: { select: { id: true, name: true } } },
    })
    const ids = batches.map((b) => b.id)
    const orders = ids.length
      ? await this.prisma.order.findMany({
          where: { tenantId, leadImportBatchId: { in: ids } },
          select: {
            leadImportBatchId: true,
            status: true,
            confirmedAt: true,
            confirmationAttempts: {
              where: { undoneAt: null, contactMade: true },
              select: { id: true },
              take: 1,
            },
          },
        })
      : []
    const delivered = new Set<OrderStatus>([
      OrderStatus.DELIVERED,
      OrderStatus.PAID,
      OrderStatus.PARTIALLY_DELIVERED,
    ])
    const byBatch = new Map<string, typeof orders>()
    for (const o of orders) {
      const key = o.leadImportBatchId
      if (!key) continue
      const list = byBatch.get(key) ?? []
      list.push(o)
      byBatch.set(key, list)
    }
    const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : null)
    const campaigns = batches.map((batch) => {
      const rows = byBatch.get(batch.id) ?? []
      const imported = rows.length
      const reached = rows.filter((o) => o.confirmationAttempts.length > 0).length
      const confirmed = rows.filter((o) => o.confirmedAt != null).length
      const deliveredCount = rows.filter((o) => delivered.has(o.status)).length
      return {
        id: batch.id,
        label: batch.label,
        boutique: batch.boutique,
        createdAt: batch.createdAt.toISOString(),
        imported,
        reached,
        confirmed,
        delivered: deliveredCount,
        reachedRate: pct(reached, imported),
        confirmedRate: pct(confirmed, imported),
        deliveredRate: pct(deliveredCount, imported),
      }
    })
    return {
      report: 'leads',
      generatedAt: new Date().toISOString(),
      campaigns,
      kpis: {
        imported: campaigns.reduce((s, c) => s + c.imported, 0),
        reached: campaigns.reduce((s, c) => s + c.reached, 0),
        confirmed: campaigns.reduce((s, c) => s + c.confirmed, 0),
        delivered: campaigns.reduce((s, c) => s + c.delivered, 0),
      },
    }
  }
}

type OverviewRates = {
  confirmation?: { value: number | null; previous?: number | null; delta?: number | null }
  delivery?: { value: number | null; previous?: number | null; delta?: number | null }
  returns?: { value: number | null; previous?: number | null; delta?: number | null }
}

function rateFromOverview(
  rates: OverviewRates | undefined,
  key: keyof OverviewRates,
): { value: number | null; previous: number | null; delta: number | null } {
  const r = rates?.[key]
  return { value: r?.value ?? null, previous: r?.previous ?? null, delta: r?.delta ?? null }
}

function toCsv(rows: Array<Record<string, unknown>>): string {
  if (!rows.length) return ''
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))]
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [keys.join(','), ...rows.map((r) => keys.map((k) => esc(r[k])).join(','))].join('\n')
}

export { resolvePeriod, type PeriodPreset, type DateBase, type DashboardFilters }
