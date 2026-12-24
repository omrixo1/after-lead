/** One « Colis prêts » number: the sum of ready-parcel rows, matching the tab and the Stock badge. */
export function readyParcelCount(items: Array<{ parcels: number }>): number {
  return items.reduce((n, i) => n + i.parcels, 0)
}
