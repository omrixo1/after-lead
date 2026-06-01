import type { FulfillmentType, Prisma } from '@prisma/client'

import type { PrismaService } from '../prisma/prisma.service'

import {
  aggregateFulfillmentAnalytics,
  resolveOrderFulfillmentType,
} from './analytics-fulfillment.util'

export type ConfirmationKpiScope = 'interne' | 'externe'

export type FirstAttemptSpeedBuckets = {
  under15m: number
  under1h: number
  under3h: number
  over3h: number
}

/** Comptages file confirmation → livraison (pipeline). */
export type ConfirmationKpiPipeline = {
  prospects: number
  inProgress: number
  cancelled: number
  confirmed: number
  shipped: number
  inDelivery: number
  deliveryFailed: number
  delivered: number
  returned: number
}

export type ConfirmationCancellationReason = {
  slug: string
  label: string
  count: number
}

export type DashboardConfirmationKpis = {
  period: { from: string; to: string }
  scope: ConfirmationKpiScope
  channelIntegrationId: string | null
  totalLeads: number
  confirmedCount: number
  cancelledCount: number
  globalConfirmationRate: number | null
  absoluteConfirmationRate: number | null
  /** Commandes confirmées puis livrées (Pack & Pick / statut interne). */
  deliveredCount: number
  returnedCount: number
  globalDeliveryRate: number | null
  absoluteDeliveryRate: number | null
  globalConversionRate: number | null
  avgFirstAttemptMinutes: number | null
  firstAttemptSampleSize: number
  firstAttemptSpeedBuckets: FirstAttemptSpeedBuckets
  avgLeadToDeliveredHours: number | null
  leadToDeliveredSampleSize: number
  orderCosts: {
    fulfillmentCostTnd: number
    confirmationCostTnd: number
    returnCostTnd: number
    totalCostTnd: number
  }
  pipeline: ConfirmationKpiPipeline
  cancellationReasons: ConfirmationCancellationReason[]
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000
}

function safeDiv(num: number, den: number): number | null {
  if (!den) return null
  return round3(num / den)
}

function parseDisqualificationSlugs(json: unknown): string[] {
  if (!Array.isArray(json)) return []
  return json.map((v) => String(v).trim()).filter(Boolean)
}

function parseCallHistory(json: unknown): { at: string }[] {
  if (!Array.isArray(json)) return []
  return json
    .map((row) => {
      if (!row || typeof row !== 'object') return null
      const at = 'at' in row ? String((row as { at: unknown }).at).trim() : ''
      return at ? { at } : null
    })
    .filter((row): row is { at: string } => Boolean(row))
}

function firstCallAt(conf: {
  calledAt: Date | null
  callHistory: unknown
}): Date | null {
  const history = parseCallHistory(conf.callHistory)
  if (history.length > 0) {
    const d = new Date(history[0].at)
    if (!Number.isNaN(d.getTime())) return d
  }
  if (conf.calledAt && !Number.isNaN(conf.calledAt.getTime())) return conf.calledAt
  return null
}

/** Filtre CodOrderConfirmation (file confirmation agents) — sans filtre deliveryType. */
function buildBaseCodWhere(args: {
  tenantId: string
  from: Date
  to: Date
  channelIntegrationId?: string
  agentUserId?: string
}): Prisma.CodOrderConfirmationWhereInput {
  const cid = args.channelIntegrationId?.trim()
  const agentUserId = args.agentUserId?.trim()
  return {
    tenantId: args.tenantId,
    excludeFromCodConfirmationList: false,
    createdAt: { gte: args.from, lte: args.to },
    ...(cid ? { channelIntegrationId: cid } : {}),
    ...(agentUserId ? { updatedById: agentUserId } : {}),
  }
}

function emptyDashboardConfirmationKpis(args: {
  from: Date
  to: Date
  scope: ConfirmationKpiScope
  channelIntegrationId?: string
}): DashboardConfirmationKpis {
  const cid = args.channelIntegrationId?.trim()
  return {
    period: { from: args.from.toISOString(), to: args.to.toISOString() },
    scope: args.scope,
    channelIntegrationId: cid ?? null,
    totalLeads: 0,
    confirmedCount: 0,
    cancelledCount: 0,
    globalConfirmationRate: null,
    absoluteConfirmationRate: null,
    deliveredCount: 0,
    returnedCount: 0,
    globalDeliveryRate: null,
    absoluteDeliveryRate: null,
    globalConversionRate: null,
    avgFirstAttemptMinutes: null,
    firstAttemptSampleSize: 0,
    firstAttemptSpeedBuckets: { under15m: 0, under1h: 0, under3h: 0, over3h: 0 },
    avgLeadToDeliveredHours: null,
    leadToDeliveredSampleSize: 0,
    orderCosts: {
      fulfillmentCostTnd: 0,
      confirmationCostTnd: 0,
      returnCostTnd: 0,
      totalCostTnd: 0,
    },
    pipeline: {
      prospects: 0,
      inProgress: 0,
      cancelled: 0,
      confirmed: 0,
      shipped: 0,
      inDelivery: 0,
      deliveryFailed: 0,
      delivered: 0,
      returned: 0,
    },
    cancellationReasons: [],
  }
}

