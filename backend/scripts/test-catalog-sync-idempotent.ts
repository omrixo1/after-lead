/**
 * Sync catalogue × N avec import stock — vérifie counts idempotents.
 *   npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/test-catalog-sync-idempotent.ts [--times=3] [--tenant=vea]
 */
import { NestFactory } from '@nestjs/core'
import { PrismaClient } from '@prisma/client'

import { AppModule } from '../src/app.module'
import { ShopifyCatalogSyncService } from '../src/inventory/shopify-catalog-sync.service'
import { CatalogCompareService } from '../src/inventory/catalog-compare.service'

async function main() {
  const times = Number(process.argv.find((a) => a.startsWith('--times='))?.split('=')[1] ?? 3)
  const tenantSlug =
    process.argv.find((a) => a.startsWith('--tenant='))?.split('=')[1] ?? 'vea'
  const importStock = !process.argv.includes('--no-stock')

  const prisma = new PrismaClient()
  const tenant = await prisma.tenant.findFirst({ where: { slug: tenantSlug } })
  if (!tenant) throw new Error(`tenant ${tenantSlug} introuvable`)
  const conn = await prisma.appConnection.findFirst({
    where: { tenantId: tenant.id, provider: 'shopify' },
  })
  if (!conn) throw new Error('connexion shopify introuvable')

  const beforeP = await prisma.product.count({ where: { tenantId: tenant.id } })
  const beforeV = await prisma.variant.count({ where: { tenantId: tenant.id } })
  console.log(`BEFORE products=${beforeP} variants=${beforeV} importStock=${importStock}`)

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] })
  const sync = app.get(ShopifyCatalogSyncService)
  const compare = app.get(CatalogCompareService)

  for (let i = 1; i <= times; i++) {
    const res = await sync.importConnection(conn, { importChannelStock: importStock })
    const p = await prisma.product.count({ where: { tenantId: tenant.id } })
    const v = await prisma.variant.count({ where: { tenantId: tenant.id } })
    console.log(
      `SYNC ${i}/${times}: shopifyProducts=${res.products} shopifyVariants=${res.variants} stockImported=${res.stockImported} → AL products=${p} variants=${v}`,
    )
  }

  const afterP = await prisma.product.count({ where: { tenantId: tenant.id } })
  const afterV = await prisma.variant.count({ where: { tenantId: tenant.id } })

  const complete = await prisma.product.findFirst({
    where: { tenantId: tenant.id, title: 'The Complete Snowboard' },
    include: { variants: { include: { levels: true } } },
  })
  const liquid = await prisma.product.findFirst({
    where: { tenantId: tenant.id, title: 'The Collection Snowboard: Liquid' },
    include: { variants: { include: { levels: true } } },
  })
  const multi = await prisma.product.findFirst({
    where: { tenantId: tenant.id, title: 'The Multi-location Snowboard' },
    include: { variants: { include: { levels: true } } },
  })

  const sum = (pr: typeof complete) =>
    pr?.variants.reduce((s, v) => s + (v.levels[0]?.onHand ?? 0), 0) ?? null

  console.log('\n=== RESULT ===')
  console.log({
    before: { products: beforeP, variants: beforeV },
    after: { products: afterP, variants: afterV },
    complete: { count: complete ? 1 : 0, variants: complete?.variants.length, onHand: sum(complete) },
    liquid: { onHand: sum(liquid) },
    multi: { onHand: sum(multi) },
  })

  const cmp = await compare.compareConnection(conn)
  console.log(
    `COMPARE mismatches=${cmp.mismatches} missing=${cmp.missingInAfterLead} untracked=${cmp.untracked}`,
  )
  const highlights = cmp.rows.filter((r) =>
    ['The Complete Snowboard', 'The Collection Snowboard: Liquid', 'The Multi-location Snowboard'].includes(
      r.productTitle,
    ),
  )
  for (const h of highlights) {
    console.log(
      `  ${h.productTitle} / ${h.variantTitle}: shopify=${h.shopifyAvailable} al=${h.afterLeadOnHand} Δ=${h.delta} ${h.note ?? ''}`,
    )
  }

  await app.close()
  await prisma.$disconnect()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
