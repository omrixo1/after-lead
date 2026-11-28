import { BUILTIN_OFFER_DISCOUNTS } from '@afterlead/shared'

import type { PrismaService } from '../prisma/prisma.service'

export const MAX_OFFER_UNITS = 50

/**
 * Quantity offers of plain product variants = their pack formats (bag sizes): « Unité » (1) always, plus one size per
 * offer — the workspace default offers (×2, ×3 and any the merchant added) and the product's own offers (VariantOffer).
 * Pure read: the single source of truth for « which sizes does this product have ».
 */
export async function offerSizesOf(
  prisma: Pick<PrismaService, 'variantOffer' | 'tenantOfferDefault'>,
  tenantId: string,
  variantIds: string[],
): Promise<Map<string, number[]>> {
  const ids = [...new Set(variantIds.filter(Boolean))]
  const out = new Map<string, number[]>()
  if (!ids.length) return out
  const [own, defaults] = await Promise.all([
    prisma.variantOffer.findMany({ where: { tenantId, variantId: { in: ids } }, select: { variantId: true, units: true } }),
    prisma.tenantOfferDefault.findMany({ where: { tenantId }, select: { units: true } }),
  ])
  const workspace = new Set<number>([1, ...Object.keys(BUILTIN_OFFER_DISCOUNTS).map(Number), ...defaults.map((d) => d.units)])
  const byVariant = new Map<string, Set<number>>()
  for (const o of own) {
    const set = byVariant.get(o.variantId) ?? new Set<number>()
    set.add(o.units)
    byVariant.set(o.variantId, set)
  }
  for (const id of ids) {
    const sizes = new Set<number>(workspace)
    for (const n of byVariant.get(id) ?? []) sizes.add(n)
    out.set(
      id,
      [...sizes].filter((n) => Number.isInteger(n) && n >= 1 && n <= MAX_OFFER_UNITS).sort((a, b) => a - b),
    )
  }
  return out
}
