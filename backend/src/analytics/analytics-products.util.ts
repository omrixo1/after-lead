import type { PrismaService } from '../prisma/prisma.service'
import type { ReportingCurrency } from '../currency/money.util'

import {
  buildVariantSkuMap,
  parseStoredOrderLines,
  resolveLineSku,
} from './analytics-order-lines.util'

export type AnalyticsProductRow = {
  sku: string
  designation: string
  unitsSold: number
  revenue: number
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000
}

function orderDeliveredMoney(
  order: { totalPrice: number; amountUsd: number | null; amountTnd: number | null; currency: string },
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

export async function listDeliveredProducts(
  prisma: PrismaService,
  args: {
    tenantId: string
    from: Date
    to: Date
    channelIntegrationId?: string
    reporting: ReportingCurrency
  },
): Promise<AnalyticsProductRow[]> {
  const cid = args.channelIntegrationId?.trim()
  const [orders, mappings, inventoryItems] = await Promise.all([
    prisma.universalOrder.findMany({
      where: {
        tenantId: args.tenantId,
        firstSeenAt: { gte: args.from, lte: args.to },
        status: 'SHIPPED',
        ...(cid ? { channelIntegrationId: cid } : {}),
      },
      select: {
        totalPrice: true,
        amountUsd: true,
        amountTnd: true,
        currency: true,
        lineItems: true,
      },
    }),
    prisma.channelProductMapping.findMany({
      where: { tenantId: args.tenantId, isActive: true },
      select: {
        sourceVariantId: true,
        channelSku: true,
        channelName: true,
        inventoryItem: { select: { sku: true, designation: true } },
      },
    }),
    prisma.inventoryItem.findMany({
      where: { tenantId: args.tenantId },
      select: { sku: true, designation: true },
    }),
  ])

  const variantSkuMap = buildVariantSkuMap(mappings)
  const designationBySku = new Map<string, string>()
  for (const item of inventoryItems) {
    const sku = item.sku?.trim()
    if (sku) designationBySku.set(sku, item.designation.trim())
  }
  for (const m of mappings) {
    const sku = m.inventoryItem.sku?.trim() || m.channelSku?.trim()
    if (sku && !designationBySku.has(sku)) {
      designationBySku.set(sku, (m.inventoryItem.designation || m.channelName || sku).trim())
    }
  }

  const agg = new Map<string, { unitsSold: number; revenue: number }>()
  /** Most frequent order-line title per SKU (Shopify product name). */
  const lineNameVotes = new Map<string, Map<string, number>>()

  for (const order of orders) {
    const orderTotal = orderDeliveredMoney(order, args.reporting)
    const lines = parseStoredOrderLines(order.lineItems)
    if (lines.length === 0) continue

    const lineTotal = lines.reduce(
      (s, l) => s + (l.unitPrice > 0 ? l.unitPrice * l.quantity : 0),
      0,
    )
    for (const line of lines) {
      const sku = resolveLineSku(line, variantSkuMap)
      if (!sku) continue
      if (line.name) {
        const votes = lineNameVotes.get(sku) ?? new Map<string, number>()
        votes.set(line.name, (votes.get(line.name) ?? 0) + line.quantity)
        lineNameVotes.set(sku, votes)
      }
      const lineRev =
        line.unitPrice > 0
          ? line.unitPrice * line.quantity
          : lineTotal > 0
            ? (orderTotal * (line.unitPrice > 0 ? line.unitPrice * line.quantity : line.quantity)) /
              Math.max(
                1,
                lines.reduce((s, l) => s + l.quantity, 0),
              )
            : orderTotal / lines.length
      const prev = agg.get(sku) ?? { unitsSold: 0, revenue: 0 }
      prev.unitsSold += line.quantity
      prev.revenue += lineRev
      agg.set(sku, prev)
    }
  }

  function resolveDesignation(sku: string): string {
    const erp = designationBySku.get(sku)?.trim()
    const votes = lineNameVotes.get(sku)
    let topLineName: string | null = null
    if (votes && votes.size > 0) {
      topLineName = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
    }
    if (erp && erp !== sku) return erp
    if (topLineName) return topLineName
    if (erp) return erp
    return sku
  }

  return [...agg.entries()]
    .map(([sku, v]) => ({
      sku,
      designation: resolveDesignation(sku),
      unitsSold: v.unitsSold,
      revenue: round3(v.revenue),
    }))
    .sort((a, b) => b.revenue - a.revenue || b.unitsSold - a.unitsSold)
}
