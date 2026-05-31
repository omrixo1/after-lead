import { OrderStatus, Prisma } from '@prisma/client'
import type { FulfillmentType } from '@prisma/client'

import type { ReportingCurrency } from '../currency/money.util'
import type { PrismaService } from '../prisma/prisma.service'

import { cogsInReporting } from './analytics-money.util'

export const FULFILLMENT_TYPES: FulfillmentType[] = [
  'LIVRAISON_INTERNE',
  'LIVRAISON_EXTERNE',
  'FULFILLMENT_CENTER',
]

export type FulfillmentPartnerSelection = {
  type?: FulfillmentType
  fulfillmentCenterConfirmationMode?: string | null
  fulfillmentCenterPartner?: string | null
  deliveryCompanyPartner?: string | null
  fcName?: string | null
  carrierName?: string | null
}

export type FulfillmentCostInput = FulfillmentCostConfig | FulfillmentPartnerSelection

export type FulfillmentCostConfig = {
  type?: FulfillmentType
  fulfillmentCenterConfirmationMode?: string | null
  fulfillmentCenterPartner?: string | null
  deliveryCompanyPartner?: string | null
  fcName?: string | null
  carrierName?: string | null
  internalDeliveryCostTnd: unknown
  internalReturnCostTnd: unknown
  externalDeliveryCostTnd: unknown
  externalReturnCostTnd: unknown
  externalPackagingFeeTnd: unknown
  fcHandlingFeeTnd: unknown
  fcPackagingFeeTnd: unknown
  fcConfirmationFeeTnd: unknown
  fcDeliveryFeeTnd: unknown
  fcReturnFeeTnd: unknown
  fcStorageFeeTnd: unknown
}

export type FulfillmentPartnerRateCardRow = {
  partnerId: string
  internalDeliveryCostTnd: unknown
  internalReturnCostTnd: unknown
  externalDeliveryCostTnd: unknown
  externalReturnCostTnd: unknown
  externalPackagingFeeTnd: unknown
  fcHandlingFeeTnd: unknown
  fcPackagingFeeTnd: unknown
  fcConfirmationFeeTnd: unknown
  fcDeliveryFeeTnd: unknown
  fcReturnFeeTnd: unknown
  fcStorageFeeTnd: unknown
  deliveryPricingModel?: string | null
  deliveryFeeChargedTnd?: unknown
}

export const FULFILLMENT_PARTNER_RATE_CARD_SELECT = {
  partnerId: true,
  internalDeliveryCostTnd: true,
  internalReturnCostTnd: true,
  externalDeliveryCostTnd: true,
  externalReturnCostTnd: true,
  externalPackagingFeeTnd: true,
  fcHandlingFeeTnd: true,
  fcPackagingFeeTnd: true,
  fcConfirmationFeeTnd: true,
  fcDeliveryFeeTnd: true,
  fcReturnFeeTnd: true,
  fcStorageFeeTnd: true,
  deliveryPricingModel: true,
  deliveryFeeChargedTnd: true,
} as const

export const FULFILLMENT_COST_CONFIG_SELECT = {
  type: true,
  fulfillmentCenterConfirmationMode: true,
  fulfillmentCenterPartner: true,
  deliveryCompanyPartner: true,
  fcName: true,
  carrierName: true,
  internalDeliveryCostTnd: true,
  internalReturnCostTnd: true,
  externalDeliveryCostTnd: true,
  externalReturnCostTnd: true,
  externalPackagingFeeTnd: true,
  fcHandlingFeeTnd: true,
  fcPackagingFeeTnd: true,
  fcConfirmationFeeTnd: true,
  fcDeliveryFeeTnd: true,
  fcReturnFeeTnd: true,
  fcStorageFeeTnd: true,
} as const

const INTERNAL_FULFILLMENT_PARTNER_ID = 'livraison_interne'
const DEFAULT_DELIVERY_COMPANY_PARTNER_ID = 'first_delivery'
const DEFAULT_FULFILLMENT_CENTER_PARTNER_ID = 'fc_tunis'

const REQUIRED_COST_FIELDS: Record<FulfillmentType, (keyof FulfillmentCostConfig)[]> = {
  LIVRAISON_INTERNE: ['internalDeliveryCostTnd', 'internalReturnCostTnd'],
  LIVRAISON_EXTERNE: [
    'externalDeliveryCostTnd',
    'externalReturnCostTnd',
    'externalPackagingFeeTnd',
  ],
  FULFILLMENT_CENTER: [
    'fcHandlingFeeTnd',
    'fcPackagingFeeTnd',
    'fcDeliveryFeeTnd',
    'fcReturnFeeTnd',
    'fcConfirmationFeeTnd',
  ],
}

