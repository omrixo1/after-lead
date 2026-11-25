import { BadRequestException } from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { apiMessage } from '../common/api-text'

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

/**
 * Serialises concurrent writers of the same SKU: a transaction-scoped Postgres advisory lock per
 * (tenant, lower(sku)), taken in sorted order (no deadlock between two writers of several SKUs).
 * `pg_advisory_xact_lock` is released at COMMIT/ROLLBACK and works through the transaction pooler.
 */
export async function lockSkus(tx: Prisma.TransactionClient, tenantId: string, skus: string[]): Promise<void> {
  const keys = [...new Set(skus.map((s) => s.trim().toLowerCase()).filter(Boolean))].sort()
  for (const key of keys) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`sku:${tenantId}:${key}`}, 0))`
  }
}

/** Throws « SKU déjà utilisé par <produit> » when another stockable item owns one of `skus`. */
export async function assertSkusFree(
  db: VariantFinder,
  tenantId: string,
  skus: string[],
  exclude?: string | string[],
): Promise<void> {
  const owner = await findStockableSkuOwner(db, tenantId, skus, exclude)
  if (owner) {
    throw new BadRequestException(apiMessage('inventory.skuInUse', { sku: owner.sku, product: owner.productTitle }))
  }
}

/**
 * Check + write in ONE transaction under the per-SKU advisory locks: two simultaneous saves of the same SKU
 * cannot both pass the check. `fn` receives the transaction client and must do the write with it.
 * `check` (default true) can be switched off for rows that do not own their SKU (offers, packs, non-physical).
 */
export async function withUniqueSkus<T>(
  prisma: { $transaction: <R>(fn: (tx: Prisma.TransactionClient) => Promise<R>, opts?: { timeout?: number }) => Promise<R> },
  args: { tenantId: string; skus: string[]; exclude?: string | string[]; check?: boolean },
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await lockSkus(tx, args.tenantId, args.skus)
      if (args.check !== false) await assertSkusFree(tx, args.tenantId, args.skus, args.exclude)
      return fn(tx)
    },
    { timeout: 15_000 },
  )
}
