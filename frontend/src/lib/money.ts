/** Format monétaire canonique After Lead : fr-TN, 3 décimales (« 629,950 TND »). */
const fmt = new Intl.NumberFormat('fr-TN', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
})

/** Défaut Réglages / grille tarifaire quand la commande n’a pas de frais > 0. */
export const DEFAULT_DELIVERY_FEE_TND = 7

export function formatMoneyAmount(amount: number): string {
  return fmt.format(Number.isFinite(amount) ? amount : 0)
}

export function formatMoney(amount: number, currency = 'TND'): string {
  return `${formatMoneyAmount(amount)} ${currency}`
}

/**
 * Frais de livraison facturés au client :
 * 1) valeur commande/canal si > 0
 * 2) défaut réglages si > 0
 * 3) sinon 7,000 TND
 */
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

/** Total COD affiché : total commande − fee stockée + fee résolue. */
export function resolveCodTotal(opts: {
  total: number
  shippingFee?: number | null
  channelFee?: number | null
  settingsDefaultFee?: number | null
}): { fee: number; total: number } {
  const storedFee = Number(opts.shippingFee)
  const safeStored = Number.isFinite(storedFee) && storedFee > 0 ? storedFee : 0
  const fee = resolveDeliveryFee(opts)
  const base = Number(opts.total)
  const safeTotal = Number.isFinite(base) ? base : 0
  return {
    fee,
    total: Math.round((safeTotal - safeStored + fee) * 1000) / 1000,
  }
}
