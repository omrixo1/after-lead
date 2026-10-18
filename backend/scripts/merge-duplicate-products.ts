/**
 * Fusionne Products ERP dupliqués + reconstruit ChannelProduct.
 *
 *   npm run inventory:merge-duplicates -- --dry-run [--tenant=slug]
 *   npm run inventory:merge-duplicates -- --apply [--tenant=slug]
 */
import { PrismaClient } from '@prisma/client'
import { createHash } from 'crypto'

const prisma = new PrismaClient()

function parseArgs() {
  const argv = process.argv.slice(2)
  const dryRun = !argv.includes('--apply')
  const tenantArg = argv.find((a) => a.startsWith('--tenant='))
  return { dryRun, tenantSlug: tenantArg?.slice('--tenant='.length) || null }
}

function normalizeId(raw: string) {
  const m = String(raw).match(/\/(\d+)\s*$/)
  return m?.[1] ?? String(raw).trim()
}

type Plan = {
  key: string
  title: string
  keepProductId: string
  mergeProductIds: string[]
  foldVariants: Array<{ dropId: string; keepId: string; title: string; onHand: number }>
}

async function planTenant(tenantId: string): Promise<Plan[]> {
  const maps = await prisma.productMapping.findMany({
    where: {
      externalProductId: { not: null },
      variantId: { not: null },
      connection: { tenantId },
    },
    include: {
      variant: { include: { product: true, levels: true, mappings: { where: { active: true } } } },
    },
  })

  const byKey = new Map<string, typeof maps>()
  for (const m of maps) {
    if (!m.externalProductId || !m.variant) continue
    const extP = normalizeId(m.externalProductId)
    const key = `${m.connectionId}::${extP}`
    const list = byKey.get(key) ?? []
    list.push(m)
    byKey.set(key, list)
  }

  const plans: Plan[] = []
  for (const [key, group] of byKey) {
    const productMap = new Map<string, { id: string; title: string; createdAt: Date; mapCount: number }>()
    for (const m of group) {
      const p = m.variant!.product
      const cur = productMap.get(p.id)
      if (!cur) {
        productMap.set(p.id, {
          id: p.id,
          title: p.title,
          createdAt: p.createdAt,
          mapCount: 1,
        })
      } else {
        cur.mapCount += 1
      }
    }

    // Orphelins même titre sans mapping
    const title = [...productMap.values()][0]?.title ?? 'Produit'
    const orphans = await prisma.product.findMany({
      where: {
        tenantId,
        title,
        id: { notIn: [...productMap.keys()] },
      },
      include: {
        variants: { include: { mappings: { where: { active: true }, take: 1 }, levels: true } },
      },
    })
    for (const op of orphans) {
      if (op.variants.some((v) => v.mappings.length > 0)) continue
      if (!op.variants.length) continue
      productMap.set(op.id, {
        id: op.id,
        title: op.title,
        createdAt: op.createdAt,
        mapCount: 0,
      })
    }

    const ranked = [...productMap.values()].sort((a, b) => {
      if (b.mapCount !== a.mapCount) return b.mapCount - a.mapCount
      return a.createdAt.getTime() - b.createdAt.getTime()
    })
    const keep = ranked[0]!
    const mergeIds = ranked.slice(1).map((p) => p.id)

    const allVariants = await prisma.variant.findMany({
      where: { productId: { in: ranked.map((p) => p.id) } },
      include: { levels: true, mappings: { where: { active: true } } },
    })

    const byTitle = new Map<string, typeof allVariants>()
    for (const v of allVariants) {
      const t = (v.title || 'Default').trim().toLowerCase()
      const list = byTitle.get(t) ?? []
      list.push(v)
      byTitle.set(t, list)
    }
    const foldVariants: Plan['foldVariants'] = []
    for (const [, list] of byTitle) {
      if (list.length <= 1) continue
      const sorted = [...list].sort((a, b) => {
        const am = a.mappings.length > 0 ? 1 : 0
        const bm = b.mappings.length > 0 ? 1 : 0
        if (bm !== am) return bm - am
        return (
          b.levels.reduce((s, l) => s + l.onHand, 0) - a.levels.reduce((s, l) => s + l.onHand, 0)
        )
      })
      const keepV = sorted[0]!
      for (const drop of sorted.slice(1)) {
        foldVariants.push({
          dropId: drop.id,
          keepId: keepV.id,
          title: drop.title,
          onHand: drop.levels.reduce((s, l) => s + l.onHand, 0),
        })
      }
    }

    if (mergeIds.length === 0 && foldVariants.length === 0) continue
    plans.push({
      key,
      title,
      keepProductId: keep.id,
      mergeProductIds: mergeIds,
      foldVariants,
    })
  }
  return plans
}

