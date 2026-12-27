import { Prisma } from '@prisma/client'

import type { PrismaService } from '../prisma/prisma.service'

type Db = Prisma.TransactionClient | PrismaService

/** Column is applied. Kept so settings and the kit UI keep the same flag. */
export function resetBundleFreeColumnCache() {}

export async function bundleComponentHasFreeColumn(_db: Db): Promise<boolean> {
  return true
}

export async function loadBundleFreeMap(
  db: Db,
  bundleVariantIds: string[],
): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>()
  const ids = [...new Set(bundleVariantIds.filter(Boolean))]
  if (!ids.length) return out
  const rows = await db.bundleComponent.findMany({
    where: { bundleVariantId: { in: ids } },
    select: { bundleVariantId: true, componentVariantId: true, free: true },
  })
  for (const r of rows) out.set(`${r.bundleVariantId}:${r.componentVariantId}`, Boolean(r.free))
  return out
}

export async function writeBundleFreeFlags(
  db: Db,
  bundleVariantId: string,
  components: Array<{ componentVariantId: string; free?: boolean }>,
) {
  for (const c of components) {
    await db.bundleComponent.updateMany({
      where: { bundleVariantId, componentVariantId: c.componentVariantId },
      data: { free: Boolean(c.free) },
    })
  }
}
