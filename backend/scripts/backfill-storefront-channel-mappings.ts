/**
 * Backfill des ChannelProductMapping MANUAL pour fiches vitrine déjà publiées.
 */
import { NestFactory } from '@nestjs/core'

import { AppModule } from '../src/app.module'
import { StorefrontProductsService } from '../src/storefront-catalog/products.service'
import { PrismaService } from '../src/prisma/prisma.service'

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] })
  const products = app.get(StorefrontProductsService)
  const prisma = app.get(PrismaService)

  const tenants = await prisma.tenant.findMany({ select: { id: true } })
  let total = 0
  for (const { id } of tenants) {
    const r = await products.backfillWebsiteChannelMappings(id)
    total += r.mappingsEnsured
    if (r.mappingsEnsured > 0) {
      console.log(`tenant ${id}: ${r.mappingsEnsured} mapping(s)`)
    }
  }

  console.log(JSON.stringify({ tenants: tenants.length, mappingsEnsured: total }))
  await app.close()
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
