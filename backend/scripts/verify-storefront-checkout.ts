/**
 * Vérifications StorefrontCheckoutModule — premier chemin d’écriture public COD.
 * Crash-safe : tag __verify__ + cleanup en finally. VERIFY_ABORT_EARLY=1 simule un crash.
 */
import { NestFactory } from '@nestjs/core'
import { Prisma } from '@prisma/client'

import { AppModule } from '../src/app.module'
import { PrismaService } from '../src/prisma/prisma.service'
import { StorefrontPublicException } from '../src/storefront-public/storefront-public.exception'
import type { StorefrontPublicContext } from '../src/storefront-public/storefront-public.context'
import { SubdomainResolverGuard } from '../src/storefront-public/subdomain-resolver.guard'
import { StorefrontCheckoutService } from '../src/storefront-checkout/storefront-checkout.service'
import { websiteStorefrontShopDomain } from '../src/websites/website-channel.service'
import { ShopifyService } from '../src/shopify/shopify.service'
import {
  VERIFY_ABORT_SENTINEL,
  VerifyRunTracker,
  isVerifyAbort,
  vSku,
  vSubdomain,
  vTag,
} from './lib/verify-run'

async function runChecks(
  prisma: PrismaService,
  checkoutSvc: StorefrontCheckoutService,
  guard: SubdomainResolverGuard,
  shopify: ShopifyService,
  tracker: VerifyRunTracker,
): Promise<Record<string, boolean>> {
  const tenantA = await prisma.tenant.findFirst({ orderBy: { createdAt: 'asc' } })
  const tenantB = await prisma.tenant.findFirst({
    where: tenantA ? { NOT: { id: tenantA.id } } : undefined,
    orderBy: { createdAt: 'asc' },
  })
  if (!tenantA || !tenantB) throw new Error('Deux tenants requis.')

  const stamp = tracker.stamp
  const subA = vSubdomain('chk-a', stamp)
  const subDraft = vSubdomain('chk-d', stamp)

  const siteA = await prisma.website.create({
    data: {
      tenantId: tenantA.id,
      name: vTag('Checkout A'),
      subdomain: subA,
      status: 'PUBLISHED',
    },
  })
  tracker.trackWebsite(siteA.id)

  const siteDraft = await prisma.website.create({
    data: {
      tenantId: tenantA.id,
      name: vTag('Draft Checkout'),
      subdomain: subDraft,
      status: 'DRAFT',
    },
  })
  tracker.trackWebsite(siteDraft.id)

  const itemA = await prisma.inventoryItem.create({
    data: {
      tenantId: tenantA.id,
      designation: vTag('Checkout item'),
      sku: vSku('CHK', stamp),
    },
  })
  tracker.trackInventoryItem(itemA.id)

  const itemB = await prisma.inventoryItem.create({
    data: {
      tenantId: tenantB.id,
      designation: vTag('Foreign item'),
      sku: vSku('CHKB', stamp),
    },
  })
  tracker.trackInventoryItem(itemB.id)

  const existingWarehouse = await prisma.warehouse.findFirst({
    where: { tenantId: tenantA.id },
    select: { id: true },
  })
  const warehouseId =
    existingWarehouse?.id ??
    (
      await prisma.warehouse.create({
        data: { tenantId: tenantA.id, name: vTag(`WH-${stamp}`) },
        select: { id: true },
      })
    ).id
  if (!existingWarehouse) tracker.trackWarehouse(warehouseId)

  await prisma.inventoryLevel.create({
    data: {
      tenantId: tenantA.id,
      inventoryItemId: itemA.id,
      warehouseId,
      quantityInternal: 10,
      quantityReserved: 0,
      quantityIncoming: 0,
      quantityFulfillment: 0,
      quantityDamaged: 0,
    },
  })

  const productA = await prisma.storefrontProduct.create({
    data: {
      tenantId: tenantA.id,
      inventoryItemId: itemA.id,
      title: vTag('Produit checkout'),
      handle: vTag(`chk-prod-${stamp}`).slice(0, 120),
      salePrice: new Prisma.Decimal(25.5),
      status: 'PUBLISHED',
    },
  })
  tracker.trackStorefrontProduct(productA.id)

  const productDraft = await prisma.storefrontProduct.create({
    data: {
      tenantId: tenantA.id,
      inventoryItemId: itemA.id,
      title: vTag('Brouillon'),
      handle: vTag(`chk-draft-${stamp}`).slice(0, 120),
      salePrice: new Prisma.Decimal(9),
      status: 'DRAFT',
    },
  })
  tracker.trackStorefrontProduct(productDraft.id)

  const productForeign = await prisma.storefrontProduct.create({
    data: {
      tenantId: tenantB.id,
      inventoryItemId: itemB.id,
      title: vTag('Étranger'),
      handle: vTag(`chk-foreign-${stamp}`).slice(0, 120),
      salePrice: new Prisma.Decimal(99),
      status: 'PUBLISHED',
    },
  })
  tracker.trackStorefrontProduct(productForeign.id)

  const ctxA: StorefrontPublicContext = {
    websiteId: siteA.id,
    tenantId: tenantA.id,
    subdomain: subA,
  }

  if (process.env.VERIFY_ABORT_EARLY === '1') {
    throw new Error(VERIFY_ABORT_SENTINEL)
  }

  const validated = await checkoutSvc.validateCart(ctxA, [
    { storefrontProductId: productA.id, qty: 2 },
  ])
  const serverTotalMatches = validated.total === 51 && validated.items[0]?.salePrice === 25.5

  let draftSiteBlocked = false
  try {
    await guard.canActivate({
      switchToHttp: () => ({
        getRequest: () => ({
          headers: { host: `${siteDraft.subdomain}.localhost` },
        }),
      }),
    } as never)
  } catch (e) {
    draftSiteBlocked = e instanceof StorefrontPublicException
  }

  let draftProductRejected = false
  try {
    await checkoutSvc.validateCart(ctxA, [
      { storefrontProductId: productDraft.id, qty: 1 },
    ])
  } catch (e) {
    draftProductRejected = e instanceof StorefrontPublicException
  }

  let foreignProductRejected = false
  try {
    await checkoutSvc.validateCart(ctxA, [
      { storefrontProductId: productForeign.id, qty: 1 },
    ])
  } catch (e) {
    foreignProductRejected = e instanceof StorefrontPublicException
  }

  let honeypotRejected = false
  try {
    await checkoutSvc.checkout(ctxA, {
      customer: {
        name: vTag('Client Test'),
        phone: '20123456',
        address: '12 rue test',
        city: 'Tunis',
      },
      items: [{ storefrontProductId: productA.id, qty: 1 }],
      _honeypot: 'bot',
    })
  } catch (e) {
    honeypotRejected = e instanceof StorefrontPublicException
  }

  const idemKey = vTag(`idem-${stamp}`)
  const order1 = await checkoutSvc.checkout(ctxA, {
    customer: {
      name: vTag('Client COD'),
      phone: '20123456',
      address: '12 rue test',
      city: 'Tunis',
    },
    items: [{ storefrontProductId: productA.id, qty: 1 }],
    clientTotal: 0.001,
    idempotencyKey: idemKey,
    utmSource: 'meta',
  })
  const order2 = await checkoutSvc.checkout(ctxA, {
    customer: {
      name: vTag('Client COD'),
      phone: '20123456',
      address: '12 rue test',
      city: 'Tunis',
    },
    items: [{ storefrontProductId: productA.id, qty: 1 }],
    clientTotal: 0.001,
    idempotencyKey: idemKey,
  })

  const tamperedPriceIgnored =
    order1.total === 25.5 && order2.orderReference === order1.orderReference

  const siteAfterCheckout = await prisma.website.findUnique({
    where: { id: siteA.id },
    select: { channelIntegrationId: true },
  })
  if (siteAfterCheckout?.channelIntegrationId) {
    tracker.trackChannel(siteAfterCheckout.channelIntegrationId)
  }

  const rawShop = websiteStorefrontShopDomain(siteA.id)
  const normalizedShop = shopify.normalizeShopDomain(rawShop)
  tracker.trackShopDomain(normalizedShop)

  const manual = await prisma.manualCodOrder.findFirst({
    where: { shopDomain: normalizedShop, tenantId: tenantA.id },
    orderBy: { createdAt: 'desc' },
  })
  const orderUnderTenantA =
    manual != null &&
    manual.tenantId === tenantA.id &&
    Number(manual.totalPriceTnd) === 25.5

  const confirmation = manual
    ? await prisma.codOrderConfirmation.findFirst({
        where: {
          shopDomain: normalizedShop,
          orderId: String(manual.syntheticOrderId),
          tenantId: tenantA.id,
        },
      })
    : null
  const inCodConfirmationPipeline =
    confirmation != null &&
    confirmation.status === 'pending' &&
    confirmation.excludeFromCodConfirmationList === false

  const channelLinked =
    confirmation?.channelIntegrationId != null &&
    siteAfterCheckout?.channelIntegrationId === confirmation?.channelIntegrationId

  let oversellRejected = false
  const itemZero = await prisma.inventoryItem.create({
    data: {
      tenantId: tenantA.id,
      designation: vTag('Rupture'),
      sku: vSku('ZERO', stamp),
    },
  })
  tracker.trackInventoryItem(itemZero.id)
  const productZero = await prisma.storefrontProduct.create({
    data: {
      tenantId: tenantA.id,
      inventoryItemId: itemZero.id,
      title: vTag('Rupture'),
      handle: vTag(`chk-zero-${stamp}`).slice(0, 120),
      salePrice: new Prisma.Decimal(5),
      status: 'PUBLISHED',
    },
  })
  tracker.trackStorefrontProduct(productZero.id)
  try {
    await checkoutSvc.checkout(ctxA, {
      customer: {
        name: vTag('Client'),
        phone: '29876543',
        address: '1 rue',
        city: 'Sfax',
      },
      items: [{ storefrontProductId: productZero.id, qty: 1 }],
    })
  } catch (e) {
    oversellRejected = e instanceof StorefrontPublicException
  }

  const idemCount = await prisma.storefrontCheckoutIdempotency.count({
    where: { websiteId: siteA.id, idempotencyKey: idemKey },
  })
  const singleIdempotencyRow = idemCount === 1

  const manualCount = await prisma.manualCodOrder.count({
    where: { shopDomain: normalizedShop, tenantId: tenantA.id },
  })
  const noDuplicateFromIdempotency = manualCount === 1

  return {
    serverTotalMatches,
    draftSiteBlocked,
    draftProductRejected,
    foreignProductRejected,
    honeypotRejected,
    tamperedPriceIgnored,
    orderUnderTenantA,
    inCodConfirmationPipeline,
    channelLinked,
    oversellRejected,
    singleIdempotencyRow,
    noDuplicateFromIdempotency,
  }
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] })
  const prisma = app.get(PrismaService)
  const checkoutSvc = app.get(StorefrontCheckoutService)
  const guard = app.get(SubdomainResolverGuard)
  const shopify = app.get(ShopifyService)
  const tracker = new VerifyRunTracker()

  let checks: Record<string, boolean> = {}
  let failed = false

  try {
    checks = await runChecks(prisma, checkoutSvc, guard, shopify, tracker)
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