async function foldVariant(keepId: string, dropId: string) {
  if (keepId === dropId) return
  const dropLevels = await prisma.inventoryLevel.findMany({ where: { variantId: dropId } })
  for (const lvl of dropLevels) {
    const keepLvl = await prisma.inventoryLevel.findUnique({
      where: { variantId_warehouseId: { variantId: keepId, warehouseId: lvl.warehouseId } },
    })
    if (keepLvl) {
      await prisma.inventoryLevel.update({
        where: { id: keepLvl.id },
        data: {
          onHand: keepLvl.onHand + lvl.onHand,
          reserved: keepLvl.reserved + lvl.reserved,
          reorderPoint: Math.max(keepLvl.reorderPoint, lvl.reorderPoint),
        },
      })
      await prisma.inventoryLevel.delete({ where: { id: lvl.id } })
    } else {
      await prisma.inventoryLevel.update({
        where: { id: lvl.id },
        data: { variantId: keepId },
      })
    }
  }
  await prisma.inventoryMovement.updateMany({ where: { variantId: dropId }, data: { variantId: keepId } })
  await prisma.productMapping.updateMany({ where: { variantId: dropId }, data: { variantId: keepId } })
  // Réécrit Order.lines[].variantId pointant vers la variante supprimée
  const dropTenant = await prisma.variant.findUnique({
    where: { id: keepId },
    select: { tenantId: true },
  })
  if (dropTenant) {
    const orders = await prisma.order.findMany({
      where: { tenantId: dropTenant.tenantId },
      select: { id: true, lines: true },
    })
    for (const o of orders) {
      if (!Array.isArray(o.lines)) continue
      let changed = false
      const next = (o.lines as Array<Record<string, unknown>>).map((line) => {
        if (line.variantId === dropId) {
          changed = true
          return { ...line, variantId: keepId, mappingStatus: 'MAPPED' }
        }
        return line
      })
      if (changed) {
        await prisma.order.update({
          where: { id: o.id },
          data: { lines: next },
        })
      }
    }
  }
  await prisma.variant.delete({ where: { id: dropId } })
}

async function applyPlan(plan: Plan) {
  const dropSet = new Set(plan.foldVariants.map((f) => f.dropId))
  const variants = await prisma.variant.findMany({
    where: { productId: { in: [plan.keepProductId, ...plan.mergeProductIds] } },
  })
  for (const v of variants) {
    if (dropSet.has(v.id)) continue
    if (v.productId !== plan.keepProductId) {
      await prisma.variant.update({ where: { id: v.id }, data: { productId: plan.keepProductId } })
    }
  }
  for (const f of plan.foldVariants) {
    await foldVariant(f.keepId, f.dropId)
  }
  for (const pid of plan.mergeProductIds) {
    await prisma.variant.updateMany({
      where: { productId: pid },
      data: { productId: plan.keepProductId },
    })
    await prisma.channelProduct.updateMany({
      where: { productId: pid },
      data: { productId: plan.keepProductId },
    })
    const left = await prisma.variant.count({ where: { productId: pid } })
    if (left === 0) await prisma.product.delete({ where: { id: pid } }).catch(() => undefined)
  }
}

async function rebuildChannelProducts(tenantId: string, dryRun: boolean) {
  const maps = await prisma.productMapping.findMany({
    where: {
      connection: { tenantId },
      externalProductId: { not: null },
      variantId: { not: null },
    },
    include: { variant: { select: { productId: true } } },
  })
  const seen = new Set<string>()
  let created = 0
  for (const m of maps) {
    if (!m.externalProductId || !m.variant) continue
    const extP = normalizeId(m.externalProductId)
    const key = `${m.connectionId}::${extP}`
    if (seen.has(key)) continue
    seen.add(key)
    const existing = await prisma.channelProduct.findUnique({
      where: {
        connectionId_externalProductId: {
          connectionId: m.connectionId,
          externalProductId: extP,
        },
      },
    })
    if (existing) continue
    created += 1
    if (!dryRun) {
      await prisma.channelProduct.create({
        data: {
          id: createHash('md5').update(key).digest('hex'),
          connectionId: m.connectionId,
          externalProductId: extP,
          productId: m.variant.productId,
        },
      })
    }
  }
  return created
}

async function main() {
  const { dryRun, tenantSlug } = parseArgs()
  const tenants = tenantSlug
    ? await prisma.tenant.findMany({ where: { slug: tenantSlug } })
    : await prisma.tenant.findMany()

  console.log(dryRun ? '=== DRY-RUN ===' : '=== APPLY ===')

  for (const tenant of tenants) {
    const before = await prisma.product.count({ where: { tenantId: tenant.id } })
    const plans = await planTenant(tenant.id)
    console.log(`\n[${tenant.slug}] ${plans.length} groupe(s) — ${before} products`)
    for (const plan of plans) {
      console.log(
        `  • ${plan.title} keep=${plan.keepProductId.slice(0, 12)}… merge=${plan.mergeProductIds.length} fold=${plan.foldVariants.length}`,
      )
      if (!dryRun) await applyPlan(plan)
    }
    const empty = await prisma.product.findMany({
      where: { tenantId: tenant.id, variants: { none: {} } },
      select: { id: true, title: true },
    })
    if (empty.length) {
      console.log(`  • empty products: ${empty.length}`)
      if (!dryRun) await prisma.product.deleteMany({ where: { id: { in: empty.map((e) => e.id) } } })
    }
    const cp = await rebuildChannelProducts(tenant.id, dryRun)
    console.log(`  • ChannelProduct to create: ${cp}`)
    const after = await prisma.product.count({ where: { tenantId: tenant.id } })
    console.log(`[${tenant.slug}] ${before} → ${dryRun ? before + ' (dry-run)' : after}`)
  }
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
