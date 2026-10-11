import { Injectable } from '@nestjs/common'
import type { Prisma, StorefrontProduct } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import { StorefrontMediaService } from '../storefront-catalog/storefront-media.service'
import {
  cursorWhereDesc,
  decodeUpdatedAtIdCursor,
  encodeUpdatedAtIdCursor,
} from '../storefront-catalog/cursor-pagination.util'
import { stockSnapshotFromLevels } from '../storefront-catalog/storefront-stock.util'
import { normalizeStoredPageContent } from '../websites/page-content.util'

import type { StorefrontPublicContext } from './storefront-public.context'
import { StorefrontPublicException } from './storefront-public.exception'

export type PublicSitePageNav = {
  name: string
  slug: string
  type: string
  systemKey: string | null
}

export type PublicSiteDto = {
  name: string
  subdomain: string
  theme: Prisma.JsonValue
  pages: PublicSitePageNav[]
}

export type PublicPageDto = {
  slug: string
  name: string
  type: string
  systemKey: string | null
  sections: unknown[]
}

export type PublicProductDto = {
  id: string
  title: string
  handle: string
  description: string | null
  salePrice: number
  compareAtPrice: number | null
  currency: string
  images: string[]
  inStock: boolean
  stockQty: number
  collectionIds: string[]
}

export type PublicCollectionDto = {
  id: string
  title: string
  handle: string
  products: PublicProductDto[]
}

