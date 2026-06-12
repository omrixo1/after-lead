import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import {
  Prisma,
  type WebsitePage,
  type WebsitePageStatus,
  type WebsitePageType,
} from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'

import { defaultDraftContent } from './default-content'
import type { CreateWebsitePageDto } from './dto/create-website-page.dto'
import type { UpdateWebsitePageDto } from './dto/update-website-page.dto'
import {
  clonePageContentJson,
  normalizeStoredPageContent,
  toPageContentJson,
} from './page-content.util'
import { normalizePageSlug, normalizeSlugStem } from './page-slug.util'
import { preparePublishedPageContent } from './publish-content.util'
import { WebsitesService } from './websites.service'

export type WebsitePageListItemDto = {
  id: string
  tenantId: string
  websiteId: string
  name: string
  type: WebsitePageType
  systemKey: string | null
  slug: string
  status: WebsitePageStatus
  publishedAt: string | null
  updatedAt: string
}

export type WebsitePageDetailDto = WebsitePageListItemDto & {
  draftContent: { sections: unknown[] }
  createdAt: string
}

@Injectable()
export class WebsitePagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly websites: WebsitesService,
  ) {}

  private toListItem(row: WebsitePage): WebsitePageListItemDto {
    return {
      id: row.id,
      tenantId: row.tenantId,
      websiteId: row.websiteId,
      name: row.name,
      type: row.type,
      systemKey: row.systemKey,
      slug: row.slug,
      status: row.status,
      publishedAt: row.publishedAt?.toISOString() ?? null,
      updatedAt: row.updatedAt.toISOString(),
    }
  }

  private toDetail(row: WebsitePage): WebsitePageDetailDto {
    return {
      ...this.toListItem(row),
      draftContent: normalizeStoredPageContent(row.draftContent),
      createdAt: row.createdAt.toISOString(),
    }
  }

  async assertPageOwned(
    tenantId: string,
    websiteId: string,
    pageId: string,
  ): Promise<WebsitePage> {
    await this.websites.assertWebsiteOwned(tenantId, websiteId)
    const page = await this.prisma.websitePage.findFirst({
      where: { id: pageId, tenantId, websiteId },
    })
    if (!page) {
      throw new NotFoundException('Page introuvable ou hors de votre organisation.')
    }
    return page
  }

  private async assertSlugAvailable(
    websiteId: string,
    slug: string,
    exceptPageId?: string,
  ): Promise<void> {
    const existing = await this.prisma.websitePage.findFirst({
      where: {
        websiteId,
        slug,
        ...(exceptPageId ? { NOT: { id: exceptPageId } } : {}),
      },
      select: { id: true },
    })
    if (existing) {
      throw new ConflictException('Ce slug est déjà utilisé sur ce site.')
    }
  }

  private async allocateUniquePageSlug(websiteId: string, fromSlug: string): Promise<string> {
    const stem = normalizeSlugStem(fromSlug)
    for (let n = 1; n <= 100; n += 1) {
      const candidate = n === 1 ? `${stem}-copie` : `${stem}-copie-${n}`
      // eslint-disable-next-line no-await-in-loop
      const taken = await this.prisma.websitePage.findFirst({
        where: { websiteId, slug: candidate },
        select: { id: true },
      })
      if (!taken) return candidate
    }
    return `${stem}-copie-${Date.now().toString(36).slice(-4)}`
  }

  async listPages(tenantId: string, websiteId: string): Promise<WebsitePageListItemDto[]> {
    await this.websites.assertWebsiteOwned(tenantId, websiteId)
    const rows = await this.prisma.websitePage.findMany({
      where: { tenantId, websiteId },
      orderBy: [{ type: 'asc' }, { slug: 'asc' }],
    })
    return rows.map((row) => this.toListItem(row))
  }

  async getPage(
    tenantId: string,
    websiteId: string,
    pageId: string,
  ): Promise<WebsitePageDetailDto> {
    const page = await this.assertPageOwned(tenantId, websiteId, pageId)
    return this.toDetail(page)
  }

  async createLandingPage(
    tenantId: string,
    websiteId: string,
    dto: CreateWebsitePageDto,
  ): Promise<WebsitePageDetailDto> {
    const website = await this.websites.assertWebsiteOwned(tenantId, websiteId)
    const slug = normalizePageSlug(dto.slug)
    await this.assertSlugAvailable(websiteId, slug)

    const page = await this.prisma.websitePage.create({
      data: {
        tenantId,
        websiteId,
        name: dto.name.trim(),
        type: 'LANDING',
        slug,
        status: 'DRAFT',
        draftContent: defaultDraftContent('landing', website.name),
      },
    })
    return this.toDetail(page)
  }

  async updatePage(
    tenantId: string,
    websiteId: string,
    pageId: string,
    dto: UpdateWebsitePageDto,
  ): Promise<WebsitePageDetailDto> {
    const existing = await this.assertPageOwned(tenantId, websiteId, pageId)

    const data: Prisma.WebsitePageUpdateInput = {}

    if (dto.name !== undefined) data.name = dto.name.trim()

    if (dto.slug !== undefined) {
      if (existing.type === 'SYSTEM') {
        throw new ForbiddenException('Le slug des pages système ne peut pas être modifié.')
      }
      const slug = normalizePageSlug(dto.slug)
      await this.assertSlugAvailable(websiteId, slug, pageId)
      data.slug = slug
    }

    if (dto.draftContent !== undefined) {
      data.draftContent = toPageContentJson(dto.draftContent)
    }

    const page = await this.prisma.websitePage.update({
      where: { id: pageId },
      data,
    })
    return this.toDetail(page)
  }

  async publishPage(
    tenantId: string,
    websiteId: string,
    pageId: string,
  ): Promise<WebsitePageDetailDto> {
    const existing = await this.assertPageOwned(tenantId, websiteId, pageId)
    const page = await this.prisma.websitePage.update({
      where: { id: pageId },
      data: {
        status: 'PUBLISHED',
        publishedContent: preparePublishedPageContent(existing.draftContent),
        publishedAt: new Date(),
      },
    })
    return this.toDetail(page)
  }

  async unpublishPage(
    tenantId: string,
    websiteId: string,
    pageId: string,
  ): Promise<WebsitePageDetailDto> {
    await this.assertPageOwned(tenantId, websiteId, pageId)
    const page = await this.prisma.websitePage.update({
      where: { id: pageId },
      data: { status: 'DRAFT' },
    })
    return this.toDetail(page)
  }

  async duplicatePage(
    tenantId: string,
    websiteId: string,
    pageId: string,
  ): Promise<WebsitePageDetailDto> {
    const src = await this.assertPageOwned(tenantId, websiteId, pageId)
    const slug = await this.allocateUniquePageSlug(websiteId, src.slug)

    const page = await this.prisma.websitePage.create({
      data: {
        tenantId,
        websiteId,
        name: `${src.name} (copie)`,
        type: 'LANDING',
        systemKey: null,
        slug,
        status: 'DRAFT',
        draftContent: clonePageContentJson(src.draftContent),
      },
    })
    return this.toDetail(page)
  }

  async deletePage(tenantId: string, websiteId: string, pageId: string): Promise<void> {
    const page = await this.assertPageOwned(tenantId, websiteId, pageId)
    if (page.type === 'SYSTEM') {
      throw new ForbiddenException('Les pages système ne peuvent pas être supprimées.')
    }
    await this.prisma.websitePage.delete({ where: { id: pageId } })
  }
}
