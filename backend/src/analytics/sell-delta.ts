/** Compare lignes confirmées vs originales → upsell / cross-sell / down-sell. */

export type SellLine = {
  variantId?: string | null
  sku?: string | null
  title?: string
  quantity?: number
  unitPrice?: number
}

export type SellDelta = {
  upsellAmount: number
  crossSellAmount: number
  downSellAmount: number
}

function lineKey(l: SellLine): string {
  if (l.variantId) return `v:${l.variantId}`
  if (l.sku) return `s:${l.sku}`
  return `t:${String(l.title ?? '').trim().toLowerCase()}`
}

function qtyMap(lines: SellLine[]): Map<string, { qty: number; unitPrice: number }> {
  const map = new Map<string, { qty: number; unitPrice: number }>()
  for (const l of lines) {
    const key = lineKey(l)
    const qty = Number(l.quantity ?? 0)
    const unitPrice = Number(l.unitPrice ?? 0)
    if (!Number.isFinite(qty) || qty <= 0) continue
    const prev = map.get(key)
    if (prev) {
      map.set(key, {
        qty: prev.qty + qty,
        unitPrice: unitPrice || prev.unitPrice,
      })
    } else {
      map.set(key, { qty, unitPrice })
    }
  }
  return map
}

/**
 * - Upsell : même article, quantité en hausse → Δqty × prix
 * - Cross-sell : nouvel article → qty × prix
 * - Down-sell : quantité en baisse ou article retiré → Δqty × prix (positif)
 */
export function computeSellDelta(original: SellLine[], confirmed: SellLine[]): SellDelta {
  const before = qtyMap(original)
  const after = qtyMap(confirmed)
  let upsellAmount = 0
  let crossSellAmount = 0
  let downSellAmount = 0

  for (const [key, a] of after) {
    const b = before.get(key)
    if (!b) {
      crossSellAmount += a.qty * a.unitPrice
      continue
    }
    if (a.qty > b.qty) {
      upsellAmount += (a.qty - b.qty) * (a.unitPrice || b.unitPrice)
    } else if (a.qty < b.qty) {
      downSellAmount += (b.qty - a.qty) * (b.unitPrice || a.unitPrice)
    }
  }
  for (const [key, b] of before) {
    if (!after.has(key)) {
      downSellAmount += b.qty * b.unitPrice
    }
  }

  const round = (n: number) => Math.round(n * 1000) / 1000
  return {
    upsellAmount: round(upsellAmount),
    crossSellAmount: round(crossSellAmount),
    downSellAmount: round(downSellAmount),
  }
}

export function parseUtmFromLandingSite(landing: string | null | undefined): {
  utmSource: string | null
  utmMedium: string | null
  utmCampaign: string | null
} {
  if (!landing?.trim()) {
    return { utmSource: null, utmMedium: null, utmCampaign: null }
  }
  try {
    const url = landing.includes('://')
      ? new URL(landing)
      : new URL(landing, 'https://example.local')
    const q = url.searchParams
    return {
      utmSource: q.get('utm_source') || q.get('source') || null,
      utmMedium: q.get('utm_medium') || q.get('medium') || null,
      utmCampaign: q.get('utm_campaign') || q.get('campaign') || null,
    }
  } catch {
    const src = landing.match(/utm_source=([^&\s]+)/i)?.[1]
    const med = landing.match(/utm_medium=([^&\s]+)/i)?.[1]
    const camp = landing.match(/utm_campaign=([^&\s]+)/i)?.[1]
    return {
      utmSource: src ? decodeURIComponent(src) : null,
      utmMedium: med ? decodeURIComponent(med) : null,
      utmCampaign: camp ? decodeURIComponent(camp) : null,
    }
  }
}

export function parseUtmFromWooMeta(
  meta: Array<{ key?: string; value?: unknown }> | null | undefined,
): {
  utmSource: string | null
  utmMedium: string | null
  utmCampaign: string | null
} {
  if (!Array.isArray(meta)) {
    return { utmSource: null, utmMedium: null, utmCampaign: null }
  }
  const get = (...keys: string[]) => {
    for (const k of keys) {
      const row = meta.find((m) => String(m.key ?? '').toLowerCase() === k.toLowerCase())
      if (row?.value != null && String(row.value).trim()) return String(row.value).trim()
    }
    return null
  }
  return {
    utmSource: get('utm_source', '_wc_order_attribution_utm_source', 'source'),
    utmMedium: get('utm_medium', '_wc_order_attribution_utm_medium', 'medium'),
    utmCampaign: get('utm_campaign', '_wc_order_attribution_utm_campaign', 'campaign'),
  }
}
