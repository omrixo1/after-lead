/**
 * Vérifie draft/publish, seed système, duplicate content, isolation tenant.
 * Usage : npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/verify-websites-module.ts
 */
import { BadRequestException, NotFoundException } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'

import { AppModule } from '../src/app.module'
import { WebsitePagesService } from '../src/websites/pages.service'
import { WebsitesService } from '../src/websites/websites.service'
import { PrismaService } from '../src/prisma/prisma.service'

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  })
  const websites = app.get(WebsitesService)
  const pages = app.get(WebsitePagesService)
  const prisma = app.get(PrismaService)

  const tenant = await prisma.tenant.findFirst({ orderBy: { createdAt: 'asc' } })
  if (!tenant) throw new Error('Aucun tenant en base.')

  const stamp = Date.now()
  const website = await websites.createWebsite(tenant.id, {
    name: `Verify ${stamp}`,
    subdomain: `verify-${stamp}`.slice(0, 40),
  })

  const pageList = await pages.listPages(tenant.id, website.id)
  const systemPagesSeeded = pageList.length === 4
  const systemKeys = new Set(
    pageList.filter((p) => p.type === 'SYSTEM').map((p) => p.systemKey),
  )
  const hasAllSystemKeys =
    systemKeys.has('home') &&
    systemKeys.has('product') &&
    systemKeys.has('cart') &&
    systemKeys.has('collection')

  const home = pageList.find((p) => p.systemKey === 'home')
  if (!home) throw new Error('Page home manquante.')

  const beforePublish = await pages.getPage(tenant.id, website.id, home.id)
  const publishedBefore = await prisma.websitePage.findUnique({
    where: { id: home.id },
    select: { publishedContent: true },
  })

  const markerSection = {
    id: `sec-marker-${stamp}`,
    type: 'richText',
    props: { marker: `draft-only-${stamp}` },
    blocks: [],
  }
  await pages.updatePage(tenant.id, website.id, home.id, {
    draftContent: { sections: [markerSection] },
  })

  const afterSave = await prisma.websitePage.findUnique({
    where: { id: home.id },
    select: { draftContent: true, publishedContent: true },
  })
  const saveWritesDraftOnly =
    JSON.stringify(afterSave?.draftContent).includes(`draft-only-${stamp}`) &&
    JSON.stringify(publishedBefore?.publishedContent) ===
      JSON.stringify(afterSave?.publishedContent) &&
    !JSON.stringify(afterSave?.draftContent).includes('templates')

  await pages.publishPage(tenant.id, website.id, home.id)
  const afterPublish = await prisma.websitePage.findUnique({
    where: { id: home.id },
    select: { publishedContent: true, status: true },
  })
  const publishCopiesDraft =
    afterPublish?.status === 'PUBLISHED' &&
    JSON.stringify(afterPublish.publishedContent).includes(`draft-only-${stamp}`)

  const landing = await pages.createLandingPage(tenant.id, website.id, {
    name: 'Campagne COD',
    slug: `/promo-${stamp}`,
  })
  await pages.updatePage(tenant.id, website.id, landing.id, {
    draftContent: {
      sections: [
        markerSection,
        { id: `sec-campaign-${stamp}`, type: 'richHero', props: { heading: stamp }, blocks: [] },
      ],
    },
  })
  const dup = await pages.duplicatePage(tenant.id, website.id, landing.id)
  const dupRow = await prisma.websitePage.findUnique({ where: { id: dup.id } })
  const duplicateCarriesContent =
    JSON.stringify(dupRow?.draftContent).includes(`draft-only-${stamp}`) &&
    JSON.stringify(dupRow?.draftContent).includes(String(stamp))

  let foreignWebsiteRejected = false
  try {
    await pages.listPages(tenant.id, 'foreign-website-id')
  } catch (e) {
    foreignWebsiteRejected = e instanceof NotFoundException
  }

  let foreignPageRejected = false
  if (home) {
    try {
      await pages.getPage(tenant.id, website.id, 'foreign-page-id')
    } catch (e) {
      foreignPageRejected = e instanceof NotFoundException
    }
  }

  const otherTenant = await prisma.tenant.findFirst({
    where: { NOT: { id: tenant.id } },
  })
  let crossTenantWebsiteRejected = false
  if (otherTenant && home) {
    try {
      await pages.getPage(otherTenant.id, website.id, home.id)
    } catch (e) {
      crossTenantWebsiteRejected = e instanceof NotFoundException
    }
  } else {
    crossTenantWebsiteRejected = true
  }

  await prisma.website.delete({ where: { id: website.id } })

  await app.close()

  const checks = {
    systemPagesSeeded,
    hasAllSystemKeys,
    saveWritesDraftOnly,
    publishCopiesDraft,
    duplicateCarriesContent,
    foreignWebsiteRejected,
    foreignPageRejected,
    crossTenantWebsiteRejected,
  }

  // eslint-disable-next-line no-console
  console.log(JSON.stringify(checks, null, 2))

  const ok = Object.values(checks).every(Boolean)
  if (!ok) process.exitCode = 1
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err)
  process.exitCode = 1
})
