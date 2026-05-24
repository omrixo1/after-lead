import type { ChannelType } from '@prisma/client'

import {
  extractOrderLinesFromStoredLineItemsJson,
  normalizeChannelSourceVariantId,
} from '../channels/order-line-refs'

export type ParsedOrderLine = {
  sourceVariantId: string
  sku: string | null
  /** Product title from order line (Shopify `title`, normalized `name`). */
  name: string | null
  quantity: number
  /** Unit price in order currency when available. */
  unitPrice: number
}

/** Parse stored `UniversalOrder.lineItems` JSON for analytics revenue / SKU filters. */
export function parseStoredOrderLines(lineItemsJson: unknown): ParsedOrderLine[] {
  if (!Array.isArray(lineItemsJson)) return []
  const out: ParsedOrderLine[] = []
  for (const row of lineItemsJson) {
    if (!row || typeof row !== 'object') continue
    const o = row as Record<string, unknown>
    let sourceVariantId = ''
    if (typeof o.sourceVariantId === 'string' && o.sourceVariantId.trim()) {
      sourceVariantId = normalizeChannelSourceVariantId(o.sourceVariantId.trim())
    } else if (o.variant_id != null && `${o.variant_id}`.trim()) {
      sourceVariantId = normalizeChannelSourceVariantId(String(o.variant_id).trim())
    }
    const skuRaw = o.channelSku ?? o.sku
    const sku =
      typeof skuRaw === 'string' && skuRaw.trim()
        ? skuRaw.trim()
        : skuRaw == null
          ? null
          : String(skuRaw).trim() || null
    const qRaw = o.quantity
    const quantity =
      typeof qRaw === 'number' && Number.isFinite(qRaw) ? Math.max(1, Math.trunc(qRaw)) : 1
    const priceRaw = o.price ?? o.unit_price
    const unitPrice =
      typeof priceRaw === 'number' && Number.isFinite(priceRaw) ? Math.max(0, priceRaw) : 0
    const nameRaw = o.name ?? o.title
    const name =
      typeof nameRaw === 'string' && nameRaw.trim() ? nameRaw.trim() : null
    out.push({ sourceVariantId, sku, name, quantity, unitPrice })
  }
  if (out.length > 0) return out

  return extractOrderLinesFromStoredLineItemsJson(lineItemsJson).map((l) => ({
    sourceVariantId: l.sourceVariantId,
    sku: l.sku ?? null,
    name: null,
    quantity: l.quantity,
    unitPrice: 0,
  }))
}

export type VariantSkuMap = Map<string, string>

export function buildVariantSkuMap(
  mappings: Array<{
    sourceVariantId: string
    channelSku: string | null
    inventoryItem: { sku: string | null }
  }>,
): VariantSkuMap {
  const map = new Map<string, string>()
  for (const m of mappings) {
    const vid = normalizeChannelSourceVariantId(m.sourceVariantId)
    const sku = m.inventoryItem.sku?.trim() || m.channelSku?.trim()
    if (vid && sku) map.set(vid, sku)
  }
  return map
}

export function resolveLineSku(
  line: ParsedOrderLine,
  variantSkuMap: VariantSkuMap,
): string | null {
  if (line.sku?.trim()) return line.sku.trim()
  if (line.sourceVariantId) {
    const mapped = variantSkuMap.get(line.sourceVariantId)
    if (mapped) return mapped
  }
  return null
}

export function orderMatchesSkus(
  lineItemsJson: unknown,
  selectedSkus: Set<string>,
  variantSkuMap: VariantSkuMap,
): boolean {
  if (selectedSkus.size === 0) return true
  for (const line of parseStoredOrderLines(lineItemsJson)) {
    const sku = resolveLineSku(line, variantSkuMap)
    if (sku && selectedSkus.has(sku)) return true
  }
  return false
}

export function sumMatchingLineRevenue(
  lineItemsJson: unknown,
  selectedSkus: Set<string> | null,
  variantSkuMap: VariantSkuMap,
  orderTotal: number,
): number {
  const lines = parseStoredOrderLines(lineItemsJson)
  if (!selectedSkus || selectedSkus.size === 0) return orderTotal
  let sum = 0
  for (const line of lines) {
    const sku = resolveLineSku(line, variantSkuMap)
    if (!sku || !selectedSkus.has(sku)) continue
    sum += line.unitPrice > 0 ? line.unitPrice * line.quantity : 0
  }
  if (sum > 0) return sum
  // Fallback: no unit prices — allocate full order if any line matches SKU
  if (orderMatchesSkus(lineItemsJson, selectedSkus, variantSkuMap)) return orderTotal
  return 0
}

export function countMatchingUnits(
  lineItemsJson: unknown,
  selectedSkus: Set<string> | null,
  variantSkuMap: VariantSkuMap,
  fallbackUnits = 0,
): number {
  if (!selectedSkus || selectedSkus.size === 0) return fallbackUnits
  let units = 0
  for (const line of parseStoredOrderLines(lineItemsJson)) {
    const sku = resolveLineSku(line, variantSkuMap)
    if (sku && selectedSkus.has(sku)) units += line.quantity
  }
  return units
}

export function channelTypeFromIntegration(
  channelIntegration?: { type: ChannelType } | null,
): ChannelType | undefined {
  return channelIntegration?.type
}
