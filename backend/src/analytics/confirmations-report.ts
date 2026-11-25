/**
 * Agrégats Analytique → Confirmations.
 * Formules : docs/METRICS.md § Confirmations + confirmations-metrics.ts.
 */
import { OrderStatus, Prisma, ShippingCostSource } from '@prisma/client'

import { apiHints } from '../common/api-text'
import type { DashboardFilters } from '../dashboard/dashboard.service'
import type { PrismaService } from '../prisma/prisma.service'
import {
  computeConfirmationsRates,
  computeUpsellMetrics,
  DELIVERED_STATUSES,
  FAILED_OR_RETURNED_STATUSES,
  IN_PROGRESS_STATUSES,
  isConfirmedStatus,
  isDuplicateOrFake,
  SHIPPED_STATUSES,
  speedBucket,
  workingMsBetween,
  type ConfirmationsCounts,
  type SpeedBucketId,
} from './confirmations-metrics'

const num = (v: Prisma.Decimal | number | null | undefined) => (v == null ? 0 : Number(v))

const CANCEL_OUTCOMES = new Set([
  'cancelled',
  'rejected',
  'price_refuse',
  'delivery_refuse',
  'do_not_call',
])

type LineSnap = { quantity?: number; unitPrice?: number; productId?: string | null }

function originalTotalFromLines(lines: unknown): number | null {
  if (!Array.isArray(lines) || lines.length === 0) return null
  let sum = 0
  for (const raw of lines) {
    const l = raw as LineSnap
    sum += Number(l.quantity ?? 0) * Number(l.unitPrice ?? 0)
  }
  return Math.round(sum * 1000) / 1000
}

function firstAt(
  history: Array<{ orderId: string; toStatus: string; enteredAt: Date }>,
  orderId: string,
  statuses: string[],
): Date | null {
  const set = new Set(statuses)
  let best: Date | null = null
  for (const h of history) {
    if (h.orderId !== orderId || !set.has(h.toStatus)) continue
    if (!best || h.enteredAt < best) best = h.enteredAt
  }
  return best
}

