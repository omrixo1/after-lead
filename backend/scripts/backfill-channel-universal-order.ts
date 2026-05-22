import 'dotenv/config'

import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

type BackfillOptions = {
  dryRun: boolean
  limit: number | null
}

function parseArgs(): BackfillOptions {
  const args = new Set(process.argv.slice(2))
  const limitArg = process.argv.find((a) => a.startsWith('--limit='))
  const parsedLimit = limitArg ? Number.parseInt(limitArg.split('=')[1] ?? '', 10) : NaN
  return {
    dryRun: !args.has('--write'),
    limit: Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : null,
  }
}

async function backfillChannelIntegrations(options: BackfillOptions): Promise<number> {
  const stores = await prisma.shopifyStore.findMany({
    where: { tenantId: { not: null } },
    orderBy: { createdAt: 'asc' },
  })
  let count = 0
  for (const store of stores) {
    const payload = {
      tenantId: store.tenantId!,
      type: 'SHOPIFY' as const,
      name: store.storeName?.trim() || store.shopDomain,
      shopDomain: store.shopDomain,
      accessToken: store.accessToken,
      status: store.isActive ? 'CONNECTED' : 'DISCONNECTED',
      lastSyncAt: null,
      config: { migratedFromShopifyStoreId: store.id },
    }
    if (!options.dryRun) {
      await prisma.channelIntegration.upsert({
        where: {
          tenantId_type_shopDomain: {
            tenantId: payload.tenantId,
            type: payload.type,
            shopDomain: payload.shopDomain,
          },
        },
        create: payload,
        update: {
          name: payload.name,
          accessToken: payload.accessToken,
          status: payload.status,
          config: payload.config,
        },
      })
    }
    count += 1
  }
  return count
}

async function backfillUniversalOrders(_options: BackfillOptions): Promise<number> {
  console.warn(
    '[backfill] Table ShopifyOrderArchive supprimée — étape commandes archives ignorée (données déjà dans UniversalOrder si migrées).',
  )
  return 0
}

async function main() {
  const options = parseArgs()
  console.log(`Backfill start (dryRun=${options.dryRun}${options.limit ? `, limit=${options.limit}` : ''})`)
  const channels = await backfillChannelIntegrations(options)
  const orders = await backfillUniversalOrders(options)
  console.log(`ChannelIntegration processed: ${channels}`)
  console.log(`UniversalOrder processed: ${orders}`)
  console.log(options.dryRun ? 'Dry run complete. Use --write to persist changes.' : 'Write run complete.')
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
