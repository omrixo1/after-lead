import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { Prisma, type Website, type WebsiteStatus } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import {
  cursorWhereDesc,
  decodeUpdatedAtIdCursor,
  encodeUpdatedAtIdCursor,
} from '../storefront-catalog/cursor-pagination.util'

import { DEFAULT_WEBSITE_THEME, SYSTEM_PAGE_SEEDS, defaultDraftContent } from './default-content'
import {
  buildPresetDraftContent,
  clonePresetTheme,
  getWebsitePresetById,
  listWebsitePresetSummaries,
} from './presets'
import type { CreateWebsiteDto } from './dto/create-website.dto'
import type { UpdateWebsiteDto } from './dto/update-website.dto'
import { clonePageContentJson, toPageContentJson } from './page-content.util'
import {
  isValidSubdomain,
  normalizeSubdomain,
  normalizeSubdomainStem,
} from './subdomain.util'
import { WebsiteChannelService } from './website-channel.service'

export type WebsiteListItemDto = {
  id: string
  tenantId: string
  name: string
  subdomain: string
  status: WebsiteStatus
  pageCount: number
  createdAt: string
  updatedAt: string
}

export type WebsiteDetailDto = WebsiteListItemDto & {
  theme: Prisma.JsonValue
}

@Injectable()
export class WebsitesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly websiteChannel: WebsiteChannelService,
  ) {}

  private toListItem(
    row: Website & { _count?: { pages: number } },
    pageCount?: number,
  ): WebsiteListItemDto {
    return {
      id: row.id,
      tenantId: row.tenantId,
      name: row.name,
      subdomain: row.subdomain,
      status: row.status,
      pageCount: pageCount ?? row._count?.pages ?? 0,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  }

  private toDetail(row: Website & { _count?: { pages: number } }): WebsiteDetailDto {
    return {
      ...this.toListItem(row),
      theme: row.theme,
    }
  }

  async assertWebsiteOwned(tenantId: string, websiteId: string): Promise<Website> {
    const website = await this.prisma.website.findFirst({
      where: { id: websiteId, tenantId },
    })
    if (!website) {
      throw new NotFoundException('Site introuvable ou hors de votre organisation.')
    }
    return website
  }

  private async assertSubdomainAvailable(
    subdomain: string,
    exceptId?: string,
  ): Promise<void> {
    const existing = await this.prisma.website.findFirst({
      where: {
        subdomain,
        ...(exceptId ? { NOT: { id: exceptId } } : {}),
      },
      select: { id: true },
    })
    if (existing) {
      throw new ConflictException('Ce sous-domaine est déjà utilisé.')
    }
  }

  private async allocateUniqueSubdomain(fromSubdomain: string): Promise<string> {
    const stem = normalizeSubdomainStem(fromSubdomain)
    for (let n = 1; n <= 100; n += 1) {
      const candidate = n === 1 ? `${stem}-copie` : `${stem}-copie-${n}`
      if (isValidSubdomain(candidate)) {
        // eslint-disable-next-line no-await-in-loop
        const taken = await this.prisma.website.findFirst({
          where: { subdomain: candidate },
          select: { id: true },
        })
        if (!taken) return candidate
      }
    }
    const fallback = `${stem}-${Math.random().toString(36).slice(2, 7)}`
    if (isValidSubdomain(fallback)) {
      const taken = await this.prisma.website.findFirst({
        where: { subdomain: fallback },
        select: { id: true },
      })
      if (!taken) return fallback
    }
    return `${stem}-x${Date.now().toString(36).slice(-4)}`
  }

  async listWebsites(
    tenantId: string,
    filters: { q?: string; status?: WebsiteStatus; cursor?: string; limit?: number },
  ): Promise<{
    data: WebsiteListItemDto[]
    total: number
    nextCursor: string | null
    hasMore: boolean
  }> {
    const limit = Math.min(200, Math.max(1, filters.limit ?? 50))
    const q = filters.q?.trim()
    const cursor = decodeUpdatedAtIdCursor(filters.cursor)

    const where: Prisma.WebsiteWhereInput = {
      tenantId,
      ...(filters.status ? { status: filters.status } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { subdomain: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    }

    const [total, rows] = await Promise.all([
      this.prisma.website.count({ where }),
      this.prisma.website.findMany({
        where: { ...where, ...cursorWhereDesc(cursor) },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        include: { _count: { select: { pages: true } } },
      }),
    ])

    const hasMore = rows.length > limit
    const page = hasMore ? rows.slice(0, limit) : rows
    const data = page.map((row) => this.toListItem(row))
    const last = page[page.length - 1]

    return {
      data,
      total,
      nextCursor: hasMore && last ? encodeUpdatedAtIdCursor(last) : null,
      hasMore,
    }
  }

  async getWebsite(tenantId: string, id: string): Promise<WebsiteDetailDto> {
    const row = await this.prisma.website.findFirst({
      where: { id, tenantId },
      include: { _count: { select: { pages: true } } },
    })
    if (!row) throw new NotFoundException('Site introuvable.')
    return this.toDetail(row)
  }

  listWebsitePresets() {
    return listWebsitePresetSummaries()
  }

  async createWebsite(tenantId: string, dto: CreateWebsiteDto): Promise<WebsiteDetailDto> {
    const subdomain = normalizeSubdomain(dto.subdomain)
    if (!isValidSubdomain(subdomain)) {
      throw new BadRequestException(
        'Sous-domaine invalide (lettres minuscules, chiffres, tirets).',
      )
    }
    await this.assertSubdomainAvailable(subdomain)

    const preset = dto.presetId?.trim()
      ? getWebsitePresetById(dto.presetId.trim())
      : null
    if (dto.presetId?.trim() && !preset) {
      throw new BadRequestException('Preset vitrine inconnu.')
    }

    const websiteName = dto.name.trim()
    const theme = preset ? clonePresetTheme(preset) : DEFAULT_WEBSITE_THEME

    const website = await this.prisma.$transaction(async (tx) => {
      const created = await tx.website.create({
        data: {
          tenantId,
          name: websiteName,
          subdomain,
          status: 'DRAFT',
          theme,
        },
      })

      await this.websiteChannel.createChannelForWebsite(tx, {
        id: created.id,
        tenantId,
        name: websiteName,
      })

      for (const seed of SYSTEM_PAGE_SEEDS) {
        const draftContent = preset
          ? buildPresetDraftContent(preset, seed.systemKey, websiteName)
          : defaultDraftContent(seed.systemKey, websiteName)

        await tx.websitePage.create({
          data: {
            tenantId,
            websiteId: created.id,
            name: seed.name,
            type: 'SYSTEM',
            systemKey: seed.systemKey,
            slug: seed.slug,
            status: 'DRAFT',
            draftContent,
          },
        })
      }

      return created
    })

    return this.getWebsite(tenantId, website.id)
  }

  async updateWebsite(
    tenantId: string,
    id: string,
    dto: UpdateWebsiteDto,
  ): Promise<WebsiteDetailDto> {
    await this.assertWebsiteOwned(tenantId, id)

    const data: Prisma.WebsiteUpdateInput = {}
    if (dto.name !== undefined) data.name = dto.name.trim()

    if (dto.subdomain !== undefined) {
      const subdomain = normalizeSubdomain(dto.subdomain)
      if (!isValidSubdomain(subdomain)) {
        throw new BadRequestException(
          'Sous-domaine invalide (lettres minuscules, chiffres, tirets).',
        )
      }
      await this.assertSubdomainAvailable(subdomain, id)
      data.subdomain = subdomain
    }

    if (dto.status !== undefined) data.status = dto.status
    if (dto.theme !== undefined) data.theme = toPageContentJson(dto.theme)

    await this.prisma.website.update({ where: { id }, data })
    return this.getWebsite(tenantId, id)
  }

  async updateWebsiteTheme(
    tenantId: string,
    id: string,
    theme: Record<string, unknown>,
  ): Promise<WebsiteDetailDto> {
    await this.assertWebsiteOwned(tenantId, id)
    await this.prisma.website.update({
      where: { id },
      data: { theme: toPageContentJson(theme) },
    })
    return this.getWebsite(tenantId, id)
  }

  async deleteWebsite(tenantId: string, id: string): Promise<void> {
    await this.assertWebsiteOwned(tenantId, id)
    await this.prisma.website.delete({ where: { id } })
  }

  async duplicateWebsite(tenantId: string, id: string): Promise<WebsiteDetailDto> {
    const src = await this.prisma.website.findFirst({
      where: { id, tenantId },
      include: { pages: true },
    })
    if (!src) throw new NotFoundException('Site introuvable.')

    const subdomain = await this.allocateUniqueSubdomain(src.subdomain)

    const website = await this.prisma.$transaction(async (tx) => {
      const created = await tx.website.create({
        data: {
          tenantId,
          name: `${src.name} (copie)`,
          subdomain,
          status: 'DRAFT',
          theme: clonePageContentJson(src.theme),
        },
      })

      for (const srcPage of src.pages) {
        await tx.websitePage.create({
          data: {
            tenantId,
            websiteId: created.id,
            name: srcPage.name,
            type: srcPage.type,
            systemKey: srcPage.systemKey,
            slug: srcPage.slug,
            status: 'DRAFT',
            draftContent: clonePageContentJson(srcPage.draftContent),
            ...(srcPage.publishedContent
              ? { publishedContent: clonePageContentJson(srcPage.publishedContent) }
              : {}),
            publishedAt: null,
          },
        })
      }

      return created
    })

    return this.getWebsite(tenantId, website.id)
  }
}
