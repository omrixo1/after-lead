import type { FulfillmentType, OrderStatus, Prisma } from '@prisma/client'

import type { ReportingCurrency } from '../currency/money.util'
import type { PrismaService } from '../prisma/prisma.service'
import { resolveOrderFulfillmentType } from './analytics-fulfillment.util'

import {
  buildVariantSkuMap,
  countMatchingUnits,
  orderMatchesSkus,
  sumMatchingLineRevenue,
} from './analytics-order-lines.util'

export const FULFILLMENT_TYPE_LABELS: Record<FulfillmentType, string> = {
  LIVRAISON_INTERNE: 'Livraison interne',
  LIVRAISON_EXTERNE: 'Livraison externe',
  FULFILLMENT_CENTER: 'Fulfillment center',
}

export type AdSpendAllocationMethod = 'proportional' | 'campaign_direct'

export type AppliedAnalyticsFilters = {
  campaignIds: string[] | null
  campaignNames: string[] | null
  skus: string[] | null
  fulfillmentType: FulfillmentType | null
  fulfillmentTypeLabel: string | null
  adSpendAllocationMethod: AdSpendAllocationMethod | null
  /** Share of scoped delivered revenue when adSpendAllocationMethod = proportional (0–100). */
  adSpendAllocationSharePct: number | null
  utmCoverageRate: number
  ordersMatched: number
  ordersTotal: number
}

export type CohortOrderRow = {
  id: string
  sourceOrderId: string
  status: OrderStatus
  totalPrice: number
  amountUsd: number | null
  amountTnd: number | null
  currency: string
  lineItems: unknown
  utmCampaign: string | null
  executionFulfillmentType: FulfillmentType | null
  fulfillmentConfigType: FulfillmentType | null
}

export function resolveCohortFulfillmentType(order: CohortOrderRow): FulfillmentType | null {
  return order.executionFulfillmentType ?? order.fulfillmentConfigType ?? null
}

export function filterOrdersByFulfillmentType(
  orders: CohortOrderRow[],
  fulfillmentType: FulfillmentType,
): CohortOrderRow[] {
  return orders.filter((o) => resolveCohortFulfillmentType(o) === fulfillmentType)
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000
}

function safeDiv(num: number, den: number): number {
  if (!den) return 0
  return round3(num / den)
}

function orderReportingMoney(
  order: CohortOrderRow,
  reporting: ReportingCurrency,
): number {
  if (reporting === 'USD') {
    if (order.amountUsd != null && order.amountUsd > 0) return order.amountUsd
    if (order.currency.toUpperCase() === 'USD') return order.totalPrice
    return 0
  }
  if (order.amountTnd != null && order.amountTnd > 0) return order.amountTnd
  if (order.currency.toUpperCase() === 'TND') return order.totalPrice
  return 0
}

export function computeUtmCoverageRate(
  orders: Array<{ utmCampaign: string | null }>,
): number {
  if (orders.length === 0) return 0
  const withUtm = orders.filter((o) => o.utmCampaign?.trim()).length
  return round3(withUtm / orders.length)
}

export async function resolveCampaignUtmValues(
  prisma: PrismaService,
  tenantId: string,
  campaignIds: string[],
): Promise<string[]> {
  if (campaignIds.length === 0) return []
  const rows = await prisma.metaDailyMetric.findMany({
    where: { tenantId, campaignId: { in: campaignIds }, level: 'CAMPAIGN' },
    select: { campaignId: true, campaignName: true },
    distinct: ['campaignId'],
  })
  const values = new Set<string>()
  for (const id of campaignIds) values.add(id)
  for (const r of rows) {
    values.add(r.campaignId)
    if (r.campaignName?.trim()) values.add(r.campaignName.trim())
  }
  return [...values]
}

export function filterOrdersByCampaign(
  orders: CohortOrderRow[],
  utmValues: string[],
): CohortOrderRow[] {
  if (utmValues.length === 0) return orders
  const set = new Set(utmValues)
  return orders.filter((o) => o.utmCampaign != null && set.has(o.utmCampaign))
}

export function filterOrdersBySkus(
  orders: CohortOrderRow[],
  skus: string[],
  variantSkuMap: Map<string, string>,
): CohortOrderRow[] {
  if (skus.length === 0) return orders
  const skuSet = new Set(skus)
  return orders.filter((o) => orderMatchesSkus(o.lineItems, skuSet, variantSkuMap))
}

export async function loadVariantSkuMap(prisma: PrismaService, tenantId: string) {
  const mappings = await prisma.channelProductMapping.findMany({
    where: { tenantId, isActive: true },
    select: {
      sourceVariantId: true,
      channelSku: true,
      inventoryItem: { select: { sku: true } },
    },
  })
  return buildVariantSkuMap(mappings)
}

