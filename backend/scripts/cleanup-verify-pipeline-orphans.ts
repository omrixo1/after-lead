/**
 * Nettoyage one-off des orphelins laissés par verify-storefront-cod-pipeline.ts (runs crashés).
 * Usage :
 *   npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/cleanup-verify-pipeline-orphans.ts
 *   npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/cleanup-verify-pipeline-orphans.ts --dry-run
 */
import { NestFactory } from '@nestjs/core'

import { AppModule } from '../src/app.module'
import { PrismaService } from '../src/prisma/prisma.service'
import {
  collectVerifyOrphans,
  deleteVerifyOrphans,
} from './lib/verify-run'

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] })
  const prisma = app.get(PrismaService)

  const orphans = await collectVerifyOrphans(prisma)

  const summary = {
    dryRun,
    pipelineMappingOrphans: orphans.pipelineMappingOrphans,
    channelProductMappings: orphans.channelProductMappings,
    itemMovements: orphans.itemMovements,
    inventoryItems: orphans.inventoryItems,
    inventoryLevels: orphans.inventoryLevels,
    storefrontProducts: orphans.storefrontProducts,
    websites: orphans.websites,
    channelIntegrations: orphans.channelIntegrations,
    manualCodOrders: orphans.manualCodOrders,
    codOrderConfirmations: orphans.codOrderConfirmations,
    warehouses: orphans.warehouses,
    users: orphans.users,
    roles: orphans.roles,
    hrTasks: orphans.hrTasks,
    fulfillmentConfigs: orphans.fulfillmentConfigs,
    universalOrders: orphans.universalOrders,
    packPickOrders: orphans.packPickOrders,
    inventoryMovements: orphans.inventoryMovements,
    hrTaskEarnings: orphans.hrTaskEarnings,
    storefrontCheckoutIdempotency: orphans.storefrontCheckoutIdempotency,
  }

  // eslint-disable-next-line no-console
  console.log(JSON.stringify(summary, null, 2))

  const totalRows = Object.values(orphans).reduce((n, rows) => n + rows.length, 0)
  if (totalRows === 0) {
    // eslint-disable-next-line no-console
    console.log('Aucun orphelin verify détecté — rien à supprimer.')
    await app.close()
    return
  }

  if (dryRun) {
    // eslint-disable-next-line no-console
    console.log(`[dry-run] ${totalRows} enregistrement(s) seraient supprimés. Relancez sans --dry-run.`)
    await app.close()
    return
  }

  const deleted = await deleteVerifyOrphans(prisma, orphans)
  // eslint-disable-next-line no-console
  console.log('Suppression terminée:', JSON.stringify(deleted, null, 2))

  const remaining = await collectVerifyOrphans(prisma)
  const remainingCount = Object.values(remaining).reduce((n, rows) => n + rows.length, 0)
  if (remainingCount > 0) {
    // eslint-disable-next-line no-console
    console.error(`Attention: ${remainingCount} enregistrement(s) verify encore présents.`)
    process.exitCode = 1
  }

  const tenantId = orphans.inventoryItems[0]?.tenantId
  if (tenantId) {
    const { StorefrontProductsService } = await import(
      '../src/storefront-catalog/products.service'
    )
    const products = app.get(StorefrontProductsService)
    const picker = await products.listInventoryPicker(tenantId, { limit: 500 })
    const pipelineInPicker = picker.data.filter(
      (row) => row.designation === 'Produit pipeline',
    )
    // eslint-disable-next-line no-console
    console.log(
      'Picker après cleanup — « Produit pipeline »:',
      pipelineInPicker.length === 0 ? 'aucun' : pipelineInPicker,
    )
    if (pipelineInPicker.length > 0) process.exitCode = 1
  }

  await app.close()
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err)
  process.exitCode = 1
})
