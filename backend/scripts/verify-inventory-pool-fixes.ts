/**
 * Vérifie les 3 correctifs pool inventaire :
 * 1) pas de faux « en stock » via miroir legacy InventoryItem
 * 2) création native multi-entrepôt via INBOUND par entrepôt
 * 3) checkout vitrine aligné sur résolution d’entrepôt (pas agrégat pool)
 */
import { HttpException } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'

import { AppModule } from '../src/app.module'
import { InventoryService } from '../src/inventory/inventory.service'
import { StorefrontCheckoutService } from '../src/storefront-checkout/storefront-checkout.service'
import { StorefrontProductsService } from '../src/storefront-catalog/products.service'
import { WebsiteChannelService } from '../src/websites/website-channel.service'
import { PrismaService } from '../src/prisma/prisma.service'
import {
  VERIFY_ABORT_SENTINEL,
  VerifyRunTracker,
  isVerifyAbort,
  vSku,
  vTag,
} from './lib/verify-run'

async function ensureTwoWarehouses(
  prisma: PrismaService,
  tenantId: string,
  stamp: number,
  tracker: VerifyRunTracker,
) {
  const existing = await prisma.warehouse.findMany({
    where: { tenantId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  })
  if (existing.length >= 2) {
    return { warehouseA: existing[0]!, warehouseB: existing[1]! }
  }

  const warehouseA =
    existing[0] ??
    (await prisma.warehouse.create({
      data: {
        tenantId,
        name: vTag(`WH-A ${stamp}`),
        isDefault: true,
      },
    }))
  tracker.trackWarehouse(warehouseA.id)

  const warehouseB = await prisma.warehouse.create({
    data: {
      tenantId,
      name: vTag(`WH-B ${stamp}`),
      isDefault: false,
    },
  })
  tracker.trackWarehouse(warehouseB.id)

  return { warehouseA, warehouseB }
}

async function runChecks(
  inventory: InventoryService,
  checkout: StorefrontCheckoutService,
  products: StorefrontProductsService,
  prisma: PrismaService,
  websiteChannel: WebsiteChannelService,
  tracker: VerifyRunTracker,
): Promise<Record<string, boolean>> {
  const tenant = await prisma.tenant.findFirst({ orderBy: { createdAt: 'asc' } })
  if (!tenant) throw new Error('Aucun tenant en base.')

  const stamp = tracker.stamp
  const { warehouseA, warehouseB } = await ensureTwoWarehouses(
    prisma,
    tenant.id,
    stamp,
    tracker,
  )

  // —— (1) Miroir legacy stale → rupture ——
  const staleItem = await prisma.inventoryItem.create({
    data: {
      tenantId: tenant.id,
      designation: vTag(`Stale legacy ${stamp}`),
      sku: vSku('STALE', stamp).slice(0, 64),
      quantityInternal: 50,
      quantityReserved: 0,
    },
  })
  tracker.trackInventoryItem(staleItem.id)

  await prisma.channelProductMapping.create({
    data: {
      tenantId: tenant.id,
      channelType: 'MANUAL',
      sourceVariantId: 'fake-variant-stale',
      inventoryItemId: staleItem.id,
      isActive: true,
      channelSku: staleItem.sku,
    },
  })
  const staleCheckMapped = await inventory.checkStockAvailability(
    {
      id: 'verify-stale-mapped',
      tenantId: tenant.id,
      warehouseId: null,
      lineItems: [
        {
          sourceVariantId: 'fake-variant-stale',
          quantity: 1,
          sku: staleItem.sku,
        },
      ],
      rawPayload: null,
      channelIntegration: { type: 'MANUAL', id: 'n/a', tenantId: tenant.id },
    } as unknown as Parameters<InventoryService['checkStockAvailability']>[0],
    tenant.id,
  )

  const staleLegacyDoesNotBypass = staleCheckMapped.ok === false

  // —— (2) Création native multi-entrepôt ——
  const website = await prisma.website.create({
    data: {
      tenantId: tenant.id,
      name: vTag(`WH create ${stamp}`),
      subdomain: `whc-${stamp}`.toLowerCase().slice(0, 48),
      status: 'PUBLISHED',
    },
  })
  tracker.trackWebsite(website.id)
  await websiteChannel.ensureChannelForWebsite(website)

  const nativeProduct = await products.createProduct(tenant.id, {
    websiteId: website.id,
    title: vTag(`Multi WH native ${stamp}`),
    salePrice: 19,
    status: 'DRAFT',
    createInventory: {
      designation: vTag(`Multi WH item ${stamp}`),
      openingQty: 7,
      openingStockByWarehouse: [
        { warehouseId: warehouseA.id, qty: 3 },
        { warehouseId: warehouseB.id, qty: 4 },
      ],
    },
  })
  tracker.trackStorefrontProduct(nativeProduct.id)

  const levels = await prisma.inventoryLevel.findMany({
    where: { inventoryItemId: nativeProduct.inventoryItemId },
    select: { warehouseId: true, quantityInternal: true },
  })
  const levelA = levels.find((l) => l.warehouseId === warehouseA.id)
  const levelB = levels.find((l) => l.warehouseId === warehouseB.id)
  const multiWarehouseInboundCorrect =
    levelA?.quantityInternal === 3 && levelB?.quantityInternal === 4

  // —— (3) Checkout : agrégat pool 4 mais aucun entrepôt ne couvre qty 3 ——
  const splitItem = await prisma.inventoryItem.create({
    data: {
      tenantId: tenant.id,
      designation: vTag(`Split WH ${stamp}`),
      sku: vSku('SPL', stamp).slice(0, 64),
      quantityInternal: 99,
    },
  })
  tracker.trackInventoryItem(splitItem.id)
  await prisma.inventoryLevel.create({
    data: {
      tenantId: tenant.id,
      inventoryItemId: splitItem.id,
      warehouseId: warehouseA.id,
      quantityInternal: 2,
      quantityReserved: 0,
    },
  })
  await prisma.inventoryLevel.create({
    data: {
      tenantId: tenant.id,
      inventoryItemId: splitItem.id,
      warehouseId: warehouseB.id,
      quantityInternal: 2,
      quantityReserved: 0,
    },
  })

  const splitProduct = await products.createProduct(tenant.id, {
    websiteId: website.id,
    inventoryItemId: splitItem.id,
    title: vTag(`Split prod ${stamp}`),
    salePrice: 15,
    status: 'PUBLISHED',
  })
  tracker.trackStorefrontProduct(splitProduct.id)

  let checkoutResolvableRejected = false
  try {
    await checkout.checkout(
      {
        tenantId: tenant.id,
        websiteId: website.id,
        subdomain: website.subdomain,
      },
      {
        customer: {
          name: 'Verify Split WH',
          phone: '+21620999888',
          email: 'split-wh@example.com',
          address: '1 rue test',
          city: 'Tunis',
        },
        items: [{ storefrontProductId: splitProduct.id, qty: 3 }],
      },
    )
  } catch (e) {
    checkoutResolvableRejected = e instanceof HttpException
  }

  const aggregateWouldPass = 2 + 2 >= 3
  const checkoutMatchesConfirmationResolution =
    checkoutResolvableRejected && aggregateWouldPass

  if (process.env.VERIFY_ABORT_EARLY === '1') {
    throw new Error(VERIFY_ABORT_SENTINEL)
  }

  return {
    staleLegacyDoesNotBypass,
    multiWarehouseInboundCorrect,
    checkoutMatchesConfirmationResolution,
  }
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] })
  const inventory = app.get(InventoryService)
  const checkout = app.get(StorefrontCheckoutService)
  const products = app.get(StorefrontProductsService)
  const prisma = app.get(PrismaService)
  const websiteChannel = app.get(WebsiteChannelService)
  const tracker = new VerifyRunTracker()

  let checks: Record<string, boolean> = {}
  let failed = false

  try {
    checks = await runChecks(inventory, checkout, products, prisma, websiteChannel, tracker)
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