export type FilteredCohortMetrics = {
  filteredOrders: CohortOrderRow[]
  totalLeads: number
  confirmedLeads: number
  deliveredOrders: number
  cancelledOrders: number
  returnedOrders: number
  leadsValue: number
  deliveredRevenue: number
  confirmedRevenue: number
  returnsRevenue: number
  unitsSold: number
  filteredOrderIds: string[]
}

const CONFIRMED: OrderStatus[] = ['CONFIRMED', 'SHIPPED']

export function computeFilteredCohortMetrics(
  orders: CohortOrderRow[],
  reporting: ReportingCurrency,
  skuSet: Set<string> | null,
  variantSkuMap: Map<string, string>,
): FilteredCohortMetrics {
  const filteredOrders = orders
  let totalLeads = 0
  let confirmedLeads = 0
  let deliveredOrders = 0
  let cancelledOrders = 0
  let returnedOrders = 0
  let leadsValue = 0
  let deliveredRevenue = 0
  let confirmedRevenue = 0
  let returnsRevenue = 0
  let unitsSold = 0

  for (const order of filteredOrders) {
    totalLeads += 1
    const money = orderReportingMoney(order, reporting)
    const rev =
      skuSet && skuSet.size > 0
        ? sumMatchingLineRevenue(order.lineItems, skuSet, variantSkuMap, money)
        : money
    leadsValue += rev

    if (CONFIRMED.includes(order.status)) {
      confirmedLeads += 1
      confirmedRevenue += rev
    }
    if (order.status === 'SHIPPED') {
      deliveredOrders += 1
      deliveredRevenue += rev
      unitsSold += countMatchingUnits(order.lineItems, skuSet, variantSkuMap, 1)
    }
    if (order.status === 'CANCELLED') cancelledOrders += 1
    if (order.status === 'RETURNED') {
      returnedOrders += 1
      returnsRevenue += rev
    }
  }

  return {
    filteredOrders,
    totalLeads,
    confirmedLeads,
    deliveredOrders,
    cancelledOrders,
    returnedOrders,
    leadsValue: round3(leadsValue),
    deliveredRevenue: round3(deliveredRevenue),
    confirmedRevenue: round3(confirmedRevenue),
    returnsRevenue: round3(returnsRevenue),
    unitsSold,
    filteredOrderIds: filteredOrders.map((o) => o.id),
  }
}

export function buildCampaignUtmWhere(utmValues: string[]): Prisma.UniversalOrderWhereInput | null {
  if (utmValues.length === 0) return null
  return { OR: utmValues.map((v) => ({ utmCampaign: v })) }
}

export function buildAppliedFilters(args: {
  campaignIds: string[] | undefined
  campaignNames: string[] | undefined
  skus: string[] | undefined
  fulfillmentType?: FulfillmentType
  adSpendAllocationMethod?: AdSpendAllocationMethod | null
  adSpendAllocationSharePct?: number | null
  utmCoverageRate: number
  ordersMatched: number
  ordersTotal: number
}): AppliedAnalyticsFilters {
  return {
    campaignIds: args.campaignIds?.length ? args.campaignIds : null,
    campaignNames: args.campaignNames?.length ? args.campaignNames : null,
    skus: args.skus?.length ? args.skus : null,
    fulfillmentType: args.fulfillmentType ?? null,
    fulfillmentTypeLabel: args.fulfillmentType
      ? FULFILLMENT_TYPE_LABELS[args.fulfillmentType]
      : null,
    adSpendAllocationMethod: args.adSpendAllocationMethod ?? null,
    adSpendAllocationSharePct: args.adSpendAllocationSharePct ?? null,
    utmCoverageRate: args.utmCoverageRate,
    ordersMatched: args.ordersMatched,
    ordersTotal: args.ordersTotal,
  }
}

export function campaignFilterWarnings(
  utmCoverageRate: number,
  campaignIds: string[] | undefined,
): string[] {
  if (!campaignIds?.length) return []
  const pct = Math.round(utmCoverageRate * 1000) / 10
  return [
    `${pct}% des commandes n'ont pas de données UTM — le revenu affiché est peut-être incomplet pour cette campagne. Activez le tracking UTM sur vos liens Meta.`,
  ]
}

export function globalUtmWarning(utmCoverageRate: number): string | null {
  if (utmCoverageRate >= 0.3) return null
  const pct = Math.round(utmCoverageRate * 1000) / 10
  return `Seulement ${pct}% des commandes ont des données UTM. Pour un ROAS par campagne fiable, activez le tracking UTM sur tous vos liens Meta Ads.`
}
