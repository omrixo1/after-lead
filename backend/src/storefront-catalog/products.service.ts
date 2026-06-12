import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import {
  Prisma,
  type InventoryItem,
  type InventoryLevel,
  StorefrontProductOrigin,
  type StorefrontProduct,
  type StorefrontProductStatus,
} from '@prisma/client'

import { InventoryService } from '../inventory/inventory.service'
import { PrismaService } from '../prisma/prisma.service'

import {
  cursorWhereAscDesignation,
  cursorWhereDesc,
  decodeDesignationIdCursor,
  decodeUpdatedAtIdCursor,
  encodeDesignationIdCursor,
  encodeUpdatedAtIdCursor,
} from './cursor-pagination.util'
import type { CreateStorefrontProductDto } from './dto/create-storefront-product.dto'
import type { UpdateStorefrontProductDto } from './dto/update-storefront-product.dto'
import {
  EXTERNAL_STOREFRONT_CHANNEL_TYPES,
  externalChannelLabel,
} from './native-inventory.util'
import { slugifyStorefrontHandle } from './slugify-handle'
import { StorefrontChannelMappingService } from './storefront-channel-mapping.service'
import { StorefrontMediaService } from './storefront-media.service'
import { stockSnapshotFromLevels } from './storefront-stock.util'

export type StorefrontInventoryPickerItem = {
  id: string
  designation: string
  sku: string | null
  stockQty: number
  inStock: boolean
  alreadyListed: boolean
  /** Prix de revient TND — suggestion pour préremplir la fiche vitrine. */
  suggestedSalePrice: number | null
  /** Libellés canal (ex. « Shopify ») si l’article est aussi vendu sur un canal externe. */
  externalChannelLabels: string[]
  /** Vrai si l’article est aussi sur un canal externe — le stock affiché chez le canal n’est pas poussé depuis le pool. */
  externalStockNotAutoSynced: boolean
}

export type StorefrontProductDto = {
  id: string
  tenantId: string
  websiteId: string
  inventoryItemId: string
  title: string
  handle: string
  description: string | null
  salePrice: number
  compareAtPrice: number | null
  currency: string
  images: string[]
  status: StorefrontProductStatus
  stockQty: number
  inStock: boolean
  inventoryDesignation: string
  inventorySku: string | null
  collectionIds: string[]
  origin: StorefrontProductOrigin
  externalChannelLabels: string[]
  externalStockNotAutoSynced: boolean
  createdAt: string
  updatedAt: string
}

