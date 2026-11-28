import type { StoredOrderLine } from '../inventory/inventory.types'

/** Origin tag of a line the agent added in « + Ajouter ». Original lines (channel / manual entry) carry none. */
export type LineSource = NonNullable<StoredOrderLine['source']>

/**
 * Lines the order arrived with: `originalLines` when the ingest stored them, else the current lines that were not
 * added by an agent.
 */
export function originalsOf(originalLines: unknown, currentLines: StoredOrderLine[]): StoredOrderLine[] {
  if (!Array.isArray(originalLines)) return currentLines.filter((l) => !l.source)
  // Lines stored at ingest carry the variant but not always the product: take it from the current lines (same variant).
  const productOfVariant = new Map<string, string>()
  for (const l of currentLines) if (l.variantId && l.productId) productOfVariant.set(l.variantId, l.productId)
  return (originalLines as StoredOrderLine[]).map((o) =>
    !o.productId && o.variantId && productOfVariant.has(o.variantId)
      ? { ...o, productId: productOfVariant.get(o.variantId) }
      : o,
  )
}

/** Units of each product the order arrived with (productId → units). */
export function originalUnitsByProduct(originals: StoredOrderLine[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const o of originals) if (o.productId) out[o.productId] = (out[o.productId] ?? 0) + Number(o.quantity || 0)
  return out
}

/**
 * Tag of a line the agent adds or re-prices:
 * - a product the customer did not order = cross_sell;
 * - a product the customer ordered: no tag while the order holds no more units of it than it arrived with (a product
 *   removed and added back again is just the original), upsell as soon as it holds more;
 * - an unknown product (custom line) gets no tag.
 * `ctx` = the units of this line and the OTHER lines of the order; without it any ordered product counts as upsell.
 */
export function lineSourceFor(
  productId: string | null | undefined,
  originals: StoredOrderLine[],
  ctx?: { units: number; others: StoredOrderLine[] },
): LineSource | undefined {
  if (!productId) return undefined
  const original = originalUnitsByProduct(originals)[productId]
  if (original === undefined) return 'cross_sell'
  if (!ctx) return 'upsell'
  const total = ctx.units + ctx.others.filter((l) => l.productId === productId).reduce((n, l) => n + Number(l.quantity || 0), 0)
  return total <= original ? undefined : 'upsell'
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
    const source = lineSourceFor(l.productId, originals, {
      units: Number(l.quantity || 0),
      others: newLines.filter((x) => x !== l) as StoredOrderLine[],
    })
    return source ? { ...l, source } : l
  })
}