function num(d: unknown): number {
  const n = Number(d)
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000
}

function safeDiv(num: number, den: number): number {
  if (!den) return 0
  return round3(num / den)
}

function isCostConfigured(value: unknown): boolean {
  if (value == null) return false
  const n = Number(value)
  return Number.isFinite(n) && n > 0
}

export async function loadFulfillmentPartnerRateCardMap(
  prisma: PrismaService,
): Promise<Map<string, FulfillmentPartnerRateCardRow>> {
  const rows = await prisma.fulfillmentPartnerRateCard.findMany({
    select: FULFILLMENT_PARTNER_RATE_CARD_SELECT,
  })
  return new Map(rows.map((row) => [row.partnerId, row]))
}

function resolvePartnerIdForType(
  type: FulfillmentType,
  fc: FulfillmentCostInput | null | undefined,
): string {
  switch (type) {
    case 'LIVRAISON_INTERNE':
      return INTERNAL_FULFILLMENT_PARTNER_ID
    case 'LIVRAISON_EXTERNE': {
      const id = fc?.deliveryCompanyPartner?.trim() || fc?.carrierName?.trim()
      if (id && id !== '_other') return id
      return DEFAULT_DELIVERY_COMPANY_PARTNER_ID
    }
    case 'FULFILLMENT_CENTER': {
      const id = fc?.fulfillmentCenterPartner?.trim() || fc?.fcName?.trim()
      if (id && id !== '_other') return id
      return DEFAULT_FULFILLMENT_CENTER_PARTNER_ID
    }
    default:
      return INTERNAL_FULFILLMENT_PARTNER_ID
  }
}

/** Grille plateforme + éventuels overrides tenant (ex. facturation livraison). */
export function effectiveFulfillmentCostConfig(
  type: FulfillmentType,
  fc: FulfillmentCostInput | null | undefined,
  rateCards: Map<string, FulfillmentPartnerRateCardRow>,
): FulfillmentCostConfig | null {
  const partnerId = resolvePartnerIdForType(type, fc)
  const card = rateCards.get(partnerId)
  if (!fc && !card) return null

  const base: FulfillmentCostConfig = {
    type,
    fulfillmentCenterConfirmationMode: fc?.fulfillmentCenterConfirmationMode ?? null,
    fulfillmentCenterPartner: fc?.fulfillmentCenterPartner ?? null,
    deliveryCompanyPartner: fc?.deliveryCompanyPartner ?? null,
    fcName: fc?.fcName ?? null,
    carrierName: fc?.carrierName ?? null,
    internalDeliveryCostTnd:
      'internalDeliveryCostTnd' in (fc ?? {}) ? (fc as FulfillmentCostConfig).internalDeliveryCostTnd : null,
    internalReturnCostTnd:
      'internalReturnCostTnd' in (fc ?? {}) ? (fc as FulfillmentCostConfig).internalReturnCostTnd : null,
    externalDeliveryCostTnd:
      'externalDeliveryCostTnd' in (fc ?? {}) ? (fc as FulfillmentCostConfig).externalDeliveryCostTnd : null,
    externalReturnCostTnd:
      'externalReturnCostTnd' in (fc ?? {}) ? (fc as FulfillmentCostConfig).externalReturnCostTnd : null,
    externalPackagingFeeTnd:
      'externalPackagingFeeTnd' in (fc ?? {}) ? (fc as FulfillmentCostConfig).externalPackagingFeeTnd : null,
    fcHandlingFeeTnd:
      'fcHandlingFeeTnd' in (fc ?? {}) ? (fc as FulfillmentCostConfig).fcHandlingFeeTnd : null,
    fcPackagingFeeTnd:
      'fcPackagingFeeTnd' in (fc ?? {}) ? (fc as FulfillmentCostConfig).fcPackagingFeeTnd : null,
    fcConfirmationFeeTnd:
      'fcConfirmationFeeTnd' in (fc ?? {}) ? (fc as FulfillmentCostConfig).fcConfirmationFeeTnd : null,
    fcDeliveryFeeTnd:
      'fcDeliveryFeeTnd' in (fc ?? {}) ? (fc as FulfillmentCostConfig).fcDeliveryFeeTnd : null,
    fcReturnFeeTnd: 'fcReturnFeeTnd' in (fc ?? {}) ? (fc as FulfillmentCostConfig).fcReturnFeeTnd : null,
    fcStorageFeeTnd:
      'fcStorageFeeTnd' in (fc ?? {}) ? (fc as FulfillmentCostConfig).fcStorageFeeTnd : null,
  }

  if (!card) return base

  return {
    ...base,
    internalDeliveryCostTnd: card.internalDeliveryCostTnd ?? base.internalDeliveryCostTnd,
    internalReturnCostTnd: card.internalReturnCostTnd ?? base.internalReturnCostTnd,
    externalDeliveryCostTnd: card.externalDeliveryCostTnd ?? base.externalDeliveryCostTnd,
    externalReturnCostTnd: card.externalReturnCostTnd ?? base.externalReturnCostTnd,
    externalPackagingFeeTnd: card.externalPackagingFeeTnd ?? base.externalPackagingFeeTnd,
    fcHandlingFeeTnd: card.fcHandlingFeeTnd ?? base.fcHandlingFeeTnd,
    fcPackagingFeeTnd: card.fcPackagingFeeTnd ?? base.fcPackagingFeeTnd,
    fcConfirmationFeeTnd: card.fcConfirmationFeeTnd ?? base.fcConfirmationFeeTnd,
    fcDeliveryFeeTnd: card.fcDeliveryFeeTnd ?? base.fcDeliveryFeeTnd,
    fcReturnFeeTnd: card.fcReturnFeeTnd ?? base.fcReturnFeeTnd,
    fcStorageFeeTnd: card.fcStorageFeeTnd ?? base.fcStorageFeeTnd,
  }
}