@Injectable()
export class StorefrontProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly channelMappings: StorefrontChannelMappingService,
    private readonly media: StorefrontMediaService,
  ) {}

  private async assertWebsiteForTenant(tenantId: string, websiteId: string): Promise<void> {
    const website = await this.prisma.website.findFirst({
      where: { id: websiteId.trim(), tenantId },
      select: { id: true },
    })
    if (!website) {
      throw new BadRequestException('Site vitrine introuvable pour cette organisation.')
    }
  }

  private decimalMoney(value: number): Prisma.Decimal {
    return new Prisma.Decimal(value)
  }

  private moneyOut(value: Prisma.Decimal | null | undefined): number | null {
    if (value == null) return null
    return Number(value)
  }

  private async loadLevelsByItemIds(
    tenantId: string,
    itemIds: string[],
  ): Promise<Map<string, InventoryLevel[]>> {
    if (itemIds.length === 0) return new Map()
    const levels = await this.prisma.inventoryLevel.findMany({
      where: { tenantId, inventoryItemId: { in: itemIds } },
    })
    const map = new Map<string, InventoryLevel[]>()
    for (const level of levels) {
      const bucket = map.get(level.inventoryItemId) ?? []
      bucket.push(level)
      map.set(level.inventoryItemId, bucket)
    }
    return map
  }

  private async loadListedItemIds(
    tenantId: string,
    websiteId: string | undefined,
    itemIds: string[],
  ): Promise<Set<string>> {
    if (itemIds.length === 0) return new Set()
    const rows = await this.prisma.storefrontProduct.findMany({
      where: {
        tenantId,
        ...(websiteId ? { websiteId } : {}),
        inventoryItemId: { in: itemIds },
      },
      select: { inventoryItemId: true },
    })
    return new Set(rows.map((r) => r.inventoryItemId))
  }

  private async assertTenantInventoryItem(
    tenantId: string,
    inventoryItemId: string,
  ): Promise<InventoryItem> {
    const item = await this.prisma.inventoryItem.findFirst({
      where: { id: inventoryItemId, tenantId },
    })
    if (!item) {
      throw new BadRequestException(
        'Article inventaire introuvable ou hors de votre organisation.',
      )
    }
    return item
  }

  private async loadExternalChannelLabelsByItemIds(
    tenantId: string,
    itemIds: string[],
  ): Promise<Map<string, string[]>> {
    if (itemIds.length === 0) return new Map()
    const rows = await this.prisma.channelProductMapping.findMany({
      where: {
        tenantId,
        inventoryItemId: { in: itemIds },
        isActive: true,
        channelType: { in: EXTERNAL_STOREFRONT_CHANNEL_TYPES },
      },
      select: { inventoryItemId: true, channelType: true },
    })
    const map = new Map<string, Set<string>>()
    for (const row of rows) {
      const bucket = map.get(row.inventoryItemId) ?? new Set<string>()
      bucket.add(externalChannelLabel(row.channelType))
      map.set(row.inventoryItemId, bucket)
    }
    const out = new Map<string, string[]>()
    for (const [itemId, labels] of map) {
      out.set(itemId, [...labels].sort((a, b) => a.localeCompare(b, 'fr')))
    }
    return out
  }

  private async allocateUniqueProductHandle(
    websiteId: string,
    title: string,
    excludeId?: string,
    tx?: Prisma.TransactionClient,
  ): Promise<string> {
    const db = tx ?? this.prisma
    const base = slugifyStorefrontHandle(title)
    let candidate = base
    let suffix = 2
    // eslint-disable-next-line no-await-in-loop
    while (
      await db.storefrontProduct.findFirst({
        where: {
          websiteId,
          handle: candidate,
          ...(excludeId ? { NOT: { id: excludeId } } : {}),
        },
        select: { id: true },
      })
    ) {
      candidate = `${base}-${suffix}`
      suffix += 1
    }
    return candidate
  }

  private async assertUniqueProductHandle(
    websiteId: string,
    handle: string,
    excludeId?: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma
    const existing = await db.storefrontProduct.findFirst({
      where: {
        websiteId,
        handle,
        ...(excludeId ? { NOT: { id: excludeId } } : {}),
      },
      select: { id: true },
    })
    if (existing) {
      throw new ConflictException('Ce handle est déjà utilisé pour un produit vitrine.')
    }
  }

  private resolveCreateProductMode(dto: CreateStorefrontProductDto): 'link' | 'native' {
    const hasLink = Boolean(dto.inventoryItemId?.trim())
    const hasNative = dto.createInventory != null
    if (hasLink && hasNative) {
      throw new BadRequestException(
        'Indiquez soit inventoryItemId (lier un article), soit createInventory (créer un article natif), pas les deux.',
      )
    }
    if (!hasLink && !hasNative) {
      throw new BadRequestException(
        'Indiquez inventoryItemId ou createInventory pour créer une fiche vitrine.',
      )
    }
    return hasNative ? 'native' : 'link'
  }

  private async toProductDto(
    tenantId: string,
    row: StorefrontProduct & {
      inventoryItem: Pick<InventoryItem, 'designation' | 'sku'>
      collections?: Array<{ collectionId: string }>
    },
    levels?: InventoryLevel[],
  ): Promise<StorefrontProductDto> {
    const levelRows = levels ?? (await this.loadLevelsByItemIds(tenantId, [row.inventoryItemId])).get(row.inventoryItemId) ?? []
    const stock = stockSnapshotFromLevels(levelRows)
    const externalLabels = (
      await this.loadExternalChannelLabelsByItemIds(tenantId, [row.inventoryItemId])
    ).get(row.inventoryItemId) ?? []

    return {
      id: row.id,
      tenantId: row.tenantId,
      websiteId: row.websiteId,
      inventoryItemId: row.inventoryItemId,
      title: row.title,
      handle: row.handle,
      description: row.description,
      salePrice: Number(row.salePrice),
      compareAtPrice: this.moneyOut(row.compareAtPrice),
      currency: row.currency,
      images: this.media.rewriteStoredImageUrls(row.images, tenantId, 'dashboard'),
      status: row.status,
      stockQty: stock.stockQty,
      inStock: stock.inStock,
      inventoryDesignation: row.inventoryItem.designation,
      inventorySku: row.inventoryItem.sku,
      collectionIds: (row.collections ?? []).map((c) => c.collectionId),
      origin: row.origin,
      externalChannelLabels: externalLabels,
      externalStockNotAutoSynced: externalLabels.length > 0,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  }

  async listInventoryPicker(
    tenantId: string,
    filters: { websiteId?: string; q?: string; cursor?: string; limit?: number },
  ): Promise<{
    data: StorefrontInventoryPickerItem[]
    total: number
    nextCursor: string | null
    hasMore: boolean
  }> {
    const limit = Math.min(200, Math.max(1, filters.limit ?? 50))
    const q = filters.q?.trim()
    const cursor = decodeDesignationIdCursor(filters.cursor)

    const where: Prisma.InventoryItemWhereInput = {
      tenantId,
      ...(q
        ? {
            OR: [
              { designation: { contains: q, mode: 'insensitive' } },
              { sku: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    }

    const [total, rows] = await Promise.all([
      this.prisma.inventoryItem.count({ where }),
      this.prisma.inventoryItem.findMany({
        where: { ...where, ...cursorWhereAscDesignation(cursor) },
        orderBy: [{ designation: 'asc' }, { id: 'asc' }],
        take: limit + 1,
        select: { id: true, designation: true, sku: true, costPrice: true },
      }),
    ])

    const hasMore = rows.length > limit
    const page = hasMore ? rows.slice(0, limit) : rows
    const itemIds = page.map((r) => r.id)
    const websiteId = filters.websiteId?.trim()
    const [levelsMap, listed, externalLabels] = await Promise.all([
      this.loadLevelsByItemIds(tenantId, itemIds),
      this.loadListedItemIds(tenantId, websiteId, itemIds),
      this.loadExternalChannelLabelsByItemIds(tenantId, itemIds),
    ])

    const data = page.map((row) => {
      const stock = stockSnapshotFromLevels(levelsMap.get(row.id) ?? [])
      const labels = externalLabels.get(row.id) ?? []
      const cost = Number(row.costPrice)
      const suggestedSalePrice = Number.isFinite(cost) && cost > 0 ? cost : null
      return {
        id: row.id,
        designation: row.designation,
        sku: row.sku,
        stockQty: stock.stockQty,
        inStock: stock.inStock,
        alreadyListed: listed.has(row.id),
        suggestedSalePrice,
        externalChannelLabels: labels,
        externalStockNotAutoSynced: labels.length > 0,
      }
    })

    const last = page[page.length - 1]
    return {
      data,
      total,
      nextCursor:
        hasMore && last
          ? encodeDesignationIdCursor({ designation: last.designation, id: last.id })
          : null,
      hasMore,
    }
  }

  async listProducts(
    tenantId: string,
    filters: {
      websiteId?: string
      status?: StorefrontProductStatus
      collectionId?: string
      q?: string
      cursor?: string
      limit?: number
    },
  ): Promise<{
    data: StorefrontProductDto[]
    total: number
    nextCursor: string | null
    hasMore: boolean
  }> {
    const limit = Math.min(200, Math.max(1, filters.limit ?? 50))
    const q = filters.q?.trim()
    const collectionId = filters.collectionId?.trim()
    const cursor = decodeUpdatedAtIdCursor(filters.cursor)

    const where: Prisma.StorefrontProductWhereInput = {
      tenantId,
      ...(filters.websiteId?.trim() ? { websiteId: filters.websiteId.trim() } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(collectionId
        ? { collections: { some: { collectionId } } }
        : {}),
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
        include: {
          inventoryItem: { select: { designation: true, sku: true } },
          collections: { select: { collectionId: true } },
        },
      }),
    ])

    const hasMore = rows.length > limit
    const page = hasMore ? rows.slice(0, limit) : rows
    const levelsMap = await this.loadLevelsByItemIds(
      tenantId,
      page.map((r) => r.inventoryItemId),
    )

    const data = await Promise.all(
      page.map((row) =>
        this.toProductDto(tenantId, row, levelsMap.get(row.inventoryItemId) ?? []),
      ),
    )

    const last = page[page.length - 1]
    return {
      data,
      total,
      nextCursor: hasMore && last ? encodeUpdatedAtIdCursor(last) : null,
      hasMore,
    }
  }

  async getProduct(tenantId: string, id: string): Promise<StorefrontProductDto> {
    const row = await this.prisma.storefrontProduct.findFirst({
      where: { id, tenantId },
      include: {
        inventoryItem: { select: { designation: true, sku: true } },
        collections: { select: { collectionId: true } },
      },
    })
    if (!row) throw new NotFoundException('Produit vitrine introuvable.')
    return this.toProductDto(tenantId, row)
  }

  async createProduct(
    tenantId: string,
    dto: CreateStorefrontProductDto,
  ): Promise<StorefrontProductDto> {
    const mode = this.resolveCreateProductMode(dto)
    const title = dto.title.trim()
    if (!title) {
      throw new BadRequestException('Le titre est requis.')
    }
    if (!(dto.salePrice > 0)) {
      throw new BadRequestException('Le prix de vente doit être strictement positif.')
    }

    const websiteId = dto.websiteId.trim()
    await this.assertWebsiteForTenant(tenantId, websiteId)

    if (mode === 'link') {
      await this.assertTenantInventoryItem(tenantId, dto.inventoryItemId!.trim())
    }

    const handleInput = dto.handle?.trim() || null
    const targetStatus = dto.status ?? 'DRAFT'

    const row = await this.prisma.$transaction(async (tx) => {
      let inventoryItemId: string

      if (mode === 'native') {
        const ci = dto.createInventory!
        const designation = ci.designation?.trim() || title
        const created = await this.inventory.createNativeItemWithOpeningStock(
          tenantId,
          {
            designation,
            sku: ci.sku?.trim() || null,
            openingQty: ci.openingQty,
            warehouseId: ci.warehouseId?.trim() || null,
            openingStockByWarehouse: ci.openingStockByWarehouse?.map((row) => ({
              warehouseId: row.warehouseId.trim(),
              qty: row.qty,
            })),
            note: 'Stock initial — produit vitrine native',
          },
          tx,
        )
        inventoryItemId = created.id
      } else {
        inventoryItemId = dto.inventoryItemId!.trim()
      }

      const existingListing = await tx.storefrontProduct.findFirst({
        where: { websiteId, inventoryItemId },
        select: { id: true },
      })
      if (existingListing) {
        throw new ConflictException(
          'Cet article inventaire a déjà une fiche sur ce site vitrine.',
        )
      }

      const handle =
        handleInput || (await this.allocateUniqueProductHandle(websiteId, title, undefined, tx))
      await this.assertUniqueProductHandle(websiteId, handle, undefined, tx)

      const created = await tx.storefrontProduct.create({
        data: {
          tenantId,
          websiteId,
          inventoryItemId,
          title,
          handle,
          description: dto.description?.trim() || null,
          salePrice: this.decimalMoney(dto.salePrice),
          compareAtPrice:
            dto.compareAtPrice != null ? this.decimalMoney(dto.compareAtPrice) : null,
          currency: (dto.currency?.trim() || 'TND').slice(0, 8),
          images: dto.images ?? [],
          status: targetStatus,
          origin:
            mode === 'native'
              ? StorefrontProductOrigin.NATIVE
              : StorefrontProductOrigin.LINKED,
        },
        include: {
          inventoryItem: { select: { designation: true, sku: true } },
          collections: { select: { collectionId: true } },
        },
      })

      if (targetStatus === 'PUBLISHED') {
        await this.channelMappings.upsertPublishedMapping(tx, {
          tenantId,
          websiteId,
          storefrontProductId: created.id,
          inventoryItemId: created.inventoryItemId,
          title: created.title,
        })
      }

      return created
    })

    return this.toProductDto(tenantId, row)
  }

  async updateProduct(
    tenantId: string,
    id: string,
    dto: UpdateStorefrontProductDto,
  ): Promise<StorefrontProductDto> {
    const existing = await this.prisma.storefrontProduct.findFirst({
      where: { id, tenantId },
    })
    if (!existing) throw new NotFoundException('Produit vitrine introuvable.')

    const data: Prisma.StorefrontProductUpdateInput = {}

    if (dto.title !== undefined) data.title = dto.title.trim()
    if (dto.description !== undefined) {
      data.description = dto.description?.trim() || null
    }
    if (dto.salePrice !== undefined) data.salePrice = this.decimalMoney(dto.salePrice)
    if (dto.compareAtPrice !== undefined) {
      data.compareAtPrice =
        dto.compareAtPrice == null ? null : this.decimalMoney(dto.compareAtPrice)
    }
    if (dto.currency !== undefined) data.currency = dto.currency.trim().slice(0, 8)
    if (dto.images !== undefined) data.images = dto.images
    if (dto.status !== undefined) data.status = dto.status

    if (dto.handle !== undefined) {
      const handle = dto.handle.trim()
      await this.assertUniqueProductHandle(existing.websiteId, handle, id)
      data.handle = handle
    } else if (dto.title !== undefined) {
      // handle inchangé sauf collision explicite
    }

    const prevStatus = existing.status
    const nextStatus = dto.status ?? prevStatus
    const titleForMapping = (dto.title ?? existing.title).trim()

    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.storefrontProduct.update({
        where: { id },
        data,
        include: {
          inventoryItem: { select: { designation: true, sku: true } },
          collections: { select: { collectionId: true } },
        },
      })

      if (prevStatus !== 'PUBLISHED' && nextStatus === 'PUBLISHED') {
        await this.channelMappings.upsertPublishedMapping(tx, {
          tenantId,
          websiteId: updated.websiteId,
          storefrontProductId: updated.id,
          inventoryItemId: updated.inventoryItemId,
          title: titleForMapping,
        })
      } else if (prevStatus === 'PUBLISHED' && nextStatus !== 'PUBLISHED') {
        await this.channelMappings.deactivateMapping(tx, {
          tenantId,
          websiteId: updated.websiteId,
          storefrontProductId: updated.id,
        })
      } else if (nextStatus === 'PUBLISHED') {
        await this.channelMappings.upsertPublishedMapping(tx, {
          tenantId,
          websiteId: updated.websiteId,
          storefrontProductId: updated.id,
          inventoryItemId: updated.inventoryItemId,
          title: titleForMapping,
        })
      }

      return updated
    })

    return this.toProductDto(tenantId, row)
  }

  async deleteProduct(
    tenantId: string,
    id: string,
    options?: { deleteInventory?: boolean },
  ): Promise<{ inventoryItemId: string; inventoryDeleted: boolean }> {
    const existing = await this.prisma.storefrontProduct.findFirst({
      where: { id, tenantId },
      select: { id: true, origin: true, inventoryItemId: true, websiteId: true },
    })
    if (!existing) throw new NotFoundException('Produit vitrine introuvable.')

    const shouldDeleteInventory =
      existing.origin === StorefrontProductOrigin.NATIVE &&
      options?.deleteInventory === true
    const inventoryItemId = existing.inventoryItemId

    await this.prisma.$transaction(async (tx) => {
      await this.channelMappings.deactivateMapping(tx, {
        tenantId,
        websiteId: existing.websiteId,
        storefrontProductId: existing.id,
      })
      await tx.storefrontProduct.delete({ where: { id } })
    })

    if (shouldDeleteInventory) {
      await this.inventory.delete(tenantId, inventoryItemId)
    }

    return {
      inventoryItemId,
      inventoryDeleted: shouldDeleteInventory,
    }
  }

  async duplicateProduct(_tenantId: string, _id: string): Promise<never> {
    throw new BadRequestException(
      'La duplication est désactivée — créez une fiche sur un autre site ou liez un autre article.',
    )
  }

  async backfillWebsiteChannelMappings(tenantId: string): Promise<{ mappingsEnsured: number }> {
    const mappingsEnsured = await this.channelMappings.backfillPublishedMappingsForTenant(tenantId)
    return { mappingsEnsured }
  }
}
