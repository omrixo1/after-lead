/**
 * Vérifie la hiérarchie collections vitrine (2 niveaux max).
 */
import { NestFactory } from '@nestjs/core'
import { BadRequestException } from '@nestjs/common'

import { AppModule } from '../src/app.module'
import { StorefrontCollectionsService } from '../src/storefront-catalog/collections.service'
import { PrismaService } from '../src/prisma/prisma.service'
import { VerifyRunTracker, vTag, isVerifyAbort, VERIFY_ABORT_SENTINEL } from './lib/verify-run'

async function runChecks(
  collections: StorefrontCollectionsService,
  prisma: PrismaService,
  tracker: VerifyRunTracker,
): Promise<Record<string, boolean>> {
  const tenant = await prisma.tenant.findFirst({ orderBy: { createdAt: 'asc' } })
  if (!tenant) throw new Error('Aucun tenant en base.')

  const stamp = tracker.stamp
  const parent = await collections.createCollection(tenant.id, {
    title: vTag(`Cat parent ${stamp}`),
  })
  const child = await collections.createCollection(tenant.id, {
    title: vTag(`Cat child ${stamp}`),
    parentId: parent.id,
  })

  let thirdLevelRejected = false
  try {
    await collections.createCollection(tenant.id, {
      title: vTag(`Cat deep ${stamp}`),
      parentId: child.id,
    })
  } catch (e) {
    thirdLevelRejected = e instanceof BadRequestException
  }

  const product = await prisma.storefrontProduct.findFirst({
    where: { tenantId: tenant.id },
    select: { id: true },
  })

  let assignParentAndChild = false
  if (product) {
    await collections.mutateCollectionProducts(tenant.id, parent.id, {
      assign: [product.id],
    })
    await collections.mutateCollectionProducts(tenant.id, child.id, {
      assign: [product.id],
    })
    const refreshedParent = await collections.getCollection(tenant.id, parent.id)
    const refreshedChild = await collections.getCollection(tenant.id, child.id)
    assignParentAndChild =
      refreshedParent.productIds.includes(product.id) &&
      refreshedChild.productIds.includes(product.id)
  } else {
    assignParentAndChild = true
  }

  const { childCount } = await collections.deleteCollection(tenant.id, parent.id)
  const orphaned = await prisma.storefrontCollection.findUnique({
    where: { id: child.id },
    select: { parentId: true },
  })

  if (process.env.VERIFY_ABORT_EARLY === '1') {
    throw new Error(VERIFY_ABORT_SENTINEL)
  }

  await prisma.storefrontCollection.delete({ where: { id: child.id } }).catch(() => undefined)

  return {
    twoLevelTreeCreated: child.parentId === parent.id,
    thirdLevelRejected,
    assignParentAndChild,
    deleteParentOrphansChildren: childCount === 1 && orphaned?.parentId == null,
  }
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] })
  const collections = app.get(StorefrontCollectionsService)
  const prisma = app.get(PrismaService)
  const tracker = new VerifyRunTracker()

  let checks: Record<string, boolean> = {}
  let failed = false
  try {
    checks = await runChecks(collections, prisma, tracker)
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