@Injectable()
export class StorefrontPublicService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: StorefrontMediaService,
  ) {}

  private notFound(): never {
    throw new StorefrontPublicException('STOREFRONT_NOT_FOUND')
  }

  private moneyOut(value: Prisma.Decimal | null | undefined): number | null {
    if (value == null) return null
    return Number(value)
  }

  private async loadStockByInventoryItemIds(
    tenantId: string,
    inventoryItemIds: string[],
  ): Promise<Map<string, { stockQty: number; inStock: boolean }>> {
    if (inventoryItemIds.length === 0) return new Map()
    const levels = await this.prisma.inventoryLevel.findMany({
      where: { tenantId, inventoryItemId: { in: inventoryItemIds } },
      select: {
        inventoryItemId: true,
        quantityInternal: true,
        quantityReserved: true,
        quantityIncoming: true,
        quantityFulfillment: true,
        quantityDamaged: true,
      },
    })
    const byItem = new Map<string, typeof levels>()
    for (const level of levels) {
      const bucket = byItem.get(level.inventoryItemId) ?? []
      bucket.push(level)
      byItem.set(level.inventoryItemId, bucket)
    }
    const out = new Map<string, { stockQty: number; inStock: boolean }>()
    for (const itemId of inventoryItemIds) {
      out.set(itemId, stockSnapshotFromLevels(byItem.get(itemId) ?? []))
    }
    return out
  }

  private async toPublicProduct(
    row: StorefrontProduct & {
      collections: Array<{ collectionId: string }>
    },
    stock: { stockQty: number; inStock: boolean },
  ): Promise<PublicProductDto> {
    return {
      id: row.id,
      title: row.title,
      handle: row.handle,
      description: row.description,
      salePrice: Number(row.salePrice),
      compareAtPrice: this.moneyOut(row.compareAtPrice),
      currency: row.currency,
      images: this.media.rewriteStoredImageUrls(row.images, row.tenantId, 'public'),
      inStock: stock.inStock,
      stockQty: stock.stockQty,
      collectionIds: row.collections.map((c) => c.collectionId),
    }
  }

  private async mapPublishedProducts(
    ctx: StorefrontPublicContext,
    rows: Array<
      StorefrontProduct & {
        collections: Array<{ collectionId: string }>
      }
    >,
  ): Promise<PublicProductDto[]> {
    const itemIds = rows.map((r) => r.inventoryItemId)
    const stockMap = await this.loadStockByInventoryItemIds(ctx.tenantId, itemIds)
    return Promise.all(
      rows.map((row) =>
        this.toPublicProduct(
          row,
          stockMap.get(row.inventoryItemId) ?? { stockQty: 0, inStock: false },
        ),
      ),
    )
  }

  async getSite(ctx: StorefrontPublicContext): Promise<PublicSiteDto> {
    const website = await this.prisma.website.findFirst({
      where: {
        id: ctx.websiteId,
        tenantId: ctx.tenantId,
        status: 'PUBLISHED',
      },
      select: {
        name: true,
        subdomain: true,
        theme: true,
        pages: {
          where: { status: 'PUBLISHED', tenantId: ctx.tenantId, websiteId: ctx.websiteId },
          orderBy: [{ type: 'asc' }, { slug: 'asc' }],
          select: { name: true, slug: true, type: true, systemKey: true },
        },
      },
    })
    if (!website) this.notFound()

    return {
      name: website.name,
      subdomain: website.subdomain,
      theme: website.theme,
      pages: website.pages.map((p) => ({
        name: p.name,
        slug: p.slug,
        type: p.type,
        systemKey: p.systemKey,
      })),
    }
  }

  async getPublishedPage(ctx: StorefrontPublicContext, slug: string): Promise<PublicPageDto> {
    const website = await this.prisma.website.findFirst({
      where: {
        id: ctx.websiteId,
        tenantId: ctx.tenantId,
        status: 'PUBLISHED',
      },
      select: { id: true },
    })
    if (!website) this.notFound()

    const page = await this.prisma.websitePage.findFirst({
      where: {
        websiteId: ctx.websiteId,
        tenantId: ctx.tenantId,
        slug,
        status: 'PUBLISHED',
      },
      select: {
        slug: true,
        name: true,
        type: true,
        systemKey: true,
        publishedContent: true,
      },
    })

    if (!page || page.publishedContent == null) {
      this.notFound()
    }

    const normalized = normalizeStoredPageContent(page.publishedContent)
    return {
      slug: page.slug,
      name: page.name,
      type: page.type,
      systemKey: page.systemKey,
      sections: normalized.sections,
    }
  }

  async listProducts(
    ctx: StorefrontPublicContext,
    filters: {
      collectionId?: string
      q?: string
      cursor?: string
      limit?: number
    },
  ): Promise<{
    data: PublicProductDto[]
    total: number
    nextCursor: string | null
    hasMore: boolean
  }> {
    const limit = Math.min(100, Math.max(1, filters.limit ?? 24))
    const q = filters.q?.trim()
    const collectionId = filters.collectionId?.trim()
    const cursor = decodeUpdatedAtIdCursor(filters.cursor)

    const where: Prisma.StorefrontProductWhereInput = {
      tenantId: ctx.tenantId,
      websiteId: ctx.websiteId,
      status: 'PUBLISHED',
      ...(collectionId ? { collections: { some: { collectionId } } } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: 'insensitive' } },
              { handle: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    }

    const [total, rows] = await Promise.all([
      this.prisma.storefrontProduct.count({ where }),
      this.prisma.storefrontProduct.findMany({
        where: { ...where, ...cursorWhereDesc(cursor) },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        include: { collections: { select: { collectionId: true } } },
      }),
    ])

    const hasMore = rows.length > limit
    const page = hasMore ? rows.slice(0, limit) : rows
    const data = await this.mapPublishedProducts(ctx, page)
    const last = page[page.length - 1]

    return {
      data,
      total,
      nextCursor: hasMore && last ? encodeUpdatedAtIdCursor(last) : null,
      hasMore,
    }
  }

  async getProductByHandle(
    ctx: StorefrontPublicContext,
    handle: string,
  ): Promise<PublicProductDto> {
    const row = await this.prisma.storefrontProduct.findFirst({
      where: {
        tenantId: ctx.tenantId,
        websiteId: ctx.websiteId,
        handle: handle.trim(),
        status: 'PUBLISHED',
      },
      include: { collections: { select: { collectionId: true } } },
    })
    if (!row) this.notFound()

    const stockMap = await this.loadStockByInventoryItemIds(ctx.tenantId, [row.inventoryItemId])
    return this.toPublicProduct(
      row,
      stockMap.get(row.inventoryItemId) ?? { stockQty: 0, inStock: false },
    )
  }

  async getCollectionByHandle(
    ctx: StorefrontPublicContext,
    handle: string,
  ): Promise<PublicCollectionDto> {
    const collection = await this.prisma.storefrontCollection.findFirst({
      where: { tenantId: ctx.tenantId, handle: handle.trim() },
      include: {
        products: {
          where: {
            product: {
              status: 'PUBLISHED',
              tenantId: ctx.tenantId,
              websiteId: ctx.websiteId,
            },
          },
          include: {
            product: {
              include: { collections: { select: { collectionId: true } } },
            },
          },
        },
      },
    })
    if (!collection) this.notFound()

    const productRows = collection.products.map((link) => link.product)
    const products = await this.mapPublishedProducts(ctx, productRows)

    return {
      id: collection.id,
      title: collection.title,
      handle: collection.handle,
      products,
    }
  }
}
