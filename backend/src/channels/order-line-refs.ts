import type { ChannelType } from '@prisma/client'

/** Refs de lignes pour mappings inventaire / canal. */
export type OrderLineRef = {
  sourceVariantId: string
  quantity: number
  channelType?: ChannelType
  sku?: string | null
}

/** Entrée minimale pour résoudre les lignes (champs JSON commande + type canal). */
export type OrderLineSource = {
  lineItems: unknown
  rawPayload: unknown
  channelIntegration?: { type: ChannelType } | null
}

/**
 * REST Shopify renvoie un id numérique ; certains webhooks / payloads GraphQL utilisent un GID.
 * Les `ChannelProductMapping` sont indexés sur la forme numérique — on normalise pour éviter une rupture fictive.
 */
export function normalizeChannelSourceVariantId(raw: string): string {
  const s = raw.trim()
  if (!s) return ''
  const gid = /^gid:\/\/shopify\/ProductVariant\/(\d+)$/i.exec(s)
  if (gid) return gid[1]
  return s
}

/** Payload Shopify brut (`line_items[].variant_id`). */
export function extractOrderLinesFromShopifyRawPayload(
  raw: unknown,
): Array<{ sourceVariantId: string; quantity: number; sku: string | null }> {
  if (!raw || typeof raw !== 'object') return []
  const lineItems = (raw as { line_items?: unknown[] }).line_items
  if (!Array.isArray(lineItems)) return []
  const out: Array<{ sourceVariantId: string; quantity: number; sku: string | null }> = []
  for (const row of lineItems) {
    if (!row || typeof row !== 'object') continue
    const vidRaw = (row as { variant_id?: unknown }).variant_id
    const rawVid =
      vidRaw != null && `${vidRaw}`.trim() !== '' ? String(vidRaw).trim() : ''
    const sourceVariantId = normalizeChannelSourceVariantId(rawVid)
    if (!sourceVariantId) continue
    const qRaw = (row as { quantity?: unknown }).quantity
    const quantity =
      typeof qRaw === 'number' && Number.isFinite(qRaw) ? Math.max(1, Math.trunc(qRaw)) : 1
    const skuRaw = (row as { sku?: unknown }).sku
    const sku = typeof skuRaw === 'string' && skuRaw.trim() ? skuRaw.trim() : null
    out.push({ sourceVariantId, quantity, sku })
  }
  return out
}

/** Colonne `UniversalOrder.lineItems` : préférer le snapshot normalisé par chaque adaptateur (Shopify, Woo, …). */
export function extractOrderLinesFromStoredLineItemsJson(lineItemsJson: unknown): OrderLineRef[] {
  if (!Array.isArray(lineItemsJson)) return []
  const out: OrderLineRef[] = []
  for (const row of lineItemsJson) {
    if (!row || typeof row !== 'object') continue
    const o = row as {
      sourceVariantId?: unknown
      variant_id?: unknown
      quantity?: unknown
      channelType?: unknown
      channelSku?: unknown
      sku?: unknown
    }
    let sourceVariantId = ''
    if (typeof o.sourceVariantId === 'string' && o.sourceVariantId.trim()) {
      sourceVariantId = o.sourceVariantId.trim()
    } else if (o.variant_id != null && `${o.variant_id}`.trim() !== '') {
      sourceVariantId = String(o.variant_id).trim()
    }
    sourceVariantId = normalizeChannelSourceVariantId(sourceVariantId)
    if (!sourceVariantId) continue
    const qRaw = o.quantity
    const quantity =
      typeof qRaw === 'number' && Number.isFinite(qRaw) ? Math.max(1, Math.trunc(qRaw)) : 1
    let channelType: ChannelType | undefined
    if (typeof o.channelType === 'string' && o.channelType.trim()) {
      channelType = o.channelType.trim().toUpperCase() as ChannelType
    }
    const skuRaw = o.channelSku ?? o.sku
    const sku =
      typeof skuRaw === 'string' && skuRaw.trim() ? skuRaw.trim() : skuRaw == null ? null : String(skuRaw)
    out.push({
      sourceVariantId,
      quantity,
      ...(channelType ? { channelType } : {}),
      ...(sku !== undefined ? { sku } : {}),
    })
  }
  return out
}

/** @deprecated Utiliser `extractOrderLinesFromShopifyRawPayload`. */
export function extractOrderLinesFromRawPayload(raw: unknown): OrderLineRef[] {
  return extractOrderLinesFromShopifyRawPayload(raw).map(({ sourceVariantId, quantity }) => ({
    sourceVariantId,
    quantity,
  }))
}

export function mergeVariantQuantities(rows: OrderLineRef[]): OrderLineRef[] {
  const m = new Map<string, OrderLineRef>()
  for (const r of rows) {
    const id = r.sourceVariantId.trim()
    if (!id) continue
    const q = Number.isFinite(r.quantity) ? Math.max(1, Math.trunc(r.quantity)) : 1
    const prev = m.get(id)
    if (!prev) {
      m.set(id, { ...r, quantity: q })
    } else {
      m.set(id, {
        ...prev,
        quantity: prev.quantity + q,
        channelType: prev.channelType ?? r.channelType,
        sku: prev.sku ?? r.sku,
      })
    }
  }
  return [...m.values()]
}

/**
 * Lignes commande pour inventaire : d’abord `lineItems` normalisés à l’ingestion, sinon repli format Shopify brut.
 */
export function extractOrderLines(order: OrderLineSource): OrderLineRef[] {
  const fromStored = extractOrderLinesFromStoredLineItemsJson(order.lineItems)
  const withDefaultChannel = fromStored.map((row) => ({
    ...row,
    channelType: row.channelType ?? order.channelIntegration?.type ?? undefined,
  }))
  if (withDefaultChannel.length > 0) {
    return mergeVariantQuantities(withDefaultChannel)
  }
  const fromRawShopify = extractOrderLinesFromShopifyRawPayload(order.rawPayload)
  if (fromRawShopify.length === 0) return []
  return mergeVariantQuantities(
    fromRawShopify.map((l) => ({
      sourceVariantId: l.sourceVariantId,
      quantity: l.quantity,
      channelType: 'SHOPIFY',
      sku: l.sku,
    })),
  )
}

export function mergeOrderLinesFromUniversalOrder(
  rawPayload: unknown,
  lineItems: unknown,
  channelIntegration?: { type: ChannelType } | null,
): OrderLineRef[] {
  return extractOrderLines({
    rawPayload,
    lineItems,
    channelIntegration,
  })
}
