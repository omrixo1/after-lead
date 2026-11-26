import type { StoredOrderLine } from '../inventory/inventory.types'

/** Origin tag of a line the agent added in « + Ajouter ». Original lines (channel / manual entry) carry none. */
export type LineSource = NonNullable<StoredOrderLine['source']>

/**
 * Lines the order arrived with: `originalLines` when the ingest stored them, else the current lines that were not
 * added by an agent.
 */
export function originalsOf(originalLines: unknown, currentLines: StoredOrderLine[]): StoredOrderLine[] {
  if (Array.isArray(originalLines)) return originalLines as StoredOrderLine[]
  return currentLines.filter((l) => !l.source)
}

/**
 * Tag of a NEW line: same product as an original line = upsell (more of / another format of what the customer ordered),
 * a different product = cross_sell. A line whose product is unknown (custom line) gets no tag.
 */
export function lineSourceFor(productId: string | null | undefined, originals: StoredOrderLine[]): LineSource | undefined {
  if (!productId) return undefined
  return originals.some((o) => o.productId === productId) ? 'upsell' : 'cross_sell'
}

/**
 * A full edit of the lines (manager / « free quantity ») keeps the tag of every line it keeps (matched by variant,
 * each old line used once) and tags the genuinely new ones with the same rule as « + Ajouter ».
 */
export function carryLineSource<L extends Partial<StoredOrderLine>>(
  oldLines: StoredOrderLine[],
  newLines: L[],
  originals: StoredOrderLine[],
): Array<L & { source?: LineSource }> {
  const used = new Set<number>()
  return newLines.map((l) => {
    if (l.source) return l
    const idx = l.variantId ? oldLines.findIndex((o, i) => !used.has(i) && o.variantId === l.variantId) : -1
    if (idx >= 0) {
      used.add(idx)
      const kept = oldLines[idx]!.source
      return kept ? { ...l, source: kept } : l
    }
    const source = lineSourceFor(l.productId, originals)
    return source ? { ...l, source } : l
  })
}