export async function buildConfirmationsReport(
  prisma: PrismaService,
  tenantId: string,
  filters: DashboardFilters,
  restricted: boolean,
): Promise<Record<string, unknown>> {
  const [settings, filtersData, products] = await Promise.all([
    prisma.tenantConfirmationSettings.findUnique({ where: { tenantId } }),
    loadFiltersData(prisma, tenantId),
    prisma.product.findMany({
      where: { tenantId, status: 'ACTIVE' },
      select: { id: true, title: true },
      orderBy: { title: 'asc' },
      take: 500,
    }),
  ])

  const workdayStart = settings?.workdayStart ?? '09:00'
  const workdayEnd = settings?.workdayEnd ?? '18:00'
  const timezone = 'Africa/Tunis'

  // Date-range + tenant indexes (Order @@index([tenantId, createdAt])). Cap rows; callers cache 60s.
  let productOrderIds: string[] | undefined
  if (filters.productId) {
    const pid = filters.productId
    const idRows = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT o."id"
      FROM "Order" o
      WHERE o."tenantId" = ${tenantId}
        AND o."createdAt" >= ${filters.from}
        AND o."createdAt" < ${filters.to}
        ${filters.boutiqueIds ? (filters.boutiqueIds.length ? Prisma.sql`AND o."boutiqueId" IN (${Prisma.join(filters.boutiqueIds)})` : Prisma.sql`AND FALSE`) : Prisma.empty}
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(o."lines") = 'array' THEN o."lines" ELSE '[]'::jsonb END
          ) elem
          WHERE elem->>'productId' = ${pid}
        )
      LIMIT 20000
    `
    productOrderIds = idRows.map((r) => r.id)
  }

  const orders = await prisma.order.findMany({
    where: {
      tenantId,
      createdAt: { gte: filters.from, lt: filters.to },
      ...(productOrderIds ? { id: { in: productOrderIds } } : {}),
      ...(filters.boutiqueIds ? { boutiqueId: { in: filters.boutiqueIds } } : {}),
      ...(filters.memberIds.length ? { assignedUserId: { in: filters.memberIds } } : {}),
      ...(filters.connectionId ? { connectionId: filters.connectionId } : {}),
      ...(filters.provider
        ? filters.provider === 'manual' || filters.provider === 'pos'
          ? { source: filters.provider }
          : { connection: { provider: filters.provider } }
        : {}),
    },
    select: {
      id: true,
      status: true,
      tags: true,
      total: true,
      createdAt: true,
      confirmedAt: true,
      originalLines: true,
      upsellAmount: true,
      crossSellAmount: true,
      upgradeAmount: true,
      downSellAmount: true,
      upsellOfferProposedAt: true,
      deliveryFee: true,
      returnFee: true,
      otherFees: true,
      deliveryFeeSource: true,
      returnFeeSource: true,
      otherFeesSource: true,
    },
    take: 20_000,
  })

  let scoped = orders
  if (productOrderIds && productOrderIds.length === 0) scoped = []

  const orderIds = scoped.map((o) => o.id)
  type AttemptRow = {
    orderId: string
    outcome: string
    reason: string | null
    createdAt: Date
    agentUserId: string
  }
  type HistoryRow = { orderId: string; toStatus: string; enteredAt: Date }
  type LedgerRow = { orderId: string; points: Prisma.Decimal; addedValueTnd: Prisma.Decimal }
  type CatRow = { id: string; nameFr: string; nameEn: string | null }

  const [attempts, history, pointLedgers, expenseCats] = await Promise.all([
    orderIds.length
      ? prisma.confirmationAttempt.findMany({
          where: { tenantId, orderId: { in: orderIds }, undoneAt: null },
          select: {
            orderId: true,
            outcome: true,
            reason: true,
            createdAt: true,
            agentUserId: true,
          },
          orderBy: { createdAt: 'asc' },
          take: 100_000,
        })
      : Promise.resolve([] as AttemptRow[]),
    orderIds.length
      ? prisma.orderStatusHistory.findMany({
          where: { orderId: { in: orderIds } },
          select: { orderId: true, toStatus: true, enteredAt: true },
          orderBy: { enteredAt: 'asc' },
          take: 100_000,
        })
      : Promise.resolve([] as HistoryRow[]),
    orderIds.length
      ? prisma.upsellPointLedger.findMany({
          where: {
            tenantId,
            orderId: { in: orderIds },
            cancelledAt: null,
            OR: [{ paidAt: { not: null } }, { status: 'PAID' }],
          },
          select: { orderId: true, points: true, addedValueTnd: true },
        })
      : Promise.resolve([] as LedgerRow[]),
    prisma.financeExpenseCategory.findMany({
      where: { tenantId, deletedAt: null },
      select: { id: true, nameFr: true, nameEn: true },
    }),
  ])

  const outcomesByOrder = new Map<string, string[]>()
  const firstCallAt = new Map<string, Date>()
  for (const a of attempts) {
    const list = outcomesByOrder.get(a.orderId) ?? []
    list.push(a.outcome)
    outcomesByOrder.set(a.orderId, list)
    if (!firstCallAt.has(a.orderId)) firstCallAt.set(a.orderId, a.createdAt)
  }

  if (filters.excludeDupFake) {
    scoped = scoped.filter(
      (o) =>
        !isDuplicateOrFake({
          tags: o.tags ?? [],
          outcomes: outcomesByOrder.get(o.id),
        }),
    )
  }

  const counts: ConfirmationsCounts = {
    prospects: 0,
    inProgress: 0,
    cancelled: 0,
    confirmed: 0,
    shipped: 0,
    outForDelivery: 0,
    failedOrReturned: 0,
    delivered: 0,
    closed: 0,
    returned: 0,
  }

  let offersProposed = 0
  let upsellsDone = 0
  let sumConfirmedUpsold = 0
  let sumOriginalUpsold = 0
  let upsoldN = 0
  let upsellRevenueDelivered = 0
  let deliveredCa = 0
  let upsoldShipped = 0
  let upsoldDelivered = 0

  const workingDelays: number[] = []
  const shipperWorkingDelays: number[] = []
  const afterLeadWorkingDelays: number[] = []
  let shipperProspects = 0
  let shipperConfirmed = 0
  let afterLeadProspects = 0
  let afterLeadConfirmed = 0
  const speedCounts: Record<SpeedBucketId, number> = {
    lt15m: 0,
    lt60m: 0,
    lt3h: 0,
    gte3h: 0,
  }

  const stageSums = {
    confirmation: 0,
    prep: 0,
    pickup: 0,
    delivery: 0,
  }
  let stageN = 0

  let deliveryFees = 0
  let returnFees = 0
  let packingFees = 0
  let otherFeesSum = 0
  let estimatedAny = false
  let deliveredCostN = 0

  for (const o of scoped) {
    counts.prospects += 1
    const st = String(o.status)
    const isShipperConfirm = (o.tags ?? []).includes('confirmation:shipper')
    if (isShipperConfirm) shipperProspects += 1
    else afterLeadProspects += 1
    if (IN_PROGRESS_STATUSES.has(st)) counts.inProgress += 1
    if (st === OrderStatus.CANCELLED) counts.cancelled += 1
    const confirmed = isConfirmedStatus(st, o.confirmedAt)
    if (confirmed) {
      counts.confirmed += 1
      if (isShipperConfirm) shipperConfirmed += 1
      else afterLeadConfirmed += 1
    }
    if (SHIPPED_STATUSES.has(st)) counts.shipped += 1
    if (st === OrderStatus.OUT_FOR_DELIVERY) counts.outForDelivery += 1
    if (FAILED_OR_RETURNED_STATUSES.has(st)) counts.failedOrReturned += 1
    if (DELIVERED_STATUSES.has(st)) {
      counts.delivered += 1
      deliveredCa += num(o.total)
    }
    if (st === OrderStatus.RETURNED || st === OrderStatus.RETURN_IN_TRANSIT) {
      counts.returned += 1
    }

    if (o.upsellOfferProposedAt) offersProposed += 1
    const upsellAmt = num(o.upsellAmount) + num(o.crossSellAmount) + num(o.upgradeAmount)
    const isUpsold = upsellAmt > 0
    if (isUpsold) {
      upsellsDone += 1
      const orig =
        originalTotalFromLines(o.originalLines) ??
        Math.max(0, num(o.total) - upsellAmt + num(o.downSellAmount))
      sumConfirmedUpsold += num(o.total)
      sumOriginalUpsold += orig
      upsoldN += 1
      if (SHIPPED_STATUSES.has(st)) upsoldShipped += 1
      if (DELIVERED_STATUSES.has(st)) {
        upsoldDelivered += 1
        upsellRevenueDelivered += upsellAmt
      }
    }

    const first = firstCallAt.get(o.id)
    if (first) {
      const ms = workingMsBetween(o.createdAt, first, { workdayStart, workdayEnd, timezone })
      workingDelays.push(ms)
      speedCounts[speedBucket(ms)] += 1
      if (isShipperConfirm) shipperWorkingDelays.push(ms)
      else afterLeadWorkingDelays.push(ms)
    } else if (isShipperConfirm && o.confirmedAt) {
      const ms = workingMsBetween(o.createdAt, o.confirmedAt, { workdayStart, workdayEnd, timezone })
      shipperWorkingDelays.push(ms)
    }

    if (DELIVERED_STATUSES.has(st) && o.confirmedAt) {
      const readyAt =
        firstAt(history, o.id, [OrderStatus.READY_TO_SHIP, OrderStatus.PACKING]) ?? o.confirmedAt
      const shippedAt =
        firstAt(history, o.id, [
          OrderStatus.SHIPPED,
          OrderStatus.AT_FULFILLMENT,
          OrderStatus.OUT_FOR_DELIVERY,
        ]) ?? readyAt
      const deliveredAt =
        firstAt(history, o.id, [
          OrderStatus.DELIVERED,
          OrderStatus.PAID,
          OrderStatus.PARTIALLY_DELIVERED,
        ]) ?? shippedAt
      const confMs = Math.max(0, o.confirmedAt.getTime() - o.createdAt.getTime())
      const prepMs = Math.max(0, readyAt.getTime() - o.confirmedAt.getTime())
      const pickMs = Math.max(0, shippedAt.getTime() - readyAt.getTime())
      const delMs = Math.max(0, deliveredAt.getTime() - shippedAt.getTime())
      stageSums.confirmation += confMs
      stageSums.prep += prepMs
      stageSums.pickup += pickMs
      stageSums.delivery += delMs
      stageN += 1

      deliveredCostN += 1
      deliveryFees += num(o.deliveryFee)
      packingFees += num(o.otherFees)
      if (
        o.deliveryFeeSource === ShippingCostSource.ESTIMATE ||
        o.returnFeeSource === ShippingCostSource.ESTIMATE ||
        o.otherFeesSource === ShippingCostSource.ESTIMATE
      ) {
        estimatedAny = true
      }
    }
    if (st === OrderStatus.RETURNED) {
      returnFees += num(o.returnFee) || num(o.deliveryFee)
    }
  }

  counts.closed = counts.prospects - counts.inProgress
  const rates = computeConfirmationsRates(counts)

  const pointsPaid = pointLedgers.reduce((s, l) => s + num(l.points), 0)
  const upsell = computeUpsellMetrics({
    offersProposed,
    upsellsDone,
    avgConfirmedTotal: upsoldN ? sumConfirmedUpsold / upsoldN : null,
    avgOriginalTotal: upsoldN ? sumOriginalUpsold / upsoldN : null,
    upsellRevenueDelivered,
    deliveredCa,
    upsoldShipped,
    upsoldDelivered,
    pointsOrCommissionsPaid: pointsPaid,
  })

  // Cancel reasons (structured)
  const cancelReasonMap = new Map<string, number>()
  let cancelWithReason = 0
  let cancelTotal = 0
  const latestCancelByOrder = new Map<string, { outcome: string; reason: string | null }>()
  for (const a of attempts) {
    if (!CANCEL_OUTCOMES.has(a.outcome) && a.outcome !== 'duplicate' && a.outcome !== 'fake_number') {
      continue
    }
    // keep last cancel-ish attempt per order among scoped
    latestCancelByOrder.set(a.orderId, { outcome: a.outcome, reason: a.reason })
  }
  const scopedIds = new Set(scoped.map((o) => o.id))
  for (const [oid, row] of latestCancelByOrder) {
    if (!scopedIds.has(oid)) continue
    cancelTotal += 1
    const key = (row.reason && row.reason.trim()) || row.outcome || 'other'
    cancelReasonMap.set(key, (cancelReasonMap.get(key) ?? 0) + 1)
    if (row.reason && row.reason.trim()) cancelWithReason += 1
  }
  const cancelReasons = [...cancelReasonMap.entries()]
    .map(([reason, count]) => ({
      reason,
      count,
      pct: cancelTotal ? Math.round((count / cancelTotal) * 10_000) / 100 : null,
    }))
    .sort((a, b) => b.count - a.count)

  const avgBeforeFirstCallMs = workingDelays.length
    ? workingDelays.reduce((a, b) => a + b, 0) / workingDelays.length
    : null
  const speedTotal = Object.values(speedCounts).reduce((a, b) => a + b, 0)
  const speedBuckets = (['lt15m', 'lt60m', 'lt3h', 'gte3h'] as SpeedBucketId[]).map((id) => ({
    bucket: id,
    count: speedCounts[id],
    pct: speedTotal ? Math.round((speedCounts[id] / speedTotal) * 10_000) / 100 : null,
  }))

  const totalStageMs =
    stageSums.confirmation + stageSums.prep + stageSums.pickup + stageSums.delivery
  const avgLeadToDeliveredMs = stageN ? totalStageMs / stageN : null
  const stages = [
    {
      id: 'confirmation',
      avgMs: stageN ? stageSums.confirmation / stageN : null,
      pct: totalStageMs ? Math.round((stageSums.confirmation / totalStageMs) * 10_000) / 100 : null,
    },
    {
      id: 'prep',
      avgMs: stageN ? stageSums.prep / stageN : null,
      pct: totalStageMs ? Math.round((stageSums.prep / totalStageMs) * 10_000) / 100 : null,
    },
    {
      id: 'pickup',
      avgMs: stageN ? stageSums.pickup / stageN : null,
      pct: totalStageMs ? Math.round((stageSums.pickup / totalStageMs) * 10_000) / 100 : null,
    },
    {
      id: 'delivery',
      avgMs: stageN ? stageSums.delivery / stageN : null,
      pct: totalStageMs ? Math.round((stageSums.delivery / totalStageMs) * 10_000) / 100 : null,
    },
  ]

  // Confirmation cost share: points paid converted loosely; salaries if payroll linked — use points as proxy.
  const confirmationCostTotal = pointsPaid // already TND-ish points; treat as cost units when paid
  const packCatIds = new Set(
    (expenseCats as CatRow[])
      .filter((c) => /emball|pack/i.test(`${c.nameFr} ${c.nameEn ?? ''}`))
      .map((c) => c.id),
  )
  void packCatIds
  const otherAllocated =
    deliveredCostN > 0 ? otherFeesSum / deliveredCostN : 0

  const costs = {
    avgPerDelivered:
      deliveredCostN > 0
        ? Math.round(
            ((deliveryFees + returnFees + packingFees + confirmationCostTotal) / deliveredCostN) *
              1000,
          ) / 1000
        : null,
    delivery: deliveredCostN ? Math.round((deliveryFees / deliveredCostN) * 1000) / 1000 : null,
    returns: deliveredCostN ? Math.round((returnFees / deliveredCostN) * 1000) / 1000 : null,
    confirmation:
      deliveredCostN && confirmationCostTotal
        ? Math.round((confirmationCostTotal / deliveredCostN) * 1000) / 1000
        : null,
    packing: deliveredCostN ? Math.round((packingFees / deliveredCostN) * 1000) / 1000 : null,
    other: otherAllocated || null,
    estimated: estimatedAny,
  }

  const ratesExport = [
    { metric: 'confirmationGlobal', value: rates.confirmationGlobal },
    { metric: 'confirmationAbsolute', value: rates.confirmationAbsolute },
    { metric: 'deliveryGlobal', value: rates.deliveryGlobal },
    { metric: 'deliveryAbsolute', value: rates.deliveryAbsolute },
    { metric: 'conversionGlobal', value: rates.conversionGlobal },
  ]

  const avg = (xs: number[]) =>
    xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null
  const confirmationSources = [
    {
      id: 'after_lead',
      prospects: afterLeadProspects,
      confirmed: afterLeadConfirmed,
      rate: afterLeadProspects
        ? Math.round((afterLeadConfirmed / afterLeadProspects) * 10_000) / 100
        : null,
      avgDelayMs: avg(afterLeadWorkingDelays),
    },
    {
      id: 'shipper',
      prospects: shipperProspects,
      confirmed: shipperConfirmed,
      rate: shipperProspects
        ? Math.round((shipperConfirmed / shipperProspects) * 10_000) / 100
        : null,
      avgDelayMs: avg(shipperWorkingDelays),
    },
  ]

  return {
    report: 'confirmations',
    generatedAt: new Date().toISOString(),
    period: { from: filters.from.toISOString(), to: filters.to.toISOString() },
    restricted,
    filtersData: {
      ...filtersData,
      products: products.map((p) => ({ id: p.id, name: p.title })),
    },
    counts,
    rates,
    confirmationSources,
    upsell,
    speed: {
      avgBeforeFirstCallMs,
      buckets: speedBuckets,
    },
    // legacy key for CSV / older UI
    speedBuckets: speedBuckets.map((b) => ({ bucket: b.bucket, count: b.count, pct: b.pct })),
    cancelReasons,
    cancelReasonCoverage:
      cancelTotal > 0 ? Math.round((cancelWithReason / cancelTotal) * 10_000) / 100 : null,
    leadToDelivered: {
      avgMs: avgLeadToDeliveredMs,
      stages,
    },
    costs,
    ratesExport,
    ...apiHints(counts.prospects === 0 ? ['analytics.noOrders'] : []),
  }
}

async function loadFiltersData(prisma: PrismaService, tenantId: string) {
  const [members, shops] = await Promise.all([
    prisma.membership.findMany({
      where: { tenantId },
      select: { user: { select: { id: true, fullName: true, email: true } } },
    }),
    prisma.appConnection.findMany({
      where: { tenantId },
      select: { id: true, name: true, provider: true },
    }),
  ])
  const channels = [...new Set(shops.map((s) => s.provider).filter(Boolean))]
  return {
    members: members.map((m) => ({
      id: m.user.id,
      name: m.user.fullName ?? m.user.email,
    })),
    shops: shops.map((s) => ({ id: s.id, name: s.name, provider: s.provider })),
    channels,
  }
}
