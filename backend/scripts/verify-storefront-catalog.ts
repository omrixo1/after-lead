/**
 * Vérifie les garanties d'intégrité du module Storefront Catalog (modèle a).
 * Crash-safe : tag __verify__ + cleanup en finally. VERIFY_ABORT_EARLY=1 simule un crash.
 */
import { BadRequestException, ConflictException } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { Prisma } from '@prisma/client'

import { AppModule } from '../src/app.module'
import { StorefrontProductsService } from '../src/storefront-catalog/products.service'
import { slugifyStorefrontHandle } from '../src/storefront-catalog/slugify-handle'
import { WebsiteChannelService } from '../src/websites/website-channel.service'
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
  prisma: PrismaService,
  websiteChannel: WebsiteChannelService,
  tracker: VerifyRunTracker,
): Promise<Record<string, boolean>> {
  const tenant = await prisma.tenant.findFirst({ orderBy: { createdAt: 'asc' } })
  if (!tenant) throw new Error('Aucun tenant en base — impossible de vérifier.')
  const otherTenant = await prisma.tenant.findFirst({
    where: { NOT: { id: tenant.id } },
    orderBy: { createdAt: 'asc' },
  })

  const stamp = tracker.stamp

  const verifyWebsite = await prisma.website.create({
    data: {
      tenantId: tenant.id,
      name: vTag(`SF catalog site ${stamp}`),
      subdomain: `sfc-${stamp}`.toLowerCase().slice(0, 48),
      status: 'PUBLISHED',
    },
  })
  tracker.trackWebsite(verifyWebsite.id)
  await websiteChannel.ensureChannelForWebsite(verifyWebsite)
  const websiteId = verifyWebsite.id

  const item = await prisma.inventoryItem.create({
    data: {
      tenantId: tenant.id,
      designation: vTag(`SF verify ${stamp}`),
      sku: vSku('SFV', stamp).slice(0, 64),
      quantityInternal: 0,
    },
  })
  tracker.trackInventoryItem(item.id)

  const channelItem = await prisma.inventoryItem.create({
    data: {
      tenantId: tenant.id,
      designation: vTag(`SF channel ${stamp}`),
      sku: vSku('SFC', stamp).slice(0, 64),
      quantityInternal: 0,
    },
  })
  tracker.trackInventoryItem(channelItem.id)
  await prisma.channelProductMapping.create({
    data: {
      tenantId: tenant.id,
      inventoryItemId: channelItem.id,
      channelType: 'SHOPIFY',
      sourceVariantId: vTag(`shopify-var-${stamp}`),
      channelSku: vSku('SHP', stamp),
      channelName: vTag('Synced from Shopify'),
      isActive: true,
    },
  })

  const manualMappedItem = await prisma.inventoryItem.create({
    data: {
      tenantId: tenant.id,
      designation: vTag(`SF manual map ${stamp}`),
      sku: vSku('SFM', stamp).slice(0, 64),
      quantityInternal: 0,
    },
  })
  tracker.trackInventoryItem(manualMappedItem.id)
  await prisma.channelProductMapping.create({
    data: {
      tenantId: tenant.id,
      inventoryItemId: manualMappedItem.id,
      channelType: 'MANUAL',
      sourceVariantId: manualMappedItem.id,
      isActive: true,
    },
  })

  const warehouse = await prisma.warehouse.findFirst({ where: { tenantId: tenant.id } })
  if (warehouse) {
    await prisma.inventoryLevel.upsert({
      where: {
        inventoryItemId_warehouseId: {
          inventoryItemId: item.id,
          warehouseId: warehouse.id,
        },
      },
      create: {
        tenantId: tenant.id,
        inventoryItemId: item.id,
        warehouseId: warehouse.id,
        quantityInternal: 7,
        quantityReserved: 2,
      },
      update: {
        quantityInternal: 7,
        quantityReserved: 2,
      },
    })
  }

  if (process.env.VERIFY_ABORT_EARLY === '1') {
    throw new Error(VERIFY_ABORT_SENTINEL)
  }

  let foreignRejected = false
  if (otherTenant) {
    const foreignItem = await prisma.inventoryItem.create({
      data: {
        tenantId: otherTenant.id,
        designation: vTag('Foreign SF item'),
        sku: vSku('FRN', stamp).slice(0, 64),
      },
    })
    tracker.trackInventoryItem(foreignItem.id)
    try {
      await products.createProduct(tenant.id, {
        websiteId,
        inventoryItemId: foreignItem.id,
        title: vTag('Should fail'),
        salePrice: 10,
      })
    } catch (e) {
      foreignRejected = e instanceof BadRequestException
    }
  } else {
    try {
      await products.createProduct(tenant.id, {
        websiteId,
        inventoryItemId: 'nonexistent-item-id',
        title: vTag('Should fail'),
        salePrice: 10,
      })
    } catch (e) {
      foreignRejected = e instanceof BadRequestException
    }
  }

  const picker = await products.listInventoryPicker(tenant.id, { limit: 500 })
  const pickerIds = new Set(picker.data.map((r) => r.id))
  const nativeInPicker = pickerIds.has(item.id)
  const channelItemInPicker = pickerIds.has(channelItem.id)
  const channelPickerRow = picker.data.find((r) => r.id === channelItem.id)
  const channelItemShopifyBadge =
    channelPickerRow?.externalChannelLabels?.includes('Shopify') === true
  const manualMappingStillInPicker = pickerIds.has(manualMappedItem.id)

  const channelListing = await products.createProduct(tenant.id, {
    websiteId,
    inventoryItemId: channelItem.id,
    title: vTag('Channel pooled listing'),
    salePrice: 19,
    status: 'DRAFT',
  })
  tracker.trackStorefrontProduct(channelListing.id)

  const listing = await products.createProduct(tenant.id, {
    websiteId,
    inventoryItemId: item.id,
    title: vTag('Verify listing'),
    salePrice: 29.5,
    status: 'DRAFT',
  })
  tracker.trackStorefrontProduct(listing.id)

  const listed = await products.listProducts(tenant.id, { limit: 200 })
  const row = listed.data.find((p) => p.id === listing.id)
  const liveStockOk = row != null && row.stockQty === 5 && row.inStock === true

  const levelsBefore = await prisma.inventoryLevel.count({
    where: { inventoryItemId: item.id },
  })

  let duplicateRejected = false
  try {
    await products.createProduct(tenant.id, {
      websiteId,
      inventoryItemId: item.id,
      title: vTag('Duplicate listing'),
      salePrice: 11,
    })
  } catch (e) {
    duplicateRejected = e instanceof ConflictException
  }

  const levelsAfter = await prisma.inventoryLevel.count({
    where: { inventoryItemId: item.id },
  })
  const movementCount = await prisma.inventoryMovement.count({
    where: { inventoryItemId: item.id },
  })

  const nativeProduct = await products.createProduct(tenant.id, {
    websiteId,
    createInventory: {
      designation: vTag(`Native provision ${stamp}`),
      openingQty: 12,
    },
    title: vTag('Native storefront product'),
    salePrice: 42.5,
    status: 'PUBLISHED',
  })
  tracker.trackStorefrontProduct(nativeProduct.id)
  tracker.trackInventoryItem(nativeProduct.inventoryItemId)

  const nativeLevel = await prisma.inventoryLevel.findFirst({
    where: { inventoryItemId: nativeProduct.inventoryItemId },
  })
  const nativeMovement = await prisma.inventoryMovement.findFirst({
    where: {
      inventoryItemId: nativeProduct.inventoryItemId,
      movementType: 'INBOUND',
    },
  })
  const pickerAfterNative = await products.listInventoryPicker(tenant.id, { limit: 500 })
  const nativeInPickerAfter = pickerAfterNative.data.some(
    (row) => row.id === nativeProduct.inventoryItemId,
  )

  const rollbackTitle = vTag(`Rollback native product ${stamp}`)
  const rollbackHandle = slugifyStorefrontHandle(rollbackTitle)
  const blockerItem = await prisma.inventoryItem.create({
    data: {
      tenantId: tenant.id,
      designation: vTag('Blocker item'),
      sku: vSku('BLK', stamp).slice(0, 64),
    },
  })
  tracker.trackInventoryItem(blockerItem.id)
  const blockerProduct = await prisma.storefrontProduct.create({
    data: {
      tenantId: tenant.id,
      websiteId,
      inventoryItemId: blockerItem.id,
      title: vTag('Blocker listing'),
      handle: rollbackHandle,
      salePrice: new Prisma.Decimal(1),
      status: 'DRAFT',
    },
  })
  tracker.trackStorefrontProduct(blockerProduct.id)

  let rollbackRejected = false
  try {
    await products.createProduct(tenant.id, {
      websiteId,
      createInventory: { openingQty: 3 },
      title: rollbackTitle,
      handle: rollbackHandle,
      salePrice: 15,
    })
  } catch (e) {
    rollbackRejected = e instanceof ConflictException
  }
  const rollbackOrphanCount = await prisma.inventoryItem.count({
    where: { tenantId: tenant.id, designation: rollbackTitle },
  })

  const nativeOriginOnCreate = nativeProduct.origin === 'NATIVE'
  const linkedOriginOnCreate = listing.origin === 'LINKED'

  const nativeForDelete = await products.createProduct(tenant.id, {
    websiteId,
    createInventory: {
      designation: vTag(`Native delete ${stamp}`),
      openingQty: 2,
    },
    title: vTag('Native delete product'),
    salePrice: 11,
  })
  tracker.trackStorefrontProduct(nativeForDelete.id)
  tracker.trackInventoryItem(nativeForDelete.inventoryItemId)

  await products.deleteProduct(tenant.id, nativeForDelete.id, { deleteInventory: true })
  tracker.storefrontProductIds.delete(nativeForDelete.id)
  tracker.inventoryItemIds.delete(nativeForDelete.inventoryItemId)

  const nativeDeletedFromDb =
    (await prisma.inventoryItem.findUnique({
      where: { id: nativeForDelete.inventoryItemId },
    })) == null
  const nativeGoneFromPicker = !(await products.listInventoryPicker(tenant.id, { limit: 500 }))
    .data.some((row) => row.id === nativeForDelete.inventoryItemId)

  await products.deleteProduct(tenant.id, listing.id, { deleteInventory: true })
  tracker.storefrontProductIds.delete(listing.id)

  const linkedItemStillInDb =
    (await prisma.inventoryItem.findUnique({ where: { id: item.id } })) != null
  const linkedStillInPicker = (await products.listInventoryPicker(tenant.id, { limit: 500 }))
    .data.some((row) => row.id === item.id)

  return {
    foreignInventoryItemIdRejected: foreignRejected,
    nativeItemInPicker: nativeInPicker,
    channelItemInPicker: channelItemInPicker,
    channelItemShopifyBadge,
    manualMappingStillInPicker,
    channelInventoryItemLinkable: channelListing.inventoryItemId === channelItem.id,
    liveStockFromInventoryLevel: liveStockOk,
    noInventoryLevelWrites: levelsBefore === levelsAfter,
    noInventoryMovements: movementCount === 0,
    oneListingPerItemEnforced: duplicateRejected,
    nativeCreatesInventoryLevel: nativeLevel != null && nativeLevel.quantityInternal === 12,
    nativeCreatesInboundMovement: nativeMovement != null,
    nativeLinkedStorefrontProduct: nativeProduct.inventoryItemId.length > 0,
    nativeAppearsInPicker: nativeInPickerAfter,
    nativeSellablePublished: nativeProduct.status === 'PUBLISHED' && nativeProduct.inStock,
    nativeCreateRollsBackOnListingFailure:
      rollbackRejected && rollbackOrphanCount === 0,
    nativeOriginOnCreate,
    linkedOriginOnCreate,
    nativeDeleteRemovesInventoryItem: nativeDeletedFromDb && nativeGoneFromPicker,
    linkedDeleteKeepsInventoryItem: linkedItemStillInDb && linkedStillInPicker,
  }
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] })
  const products = app.get(StorefrontProductsService)
  const prisma = app.get(PrismaService)
  const tracker = new VerifyRunTracker()

  let checks: Record<string, boolean> = {}
  let failed = false

  try {
    const websiteChannel = app.get(WebsiteChannelService)
    checks = await runChecks(products, prisma, websiteChannel, tracker)
    if (!Object.values(checks).every(Boolean)) failed = true
  } catch (err) {
    if (!isVerifyAbort(err)) {
      // eslint-disable-next-line no-console
      console.error(err)
      failed = true
    }
  } finally {
    const cleanup = await tracker.cleanup(prisma)
    if (process.env.VERIFY_ABORT_EARLY === '1') {
      // eslint-disable-next-line no-console
      console.log(JSON.stringify({ abortedEarly: true, cleanup }, null, 2))
    }
    await app.close()
  }

  if (process.env.VERIFY_ABORT_EARLY !== '1') {
    // eslint-disable-next-line no-console
    console.log(JSON.stringify(checks, null, 2))
    if (failed) process.exitCode = 1
  }
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err)
  process.exitCode = 1
})
