/**
 * Vérifications sécurité StorefrontPublicModule.
 */
import { NestFactory } from '@nestjs/core'
import { Prisma } from '@prisma/client'

import { AppModule } from '../src/app.module'
import { PrismaService } from '../src/prisma/prisma.service'
import { defaultDraftContent } from '../src/websites/default-content'
import { StorefrontPublicException } from '../src/storefront-public/storefront-public.exception'
import { StorefrontPublicService } from '../src/storefront-public/storefront-public.service'
import { SubdomainResolverGuard } from '../src/storefront-public/subdomain-resolver.guard'
import type { StorefrontPublicContext } from '../src/storefront-public/storefront-public.context'

const FORBIDDEN_PRODUCT_KEYS = new Set([
  'inventoryItemId',
  'tenantId',
  'sku',
  'designation',
  'costPrice',
  'warehouseId',
  'quantityInternal',
  'movements',
])

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] })
  const prisma = app.get(PrismaService)
  const publicSvc = app.get(StorefrontPublicService)
  const guard = app.get(SubdomainResolverGuard)

  const tenantA = await prisma.tenant.findFirst({ orderBy: { createdAt: 'asc' } })
  const tenantB = await prisma.tenant.findFirst({
    where: tenantA ? { NOT: { id: tenantA.id } } : undefined,
    orderBy: { createdAt: 'asc' },
  })
  if (!tenantA || !tenantB) throw new Error('Deux tenants requis.')

  const stamp = Date.now()
  const subA = `pub-a-${stamp}`.slice(0, 40)
  const subB = `pub-b-${stamp}`.slice(0, 40)

  const siteA = await prisma.website.create({
    data: {
      tenantId: tenantA.id,
      name: 'Public A',
      subdomain: subA,
      status: 'PUBLISHED',
      theme: { colors: { primary: '#000' } },
    },
  })
  const siteADraft = await prisma.website.create({
    data: {
      tenantId: tenantA.id,
      name: 'Draft only',
      subdomain: `draft-${stamp}`.slice(0, 40),
      status: 'DRAFT',
    },
  })
  const siteB = await prisma.website.create({
    data: {
      tenantId: tenantB.id,
      name: 'Public B',
      subdomain: subB,
      status: 'PUBLISHED',
    },
  })

  const publishedPage = await prisma.websitePage.create({
    data: {
      tenantId: tenantA.id,
      websiteId: siteA.id,
      name: 'Live',
      type: 'LANDING',
      slug: '/live',
      status: 'PUBLISHED',
      draftContent: defaultDraftContent(),
      publishedContent: { sections: [{ id: 's1', type: 'richHero', props: { heading: 'Test' }, blocks: [] }] },
      publishedAt: new Date(),
    },
  })
  await prisma.websitePage.create({
    data: {
      tenantId: tenantA.id,
      websiteId: siteA.id,
      name: 'Draft hidden',
      type: 'LANDING',
      slug: '/secret-draft',
      status: 'DRAFT',
      draftContent: { sections: [{ id: 'secret', type: 'richHero', props: { heading: 'Secret' }, blocks: [] }] },
    },
  })

  const itemA = await prisma.inventoryItem.create({
    data: { tenantId: tenantA.id, designation: 'Item A', sku: `SKUA${stamp}` },
  })
  const itemB = await prisma.inventoryItem.create({
    data: { tenantId: tenantB.id, designation: 'Item B', sku: `SKUB${stamp}` },
  })

  const productA = await prisma.storefrontProduct.create({
    data: {
      tenantId: tenantA.id,
      inventoryItemId: itemA.id,
      title: 'Produit A',
      handle: `produit-a-${stamp}`,
      salePrice: new Prisma.Decimal(19.5),
      status: 'PUBLISHED',
      images: [],
    },
  })
  const productB = await prisma.storefrontProduct.create({
    data: {
      tenantId: tenantB.id,
      inventoryItemId: itemB.id,
      title: 'Produit B',
      handle: `produit-b-${stamp}`,
      salePrice: new Prisma.Decimal(29.5),
      status: 'PUBLISHED',
      images: [],
    },
  })

  const ctxA: StorefrontPublicContext = {
    websiteId: siteA.id,
    tenantId: tenantA.id,
    subdomain: subA,
  }
  const ctxB: StorefrontPublicContext = {
    websiteId: siteB.id,
    tenantId: tenantB.id,
    subdomain: subB,
  }

  let draftPage404 = false
  try {
    await publicSvc.getPublishedPage(ctxA, '/secret-draft')
  } catch (e) {
    draftPage404 = e instanceof StorefrontPublicException
  }

  let draftSiteUnresolved = false
  try {
    await guard.canActivate({
      switchToHttp: () => ({
        getRequest: () => ({
          headers: { host: `${siteADraft.subdomain}.localhost` },
        }),
      }),
    } as never)
  } catch (e) {
    draftSiteUnresolved = e instanceof StorefrontPublicException
  }

  let unknownSubdomain404 = false
  try {
    await guard.canActivate({
      switchToHttp: () => ({
        getRequest: () => ({
          headers: { host: `unknown-${stamp}.localhost` },
        }),
      }),
    } as never)
  } catch (e) {
    unknownSubdomain404 = e instanceof StorefrontPublicException
  }

  let crossTenantProduct404 = false
  try {
    await publicSvc.getProductByHandle(ctxA, productB.handle)
  } catch (e) {
    crossTenantProduct404 = e instanceof StorefrontPublicException
  }

  const livePage = await publicSvc.getPublishedPage(ctxA, '/live')
  const publishedOnlySections =
    Array.isArray(livePage.sections) &&
    JSON.stringify(livePage.sections).includes('s1') &&
    !JSON.stringify(livePage).includes('draftContent')

  const product = await publicSvc.getProductByHandle(ctxA, productA.handle)
  const productKeys = Object.keys(product)
  const noInventoryInternals = productKeys.every((k) => !FORBIDDEN_PRODUCT_KEYS.has(k))
  const hasPublicFields =
    product.id === productA.id &&
    typeof product.inStock === 'boolean' &&
    typeof product.stockQty === 'number'

  let clientTenantHintIgnored = false
  const listed = await publicSvc.listProducts(ctxA, {
    collectionId: undefined,
    q: undefined,
    cursor: undefined,
    limit: 50,
  })
  clientTenantHintIgnored = listed.data.some((p) => p.id === productA.id) && !listed.data.some((p) => p.id === productB.id)

  await prisma.storefrontProduct.deleteMany({
    where: { id: { in: [productA.id, productB.id] } },
  })
  await prisma.websitePage.deleteMany({ where: { websiteId: siteA.id } })
  await prisma.website.deleteMany({
    where: { id: { in: [siteA.id, siteB.id, siteADraft.id] } },
  })
  await prisma.inventoryItem.deleteMany({ where: { id: { in: [itemA.id, itemB.id] } } })

  await app.close()

  const checks = {
    draftPage404,
    draftSiteUnresolved,
    unknownSubdomain404,
    crossTenantProduct404,
    publishedOnlySections,
    noInventoryInternals,
    hasPublicFields,
    clientTenantHintIgnored,
  }

  // eslint-disable-next-line no-console
  console.log(JSON.stringify(checks, null, 2))
  if (!Object.values(checks).every(Boolean)) process.exitCode = 1
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err)
  process.exitCode = 1
})
