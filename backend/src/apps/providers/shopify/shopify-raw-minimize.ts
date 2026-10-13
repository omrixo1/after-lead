/** Résumé minimisé stocké dans Order.raw — jamais le payload Shopify complet. */
export function minimizeShopifyRaw(payload: unknown): Record<string, unknown> {
  const order = (payload ?? {}) as Record<string, unknown>
  const lines = Array.isArray(order.line_items) ? order.line_items : []
  return {
    id: order.id ?? null,
    name: order.name ?? null,
    updated_at: order.updated_at ?? null,
    financial_status: order.financial_status ?? null,
    fulfilment_status: order.fulfilment_status ?? order.fulfillment_status ?? null,
    cancelled_at: order.cancelled_at ?? null,
    line_item_count: lines.length,
  }
}