export function platformFulfillmentCostsAvailable(
  mode: FulfillmentType,
  fc: FulfillmentCostInput | null | undefined,
  rateCards: Map<string, FulfillmentPartnerRateCardRow>,
): boolean {
  const effective = effectiveFulfillmentCostConfig(mode, fc, rateCards)
  if (!effective) return false
  const missing = missingCostFieldsForType(mode, effective)
  return missing.length === 0
}

export function resolveOrderFulfillmentType(order: {
  executionFulfillmentType: FulfillmentType | null
  fulfillmentConfig: { type: FulfillmentType } | null
}): FulfillmentType | null {
  return order.executionFulfillmentType ?? order.fulfillmentConfig?.type ?? null
}

function resolvedTypeSql(): Prisma.Sql {
  return Prisma.sql`COALESCE(uo."executionFulfillmentType", fc.type)`
}

export function orderDeliveryCostTnd(
  type: FulfillmentType,
  fc: FulfillmentCostConfig | null | undefined,
): number {
  if (!fc) return 0
  switch (type) {
    case 'LIVRAISON_INTERNE':
      return num(fc.internalDeliveryCostTnd)
    case 'LIVRAISON_EXTERNE':
      return num(fc.externalDeliveryCostTnd) + num(fc.externalPackagingFeeTnd)
    case 'FULFILLMENT_CENTER':
      return (
        num(fc.fcHandlingFeeTnd) +
        num(fc.fcPackagingFeeTnd) +
        num(fc.fcDeliveryFeeTnd)
      )
    default:
      return 0
  }
}

/** FC confirmation fee — only when the FC handles COD confirmation calls. */
export function orderConfirmationCostTnd(
  type: FulfillmentType,
  fc: FulfillmentCostConfig | null | undefined,
): number {
  if (type !== 'FULFILLMENT_CENTER' || !fc) return 0
  const mode = (fc.fulfillmentCenterConfirmationMode ?? 'FULFILLMENT_CENTER').trim()
  if (mode !== 'FULFILLMENT_CENTER') return 0
  return num(fc.fcConfirmationFeeTnd)
}

export function deliveryOwnerLabel(
  type: FulfillmentType,
  fc: FulfillmentCostConfig | null | undefined,
): string {
  switch (type) {
    case 'LIVRAISON_INTERNE':
      return 'Livreurs internes'
    case 'LIVRAISON_EXTERNE': {
      const name = fc?.carrierName?.trim()
      return name ? `Transporteur: ${name}` : 'Transporteur externe'
    }
    case 'FULFILLMENT_CENTER': {
      const name = fc?.fcName?.trim()
      return name ? `FC: ${name}` : 'Fulfillment center'
    }
    default:
      return ''
  }
}

