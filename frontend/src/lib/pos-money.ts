/** Format monétaire POS : fr-TN, 3 décimales, séparateur de milliers. */
const fmt = new Intl.NumberFormat('fr-TN', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
})

export function formatPosMoney(amount: number): string {
  return `${fmt.format(Number.isFinite(amount) ? amount : 0)} TND`
}

export function formatPosAmount(amount: number): string {
  return fmt.format(Number.isFinite(amount) ? amount : 0)
}
