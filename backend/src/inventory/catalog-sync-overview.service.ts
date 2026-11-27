import { Injectable } from '@nestjs/common'

import { PrismaService } from '../prisma/prisma.service'
import { ProductsService } from './products.service'
import { NOT_HELD_LEVEL } from './stock-position'

export type CatalogSyncStatus = 'linked' | 'unlinked' | 'failed'

export type CatalogSyncRow = {
  key: string
  kind: 'mapping' | 'order_line'
  connectionId: string | null
  connectionName: string | null
  provider: string | null
  externalProductId: string | null
  externalVariantId: string | null
  title: string
  sku: string | null
  imageUrl: string | null
  status: CatalogSyncStatus
  reason: string | null
  variantsCount: number
  linkedCount: number
  inventoryAvailable: number | null
  ordersCount: number
  mappingId: string | null
  productId: string | null
  /** True when at least one linked ERP variant is a commercial pack. */
  linkedIsBundle?: boolean
}

/**
 * Vue « Synchronisation catalogue » (remplace « Produits à lier ») :
 * un produit canal par ligne, avec son état de liaison. Les groupes de
 * lignes de commande non liées sont fusionnés dans la même liste.
 */
@Injectable()
export class CatalogSyncOverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly products: ProductsService,
  ) {}

  async overview(
    tenantId: string,
    args: { connectionId?: string; status?: CatalogSyncStatus; q?: string } = {},
  ): Promise<{
    kpi: { total: number; linked: number; unlinked: number; failed: number }
    rows: CatalogSyncRow[]
  }> {
    const mappings = await this.prisma.productMapping.findMany({
      where: {
        connection: { tenantId },
        ...(args.connectionId ? { connectionId: args.connectionId } : {}),
      },
      include: {
        connection: { select: { id: true, name: true, provider: true } },
        variant: {
          select: {
            id: true,
            productId: true,
            sku: true,
            isBundle: true,
            product: { select: { id: true, title: true, imageUrl: true } },
            levels: {
              where: { warehouse: { archivedAt: null }, ...NOT_HELD_LEVEL },
              select: { onHand: true, reserved: true },
            },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: 3000,
    })

    const channelProducts = await this.prisma.channelProduct.findMany({
      where: { connection: { tenantId } },
      select: {
        connectionId: true,
        externalProductId: true,
        product: { select: { title: true, imageUrl: true } },
      },
    })
    const channelTitle = new Map(
      channelProducts.map((cp) => [
        `${cp.connectionId}|${cp.externalProductId}`,
        { title: cp.product.title, imageUrl: cp.product.imageUrl },
      ]),
    )

    type Group = CatalogSyncRow & {
      activeMappings: number
      inactiveMappings: number
      variantIds: Set<string>
      linkedIsBundle: boolean
    }
    const groups = new Map<string, Group>()
    const groupByMappingId = new Map<string, Group>()

    for (const mapping of mappings) {
      const key = `${mapping.connectionId}|${mapping.externalProductId ?? `v:${mapping.externalVariantId}`}`
      let group = groups.get(key)
      if (!group) {
        const channel = mapping.externalProductId
          ? channelTitle.get(`${mapping.connectionId}|${mapping.externalProductId}`)
          : undefined
        group = {
          key,
          kind: 'mapping',
          connectionId: mapping.connectionId,
          connectionName: mapping.connection.name,
          provider: mapping.connection.provider,
          externalProductId: mapping.externalProductId,
          externalVariantId: mapping.externalVariantId,
          title: channel?.title ?? mapping.externalSku ?? mapping.externalVariantId,
          sku: mapping.externalSku,
          imageUrl: channel?.imageUrl ?? null,
          status: 'unlinked',
          reason: null,
          variantsCount: 0,
          linkedCount: 0,
          inventoryAvailable: null,
          ordersCount: 0,
          mappingId: mapping.id,
          productId: null,
          linkedIsBundle: false,
          activeMappings: 0,
          inactiveMappings: 0,
          variantIds: new Set<string>(),
        }
        groups.set(key, group)
      }
      group.variantsCount += 1
      if (mapping.active) group.activeMappings += 1
      else group.inactiveMappings += 1
      if (mapping.variantId && mapping.variant) {
        group.linkedCount += 1
        if (mapping.variant.isBundle) group.linkedIsBundle = true
        if (!group.variantIds.has(mapping.variant.id)) {
          group.variantIds.add(mapping.variant.id)
          const available = mapping.variant.levels.reduce(
            (sum, level) => sum + Math.max(0, level.onHand - level.reserved),
            0,
          )
          group.inventoryAvailable = (group.inventoryAvailable ?? 0) + available
        }
        group.productId = mapping.variant.productId
        if (group.title === mapping.externalSku || group.title === mapping.externalVariantId) {
          group.title = mapping.variant.product.title
          group.imageUrl = mapping.variant.product.imageUrl
        }
      }
      groupByMappingId.set(mapping.id, group)
    }

    const rows: CatalogSyncRow[] = []
    for (const group of groups.values()) {
      if (group.activeMappings === 0 && group.inactiveMappings > 0) {
        group.status = 'failed'
        group.reason = 'Produit retiré de la boutique'
      } else if (group.linkedCount >= group.activeMappings && group.activeMappings > 0) {
        group.status = 'linked'
      } else {
        group.status = 'unlinked'
      }
      const { activeMappings: _a, inactiveMappings: _i, variantIds: _v, ...row } = group
      void _a
      void _i
      void _v
      rows.push(row)
    }

    // Lignes de commande non liées (sans produit canal connu) : fusionnées
    // dans les groupes existants quand elles référencent un mapping.
    const { orderLineGroups } = await this.products.listUnmapped(tenantId)
    for (const lineGroup of orderLineGroups) {
      if (args.connectionId && lineGroup.connectionId !== args.connectionId) continue
      const existing = lineGroup.mappingId ? groupByMappingId.get(lineGroup.mappingId) : undefined
      if (existing) {
        existing.ordersCount += lineGroup.orderCount
        continue
      }
      rows.push({
        key: `line|${lineGroup.key}`,
        kind: 'order_line',
        connectionId: lineGroup.connectionId,
        connectionName: null,
        provider: null,
        externalProductId: null,
        externalVariantId: lineGroup.externalVariantId,
        title: lineGroup.title,
        sku: lineGroup.sku,
        imageUrl: null,
        status: 'unlinked',
        reason: null,
        variantsCount: 1,
        linkedCount: 0,
        inventoryAvailable: null,
        ordersCount: lineGroup.orderCount,
        mappingId: lineGroup.mappingId,
        productId: null,
      })
    }

    const kpi = {
      total: rows.length,
      linked: rows.filter((r) => r.status === 'linked').length,
      unlinked: rows.filter((r) => r.status === 'unlinked').length,
      failed: rows.filter((r) => r.status === 'failed').length,
    }

    const needle = args.q?.trim().toLowerCase()
    const filtered = rows.filter((row) => {
      if (args.status && row.status !== args.status) return false
      if (!needle) return true
      return (
        row.title.toLowerCase().includes(needle) ||
        (row.sku ?? '').toLowerCase().includes(needle) ||
        (row.connectionName ?? '').toLowerCase().includes(needle)
      )
    })
    // Non liés et échecs d’abord (actionnables), puis synchronisés.
    const rank: Record<CatalogSyncStatus, number> = { failed: 0, unlinked: 1, linked: 2 }
    filtered.sort((a, b) => rank[a.status] - rank[b.status] || a.title.localeCompare(b.title, 'fr'))
    return { kpi, rows: filtered }
  }
}
