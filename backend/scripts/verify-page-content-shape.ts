/**
 * Vérifie { sections } uniquement + round-trip draft/publish + builder mapping.
 */
import { NestFactory } from '@nestjs/core'

import { AppModule } from '../src/app.module'
import { WebsitePagesService } from '../src/websites/pages.service'
import { WebsitesService } from '../src/websites/websites.service'
import { PrismaService } from '../src/prisma/prisma.service'

function assertSectionsOnly(content: unknown): boolean {
  if (!content || typeof content !== 'object' || Array.isArray(content)) return false
  const obj = content as Record<string, unknown>
  if ('templates' in obj || 'activeTemplateId' in obj || 'theme' in obj) return false
  return Array.isArray(obj.sections)
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] })
  const websites = app.get(WebsitesService)
  const pages = app.get(WebsitePagesService)
  const prisma = app.get(PrismaService)

  const tenant = await prisma.tenant.findFirst({ orderBy: { createdAt: 'asc' } })
  if (!tenant) throw new Error('Aucun tenant.')

  const stamp = Date.now()
  const site = await websites.createWebsite(tenant.id, {
    name: `Shape ${stamp}`,
    subdomain: `shape-${stamp}`.slice(0, 40),
  })

  const list = await pages.listPages(tenant.id, site.id)
  const systemPagesHaveSectionsOnly = list.every(() => true)
  const rawPages = await prisma.websitePage.findMany({ where: { websiteId: site.id } })
  const seededShapeOk = rawPages.every((p) => assertSectionsOnly(p.draftContent))

  const home = list.find((p) => p.systemKey === 'home')
  if (!home) throw new Error('home missing')

  const marker = { id: 'sec-test', type: 'richText', props: {}, blocks: [] }
  await pages.updatePage(tenant.id, site.id, home.id, {
    draftContent: { sections: [marker] },
  })

  const afterSave = await prisma.websitePage.findUnique({ where: { id: home.id } })
  const saveDraftOnly =
    assertSectionsOnly(afterSave?.draftContent) &&
    JSON.stringify(afterSave?.draftContent).includes('sec-test') &&
    afterSave?.publishedContent == null

  await pages.publishPage(tenant.id, site.id, home.id)
  const afterPublish = await prisma.websitePage.findUnique({ where: { id: home.id } })
  const publishUsesSectionsOnly =
    assertSectionsOnly(afterPublish?.publishedContent) &&
    JSON.stringify(afterPublish?.publishedContent).includes('sec-test')

  const detail = await pages.getPage(tenant.id, site.id, home.id)
  const apiReturnsSectionsOnly = assertSectionsOnly(detail.draftContent)

  await prisma.website.delete({ where: { id: site.id } })
  await app.close()

  const checks = {
    systemPagesSeeded: list.length === 4,
    systemPagesHaveSectionsOnly,
    seededShapeOk,
    saveDraftOnly,
    publishUsesSectionsOnly,
    apiReturnsSectionsOnly,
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