export type ConfirmationKpiAgentOption = {
  userId: string
  name: string
  leadCount: number
}

export async function listConfirmationKpiAgents(
  prisma: PrismaService,
  args: {
    tenantId: string
    from: Date
    to: Date
    scope: ConfirmationKpiScope
    channelIntegrationId?: string
  },
): Promise<ConfirmationKpiAgentOption[]> {
  if (args.scope === 'externe') return []
  const baseCodWhere = buildBaseCodWhere(args)
  const rows = await prisma.codOrderConfirmation.groupBy({
    by: ['updatedById', 'updatedByName'],
    where: {
      ...baseCodWhere,
      updatedById: { not: null },
    },
    _count: { _all: true },
  })
  return rows
    .filter((r) => r.updatedById)
    .map((r) => ({
      userId: r.updatedById!,
      name: (r.updatedByName?.trim() || 'Agent sans nom').trim(),
      leadCount: r._count._all,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
}

function bucketFirstAttempt(minutes: number): keyof FirstAttemptSpeedBuckets {
  if (minutes < 15) return 'under15m'
  if (minutes < 60) return 'under1h'
  if (minutes < 180) return 'under3h'
  return 'over3h'
}

function isCodRowCancelled(
  row: { status: string; disqualifiedReasonSlug: string | null },
  disqualSlugs: string[],
): boolean {
  if (row.status === 'cancelled' || row.status === 'disqualified') return true
  if (row.disqualifiedReasonSlug && disqualSlugs.includes(row.disqualifiedReasonSlug)) {
    return true
  }
  return false
}

/** Passage par la confirmation agents (confirmé, expédié ou retourné). */
function wasConfirmedByAgents(row: { status: string }): boolean {
  return row.status === 'confirmed' || row.status === 'shipped' || row.status === 'returned'
}

type CodDeliveryRow = {
  orderId: string
  status: string
  internalDeliveryStatus: string | null
  disqualifiedReasonSlug: string | null
}

type LinkedOrderForDelivery = {
  id: string
  status: string
  firstSeenAt: Date
  packPickOrder: { deliveredAt: Date | null } | null
}

function isCodDeliveryReturned(
  cod: CodDeliveryRow,
  order: LinkedOrderForDelivery | undefined,
): boolean {
  if (cod.status === 'returned' || cod.internalDeliveryStatus === 'returned') return true
  return order?.status === 'RETURNED'
}

function isCodDeliveryDelivered(
  cod: CodDeliveryRow,
  order: LinkedOrderForDelivery | undefined,
): boolean {
  if (isCodDeliveryReturned(cod, order)) return false
  if (order?.packPickOrder?.deliveredAt) return true
  return cod.internalDeliveryStatus === 'delivered'
}

const PIPELINE_IN_PROGRESS_STATUSES = new Set([
  'pending',
  'called',
  'callback_scheduled',
  'unreachable',
  'busy',
  'wrong_number',
  'other',
  'no_answer',
  'no_response',
])

function humanizeCancellationSlug(slug: string): string {
  const s = slug.trim()
  if (!s) return 'Sans motif'
  return s
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

function computeConfirmationPipeline(
  scopedCodRows: CodDeliveryRow[],
  ordersBySourceId: Map<string, LinkedOrderForDelivery>,
  disqualSlugs: string[],
): { pipeline: ConfirmationKpiPipeline; cancellationReasons: ConfirmationCancellationReason[] } {
  const pipeline: ConfirmationKpiPipeline = {
    prospects: scopedCodRows.length,
    inProgress: 0,
    cancelled: 0,
    confirmed: 0,
    shipped: 0,
    inDelivery: 0,
    deliveryFailed: 0,
    delivered: 0,
    returned: 0,
  }
  const reasonCounts = new Map<string, number>()

  for (const row of scopedCodRows) {
    if (isCodRowCancelled(row, disqualSlugs)) {
      pipeline.cancelled += 1
      const slug = row.disqualifiedReasonSlug?.trim() || row.status || 'annule'
      reasonCounts.set(slug, (reasonCounts.get(slug) ?? 0) + 1)
      continue
    }

    const order = ordersBySourceId.get(row.orderId)

    if (PIPELINE_IN_PROGRESS_STATUSES.has(row.status)) {
      pipeline.inProgress += 1
      continue
    }

    if (row.status === 'confirmed') {
      pipeline.confirmed += 1
      continue
    }

    if (isCodDeliveryDelivered(row, order)) {
      pipeline.delivered += 1
      continue
    }

    if (isCodDeliveryReturned(row, order)) {
      pipeline.returned += 1
      continue
    }

    if (row.internalDeliveryStatus === 'failed' || row.internalDeliveryStatus === 'cancelled') {
      pipeline.deliveryFailed += 1
      continue
    }

    if (row.internalDeliveryStatus === 'out_for_delivery') {
      pipeline.inDelivery += 1
      continue
    }

    if (row.status === 'shipped' || order?.status === 'SHIPPED') {
      pipeline.shipped += 1
      continue
    }

    if (
      row.internalDeliveryStatus === 'scheduled' ||
      row.internalDeliveryStatus === 'pending' ||
      wasConfirmedByAgents(row)
    ) {
      pipeline.shipped += 1
    }
  }

  const cancellationReasons = [...reasonCounts.entries()]
    .map(([slug, count]) => ({
      slug,
      label: humanizeCancellationSlug(slug),
      count,
    }))
    .sort((a, b) => b.count - a.count)

  return { pipeline, cancellationReasons }
}

export async function computeDashboardConfirmationKpis(
  prisma: PrismaService,
  args: {
    tenantId: string
    from: Date
    to: Date
    channelIntegrationId?: string
    scope: ConfirmationKpiScope
    agentUserId?: string
    fulfillmentType?: FulfillmentType
  },
): Promise<DashboardConfirmationKpis> {
  if (args.scope === 'externe') {
    return emptyDashboardConfirmationKpis(args)
  }

  const cid = args.channelIntegrationId?.trim()
  const baseCodWhere = buildBaseCodWhere(args)

  const codSettings = await prisma.appSettings.findUnique({
    where: { tenantId: args.tenantId },
    select: { codDisqualificationReasonSlugs: true },
  })
  const disqualSlugs = parseDisqualificationSlugs(codSettings?.codDisqualificationReasonSlugs)

  const codRows = await prisma.codOrderConfirmation.findMany({
    where: baseCodWhere,
    select: {
      orderId: true,
      status: true,
      internalDeliveryStatus: true,
      disqualifiedReasonSlug: true,
      createdAt: true,
      calledAt: true,
      callHistory: true,
    },
  })

  const codOrderIds = [...new Set(codRows.map((r) => r.orderId).filter(Boolean))]
  let scopedCodRows = codRows
  let ordersBySourceId = new Map<
    string,
    {
      id: string
      status: string
      firstSeenAt: Date
      packPickOrder: { deliveredAt: Date | null } | null
    }
  >()

  if (codOrderIds.length > 0) {
    const orderWhere: Prisma.UniversalOrderWhereInput = {
      tenantId: args.tenantId,
      sourceOrderId: { in: codOrderIds },
      ...(cid ? { channelIntegrationId: cid } : {}),
    }
    const orders = await prisma.universalOrder.findMany({
      where: orderWhere,
      select: {
        id: true,
        sourceOrderId: true,
        status: true,
        firstSeenAt: true,
        executionFulfillmentType: true,
        fulfillmentConfig: { select: { type: true } },
        packPickOrder: { select: { deliveredAt: true } },
      },
    })
    const filteredOrders = args.fulfillmentType
      ? orders.filter((o) => resolveOrderFulfillmentType(o) === args.fulfillmentType)
      : orders
    ordersBySourceId = new Map(filteredOrders.map((o) => [o.sourceOrderId, o]))
    if (args.fulfillmentType) {
      const allowed = new Set(filteredOrders.map((o) => o.sourceOrderId))
      scopedCodRows = codRows.filter((r) => allowed.has(r.orderId))
    }
  } else if (args.fulfillmentType) {
    scopedCodRows = []
  }

  const totalLeads = scopedCodRows.length
  const confirmedCount = scopedCodRows.filter((r) => wasConfirmedByAgents(r)).length
  const cancelledCount = scopedCodRows.filter((r) =>
    isCodRowCancelled(r, disqualSlugs),
  ).length

  const fulfillmentRows = scopedCodRows.filter((r) => wasConfirmedByAgents(r))
  const fulfillmentOrderIds = [
    ...new Set(fulfillmentRows.map((r) => r.orderId).filter(Boolean)),
  ]
  const codByOrderId = new Map(fulfillmentRows.map((r) => [r.orderId, r]))

  let deliveredCount = 0
  let returnedCount = 0
  let universalOrderIds: string[] = []
  const leadToDeliveredDeltasHours: number[] = []

  for (const orderId of fulfillmentOrderIds) {
    const cod = codByOrderId.get(orderId)
    if (!cod) continue
    const order = ordersBySourceId.get(orderId)
    if (isCodDeliveryReturned(cod, order)) {
      returnedCount += 1
    } else if (isCodDeliveryDelivered(cod, order)) {
      deliveredCount += 1
    }
    if (!order) continue
    universalOrderIds.push(order.id)
    const deliveredAt = order.packPickOrder?.deliveredAt
    if (deliveredAt && isCodDeliveryDelivered(cod, order)) {
      const ms = deliveredAt.getTime() - order.firstSeenAt.getTime()
      if (ms > 0) leadToDeliveredDeltasHours.push(ms / 3_600_000)
    }
  }

  const firstAttemptDeltasMinutes: number[] = []
  const buckets: FirstAttemptSpeedBuckets = {
    under15m: 0,
    under1h: 0,
    under3h: 0,
    over3h: 0,
  }
  for (const row of scopedCodRows) {
    const firstCall = firstCallAt(row)
    if (!firstCall) continue
    const minutes = (firstCall.getTime() - row.createdAt.getTime()) / 60_000
    if (minutes < 0) continue
    firstAttemptDeltasMinutes.push(minutes)
    buckets[bucketFirstAttempt(minutes)] += 1
  }

  const avgFirstAttemptMinutes =
    firstAttemptDeltasMinutes.length > 0
      ? round3(
          firstAttemptDeltasMinutes.reduce((a, b) => a + b, 0) /
            firstAttemptDeltasMinutes.length,
        )
      : null

  const avgLeadToDeliveredHours =
    leadToDeliveredDeltasHours.length > 0
      ? round3(
          leadToDeliveredDeltasHours.reduce((a, b) => a + b, 0) /
            leadToDeliveredDeltasHours.length,
        )
      : null

  let fulfillmentCostTnd = 0
  let confirmationCostTnd = 0
  let returnCostTnd = 0
  if (universalOrderIds.length > 0) {
    const fulfillmentAgg = await aggregateFulfillmentAnalytics(prisma, {
      tenantId: args.tenantId,
      from: args.from,
      to: args.to,
      channelIntegrationId: cid,
      reporting: 'TND',
      fxRate: 1,
      adSpend: 0,
      totalDeliveredRevenue: 0,
      orderIds: universalOrderIds,
    })
    fulfillmentCostTnd = round3(fulfillmentAgg.fulfillmentCostTnd)
    confirmationCostTnd = round3(fulfillmentAgg.confirmationCostTnd)
    returnCostTnd = round3(fulfillmentAgg.returnCostTnd)
  }

  const { pipeline, cancellationReasons } = computeConfirmationPipeline(
    scopedCodRows,
    ordersBySourceId,
    disqualSlugs,
  )

  return {
    period: { from: args.from.toISOString(), to: args.to.toISOString() },
    scope: args.scope,
    channelIntegrationId: cid ?? null,
    totalLeads,
    confirmedCount,
    cancelledCount,
    globalConfirmationRate: safeDiv(confirmedCount, totalLeads),
    absoluteConfirmationRate: safeDiv(confirmedCount, confirmedCount + cancelledCount),
    deliveredCount,
    returnedCount,
    globalDeliveryRate: safeDiv(deliveredCount, confirmedCount),
    absoluteDeliveryRate: safeDiv(deliveredCount, deliveredCount + returnedCount),
    globalConversionRate: safeDiv(deliveredCount, totalLeads),
    avgFirstAttemptMinutes,
    firstAttemptSampleSize: firstAttemptDeltasMinutes.length,
    firstAttemptSpeedBuckets: buckets,
    avgLeadToDeliveredHours,
    leadToDeliveredSampleSize: leadToDeliveredDeltasHours.length,
    orderCosts: {
      fulfillmentCostTnd,
      confirmationCostTnd,
      returnCostTnd,
      totalCostTnd: round3(fulfillmentCostTnd + confirmationCostTnd + returnCostTnd),
    },
    pipeline,
    cancellationReasons,
  }
}
