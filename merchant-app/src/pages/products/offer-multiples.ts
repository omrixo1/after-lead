/** « ×2 / ×3 » — the distinct multiples of a product's quantity offers, ascending. */
export function offerMultiplesLabel(quantities: number[]): string {
  return [...new Set(quantities)]
    .sort((a, b) => a - b)
    .map((n) => `×${n}`)
    .join(' / ')
}