export function orderReturnCostTnd(
  type: FulfillmentType,
  fc: FulfillmentCostConfig | null | undefined,
): number {
  if (!fc) return 0
  switch (type) {
    case 'LIVRAISON_INTERNE':
      return num(fc.internalReturnCostTnd)
    case 'LIVRAISON_EXTERNE':
      return num(fc.externalReturnCostTnd)
    case 'FULFILLMENT_CENTER':
      return num(fc.fcReturnFeeTnd)
    default:
      return 0
  }
}

export function orderStorageCostTnd(
  type: FulfillmentType,
  fc: FulfillmentCostConfig | null | undefined,
): number {
  if (type !== 'FULFILLMENT_CENTER' || !fc) return 0
  return num(fc.fcStorageFeeTnd)
}

export function orderFulfillmentCostTnd(
  type: FulfillmentType,
  fc: FulfillmentCostConfig | null | undefined,
): number {
  return orderDeliveryCostTnd(type, fc) + orderStorageCostTnd(type, fc)
}

type TypeAccumulator = {
  orderCount: number
  confirmedCount: number
  productCogsTnd: number
  fulfillmentCostTnd: number
  confirmationCostTnd: number
  returnCount: number
  returnCostTnd: number
  partnerLabel: string | null
}

function emptyAccumulator(): TypeAccumulator {
  return {
    orderCount: 0,
    confirmedCount: 0,
    productCogsTnd: 0,
    fulfillmentCostTnd: 0,
    confirmationCostTnd: 0,
    returnCount: 0,
    returnCostTnd: 0,
    partnerLabel: null,
  }
}

export type FulfillmentBreakdownRow = {
  type: FulfillmentType
  orderCount: number
  confirmedOrders: number
  deliveredRevenue: number
  productCogs: number
  fulfillmentCost: number
  confirmationCost: number
  totalCost: number
  grossMargin: number
  grossMarginPct: number
  beRoas: number
  returnCost: number
  returnCount: number
  deliveryRate: number
  returnRate: number
  deliveryOwnerLabel: string
}

export type FulfillmentConfigWarning = {
  type: FulfillmentType
  hasOrders: boolean
  costsConfigured: boolean
  missingFields: string[]
}

export type FulfillmentAnalyticsAggregate = {
  fulfillmentCostTnd: number
  confirmationCostTnd: number
  returnCostTnd: number
  productCogsByTypeTnd: Map<FulfillmentType, number>
  breakdown: FulfillmentBreakdownRow[]
  ordersWithoutFulfillmentType: number
  fulfillmentConfigWarnings: FulfillmentConfigWarning[]
}

function moneySqlExpr(reporting: ReportingCurrency): Prisma.Sql {
  if (reporting === 'USD') {
    return Prisma.sql`COALESCE("amountUsd", CASE WHEN UPPER("currency") = 'USD' THEN "totalPrice" END)`
  }
  return Prisma.sql`COALESCE("amountTnd", CASE WHEN UPPER("currency") = 'TND' THEN "totalPrice" END)`
}

function requiredCostFieldsForType(
  type: FulfillmentType,
  fc: FulfillmentCostConfig | null | undefined,
): (keyof FulfillmentCostConfig)[] {
  const required = REQUIRED_COST_FIELDS[type]
  if (type !== 'FULFILLMENT_CENTER') return required
  const mode = (fc?.fulfillmentCenterConfirmationMode ?? 'FULFILLMENT_CENTER').trim()
  if (mode === 'FULFILLMENT_CENTER') return required
  return required.filter((field) => field !== 'fcConfirmationFeeTnd')
}

function missingCostFieldsForType(
  type: FulfillmentType,
  fc: FulfillmentCostConfig | null | undefined,
): string[] {
  const required = requiredCostFieldsForType(type, fc)
  if (!fc) return [...required]
  return required.filter((field) => !isCostConfigured(fc[field]))
}

function buildFulfillmentConfigWarnings(
  typesWithOrders: Set<FulfillmentType>,
  missingByType: Map<FulfillmentType, Set<string>>,
): FulfillmentConfigWarning[] {
  return FULFILLMENT_TYPES.map((type) => {
    const hasOrders = typesWithOrders.has(type)
    const missingFields = hasOrders ? [...(missingByType.get(type) ?? [])].sort() : []
    return {
      type,
      hasOrders,
      costsConfigured: hasOrders ? missingFields.length === 0 : true,
      missingFields,
    }
  }).filter((row) => row.hasOrders)
}

