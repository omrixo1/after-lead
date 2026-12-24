import { Prisma } from '@prisma/client'

import type { PrismaService } from '../prisma/prisma.service'

type Db = Prisma.TransactionClient | PrismaService

let cachedHasFree: boolean | null = null

/** Reset after a test applies the pending `free` column. */
export function resetBundleFreeColumnCache() {
  cachedHasFree = null
}

/**
 * `BundleComponent.free` lives in migrations_pending until the owner applies it.
 * Local API talks to prod, so we must not SELECT the column until it exists.
 */
export async function bundleComponentHasFreeColumn(db: Db): Promise<boolean> {
  if (cachedHasFree != null) return cachedHasFree
  if (typeof (db as { $queryRaw?: unknown }).$queryRaw !== 'function') return false
  const rows = await db.$queryRaw<Array<{ n: number }>>`
    SELECT COUNT(*)::int AS n
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'BundleComponent'
      AND column_name = 'free'
  `
  cachedHasFree = (rows[0]?.n ?? 0) > 0
  return cachedHasFree
}

export async function loadBundleFreeMap(
  db: Db,
  bundleVariantIds: string[],
): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>()
  const ids = [...new Set(bundleVariantIds.filter(Boolean))]
  if (!ids.length) return out
  if (!(await bundleComponentHasFreeColumn(db))) return out
  const rows = await db.$queryRaw<Array<{ bundleVariantId: string; componentVariantId: string; free: boolean }>>`
    SELECT "bundleVariantId", "componentVariantId", COALESCE("free", false) AS free
    FROM "BundleComponent"
    WHERE "bundleVariantId" IN (${Prisma.join(ids)})
  `
  for (const r of rows) out.set(`${r.bundleVariantId}:${r.componentVariantId}`, Boolean(r.free))
  return out
}

export async function writeBundleFreeFlags(
  db: Db,
  bundleVariantId: string,
  components: Array<{ componentVariantId: string; free?: boolean }>,
) {
  if (!(await bundleComponentHasFreeColumn(db))) return
  for (const c of components) {
    await db.$executeRaw`
      UPDATE "BundleComponent"
      SET "free" = ${Boolean(c.free)}
      WHERE "bundleVariantId" = ${bundleVariantId}
        AND "componentVariantId" = ${c.componentVariantId}
    `
  }
}
