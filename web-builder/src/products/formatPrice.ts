/** Formate un prix TND décimal pour affichage FR. */
export function formatPrice(amount: number | string): string {
  const num =
    typeof amount === 'string' ? Number(amount.replace(',', '.')) : amount
  const formatted = (Number.isFinite(num) ? num : 0).toLocaleString('fr-TN', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  })
  return `${formatted} DT`
}
