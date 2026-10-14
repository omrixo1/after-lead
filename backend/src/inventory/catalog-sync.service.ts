import { Injectable, Logger } from '@nestjs/common'
import { ProductStatus, type AppConnection, type Prisma } from '@prisma/client'

import { ConnectionsService } from '../apps/core/connections.service'
import { PrismaService } from '../prisma/prisma.service'
import type { CatalogVariantInput } from './inventory.types'
import { WarehouseService } from './warehouse.service'

@Injectable()
export class CatalogSyncService {
  private readonly logger = new Logger(CatalogSyncService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly connections: ConnectionsService,
    private readonly warehouses: WarehouseService,
  ) {}

  /**
   * Upsert catalogue depuis un canal : match SKU tenant → mapping partagé,
   * sinon crée Product/Variant + mapping.
   */
  async upsertCatalogVariant(args: {
    tenantId: string
    connectionId: string
    input: CatalogVariantInput
    importShopifyStock?: boolean
    db?: Prisma.TransactionClient
  }) {
    const db = args.db ?? this.prisma
    const { tenantId, connectionId, input } = args
    const sku = input.sku?.trim() || null
    const externalVariantId = String(input.externalVariantId)

    let variant =
      sku
        ? await db.variant.findFirst({
            where: { tenantId, sku },
          })
        : null

    if (!variant) {
      const product = await db.product.create({
        data: {
          tenantId,
          title: input.productTitle || 'Produit',
          description: input.description ?? null,
          imageUrl: input.productImageUrl ?? input.imageUrl ?? null,
          status: ProductStatus.ACTIVE,
        },
      })
      variant = await db.variant.create({
        data: {
          tenantId,
          productId: product.id,
          sku,
          title: input.variantTitle || 'Default',
          barcode: input.barcode ?? null,
          price: input.price,
          imageUrl: input.imageUrl ?? input.productImageUrl ?? null,
          weightGrams: input.weightGrams ?? null,
        },
      })
    } else {
      await db.variant.update({
        where: { id: variant.id },
        data: {
          title: input.variantTitle || variant.title,
          barcode: input.barcode ?? variant.barcode,
          price: input.price,
          imageUrl: input.imageUrl ?? variant.imageUrl,
          weightGrams: input.weightGrams ?? variant.weightGrams,
        },
      })
      await db.product.update({
        where: { id: variant.productId },
        data: {
          title: input.productTitle || undefined,
          imageUrl: input.productImageUrl ?? undefined,
          status: ProductStatus.ACTIVE,
        },
      })
    }

    const mapping = await db.productMapping.upsert({
      where: {
        connectionId_externalVariantId: { connectionId, externalVariantId },
      },
      create: {
        connectionId,
        externalProductId: input.externalProductId,
        externalVariantId,
        externalSku: sku,
        sku,
        inventoryItemId: input.inventoryItemId ?? null,
        variantId: variant.id,
        active: true,
      },
      update: {
        externalProductId: input.externalProductId,
        externalSku: sku,
        sku,
        inventoryItemId: input.inventoryItemId ?? null,
        variantId: variant.id,
        active: true,
      },
    })

    if (
      args.importShopifyStock &&
      input.shopifyOnHand != null &&
      Number.isFinite(input.shopifyOnHand)
    ) {
      const wh = await this.warehouses.ensureDefaultWarehouse(tenantId, db)
      const level = await db.inventoryLevel.findUnique({
        where: { variantId_warehouseId: { variantId: variant.id, warehouseId: wh.id } },
      })
      if (!level) {
        await db.inventoryLevel.create({
          data: {
            variantId: variant.id,
            warehouseId: wh.id,
            onHand: Math.max(0, Math.floor(input.shopifyOnHand)),
            reserved: 0,
          },
        })
        await db.inventoryMovement.create({
          data: {
            tenantId,
            variantId: variant.id,
            warehouseId: wh.id,
            type: 'RECEIVE',
            qty: Math.max(0, Math.floor(input.shopifyOnHand)),
            reason: 'import_shopify_initial',
          },
        })
      }
    }

    return { variant, mapping }
  }

