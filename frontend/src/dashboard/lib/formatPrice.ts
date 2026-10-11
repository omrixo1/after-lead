/** Convertit un montant API (nombre ou chaîne décimale TND) en nombre. */
export function coercePrice(value: number | string): number {
  const num = typeof value === 'string' ? Number(value.replace(',', '.')) : value
  return Number.isFinite(num) ? num : 0
}

/** Formate un prix TND (3 décimales) pour affichage FR. */
export function formatPrice(amount: number | string): string {
  const num = coercePrice(amount)
  const formatted = num.toLocaleString('fr-TN', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  })
  return `${formatted} DT`
}

/** Saisie DT (ex. "39,000") → décimal TND. */
export function parsePriceInput(value: string): number | null {
  const normalized = value.replace(/\s/g, '').replace(',', '.')
  const num = Number(normalized)
  if (!Number.isFinite(num) || num <= 0) return null
  return Math.round(num * 1000) / 1000
}

/** Décimal TND → chaîne pour champ prix (3 décimales). */
export function priceToInput(amount: number | string): string {
  return coercePrice(amount).toLocaleString('fr-TN', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  })
}

/** @deprecated Utiliser priceToInput — conservé pour transition. */
export const millimesToInput = priceToInput
