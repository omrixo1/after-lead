/** Compare lignes confirmées vs originales → upsell / cross-sell / upgrade / down-sell. */

export type SellLine = {
  variantId?: string | null
  productId?: string | null
  sku?: string | null
  title?: string
  quantity?: number
  unitPrice?: number
  /** Étiquette posée à l'ajout (« + Ajouter ») : prime sur la classification déduite. */
  source?: 'upsell' | 'cross_sell' | null
}

export type SellDelta = {
  upsellAmount: number
  crossSellAmount: number
  upgradeAmount: number
  downSellAmount: number
  /** confirmedSubtotal − originalSubtotal (peut être négatif). */
  valueAdded: number
  /** max(0, valueAdded) après prise en compte des remises implicites. */
  netValueAdded: number
}

function lineKey(l: SellLine): string {
  if (l.variantId) return `v:${l.variantId}`
  if (l.sku) return `s:${l.sku}`
  return `t:${String(l.title ?? '').trim().toLowerCase()}`
}

function productKey(l: SellLine): string | null {
  if (l.productId) return `p:${l.productId}`
  return null
}

type QtyEntry = { qty: number; unitPrice: number; productId: string | null; source: 'upsell' | 'cross_sell' | null }

function qtyMap(lines: SellLine[]): Map<string, QtyEntry> {
  const map = new Map<string, QtyEntry>()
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
        productId: prev.productId ?? productKey(l),
        source: prev.source ?? l.source ?? null,
      })
    } else {
      map.set(key, { qty, unitPrice, productId: productKey(l), source: l.source ?? null })
    }
  }
  return map
}

function subtotal(lines: SellLine[]): number {
  return lines.reduce((s, l) => {
    const q = Number(l.quantity ?? 0)
    const p = Number(l.unitPrice ?? 0)
    if (!Number.isFinite(q) || !Number.isFinite(p) || q <= 0) return s
    return s + q * p
  }, 0)
}

/**
 * - Upsell quantité : même variante, qty ↑
 * - Montée en gamme : même produit, variante plus chère (ou remplacement)
 * - Cross-sell : nouvel article (autre produit)
 * - Down-sell : qty ↓ / retrait / variante moins chère
 * - valueAdded = sous-total confirmé − sous-total original (hors livraison)
 */
export function computeSellDelta(original: SellLine[], confirmed: SellLine[]): SellDelta {
  const before = qtyMap(original)
  const after = qtyMap(confirmed)
  let upsellAmount = 0
  let crossSellAmount = 0
  let upgradeAmount = 0
  let downSellAmount = 0

  const beforeByProduct = new Map<string, Array<{ key: string; qty: number; unitPrice: number }>>()
  for (const [key, b] of before) {
    if (!b.productId) continue
    const arr = beforeByProduct.get(b.productId) ?? []
    arr.push({ key, qty: b.qty, unitPrice: b.unitPrice })
    beforeByProduct.set(b.productId, arr)
  }

  const matchedBefore = new Set<string>()

  for (const [key, a] of after) {
    const b = before.get(key)
    if (b) {
      matchedBefore.add(key)
      if (a.qty > b.qty) {
        upsellAmount += (a.qty - b.qty) * (a.unitPrice || b.unitPrice)
      } else if (a.qty < b.qty) {
        downSellAmount += (b.qty - a.qty) * (b.unitPrice || a.unitPrice)
      }
      // Même variante, prix unitaire baissé → remise (réduit valueAdded via subtotal)
      continue
    }

    // Ligne étiquetée à l'ajout par l'agent : l'étiquette décide (même produit qu'une ligne d'origine = upsell, autre = cross-sell).
    if (a.source) {
      if (a.source === 'upsell') upsellAmount += a.qty * a.unitPrice
      else crossSellAmount += a.qty * a.unitPrice
      continue
    }

    // Nouvelle variante : upgrade si même productId avec prix plus élevé, sinon cross-sell
    let upgraded = false
    if (a.productId) {
      const siblings = beforeByProduct.get(a.productId) ?? []
      const candidate = siblings.find((s) => !matchedBefore.has(s.key) && s.unitPrice < a.unitPrice)
      if (candidate) {
        matchedBefore.add(candidate.key)
        const qty = Math.min(a.qty, candidate.qty)
        upgradeAmount += qty * (a.unitPrice - candidate.unitPrice)
        if (a.qty > candidate.qty) {
          upsellAmount += (a.qty - candidate.qty) * a.unitPrice
        } else if (a.qty < candidate.qty) {
          downSellAmount += (candidate.qty - a.qty) * candidate.unitPrice
        }
        upgraded = true
      } else {
        const cheaper = siblings.find((s) => !matchedBefore.has(s.key) && s.unitPrice > a.unitPrice)
        if (cheaper) {
          matchedBefore.add(cheaper.key)
          const qty = Math.min(a.qty, cheaper.qty)
          downSellAmount += qty * (cheaper.unitPrice - a.unitPrice)
          if (cheaper.qty > a.qty) {
            downSellAmount += (cheaper.qty - a.qty) * cheaper.unitPrice
          }
          upgraded = true
        }
      }
    }
    if (!upgraded) {
      crossSellAmount += a.qty * a.unitPrice
    }
  }

  for (const [key, b] of before) {
    if (!matchedBefore.has(key) && !after.has(key)) {
      downSellAmount += b.qty * b.unitPrice
    }
  }

  const round = (n: number) => Math.round(n * 1000) / 1000
  const valueAdded = round(subtotal(confirmed) - subtotal(original))
  return {
    upsellAmount: round(upsellAmount),
    crossSellAmount: round(crossSellAmount),
    upgradeAmount: round(upgradeAmount),
    downSellAmount: round(downSellAmount),
    valueAdded,
    netValueAdded: round(Math.max(0, valueAdded)),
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