  async deactivateMapping(args: {
    tenantId: string
    connectionId: string
    externalVariantId: string
    db?: Prisma.TransactionClient
  }) {
    const db = args.db ?? this.prisma
    const mapping = await db.productMapping.findUnique({
      where: {
        connectionId_externalVariantId: {
          connectionId: args.connectionId,
          externalVariantId: args.externalVariantId,
        },
      },
      include: { variant: true },
    })
    if (!mapping) return null
    await db.productMapping.update({
      where: { id: mapping.id },
      data: { active: false },
    })
    if (mapping.variantId) {
      const otherActive = await db.productMapping.count({
        where: { variantId: mapping.variantId, active: true, id: { not: mapping.id } },
      })
      if (otherActive === 0 && mapping.variant) {
        await db.product.updateMany({
          where: { id: mapping.variant.productId, tenantId: args.tenantId },
          data: { status: ProductStatus.ARCHIVED },
        })
      }
    }
    return mapping
  }

  async deactivateProductMappings(args: {
    tenantId: string
    connectionId: string
    externalProductId: string
    db?: Prisma.TransactionClient
  }) {
    const db = args.db ?? this.prisma
    const maps = await db.productMapping.findMany({
      where: { connectionId: args.connectionId, externalProductId: args.externalProductId },
    })
    for (const m of maps) {
      await this.deactivateMapping({
        tenantId: args.tenantId,
        connectionId: args.connectionId,
        externalVariantId: m.externalVariantId,
        db,
      })
    }
  }

  /** Resolve order lines → variantId + mappingStatus ; crée mapping candidat si inconnu. */
  async enrichOrderLines(args: {
    tenantId: string
    connectionId: string | null | undefined
    lines: Array<Record<string, unknown>>
    db?: Prisma.TransactionClient
  }): Promise<Array<Record<string, unknown>>> {
    const db = args.db ?? this.prisma
    const out: Array<Record<string, unknown>> = []
    for (const line of args.lines) {
      const externalVariantId =
        line.externalVariantId != null ? String(line.externalVariantId) : null
      const sku = line.sku != null ? String(line.sku).trim() : null
      let variantId: string | null = null
      let mappingStatus: 'MAPPED' | 'UNMAPPED' = 'UNMAPPED'

      if (args.connectionId && externalVariantId) {
        const mapping = await db.productMapping.findUnique({
          where: {
            connectionId_externalVariantId: {
              connectionId: args.connectionId,
              externalVariantId,
            },
          },
        })
        if (mapping?.variantId && mapping.active) {
          variantId = mapping.variantId
          mappingStatus = 'MAPPED'
        } else if (!mapping) {
          await db.productMapping.create({
            data: {
              connectionId: args.connectionId,
              externalProductId:
                line.externalProductId != null ? String(line.externalProductId) : null,
              externalVariantId,
              externalSku: sku,
              sku,
              active: true,
              variantId: null,
            },
          })
        }
      }

      if (!variantId && sku) {
        const bySku = await db.variant.findFirst({
          where: { tenantId: args.tenantId, sku },
          select: { id: true },
        })
        if (bySku) {
          variantId = bySku.id
          mappingStatus = 'MAPPED'
          if (args.connectionId && externalVariantId) {
            await db.productMapping.updateMany({
              where: { connectionId: args.connectionId, externalVariantId },
              data: { variantId, externalSku: sku, sku, active: true },
            })
          }
        }
      }

      out.push({ ...line, variantId, mappingStatus })
    }
    return out
  }

  async syncConnectionCatalog(
    connection: AppConnection,
    opts?: { importShopifyStock?: boolean },
  ): Promise<{ upserted: number }> {
    void this.connections
    void opts
    this.logger.warn(
      `syncConnectionCatalog stub — use ShopifyCatalogSyncService for connection=${connection.id}`,
    )
    return { upserted: 0 }
  }
}
