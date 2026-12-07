import type { PrismaService } from '../prisma/prisma.service'
import { MAX_OFFER_UNITS, offerSizesOf } from './offer-sizes'

/**
 * Same product on several lines of one order (« ×2 » + « ×1 »): false = each line asks for its own bag format (a ×2 bag
 * + a ×1 bag); true = the lines are summed first (one demand of 3 units, planned over the formats).
 * Pending the merchant decision: kept switchable here.
 */
export const MERGE_SAME_VARIANT_LINES = false

/**
 * Bag formats (ready-parcel sizes) of plain variants: « Unité » (1) plus every confirmed quantity-offer size —
 * the offers (`offerSizesOf`: workspace defaults + the product's own VariantOffer), legacy « 2 pièces » variants
 * (isQuantityOffer bundles) and confirmed channel multipliers (a Shopify « 2 pièces » mapped as 2 units).
 * Pure read: the single answer to « which bag templates must exist for this variant ».
 */
export async function packFormatSizesOf(
  prisma: Pick<PrismaService, 'variantOffer' | 'tenantOfferDefault' | 'bundleComponent' | 'productMapping'>,
  tenantId: string,
  variantIds: string[],
): Promise<Map<string, number[]>> {
  const ids = [...new Set(variantIds.filter(Boolean))]
  const out = new Map<string, number[]>()
  if (!ids.length) return out
  const [offers, legacy, channel] = await Promise.all([
    offerSizesOf(prisma, tenantId, ids),
    prisma.bundleComponent.findMany({
      where: { componentVariantId: { in: ids }, bundleVariant: { tenantId, isQuantityOffer: true } },
      select: { componentVariantId: true, qty: true },
    }),
    prisma.productMapping.findMany({
      where: { variantId: { in: ids }, active: true, unitsPerItem: { gt: 1 }, connection: { tenantId } },
      select: { variantId: true, unitsPerItem: true },
    }),
  ])
  const extra = new Map<string, Set<number>>()
  const add = (variantId: string | null, n: number) => {
    if (!variantId) return
    const set = extra.get(variantId) ?? new Set<number>()
    set.add(n)
    extra.set(variantId, set)
  }
  for (const c of legacy) add(c.componentVariantId, c.qty)
  for (const m of channel) add(m.variantId, m.unitsPerItem)
  for (const id of ids) {
    const sizes = new Set<number>([1, ...(offers.get(id) ?? []), ...(extra.get(id) ?? [])])
    out.set(
      id,
      [...sizes].filter((n) => Number.isInteger(n) && n >= 1 && n <= MAX_OFFER_UNITS).sort((a, b) => a - b),
    )
  }
  return out
}

/**
 * Unit demands of an order's lines, in line order: one per line, or one per variant when `merge` is on (quantities of
 * the same variant summed, at the position of its first line).
 */
export function lineUnitDemands(
  lines: Array<{ variantId: string; units: number }>,
  merge: boolean = MERGE_SAME_VARIANT_LINES,
): Array<{ variantId: string; units: number }> {
  const valid = lines.filter((l) => l.variantId && Number.isInteger(l.units) && l.units > 0)
  if (!merge) return valid.map((l) => ({ ...l }))
  const summed = new Map<string, number>()
  for (const l of valid) summed.set(l.variantId, (summed.get(l.variantId) ?? 0) + l.units)
  return [...summed].map(([variantId, units]) => ({ variantId, units }))
}
