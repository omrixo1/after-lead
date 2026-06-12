/**
 * E2E vitrine → table Confirmation → confirmation agent → pack&pick / stock / HR.
 * Crash-safe : tag __verify__ + cleanup en finally. VERIFY_ABORT_EARLY=1 simule un crash.
 */
import { NestFactory } from '@nestjs/core'
import { Prisma } from '@prisma/client'

import { AppModule } from '../src/app.module'
import { PrismaService } from '../src/prisma/prisma.service'
import type { StorefrontPublicContext } from '../src/storefront-public/storefront-public.context'
import { StorefrontCheckoutService } from '../src/storefront-checkout/storefront-checkout.service'
import { ShopifyService } from '../src/shopify/shopify.service'
import { WebsiteChannelService, websiteStorefrontShopDomain } from '../src/websites/website-channel.service'
import {
  VERIFY_ABORT_SENTINEL,
  VerifyRunTracker,
  isVerifyAbort,
  vEmail,
  vRoleSlug,
  vSku,
  vSubdomain,
  vTag,
} from './lib/verify-run'

async function runChecks(
  prisma: PrismaService,
  checkoutSvc: StorefrontCheckoutService,
  shopify: ShopifyService,
  websiteChannel: WebsiteChannelService,
  tracker: VerifyRunTracker,
): Promise<Record<string, boolean>> {
  const tenant = await prisma.tenant.findFirst({ orderBy: { createdAt: 'asc' } })
  if (!tenant) throw new Error('Tenant requis.')

  const stamp = tracker.stamp
  const sub = vSubdomain('pipe', stamp)

  const website = await prisma.website.create({
    data: {
      tenantId: tenant.id,
      name: vTag('Pipeline Vitrine'),
      subdomain: sub,
      status: 'PUBLISHED',
    },
  })
  tracker.trackWebsite(website.id)

  const channelIntegrationId = await websiteChannel.ensureChannelForWebsite(website)
  tracker.trackChannel(channelIntegrationId)

  const shopDomain = websiteStorefrontShopDomain(website.id)
  tracker.trackShopDomain(shopDomain)

  const warehouse = await prisma.warehouse.create({
    data: { tenantId: tenant.id, name: vTag(`WH-pipe-${stamp}`) },
    select: { id: true },
  })
  tracker.trackWarehouse(warehouse.id)

  const agentRole = await prisma.role.create({
    data: {
      tenantId: tenant.id,
      slug: vRoleSlug(stamp, 'pipe-agent'),
      name: vTag('Agent pipeline'),
    },
    select: { id: true },
  })
  tracker.trackRole(agentRole.id)

  const agentUser = await prisma.user.create({
    data: {
      tenantId: tenant.id,
      email: vEmail(stamp, 'pipe-agent'),
      passwordHash: 'verify-no-login',
      fullName: vTag('Verify Pipeline Agent'),
      roles: { create: { roleId: agentRole.id } },
    },
    select: { id: true },
  })
  tracker.trackUser(agentUser.id)

  const hrTask = await prisma.hrTask.create({
    data: {
      tenantId: tenant.id,
      name: vTag('Confirmation commande'),
      priceTnd: new Prisma.Decimal(1.5),
    },
    select: { id: true },
  })
  tracker.trackHrTask(hrTask.id)

  await prisma.hrTaskRule.create({
    data: {
      tenantId: tenant.id,
      roleId: agentRole.id,
      hrTaskId: hrTask.id,
      eventType: 'ORDER_CONFIRMED',
      priceTnd: new Prisma.Decimal(1.5),
      isActive: true,
    },
  })

  const item = await prisma.inventoryItem.create({
    data: {
      tenantId: tenant.id,
      designation: vTag('Pipeline item'),
      sku: vSku('PIPE', stamp),
    },
  })
  tracker.trackInventoryItem(item.id)

  await prisma.inventoryLevel.create({
    data: {
      tenantId: tenant.id,
      inventoryItemId: item.id,
      warehouseId: warehouse.id,
      quantityInternal: 20,
      quantityReserved: 0,
      quantityIncoming: 0,
      quantityFulfillment: 0,
      quantityDamaged: 0,
    },
  })

  const product = await prisma.storefrontProduct.create({
    data: {
      tenantId: tenant.id,
      inventoryItemId: item.id,
      title: vTag('Produit pipeline'),
      handle: vTag(`pipe-prod-${stamp}`).slice(0, 120),
      salePrice: new Prisma.Decimal(33),
      status: 'PUBLISHED',
    },
  })
  tracker.trackStorefrontProduct(product.id)

  await tracker.snapshotAppSettings(prisma, tenant.id)
  await prisma.appSettings.upsert({
    where: { tenantId: tenant.id },
    create: {
      tenantId: tenant.id,
      fulfillmentActiveModes: ['LIVRAISON_INTERNE'],
    },
    update: {
      fulfillmentActiveModes: ['LIVRAISON_INTERNE'],
    },
  })

  await prisma.fulfillmentConfig.upsert({
    where: { channelIntegrationId },
    create: {
      tenantId: tenant.id,
      channelIntegrationId,
      name: vTag('Vitrine interne'),
      type: 'LIVRAISON_INTERNE',
      fulfillmentActiveModes: ['LIVRAISON_INTERNE'],
      isDefault: false,
    },
    update: {
      type: 'LIVRAISON_INTERNE',
      fulfillmentActiveModes: ['LIVRAISON_INTERNE'],
    },
  })

  const ctx: StorefrontPublicContext = {
    websiteId: website.id,
    tenantId: tenant.id,
    subdomain: sub,
  }

  await checkoutSvc.checkout(ctx, {
    customer: {
      name: vTag('Client Pipeline'),
      phone: '20111222',
      address: '10 rue test',
      city: 'Tunis',
    },
    items: [{ storefrontProductId: product.id, qty: 1 }],
  })

  if (process.env.VERIFY_ABORT_EARLY === '1') {
    throw new Error(VERIFY_ABORT_SENTINEL)
  }

  const access = {
    userId: agentUser.id,
    isSuperAdmin: true,
    tenantId: tenant.id,
  }

  const tablePage = await shopify.listCodOrdersTablePage(
    {
      shopDomain,
      page: 1,
      per_page: 50,
      cod_status: 'pending',
      financial: 'all',
      payment_type: 'cod',
    },
    access,
  )

  const manualInTable = tablePage.data.some((o) => o.id < 0)

  const manual = await prisma.manualCodOrder.findFirst({
    where: { shopDomain, tenantId: tenant.id },
    orderBy: { createdAt: 'desc' },
  })
  if (!manual) throw new Error('ManualCodOrder introuvable après checkout.')

  await shopify.upsertCodConfirmation({
    shopDomain,
    orderId: manual.syntheticOrderId,
    status: 'confirmed',
    deliveryType: 'internal',
    warehouseId: warehouse.id,
    customerName: vTag('Client Pipeline'),
    customerPhone: '+21620111222',
    updatedById: agentUser.id,
    updatedByName: vTag('Verify Pipeline'),
    access,
  })

  const uo = await prisma.universalOrder.findFirst({
    where: {
      channelIntegrationId,
      sourceOrderId: String(Math.abs(manual.syntheticOrderId)),
      tenantId: tenant.id,
    },
  })
  if (uo) tracker.trackUniversalOrder(uo.id)

  const channelCount = await prisma.channelIntegration.count({
    where: {
      tenantId: tenant.id,
      type: 'MANUAL',
      OR: [{ shopDomain }, { shopDomain: `storefront-${website.id}` }],
    },
  })

  const packPick = uo
    ? await prisma.packPickOrder.findFirst({
        where: { universalOrderId: uo.id },
      })
    : null

  const reserveMovement = uo
    ? await prisma.inventoryMovement.findFirst({
        where: {
          universalOrderId: uo.id,
          movementType: 'RESERVE',
          trigger: 'ORDER_CONFIRMED',
        },
      })
    : null

  const hrEarning = uo
    ? await prisma.hrTaskEarning.findFirst({
        where: {
          universalOrderId: uo.id,
          eventType: 'ORDER_CONFIRMED',
        },
      })
    : null

  await shopify.upsertCodConfirmation({
    shopDomain,
    orderId: manual.syntheticOrderId,
    status: 'shipped',
    deliveryType: 'internal',
    internalDeliveryStatus: 'delivered',
    warehouseId: warehouse.id,
    updatedById: agentUser.id,
    updatedByName: vTag('Verify Pipeline'),
    access,
  })

  const outboundMovement = uo
    ? await prisma.inventoryMovement.findFirst({
        where: {
          universalOrderId: uo.id,
          movementType: 'OUTBOUND',
        },
      })
    : null

  return {
    manualInTable,
    universalOrderOnWebsiteChannel: uo?.channelIntegrationId === channelIntegrationId,
    singleManualChannel: channelCount === 1,
    packPickCreated: packPick != null,
    reserveMovementCreated: reserveMovement != null,
    hrEarningOnConfirm: hrEarning != null,
    outboundOnShip: outboundMovement != null,
  }
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] })
  const prisma = app.get(PrismaService)
  const checkoutSvc = app.get(StorefrontCheckoutService)
  const shopify = app.get(ShopifyService)
  const websiteChannel = app.get(WebsiteChannelService)
  const tracker = new VerifyRunTracker()

  let checks: Record<string, boolean> = {}
  let failed = false

  try {
    checks = await runChecks(prisma, checkoutSvc, shopify, websiteChannel, tracker)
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