async function productCogsByFulfillmentType(
  prisma: PrismaService,
  args: {
    tenantId: string
    from: Date
    to: Date
    channelIntegrationId?: string
  },
): Promise<Map<FulfillmentType, number>> {
  const cid = args.channelIntegrationId?.trim() || null
  const typeExpr = resolvedTypeSql()
  const rows = await prisma.$queryRaw<Array<{ type: FulfillmentType | null; cogs: unknown }>>(
    Prisma.sql`
      SELECT
        ${typeExpr} AS type,
        COALESCE(SUM(ABS(im.quantity) * ii."costPrice"), 0)::float AS cogs
      FROM "InventoryMovement" im
      INNER JOIN "InventoryItem" ii ON im."inventoryItemId" = ii.id
      INNER JOIN "UniversalOrder" uo ON im."universalOrderId" = uo.id
      LEFT JOIN "FulfillmentConfig" fc ON uo."fulfillmentConfigId" = fc.id
      WHERE im."tenantId" = ${args.tenantId}
        AND im."movementType" = 'OUTBOUND'
        AND uo."firstSeenAt" >= ${args.from}
        AND uo."firstSeenAt" <= ${args.to}
        AND uo.status = 'SHIPPED'
        AND ${typeExpr} IS NOT NULL
        AND (${cid}::text IS NULL OR uo."channelIntegrationId" = ${cid})
      GROUP BY ${typeExpr}
    `,
  )
  const map = new Map<FulfillmentType, number>()
  for (const row of rows) {
    if (row.type) map.set(row.type, num(row.cogs))
  }
  return map
}

async function deliveredRevenueByFulfillmentType(
  prisma: PrismaService,
  args: {
    tenantId: string
    from: Date
    to: Date
    channelIntegrationId?: string
    reporting: ReportingCurrency
  },
): Promise<Map<FulfillmentType, number>> {
  const cid = args.channelIntegrationId?.trim() || null
  const expr = moneySqlExpr(args.reporting)
  const typeExpr = resolvedTypeSql()
  const rows = await prisma.$queryRaw<Array<{ type: FulfillmentType | null; revenue: unknown }>>(
    Prisma.sql`
      SELECT
        ${typeExpr} AS type,
        COALESCE(SUM(${expr}), 0)::float AS revenue
      FROM "UniversalOrder" uo
      LEFT JOIN "FulfillmentConfig" fc ON uo."fulfillmentConfigId" = fc.id
      WHERE uo."tenantId" = ${args.tenantId}
        AND uo."firstSeenAt" >= ${args.from}
        AND uo."firstSeenAt" <= ${args.to}
        AND uo.status = 'SHIPPED'
        AND ${typeExpr} IS NOT NULL
        AND (${cid}::text IS NULL OR uo."channelIntegrationId" = ${cid})
      GROUP BY ${typeExpr}
    `,
  )
  const map = new Map<FulfillmentType, number>()
  for (const row of rows) {
    if (row.type) map.set(row.type, num(row.revenue))
  }
  return map
}

