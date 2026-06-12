import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'

import {
  cursorWhereDesc,
  decodeUpdatedAtIdCursor,
  encodeUpdatedAtIdCursor,
} from './cursor-pagination.util'
import type { CreateStorefrontCollectionDto } from './dto/create-storefront-collection.dto'
import type { UpdateStorefrontCollectionDto } from './dto/update-storefront-collection.dto'
import { slugifyStorefrontHandle } from './slugify-handle'

export type StorefrontCollectionDto = {
  id: string
  tenantId: string
  title: string
  handle: string
  parentId: string | null
  productIds: string[]
  productCount: number
  childCount: number
  createdAt: string
  updatedAt: string
  children?: StorefrontCollectionDto[]
}

type CollectionRow = {
  id: string
  tenantId: string
  title: string
  handle: string
  parentId: string | null
  createdAt: Date
  updatedAt: Date
  products?: Array<{ productId: string }>
  _count?: { children: number }
}

@Injectable()
export class StorefrontCollectionsService {
  constructor(private readonly prisma: PrismaService) {}

  private async allocateUniqueCollectionHandle(
    tenantId: string,
    title: string,
    excludeId?: string,
  ): Promise<string> {
    const base = slugifyStorefrontHandle(title)
    let candidate = base
    let suffix = 2
    // eslint-disable-next-line no-await-in-loop
    while (
      await this.prisma.storefrontCollection.findFirst({
        where: {
          tenantId,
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

  private async assertUniqueCollectionHandle(
    tenantId: string,
    handle: string,
    excludeId?: string,
  ): Promise<void> {
    const existing = await this.prisma.storefrontCollection.findFirst({
      where: {
        tenantId,
        handle,
        ...(excludeId ? { NOT: { id: excludeId } } : {}),
      },
      select: { id: true },
    })
    if (existing) {
      throw new ConflictException('Ce handle est déjà utilisé pour une collection.')
    }
  }

  /**
   * Valide l’affectation parente (max 3 niveaux : catégorie → sous-catégorie → gamme).
   */
  private async resolveParentId(
    tenantId: string,
    collectionId: string | null,
    parentIdInput: string | null | undefined,
    mode: 'create' | 'update',
  ): Promise<string | null | undefined> {
    if (parentIdInput === undefined) return undefined
    const parentId = parentIdInput?.trim() || null

    if (!parentId) return null

    if (collectionId && parentId === collectionId) {
      throw new BadRequestException('Une catégorie ne peut pas être sa propre parente.')
    }

    const parent = await this.prisma.storefrontCollection.findFirst({
      where: { id: parentId, tenantId },
      select: { id: true, parentId: true },
    })
    if (!parent) {
      throw new BadRequestException('Catégorie parente introuvable.')
    }
    if (parent.parentId != null) {
      const grandparent = await this.prisma.storefrontCollection.findFirst({
        where: { id: parent.parentId, tenantId },
        select: { parentId: true },
      })
      if (grandparent?.parentId != null) {
        throw new BadRequestException(
          'Impossible de créer un 4ᵉ niveau — maximum 3 niveaux (catégorie → sous-catégorie → gamme).',
        )
      }
    }

    if (collectionId) {
      const childCount = await this.prisma.storefrontCollection.count({
        where: { tenantId, parentId: collectionId },
      })
      if (childCount > 0) {
        throw new BadRequestException(
          'Une catégorie qui possède des sous-catégories ne peut pas devenir sous-catégorie.',
        )
      }
    }

    if (mode === 'update' && collectionId) {
      const wouldCreateCycle = await this.prisma.storefrontCollection.findFirst({
        where: { id: parentId, tenantId, parentId: collectionId },
        select: { id: true },
      })
      if (wouldCreateCycle) {
        throw new BadRequestException('Hiérarchie de catégories invalide.')
      }
    }

    return parentId
  }

  private toCollectionDto(row: CollectionRow): StorefrontCollectionDto {
    const productIds = (row.products ?? []).map((p) => p.productId)
    return {
      id: row.id,
      tenantId: row.tenantId,
      title: row.title,
      handle: row.handle,
      parentId: row.parentId,
      productIds,
      productCount: productIds.length,
      childCount: row._count?.children ?? 0,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  }

  private buildCollectionTree(flat: StorefrontCollectionDto[]): StorefrontCollectionDto[] {
    const byId = new Map(flat.map((c) => [c.id, { ...c, children: [] as StorefrontCollectionDto[] }]))
    const roots: StorefrontCollectionDto[] = []
    for (const node of byId.values()) {
      if (node.parentId && byId.has(node.parentId)) {
        byId.get(node.parentId)!.children!.push(node)
      } else {
        roots.push(node)
      }
    }
    const sortNodes = (nodes: StorefrontCollectionDto[]) => {
      nodes.sort((a, b) => a.title.localeCompare(b.title, 'fr'))
      for (const n of nodes) {
        if (n.children?.length) sortNodes(n.children)
      }
    }
    sortNodes(roots)
    return roots
  }

  async listCollections(
    tenantId: string,
    filters: { q?: string; cursor?: string; limit?: number; tree?: boolean },
  ): Promise<{
    data: StorefrontCollectionDto[]
    total: number
    nextCursor: string | null
    hasMore: boolean
  }> {
    if (filters.tree) {
      const where: Prisma.StorefrontCollectionWhereInput = { tenantId }
      const q = filters.q?.trim()
      if (q) {
        where.OR = [
          { title: { contains: q, mode: 'insensitive' } },
          { handle: { contains: q, mode: 'insensitive' } },
        ]
      }
      const rows = await this.prisma.storefrontCollection.findMany({
        where,
        orderBy: [{ title: 'asc' }, { id: 'asc' }],
        include: {
          products: { select: { productId: true } },
          _count: { select: { children: true } },
        },
      })
      const flat = rows.map((row) => this.toCollectionDto(row))
      const data = this.buildCollectionTree(flat)
      return { data, total: flat.length, nextCursor: null, hasMore: false }
    }

    const limit = Math.min(200, Math.max(1, filters.limit ?? 50))
    const q = filters.q?.trim()
    const cursor = decodeUpdatedAtIdCursor(filters.cursor)

    const where: Prisma.StorefrontCollectionWhereInput = {
      tenantId,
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
      this.prisma.storefrontCollection.count({ where }),
      this.prisma.storefrontCollection.findMany({
        where: { ...where, ...cursorWhereDesc(cursor) },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        include: {
          products: { select: { productId: true } },
          _count: { select: { children: true } },
        },
      }),
    ])

    const hasMore = rows.length > limit
    const page = hasMore ? rows.slice(0, limit) : rows
    const data = page.map((row) => this.toCollectionDto(row))
    const last = page[page.length - 1]

    return {
      data,
      total,
      nextCursor: hasMore && last ? encodeUpdatedAtIdCursor(last) : null,
      hasMore,
    }
  }

  async getCollection(tenantId: string, id: string): Promise<StorefrontCollectionDto> {
    const row = await this.prisma.storefrontCollection.findFirst({
      where: { id, tenantId },
      include: {
        products: { select: { productId: true } },
        _count: { select: { children: true } },
      },
    })
    if (!row) throw new NotFoundException('Collection introuvable.')
    return this.toCollectionDto(row)
  }

  async createCollection(
    tenantId: string,
    dto: CreateStorefrontCollectionDto,
  ): Promise<StorefrontCollectionDto> {
    const handle =
      dto.handle?.trim() ||
      (await this.allocateUniqueCollectionHandle(tenantId, dto.title))
    await this.assertUniqueCollectionHandle(tenantId, handle)

    const parentId = await this.resolveParentId(
      tenantId,
      null,
      dto.parentId,
      'create',
    )

    const row = await this.prisma.storefrontCollection.create({
      data: {
        tenantId,
        title: dto.title.trim(),
        handle,
        ...(parentId != null ? { parentId } : {}),
      },
      include: {
        products: { select: { productId: true } },
        _count: { select: { children: true } },
      },
    })
    return this.toCollectionDto(row)
  }

  async updateCollection(
    tenantId: string,
    id: string,
    dto: UpdateStorefrontCollectionDto,
  ): Promise<StorefrontCollectionDto> {
    const existing = await this.prisma.storefrontCollection.findFirst({
      where: { id, tenantId },
    })
    if (!existing) throw new NotFoundException('Collection introuvable.')

    const data: Prisma.StorefrontCollectionUpdateInput = {}
    if (dto.title !== undefined) data.title = dto.title.trim()
    if (dto.handle !== undefined) {
      const handle = dto.handle.trim()
      await this.assertUniqueCollectionHandle(tenantId, handle, id)
      data.handle = handle
    }

    const parentId = await this.resolveParentId(tenantId, id, dto.parentId, 'update')
    if (parentId !== undefined) {
      data.parent = parentId
        ? { connect: { id: parentId } }
        : { disconnect: true }
    }

    const row = await this.prisma.storefrontCollection.update({
      where: { id },
      data,
      include: {
        products: { select: { productId: true } },
        _count: { select: { children: true } },
      },
    })
    return this.toCollectionDto(row)
  }

  async deleteCollection(tenantId: string, id: string): Promise<{ childCount: number }> {
    const existing = await this.prisma.storefrontCollection.findFirst({
      where: { id, tenantId },
      select: { id: true },
    })
    if (!existing) throw new NotFoundException('Collection introuvable.')

    const childCount = await this.prisma.storefrontCollection.count({
      where: { tenantId, parentId: id },
    })

    await this.prisma.storefrontCollection.delete({ where: { id } })
    return { childCount }
  }

  private async assertTenantProducts(
    tenantId: string,
    productIds: string[],
  ): Promise<void> {
    if (productIds.length === 0) return
    const unique = [...new Set(productIds.map((id) => id.trim()).filter(Boolean))]
    const count = await this.prisma.storefrontProduct.count({
      where: { tenantId, id: { in: unique } },
    })
    if (count !== unique.length) {
      throw new BadRequestException(
        'Un ou plusieurs produits vitrine sont introuvables ou hors organisation.',
      )
    }
  }

  async mutateCollectionProducts(
    tenantId: string,
    collectionId: string,
    input: { assign?: string[]; unassign?: string[] },
  ): Promise<StorefrontCollectionDto> {
    const collection = await this.prisma.storefrontCollection.findFirst({
      where: { id: collectionId, tenantId },
      select: { id: true },
    })
    if (!collection) throw new NotFoundException('Collection introuvable.')

    const assign = [...new Set((input.assign ?? []).map((id) => id.trim()).filter(Boolean))]
    const unassign = [...new Set((input.unassign ?? []).map((id) => id.trim()).filter(Boolean))]

    if (assign.length === 0 && unassign.length === 0) {
      throw new BadRequestException('Indiquez assign ou unassign.')
    }

    await this.assertTenantProducts(tenantId, [...assign, ...unassign])

    await this.prisma.$transaction(async (tx) => {
      if (unassign.length > 0) {
        await tx.storefrontCollectionProduct.deleteMany({
          where: { collectionId, productId: { in: unassign } },
        })
      }
      if (assign.length > 0) {
        await tx.storefrontCollectionProduct.createMany({
          data: assign.map((productId) => ({ collectionId, productId })),
          skipDuplicates: true,
        })
      }
    })

    return this.getCollection(tenantId, collectionId)
  }
}
