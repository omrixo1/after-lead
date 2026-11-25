import { Prisma } from '@prisma/client'

type VariantFinder = {
  variant: {
    findFirst: (args: Prisma.VariantFindFirstArgs) => Promise<unknown>
  }
}

export type SkuOwner = { sku: string; productTitle: string }

/**
 * Physical items own their SKU: one stockable variant per SKU per tenant (case-insensitive).
 * Quantity offers and packs (`isBundle`) and non-physical lines may share a SKU, so they neither own nor clash.
 * Returns the stockable product that already uses one of `skus`, or null.
 */
export async function findStockableSkuOwner(
  db: VariantFinder,
  tenantId: string,
  skus: string[],
  exclude?: string | string[],
): Promise<SkuOwner | null> {
  const wanted = [...new Set(skus.map((s) => s.trim()).filter(Boolean))]
  if (wanted.length === 0) return null
  const row = (await db.variant.findFirst({
    where: {
      tenantId,
      isBundle: false,
      requiresShipping: true,
      product: { status: { not: 'ARCHIVED' } },
      ...(exclude && (!Array.isArray(exclude) || exclude.length)
        ? { id: Array.isArray(exclude) ? { notIn: exclude } : { not: exclude } }
        : {}),
      OR: wanted.map((sku) => ({ sku: { equals: sku, mode: 'insensitive' as const } })),
    },
    select: { sku: true, product: { select: { title: true } } },
  })) as { sku: string | null; product: { title: string } } | null
  if (!row?.sku) return null
  return { sku: row.sku, productTitle: row.product.title }
}
