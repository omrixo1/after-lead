import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { AppConnection } from '@prisma/client'

import { CredentialsCryptoService } from '../apps/core/credentials-crypto'
import {
  shopifyGraphqlRequest,
  type ShopifyGraphqlResponse,
} from '../apps/providers/shopify/shopify-graphql'
import type { ShopifyCredentials } from '../apps/providers/shopify/shopify-verify'
import { ShopifyOfflineTokenService } from '../apps/providers/shopify/shopify-offline-token.service'
import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'

export type CategoryRow = {
  id: string
  name: string
  parentId: string | null
  imageUrl: string | null
  archivedAt: string | null
  productsCount: number
  createdAt: string
  updatedAt: string
}

const DEFAULT_SHOPIFY_API_VERSION = '2025-01'

const TYPES_QUERY = `
query CategoryTypes($cursor: String, $first: Int!) {
  products(first: $first, after: $cursor) {
    pageInfo { hasNextPage endCursor }
    edges { node { productType } }
  }
}`

const COLLECTIONS_QUERY = `
query CategoryCollections($first: Int!) {
  collections(first: $first) {
    edges { node { title } }
  }
}`

type TypesPage = {
  products: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null }
    edges: Array<{ node: { productType?: string | null } }>
  }
}

type CollectionsPage = {
  collections: { edges: Array<{ node: { title?: string | null } }> }
}

/**
 * Catégories catalogue (Produits → Catégories) : arbre simple,
 * compteurs de produits, assignation en masse et import des types /
 * collections Shopify comme catégories de premier niveau.
 */
