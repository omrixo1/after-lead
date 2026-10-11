/** Affichage des montants des plans landing (TND pour le marché MENA). */

export function formatPlanPriceParts(
  amount: number,
  currency: string,
): { value: string; suffix: string | null } {
  const n = Math.round(amount)
  const value = n.toLocaleString('fr-TN')
  if (currency === 'TND') {
    return { value, suffix: 'TND' }
  }
  return { value: String(n), suffix: null }
}

export function formatPlanPrice(amount: number, currency: string): string {
  const { value, suffix } = formatPlanPriceParts(amount, currency)
  if (suffix) return `${value} ${suffix}`
  return `$${value}`
}
