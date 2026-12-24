/** Format monétaire canonique After Lead : fr-TN, 3 décimales (« 629,950 TND », « 0,000 TND »). */
const fmt = new Intl.NumberFormat('fr-TN', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
})

/** Compact card amounts (« 28,1 k TND ») — full form stays in tooltips via formatMoney. */
const compactFmt = new Intl.NumberFormat('fr-TN', {
  maximumFractionDigits: 1,
  minimumFractionDigits: 0,
})

export const DEFAULT_DELIVERY_FEE_TND = 7

export function formatMoneyAmount(amount: number): string {
  return fmt.format(Number.isFinite(amount) ? amount : 0)
}

export function formatMoney(amount: number, currency = 'TND'): string {
  return `${formatMoneyAmount(amount)} ${currency}`
}

/** Abbreviate large TND values for KPI cards; use formatMoney for the tooltip. */
export function formatMoneyCompact(amount: number, currency = 'TND'): string {
  const n = Number.isFinite(amount) ? amount : 0
  const abs = Math.abs(n)
  if (abs >= 1_000_000) {
    return `${compactFmt.format(n / 1_000_000)} M ${currency}`
  }
  if (abs >= 10_000) {
    return `${compactFmt.format(n / 1_000)} k ${currency}`
  }
  return formatMoney(n, currency)
}

export function resolveDeliveryFee(opts: {
  shippingFee?: number | null
  channelFee?: number | null
  settingsDefaultFee?: number | null
}): number {
  for (const raw of [opts.shippingFee, opts.channelFee, opts.settingsDefaultFee]) {
    const n = Number(raw)
    if (Number.isFinite(n) && n > 0) return Math.round(n * 1000) / 1000
  }
  return DEFAULT_DELIVERY_FEE_TND
}

/**
 * Prefill on « Créer une commande »: a typed fee wins; otherwise the brand /
 * workspace fee from the API, including 0 for free shipping. Missing API fee → 0.
 */
export function manualCreateOrderDeliveryFee(opts: {
  typedFee: number | null
  apiFee?: number | null
}): number {
  if (opts.typedFee != null && Number.isFinite(Number(opts.typedFee))) {
    return Math.round(Number(opts.typedFee) * 1000) / 1000
  }
  if (opts.apiFee != null && Number.isFinite(Number(opts.apiFee))) {
    return Math.round(Number(opts.apiFee) * 1000) / 1000
  }
  return 0
}

/**
 * Amount the courier collects = the order total (already net of discounts, includes the shipping line).
 * The stored shipping fee is shown as-is: 0 means free shipping. The default delivery fee is never injected here
 * (it is applied once, when a manual order is created, or explicitly by the "add shipping to free channel orders"
 * setting at import time) so an imported channel order always collects exactly the channel total.
 */
export function resolveCodTotal(opts: {
  total: number
  shippingFee?: number | null
}): { fee: number; total: number } {
  const storedFee = Number(opts.shippingFee)
  const fee = Number.isFinite(storedFee) && storedFee > 0 ? Math.round(storedFee * 1000) / 1000 : 0
  const base = Number(opts.total)
  const total = Number.isFinite(base) ? Math.round(base * 1000) / 1000 : 0
  return { fee, total }
}

/**
 * Order discount = lines (quantity × unit price) + delivery fee − amount to collect.
 * Channels (Shopify / EasySell quantity offers…) send the unit price before discount and a net total, so the
 * discount is what separates the two. Never negative.
 */
export function resolveOrderDiscount(opts: { linesSubtotal: number; fee: number; codTotal: number }): number {
  const raw = Number(opts.linesSubtotal) + Number(opts.fee) - Number(opts.codTotal)
  if (!Number.isFinite(raw)) return 0
  return Math.max(0, Math.round(raw * 1000) / 1000)
}
