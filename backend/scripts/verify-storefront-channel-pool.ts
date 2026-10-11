/**
 * Vérifie le modèle pool universel + canal vitrine par site (mappings à la publication).
 */
import { HttpException } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { Prisma } from '@prisma/client'

import { AppModule } from '../src/app.module'
import { StorefrontCheckoutService } from '../src/storefront-checkout/storefront-checkout.service'
import { StorefrontProductsService } from '../src/storefront-catalog/products.service'
import { WebsiteChannelService, websiteStorefrontShopDomain } from '../src/websites/website-channel.service'
import { PrismaService } from '../src/prisma/prisma.service'
import {
  VERIFY_ABORT_SENTINEL,
  VerifyRunTracker,
  isVerifyAbort,
  vSku,
  vTag,
} from './lib/verify-run'

async function runChecks(
  products: StorefrontProductsService,
  checkout: StorefrontCheckoutService,
  prisma: PrismaService,
  websiteChannel: WebsiteChannelService,
  tracker: VerifyRunTracker,
): Promise<Record<string, boolean>> {
  const tenant = await prisma.tenant.findFirst({ orderBy: { createdAt: 'asc' } })
  if (!tenant) throw new Error('Aucun tenant en base.')

  const stamp = tracker.stamp
  const pooledItem = await prisma.inventoryItem.create({
    data: {
      tenantId: tenant.id,
      designation: vTag(`Pool item ${stamp}`),
      sku: vSku('POOL', stamp).slice(0, 64),
      quantityInternal: 0,
    },
  })
  tracker.trackInventoryItem(pooledItem.id)

  const websiteA = await prisma.website.create({
    data: {
      tenantId: tenant.id,
      name: vTag(`Site A ${stamp}`),
      subdomain: `va-${stamp}`.toLowerCase().slice(0, 48),
      status: 'PUBLISHED',
    },
  })
  tracker.trackWebsite(websiteA.id)
  const channelA = await websiteChannel.ensureChannelForWebsite(websiteA)

  const websiteB = await prisma.website.create({
    data: {
      tenantId: tenant.id,
      name: vTag(`Site B ${stamp}`),
      subdomain: `vb-${stamp}`.toLowerCase().slice(0, 48),
      status: 'PUBLISHED',
    },
  })
  tracker.trackWebsite(websiteB.id)
  const channelB = await websiteChannel.ensureChannelForWebsite(websiteB)

  const warehouse = await prisma.warehouse.findFirst({ where: { tenantId: tenant.id } })
  if (warehouse) {
    await prisma.inventoryLevel.upsert({
      where: {
        inventoryItemId_warehouseId: {
          inventoryItemId: pooledItem.id,
          warehouseId: warehouse.id,
        },
      },
      create: {
        tenantId: tenant.id,
        inventoryItemId: pooledItem.id,
        warehouseId: warehouse.id,
        quantityInternal: 5,
        quantityReserved: 1,
      },
      update: { quantityInternal: 5, quantityReserved: 1 },
    })
  }

  const productA = await products.createProduct(tenant.id, {
    websiteId: websiteA.id,
    inventoryItemId: pooledItem.id,
    title: vTag(`Listing A ${stamp}`),
    salePrice: 25,
    status: 'PUBLISHED',
  })
  tracker.trackStorefrontProduct(productA.id)

  const productB = await products.createProduct(tenant.id, {
    websiteId: websiteB.id,
    inventoryItemId: pooledItem.id,
    title: vTag(`Listing B ${stamp}`),
    salePrice: 27,
    status: 'PUBLISHED',
  })
  tracker.trackStorefrontProduct(productB.id)

  const mappingA = await prisma.channelProductMapping.findUnique({
    where: {
      channelIntegrationId_sourceVariantId: {
        channelIntegrationId: channelA,
        sourceVariantId: productA.id,
      },
    },
  })
  const mappingB = await prisma.channelProductMapping.findUnique({
    where: {
      channelIntegrationId_sourceVariantId: {
        channelIntegrationId: channelB,
        sourceVariantId: productB.id,
      },
    },
  })

  const twoSitesSamePool =
    mappingA?.isActive === true &&
    mappingB?.isActive === true &&
    mappingA.inventoryItemId === pooledItem.id &&
    mappingB.inventoryItemId === pooledItem.id &&
    mappingA.channelIntegrationId !== mappingB.channelIntegrationId

  await products.updateProduct(tenant.id, productA.id, { status: 'DRAFT' })
  const mappingAInactive = await prisma.channelProductMapping.findUnique({
    where: {
      channelIntegrationId_sourceVariantId: {
        channelIntegrationId: channelA,
        sourceVariantId: productA.id,
      },
    },
  })
  await products.updateProduct(tenant.id, productA.id, { status: 'PUBLISHED' })

  let checkoutRejected = false
  try {
    await checkout.checkout(
      {
        tenantId: tenant.id,
        websiteId: websiteA.id,
        subdomain: websiteA.subdomain,
      },
      {
        customer: {
          name: 'Verify Pool',
          phone: '+21620123456',
          email: 'verify@example.com',
          address: '1 rue test',
          city: 'Tunis',
        },
        items: [{ storefrontProductId: productA.id, qty: 10 }],
      },
    )
  } catch (e) {
    checkoutRejected = e instanceof HttpException
  }

  if (process.env.VERIFY_ABORT_EARLY === '1') {
    throw new Error(VERIFY_ABORT_SENTINEL)
  }

  return {
    twoWebsitesListSamePooledItem: twoSitesSamePool,
    publishCreatesWebsiteMapping: mappingA != null && mappingB != null,
    unpublishDeactivatesMapping: mappingAInactive?.isActive === false,
    checkoutRejectsInsufficientPool: checkoutRejected,
  }
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] })
  const products = app.get(StorefrontProductsService)
  const checkout = app.get(StorefrontCheckoutService)
  const prisma = app.get(PrismaService)
  const websiteChannel = app.get(WebsiteChannelService)
  const tracker = new VerifyRunTracker()

  let checks: Record<string, boolean> = {}
  let failed = false

  try {
    checks = await runChecks(products, checkout, prisma, websiteChannel, tracker)
    if (!Object.values(checks).every(Boolean)) failed = true
  } catch (err) {
    if (!isVerifyAbort(err)) {
      console.error(err)
      failed = true
    }
  } finally {
    await tracker.cleanup(prisma)
    await app.close()
  }

  if (process.env.VERIFY_ABORT_EARLY !== '1') {
    console.log(JSON.stringify(checks, null, 2))
    if (failed) process.exitCode = 1
  }
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
