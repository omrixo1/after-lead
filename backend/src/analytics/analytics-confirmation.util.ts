import type { Prisma } from '@prisma/client'

import type { PrismaService } from '../prisma/prisma.service'

function round3(n: number): number {
  return Math.round(n * 1000) / 1000
}

function safeDiv(num: number, den: number): number | null {
  if (!den)  return null
  return round3(num / den)
}

function safeDivZero(num: number, den: number): number {
  if (!den) return 0
  return round3(num / den)
}

function parseDisqualificationSlugs(json: unknown): string[] {
  if (!Array.isArray(json)) return []
  return json.map((v) => String(v).trim()).filter(Boolean)
}

export type ConfirmationAnalytics = {
  confirmationWorkflowActive: boolean
  codLeads: number
  nonCodLeads: number
  confirmedLeads: number
  cancelledOrders: number
  confirmationRate: number | null
  cancellationRate: number | null
  codDeliveredOrders: number
  nonCodDeliveredOrders: number
  codReturnedOrders: number
  deliveryRate: number
  returnRate: number
}

export function computePopulationAlignedRates(args: {
  confirmationWorkflowActive: boolean
  codLeads: number
  codDeliveredOrders: number
  codReturnedOrders: number
  deliveredOrders: number
  returnedOrders: number
  orderConfirmedLeads: number
}): { deliveryRate: number; returnRate: number } {
  if (args.confirmationWorkflowActive && args.codLeads > 0) {
    return {
      deliveryRate: safeDivZero(args.codDeliveredOrders, args.codLeads),
      returnRate: safeDivZero(args.codReturnedOrders, args.codDeliveredOrders),
    }
  }
  return {
    deliveryRate: safeDivZero(args.deliveredOrders, args.orderConfirmedLeads),
    returnRate: safeDivZero(args.returnedOrders, args.deliveredOrders),
  }
}