export async function aggregateFulfillmentAnalytics(
  prisma: PrismaService,
  args: {
    tenantId: string
    from: Date
    to: Date
    channelIntegrationId?: string
    reporting: ReportingCurrency
    fxRate: number
    adSpend: number
    totalDeliveredRevenue: number
    orderIds?: string[]
  },
): Promise<FulfillmentAnalyticsAggregate> {
  const cid = args.channelIntegrationId?.trim()
  const orderIds = args.orderIds?.filter(Boolean) ?? []
  const orderWhere = {
    tenantId: args.tenantId,
    firstSeenAt: { gte: args.from, lte: args.to },
    status: {
      in: ['CONFIRMED', 'SHIPPED', 'RETURNED'] satisfies OrderStatus[],
    },
    ...(cid ? { channelIntegrationId: cid } : {}),
    ...(orderIds.length > 0 ? { id: { in: orderIds } } : {}),
  }

  const [orders, productCogsByTypeTnd, revenueByType, rateCards] = await Promise.all([
    prisma.universalOrder.findMany({
      where: orderWhere,
      select: {
        status: true,
        executionFulfillmentType: true,
        fulfillmentConfig: { select: FULFILLMENT_COST_CONFIG_SELECT },
      },
    }),
    productCogsByFulfillmentType(prisma, args),
    deliveredRevenueByFulfillmentType(prisma, args),
    loadFulfillmentPartnerRateCardMap(prisma),
  ])

  const byType = new Map<FulfillmentType, TypeAccumulator>()
  for (const t of FULFILLMENT_TYPES) byType.set(t, emptyAccumulator())

  let fulfillmentCostTnd = 0
  let confirmationCostTnd = 0
  let returnCostTnd = 0
  let ordersWithoutFulfillmentType = 0
  const typesWithOrders = new Set<FulfillmentType>()
  const missingByType = new Map<FulfillmentType, Set<string>>()

  for (const order of orders) {
    const type = resolveOrderFulfillmentType(order)
    if (!type) {
      ordersWithoutFulfillmentType += 1
      continue
    }

    typesWithOrders.add(type)
    const fc = effectiveFulfillmentCostConfig(type, order.fulfillmentConfig, rateCards)
    for (const field of missingCostFieldsForType(type, fc)) {
      if (!missingByType.has(type)) missingByType.set(type, new Set())
      missingByType.get(type)!.add(field)
    }

    const acc = byType.get(type) ?? emptyAccumulator()
  if (!acc.partnerLabel) {
      acc.partnerLabel = deliveryOwnerLabel(type, fc)
    }

    const isConfirmedStatus =
      order.status === 'CONFIRMED' || order.status === 'SHIPPED' || order.status === 'RETURNED'

    if (isConfirmedStatus) {
      acc.confirmedCount += 1
      const confirmCost = orderConfirmationCostTnd(type, fc)
      acc.confirmationCostTnd += confirmCost
      confirmationCostTnd += confirmCost
    }

    if (order.status === 'SHIPPED') {
      acc.orderCount += 1
      const fcCost = orderFulfillmentCostTnd(type, fc)
      acc.fulfillmentCostTnd += fcCost
      fulfillmentCostTnd += fcCost
    } else if (order.status === 'RETURNED') {
      acc.returnCount += 1
      const retCost = orderReturnCostTnd(type, fc)
      acc.returnCostTnd += retCost
      returnCostTnd += retCost
    }

    byType.set(type, acc)
  }

  for (const [type, cogs] of productCogsByTypeTnd) {
    const acc = byType.get(type) ?? emptyAccumulator()
    acc.productCogsTnd = cogs
    byType.set(type, acc)
  }

  const toReporting = (tnd: number) => cogsInReporting(tnd, args.reporting, args.fxRate)

  const breakdown: FulfillmentBreakdownRow[] = []
  for (const type of FULFILLMENT_TYPES) {
    const acc = byType.get(type)!
    const hasActivity =
      acc.orderCount > 0 ||
      acc.returnCount > 0 ||
      acc.productCogsTnd > 0 ||
      acc.fulfillmentCostTnd > 0
    if (!hasActivity) continue

    const deliveredRevenue = revenueByType.get(type) ?? 0
    const productCogs = round3(toReporting(acc.productCogsTnd))
    const fulfillmentCost = round3(toReporting(acc.fulfillmentCostTnd))
    const confirmationCost = round3(toReporting(acc.confirmationCostTnd))
    const returnCost = round3(toReporting(acc.returnCostTnd))
    const totalCost = round3(productCogs + fulfillmentCost + confirmationCost)
    const grossMargin = round3(deliveredRevenue - totalCost)
    const grossMarginPct = safeDiv(grossMargin, deliveredRevenue)
    const deliveryRate = safeDiv(acc.orderCount, acc.confirmedCount)
    const returnRate = safeDiv(acc.returnCount, acc.orderCount)

    const adSpendShare =
      args.adSpend > 0 && args.totalDeliveredRevenue > 0
        ? round3(args.adSpend * (deliveredRevenue / args.totalDeliveredRevenue))
        : 0
    const beRoas =
      adSpendShare > 0 ? round3((totalCost + adSpendShare) / adSpendShare) : 0

    breakdown.push({
      type,
      orderCount: acc.orderCount,
      confirmedOrders: acc.confirmedCount,
      deliveredRevenue: round3(deliveredRevenue),
      productCogs,
      fulfillmentCost,
      confirmationCost,
      totalCost,
      grossMargin,
      grossMarginPct,
      beRoas,
      returnCost,
      returnCount: acc.returnCount,
      deliveryRate,
      returnRate,
      deliveryOwnerLabel: acc.partnerLabel ?? deliveryOwnerLabel(type, null),
    })
  }

  return {
    fulfillmentCostTnd: round3(fulfillmentCostTnd),
    confirmationCostTnd: round3(confirmationCostTnd),
    returnCostTnd: round3(returnCostTnd),
    productCogsByTypeTnd,
    breakdown,
    ordersWithoutFulfillmentType,
    fulfillmentConfigWarnings: buildFulfillmentConfigWarnings(typesWithOrders, missingByType),
  }
}