@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CredentialsCryptoService,
    private readonly config: ConfigService,
    @Optional() private readonly tokens?: ShopifyOfflineTokenService,
  ) {}

  async list(tenantId: string): Promise<CategoryRow[]> {
    const [categories, counts] = await Promise.all([
      this.prisma.productCategory.findMany({
        where: { tenantId },
        orderBy: [{ archivedAt: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.product.groupBy({
        by: ['categoryId'],
        where: { tenantId, categoryId: { not: null } },
        _count: { _all: true },
      }),
    ])
    const countByCategory = new Map(
      counts.map((row) => [row.categoryId as string, row._count._all]),
    )
    return categories.map((category) => ({
      id: category.id,
      name: category.name,
      parentId: category.parentId,
      imageUrl: category.imageUrl,
      archivedAt: category.archivedAt?.toISOString() ?? null,
      productsCount: countByCategory.get(category.id) ?? 0,
      createdAt: category.createdAt.toISOString(),
      updatedAt: category.updatedAt.toISOString(),
    }))
  }

  private async getOwned(tenantId: string, id: string) {
    const category = await this.prisma.productCategory.findFirst({
      where: { id, tenantId },
    })
    if (!category) throw new NotFoundException(apiMessage('inventory.categoryNotFound'))
    return category
  }

  /** Le parent doit exister, appartenir au tenant, et ne pas créer de cycle. */
  private async assertValidParent(
    tenantId: string,
    categoryId: string | null,
    parentId: string | null | undefined,
  ): Promise<void> {
    if (parentId == null) return
    const parent = await this.getOwned(tenantId, parentId)
    if (categoryId && parent.id === categoryId) {
      throw new BadRequestException(apiMessage('inventory.categoryOwnParent'))
    }
    // Remonter la chaîne des parents pour détecter un cycle.
    let cursor: string | null = parent.parentId
    const seen = new Set<string>([parent.id])
    while (cursor) {
      if (categoryId && cursor === categoryId) {
        throw new BadRequestException(apiMessage('inventory.categoryLoop'))
      }
      if (seen.has(cursor)) break
      seen.add(cursor)
      const next = await this.prisma.productCategory.findFirst({
        where: { id: cursor, tenantId },
        select: { parentId: true },
      })
      cursor = next?.parentId ?? null
    }
  }

  async create(
    tenantId: string,
    input: { name: string; parentId?: string | null; imageUrl?: string | null },
  ): Promise<CategoryRow> {
    const name = input.name?.trim()
    if (!name) throw new BadRequestException(apiMessage('inventory.categoryNameRequired'))
    await this.assertValidParent(tenantId, null, input.parentId)
    const created = await this.prisma.productCategory.create({
      data: {
        tenantId,
        name,
        parentId: input.parentId ?? null,
        imageUrl: input.imageUrl?.trim() ? input.imageUrl.trim() : null,
      },
    })
    return this.toRow(created, 0)
  }

  async update(
    tenantId: string,
    id: string,
    input: { name?: string; parentId?: string | null; imageUrl?: string | null },
  ): Promise<CategoryRow> {
    const existing = await this.getOwned(tenantId, id)
    if (input.parentId !== undefined) {
      await this.assertValidParent(tenantId, id, input.parentId)
    }
    const name = input.name !== undefined ? input.name.trim() : existing.name
    if (!name) throw new BadRequestException(apiMessage('inventory.categoryNameRequired'))
    const updated = await this.prisma.productCategory.update({
      where: { id },
      data: {
        name,
        ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
        ...(input.imageUrl !== undefined
          ? { imageUrl: input.imageUrl?.trim() ? input.imageUrl.trim() : null }
          : {}),
      },
    })
    const count = await this.prisma.product.count({
      where: { tenantId, categoryId: id },
    })
    return this.toRow(updated, count)
  }

  async archive(tenantId: string, id: string): Promise<CategoryRow> {
    await this.getOwned(tenantId, id)
    const updated = await this.prisma.productCategory.update({
      where: { id },
      data: { archivedAt: new Date() },
    })
    const count = await this.prisma.product.count({
      where: { tenantId, categoryId: id },
    })
    return this.toRow(updated, count)
  }

  async restore(tenantId: string, id: string): Promise<CategoryRow> {
    await this.getOwned(tenantId, id)
    const updated = await this.prisma.productCategory.update({
      where: { id },
      data: { archivedAt: null },
    })
    const count = await this.prisma.product.count({
      where: { tenantId, categoryId: id },
    })
    return this.toRow(updated, count)
  }

  /** Assignation en masse depuis le Catalogue (categoryId null = retirer). */
  async assign(
    tenantId: string,
    productIds: string[],
    categoryId: string | null,
  ): Promise<{ updated: number }> {
    const ids = [...new Set(productIds.filter(Boolean))]
    if (ids.length === 0) throw new BadRequestException(apiMessage('inventory.noProductSelected'))
    if (categoryId) {
      const category = await this.getOwned(tenantId, categoryId)
      if (category.archivedAt) {
        throw new BadRequestException(apiMessage('inventory.cannotAssignArchivedCategory'))
      }
    }
    const result = await this.prisma.product.updateMany({
      where: { tenantId, id: { in: ids } },
      data: { categoryId },
    })
    return { updated: result.count }
  }

  /**
   * Import « types de produits » + titres de collections Shopify comme
   * catégories de premier niveau (idempotent, insensible à la casse).
   * Les échecs par connexion sont rapportés sans bloquer les autres.
   */
  async importFromShopify(tenantId: string): Promise<{
    created: string[]
    alreadyExisted: number
    connections: Array<{ connectionId: string; name: string; ok: boolean; error?: string }>
  }> {
    const connections = await this.prisma.appConnection.findMany({
      where: { tenantId, provider: 'shopify', status: 'CONNECTED' },
    })
    if (connections.length === 0) {
      throw new BadRequestException(apiMessage('inventory.noShopifyShop'))
    }
    const existing = await this.prisma.productCategory.findMany({
      where: { tenantId },
      select: { name: true },
    })
    const known = new Set(existing.map((c) => c.name.trim().toLowerCase()))
    const created: string[] = []
    let alreadyExisted = 0
    const report: Array<{ connectionId: string; name: string; ok: boolean; error?: string }> = []

    for (const connection of connections) {
      try {
        const names = await this.fetchShopifyCategoryNames(connection)
        for (const rawName of names) {
          const name = rawName.trim()
          if (!name) continue
          const key = name.toLowerCase()
          if (known.has(key)) {
            alreadyExisted += 1
            continue
          }
          await this.prisma.productCategory.create({
            data: { tenantId, name },
          })
          known.add(key)
          created.push(name)
        }
        report.push({ connectionId: connection.id, name: connection.name, ok: true })
      } catch (err) {
        report.push({
          connectionId: connection.id,
          name: connection.name,
          ok: false,
          error: err instanceof Error ? err.message : 'Erreur boutique',
        })
      }
    }
    return { created, alreadyExisted, connections: report }
  }

  private async fetchShopifyCategoryNames(connection: AppConnection): Promise<string[]> {
    if (this.tokens) {
      connection = await this.tokens.ensureFreshConnection(connection)
    }
    const creds = this.crypto.decryptJson<ShopifyCredentials>(connection.credentialsEnc)
    if (!creds.accessToken || !creds.shop) {
      throw new BadRequestException(apiMessage('inventory.shopifyNoToken'))
    }
    const apiVersion =
      this.config.get<string>('SHOPIFY_API_VERSION')?.trim() || DEFAULT_SHOPIFY_API_VERSION
    const names = new Set<string>()

    let cursor: string | null = null
    for (let page = 0; page < 4; page += 1) {
      const gqlArgs = {
        apiVersion,
        operation: 'CategoryTypes',
        query: TYPES_QUERY,
        variables: { cursor, first: 250 },
      }
      const result: ShopifyGraphqlResponse<TypesPage> = this.tokens
        ? await this.tokens.runGraphql<TypesPage>(connection, gqlArgs)
        : await shopifyGraphqlRequest<TypesPage>({
            shop: creds.shop,
            accessToken: creds.accessToken,
            ...gqlArgs,
          })
      for (const edge of result.data.products.edges) {
        const type = edge.node.productType?.trim()
        if (type) names.add(type)
      }
      if (!result.data.products.pageInfo.hasNextPage) break
      cursor = result.data.products.pageInfo.endCursor
    }

    const collectionsArgs = {
      apiVersion,
      operation: 'CategoryCollections',
      query: COLLECTIONS_QUERY,
      variables: { first: 250 },
    }
    const collections = this.tokens
      ? await this.tokens.runGraphql<CollectionsPage>(connection, collectionsArgs)
      : await shopifyGraphqlRequest<CollectionsPage>({
          shop: creds.shop,
          accessToken: creds.accessToken,
          ...collectionsArgs,
        })
    for (const edge of collections.data.collections.edges) {
      const title = edge.node.title?.trim()
      if (title) names.add(title)
    }
    return [...names]
  }

  private toRow(
    category: {
      id: string
      name: string
      parentId: string | null
      imageUrl: string | null
      archivedAt: Date | null
      createdAt: Date
      updatedAt: Date
    },
    productsCount: number,
  ): CategoryRow {
    return {
      id: category.id,
      name: category.name,
      parentId: category.parentId,
      imageUrl: category.imageUrl,
      archivedAt: category.archivedAt?.toISOString() ?? null,
      productsCount,
      createdAt: category.createdAt.toISOString(),
      updatedAt: category.updatedAt.toISOString(),
    }
  }
}