export async function resolveConfirmationAnalytics(
  prisma: PrismaService,
  args: {
    tenantId: string
    from: Date
    to: Date
    channelIntegrationId?: string
    totalLeads: number
    orderConfirmedLeads: number
    orderCancelledOrders: number
    deliveredOrders: number
    returnedOrders: number
    fcConfirmationMode: 'FULFILLMENT_CENTER' | 'INTERNAL_TEAM' | null
    /** `UniversalOrder.sourceOrderId` — limite aux commandes du cohorte filtré. */
    sourceOrderIds?: string[]
  },
): Promise<ConfirmationAnalytics> {
  const cid = args.channelIntegrationId?.trim()
  const sourceOrderIds = args.sourceOrderIds?.filter(Boolean) ?? []

  const codWhere: Prisma.CodOrderConfirmationWhereInput = {
    tenantId: args.tenantId,
    excludeFromCodConfirmationList: false,
    createdAt: { gte: args.from, lte: args.to },
    ...(cid ? { channelIntegrationId: cid } : {}),
    ...(sourceOrderIds.length > 0 ? { orderId: { in: sourceOrderIds } } : {}),
  }

  const orderScope: Prisma.UniversalOrderWhereInput = {
    tenantId: args.tenantId,
    firstSeenAt: { gte: args.from, lte: args.to },
    ...(cid ? { channelIntegrationId: cid } : {}),
    ...(sourceOrderIds.length > 0
      ? { sourceOrderId: { in: sourceOrderIds } }
      : {}),
  }

  const codSettings = await prisma.appSettings.findUnique({
    where: { tenantId: args.tenantId },
    select: { codDisqualificationReasonSlugs: true },
  })
  const disqualSlugs = parseDisqualificationSlugs(
    codSettings?.codDisqualificationReasonSlugs,
  )

  const cancelledWhere: Prisma.CodOrderConfirmationWhereInput = {
    ...codWhere,
    OR: [
      { status: 'disqualified' },
      ...(disqualSlugs.length > 0
        ? [{ disqualifiedReasonSlug: { in: disqualSlugs } }]
        : []),
    ],
  }

  const [codLeads, codConfirmed, codCancelled, fcOrdersInPeriod, codOrderIdRows] =
    await Promise.all([
      prisma.codOrderConfirmation.count({ where: codWhere }),
      prisma.codOrderConfirmation.count({
        where: { ...codWhere, status: 'confirmed' },
      }),
      prisma.codOrderConfirmation.count({ where: cancelledWhere }),
      args.fcConfirmationMode === 'INTERNAL_TEAM'
        ? prisma.universalOrder.count({
            where: {
              ...orderScope,
              OR: [
                { executionFulfillmentType: 'FULFILLMENT_CENTER' },
                { fulfillmentConfig: { type: 'FULFILLMENT_CENTER' } },
              ],
            },
          })
        : Promise.resolve(0),
      prisma.codOrderConfirmation.findMany({
        where: codWhere,
        select: { orderId: true },
      }),
    ])

  const codOrderIds = [...new Set(codOrderIdRows.map((r) => r.orderId).filter(Boolean))]

  let codDeliveredOrders = 0
  let codReturnedOrders = 0
  if (codOrderIds.length > 0) {
    ;[codDeliveredOrders, codReturnedOrders] = await Promise.all([
      prisma.universalOrder.count({
        where: { ...orderScope, status: 'SHIPPED', sourceOrderId: { in: codOrderIds } },
      }),
      prisma.universalOrder.count({
        where: { ...orderScope, status: 'RETURNED', sourceOrderId: { in: codOrderIds } },
      }),
    ])
  }

  const nonCodDeliveredOrders = Math.max(0, args.deliveredOrders - codDeliveredOrders)

  const confirmationWorkflowActive =
    codLeads > 0 ||
    (args.fcConfirmationMode === 'INTERNAL_TEAM' && fcOrdersInPeriod > 0)

  const nonCodLeads = Math.max(0, args.totalLeads - codLeads)

  const baseRates = (orderConfirmedLeads: number) =>
    computePopulationAlignedRates({
      confirmationWorkflowActive,
      codLeads,
      codDeliveredOrders,
      codReturnedOrders,
      deliveredOrders: args.deliveredOrders,
      returnedOrders: args.returnedOrders,
      orderConfirmedLeads,
    })

  if (!confirmationWorkflowActive) {
    const rates = baseRates(args.orderConfirmedLeads)
    return {
      confirmationWorkflowActive: false,
      codLeads: 0,
      nonCodLeads: args.totalLeads,
      confirmedLeads: args.orderConfirmedLeads,
      cancelledOrders: args.orderCancelledOrders,
      confirmationRate: null,
      cancellationRate: null,
      codDeliveredOrders: 0,
      nonCodDeliveredOrders: args.deliveredOrders,
      codReturnedOrders: 0,
      ...rates,
    }
  }

  if (codLeads <= 0) {
    const rates = baseRates(args.orderConfirmedLeads)
    return {
      confirmationWorkflowActive: true,
      codLeads: 0,
      nonCodLeads: args.totalLeads,
      confirmedLeads: args.orderConfirmedLeads,
      cancelledOrders: args.orderCancelledOrders,
      confirmationRate: null,
      cancellationRate: null,
      codDeliveredOrders: 0,
      nonCodDeliveredOrders: args.deliveredOrders,
      codReturnedOrders: 0,
      ...rates,
    }
  }

  const rates = baseRates(codConfirmed)

  return {
    confirmationWorkflowActive: true,
    codLeads,
    nonCodLeads,
    confirmedLeads: codConfirmed,
    cancelledOrders: codCancelled,
    confirmationRate: safeDiv(codConfirmed, codLeads),
    cancellationRate: safeDiv(codCancelled, codLeads),
    codDeliveredOrders,
    nonCodDeliveredOrders,
    codReturnedOrders,
    ...rates,
  }
}
