import { normalizeCodPhone1ForDoublon, type ShopifyOrder } from '@/lib/shopify-api'

/** Téléphone pour détection doublon (livraison puis facturation, sans fiche COD). */
export function shopifyOrderPrimaryPhoneForDoublon(order: ShopifyOrder): string {
  return (
    order.shipping_address?.phone?.trim() ||
    order.billing_address?.phone?.trim() ||
    ''
  )
}

function orderExcludedFromShopifyOrdersDoublonMatch(order: ShopifyOrder): boolean {
  const fs = (order.financial_status || '').toLowerCase()
  if (fs === 'refunded' || fs === 'voided' || fs === 'partially_refunded') return true
  const ff = (order.fulfillment_status || '').toLowerCase()
  if (ff === 'restocked') return true
  return false
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000

/**
 * Même principe que le backend COD : même numéro normalisé, fenêtre 7 j.,
 * partenaire non exclu (remboursé/void/restocked exclus comme « partenaire »).
 */
export function computeShopifyOrdersDoublonFlags(
  orders: ShopifyOrder[],
  nowMs: number = Date.now(),
): Map<number, boolean> {
  const out = new Map<number, boolean>()
  for (const o of orders) out.set(o.id, false)
  const windowStart = nowMs - SEVEN_DAYS_MS

  type Item = { id: number; norm: string; t: number; excluded: boolean }
  const items: Item[] = orders.map((o) => {
    const norm = normalizeCodPhone1ForDoublon(shopifyOrderPrimaryPhoneForDoublon(o))
    const t = new Date(o.created_at).getTime()
    return {
      id: o.id,
      norm,
      t: Number.isNaN(t) ? 0 : t,
      excluded: orderExcludedFromShopifyOrdersDoublonMatch(o),
    }
  })

  for (let i = 0; i < items.length; i++) {
    const a = items[i]
    if (!a.norm) continue
    for (let j = 0; j < items.length; j++) {
      if (i === j) continue
      const b = items[j]
      if (a.norm !== b.norm) continue
      if (b.excluded) continue
      if (b.t < windowStart || b.t > nowMs) continue
      out.set(a.id, true)
      break
    }
  }
  return out
}

export type ShopifyOrdersTableRow =
  | { type: 'single'; order: ShopifyOrder }
  | { type: 'doublon_group'; orders: ShopifyOrder[]; representative: ShopifyOrder }

/** Regroupe les lignes doublon sur la page courante (référence = commande la plus ancienne). */
export function buildShopifyOrdersDoublonTableRows(
  pagedOrders: ShopifyOrder[],
  isDoublon: Map<number, boolean>,
): ShopifyOrdersTableRow[] {
  const normToOrders = new Map<string, ShopifyOrder[]>()
  for (const o of pagedOrders) {
    const norm = normalizeCodPhone1ForDoublon(shopifyOrderPrimaryPhoneForDoublon(o))
    if (!norm) continue
    const list = normToOrders.get(norm) ?? []
    list.push(o)
    normToOrders.set(norm, list)
  }

  const mergeNorms = new Set<string>()
  for (const [norm, orders] of normToOrders) {
    if (orders.length >= 2 && orders.some((x) => isDoublon.get(x.id))) {
      mergeNorms.add(norm)
    }
  }

  const seenOrderIds = new Set<number>()
  const rows: ShopifyOrdersTableRow[] = []

  for (const o of pagedOrders) {
    if (seenOrderIds.has(o.id)) continue
    const norm = normalizeCodPhone1ForDoublon(shopifyOrderPrimaryPhoneForDoublon(o))
    if (!norm || !mergeNorms.has(norm)) {
      rows.push({ type: 'single', order: o })
      continue
    }
    const group = normToOrders.get(norm) ?? [o]
    const sortedOldestFirst = [...group].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
    )
    for (const x of group) seenOrderIds.add(x.id)
    rows.push({
      type: 'doublon_group',
      orders: sortedOldestFirst,
      representative: sortedOldestFirst[0]!,
    })
  }
  return rows
}
