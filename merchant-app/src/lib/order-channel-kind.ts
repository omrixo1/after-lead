/** Channel icon for an order row. Manual source always wins over the boutique's Shopify/Woo link. */
export type OrderChannelKind = 'shopify' | 'woocommerce' | 'manual' | 'pos' | 'other'

export function resolveChannelKind(item: {
  source?: string | null
  connection?: { provider?: string } | null
  salesChannel?: { integration?: string } | null
}): OrderChannelKind {
  const source = (item.source || '').toLowerCase().trim()
  if (source === 'manual' || source === 'manuel' || source === 'manuelle' || source.includes('manual')) {
    return 'manual'
  }
  const raw = (item.salesChannel?.integration || item.connection?.provider || item.source || '')
    .toLowerCase()
    .trim()
  if (raw.includes('shopify')) return 'shopify'
  if (raw.includes('woo')) return 'woocommerce'
  if (raw.includes('pos') || raw.includes('caisse')) return 'pos'
  if (raw.includes('manual') || raw === 'manuel' || raw === 'manuelle') return 'manual'
  return 'other'
}
