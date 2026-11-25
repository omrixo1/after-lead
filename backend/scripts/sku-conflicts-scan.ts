/**
 * READ-ONLY scan: how many SKU conflicts / candidates / legacy merges exist per tenant.
 * Only `findMany` reads (explicit `select`s: columns of unapplied migrations are never touched). Writes nothing.
 *
 * Usage: npx ts-node scripts/sku-conflicts-scan.ts            (all tenants)
 *        npx ts-node scripts/sku-conflicts-scan.ts <tenant-slug>
 */
import 'dotenv/config'

import { PrismaClient } from '@prisma/client'

import { analyseSkuDuplicates } from '../src/inventory/quantity-offer-candidates'

const prisma = new PrismaClient()

async function ignoredIds(tenantId: string): Promise<Set<string>> {
  try {
    const rows = await prisma.quantityOfferIgnore.findMany({ where: { tenantId }, select: { variantId: true } })
    return new Set(rows.map((r) => r.variantId))
  } catch {
    return new Set() // table not deployed yet
  }
}

async function main() {
  const only = process.argv[2]
  const tenants = await prisma.tenant.findMany({
    where: only ? { slug: only } : {},
    select: { id: true, slug: true },
    orderBy: { slug: 'asc' },
  })
  const totals = { conflicts: 0, crossProduct: 0, inconsistent: 0, conflictVariants: 0, candidates: 0, legacyMerged: 0, legacyCrossProduct: 0 }
  console.log('tenant | stockable SKUs | conflicts (cross-product / inconsistent) | variants in conflict | candidates | legacy merged variants (cross-product)')
  for (const t of tenants) {
    const rows = await prisma.variant.findMany({
      where: { tenantId: t.id, isBundle: false, requiresShipping: true, sku: { not: null }, product: { status: { not: 'ARCHIVED' } } },
      select: { id: true, productId: true, title: true, sku: true, price: true, product: { select: { title: true } } },
    })
    const { products, conflicts } = analyseSkuDuplicates(
      rows.map((r) => ({
        id: r.id,
        productId: r.productId,
        productTitle: r.product.title,
        title: r.title,
        sku: r.sku,
        price: r.price == null ? null : Number(r.price.toString()),
      })),
      { ignored: await ignoredIds(t.id) },
    )

    // Legacy collapse: one ERP variant fed by several channel variants of the same shop (the former SKU merge).
    const mappings = await prisma.productMapping.findMany({
      where: { connection: { tenantId: t.id }, active: true, variantId: { not: null } },
      select: { variantId: true, connectionId: true, externalVariantId: true, externalProductId: true },
    })
    const byVariant = new Map<string, typeof mappings>()
    for (const m of mappings) byVariant.set(m.variantId!, [...(byVariant.get(m.variantId!) ?? []), m])
    let legacyMerged = 0
    let legacyCross = 0
    for (const list of byVariant.values()) {
      const perConn = new Map<string, typeof mappings>()
      for (const m of list) perConn.set(m.connectionId, [...(perConn.get(m.connectionId) ?? []), m])
      for (const ms of perConn.values()) {
        if (new Set(ms.map((m) => m.externalVariantId)).size < 2) continue
        legacyMerged += 1
        if (new Set(ms.map((m) => m.externalProductId ?? '')).size > 1) legacyCross += 1
      }
    }

    const cross = conflicts.filter((c) => c.kind === 'cross-product').length
    const incons = conflicts.length - cross
    const inConflict = conflicts.reduce((n, c) => n + c.variantIds.length, 0)
    totals.conflicts += conflicts.length
    totals.crossProduct += cross
    totals.inconsistent += incons
    totals.conflictVariants += inConflict
    totals.candidates += products.length
    totals.legacyMerged += legacyMerged
    totals.legacyCrossProduct += legacyCross
    console.log(
      `${t.slug} | ${rows.length} | ${conflicts.length} (${cross} / ${incons}) | ${inConflict} | ${products.length} | ${legacyMerged} (${legacyCross})`,
    )
    for (const c of conflicts.slice(0, 5)) {
      const names = c.variantIds.map((id) => rows.find((r) => r.id === id)?.product.title ?? '?')
      console.log(`    ${c.kind}: ${c.key} → ${[...new Set(names)].join(' · ')}`)
    }
  }
  console.log('TOTAL', JSON.stringify(totals))
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
