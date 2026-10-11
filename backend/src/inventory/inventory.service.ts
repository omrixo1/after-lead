import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  forwardRef,
  HttpException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common'
import { Prisma, type PrismaClient, type ChannelType } from '@prisma/client'

import { ManualAdapter } from '../channels/adapters/manual.adapter'
import { ApiAdapter } from '../channels/adapters/api.adapter'
import { PrestaShopAdapter } from '../channels/adapters/prestashop.adapter'
import { ShopifyAdapter } from '../channels/adapters/shopify.adapter'
import { WoocommerceAdapter } from '../channels/adapters/woocommerce.adapter'
import type {
  ChannelCatalogVariant,
  NormalizedOrderLineItem,
} from '../channels/base-channel.adapter'
import { extractOrderLines } from '../channels/order-line-refs'
import { AppSettingsService } from '../app-settings/app-settings.service'
import { isPrismaMissingColumn } from '../common/prisma-compat'
import { requireTenantId } from '../common/require-tenant.util'
import { PrismaService } from '../prisma/prisma.service'

import type { CreateChannelProductMappingDto } from './dto/create-channel-product-mapping.dto'
import type { CreateInventoryItemDto } from './dto/create-inventory-item.dto'
import type { UpdateInventoryItemDto } from './dto/update-inventory-item.dto'
import {
  aggregateInventoryLevels,
  applyMovementToLevelQuantities,
  ensureDefaultWarehouse,
  findDefaultWarehouseId,
  getOrCreateInventoryLevel,
  isMissingInventoryLevelTable,
  levelAvailable,
  lockInventoryLevel,
} from './inventory-level.helper'

export function normalizeInventorySku(raw: string): string {
  return raw.trim().toUpperCase()
}

function normalizeSku(raw: string): string {
  return normalizeInventorySku(raw)
}

function skuForMovementLog(item: { id: string; sku: string | null }): string {
  const t = item.sku?.trim() ?? ''
  if (t) return normalizeSku(t)
  return `UNLABELED:${item.id.slice(0, 12)}`
}

export type InventoryMovementType =
  | 'RESERVE'
  | 'OUTBOUND'
  | 'RELEASE'
  | 'RETURN'
  | 'RETURN_DAMAGED'
  | 'INBOUND'
  | 'ADJUSTMENT'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'IMPORT'
  | 'SYNC_ADJUSTMENT'
  | 'PO_RESERVED'
  | 'PO_RECEIVED'

export type InventoryMovementTrigger =
  | 'ORDER_CONFIRMED'
  | 'ORDER_SHIPPED'
  | 'ORDER_CANCELLED'
  | 'ORDER_RETURNED'
  | 'RETURN_RECEIVED_AT_WAREHOUSE'
  | 'RETURN_RECEIVED_DAMAGED_AT_WAREHOUSE'
  | 'PO_RECEIVED'
  | 'MANUAL_ADJUSTMENT'

/** Détail d’échec précontrôle stock COD / confirmation (mono-entrepôt par ligne). */
export type StockFailure = {
  sku: string | null
  designation: string
  requested: number
  available: number
  /** Max disponible dans un seul entrepôt (chemin niveaux). */
  availableInBestWarehouse?: number
  warehouses?: Array<{ name: string; available: number }>
  /** Présent uniquement pour une rupture réelle (mapping actif + stock insuffisant). */
  reason?: 'INSUFFICIENT_STOCK'
}

/** `UniversalOrder` avec `channelIntegration` chargée (Prisma `include`). */
export type UniversalOrderForStockCheck = Prisma.UniversalOrderGetPayload<{
  include: { channelIntegration: true }
}>

const INVENTORY_MOVEMENT_BY_TRIGGER: Record<InventoryMovementTrigger, InventoryMovementType> = {
  ORDER_CONFIRMED: 'RESERVE',
  ORDER_SHIPPED: 'OUTBOUND',
  ORDER_CANCELLED: 'RELEASE',
  ORDER_RETURNED: 'RETURN',
  RETURN_RECEIVED_AT_WAREHOUSE: 'RETURN',
  RETURN_RECEIVED_DAMAGED_AT_WAREHOUSE: 'RETURN_DAMAGED',
  PO_RECEIVED: 'INBOUND',
  MANUAL_ADJUSTMENT: 'ADJUSTMENT',
}

/** Même borne que `@db.Decimal(12, 3)` sur `InventoryItem.costPrice`. */
const MAX_COST_DECIMAL_MAGNITUDE = 999_999_999.999

@Injectable()
export class InventoryService {
  private readonly logger = new Logger(InventoryService.name)
  /** Cache : table `InventoryLevel` déployée en base (false si migration SQL pas encore appliquée). */
  private inventoryLevelTableReady: boolean | null = null

  constructor(
    private readonly prisma: PrismaService,
    private readonly appSettings: AppSettingsService,
    @Inject(forwardRef(() => ShopifyAdapter))
    private readonly shopifyAdapter: ShopifyAdapter,
    @Inject(forwardRef(() => WoocommerceAdapter))
    private readonly wooAdapter: WoocommerceAdapter,
    @Inject(forwardRef(() => PrestaShopAdapter))
    private readonly psAdapter: PrestaShopAdapter,
    @Inject(forwardRef(() => ManualAdapter))
    private readonly manualAdapter: ManualAdapter,
    @Inject(forwardRef(() => ApiAdapter))
    private readonly apiAdapter: ApiAdapter,
  ) {}

  private adapterForChannelType(channelType: ChannelType): {
    syncProducts: (args: {
      shopDomain?: string | null
      accessToken?: string | null
      apiKey?: string | null
      apiSecret?: string | null
    }) => Promise<ChannelCatalogVariant[]>
  } {
    if (channelType === 'SHOPIFY') return this.shopifyAdapter
    if (channelType === 'WOOCOMMERCE') return this.wooAdapter
    if (channelType === 'PRESTASHOP') return this.psAdapter
    if (channelType === 'API') return this.apiAdapter
    return this.manualAdapter
  }

  private normalizeShopDomainForFetch(raw: string): string {
    let s = raw.trim().toLowerCase().replace(/^https?:\/\//, '')
    s = s.split('/')[0] ?? s
    if (!s.endsWith('.myshopify.com') && !s.includes('.')) {
      s = `${s}.myshopify.com`
    }
    if (!s.endsWith('.myshopify.com')) {
      throw new BadRequestException(
        'Domaine boutique Shopify invalide (attendu *.myshopify.com).',
      )
    }
    return s
  }

  /** Prisma peut livrer certains DateTime comme chaîne : éviter `toISOString is not a function` (réponse HTTP 500). */
  private coerceDateIso(value: unknown): string {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      return value.toISOString()
    }
    if (typeof value === 'string' || typeof value === 'number') {
      const d = new Date(value)
      if (!Number.isNaN(d.getTime())) return d.toISOString()
    }
    return new Date(0).toISOString()
  }

  private costDecimalForCatalogPrice(unit: number | null): Prisma.Decimal {
    if (unit == null || !Number.isFinite(unit)) return new Prisma.Decimal(0)
    const bounded = Math.max(
      -MAX_COST_DECIMAL_MAGNITUDE,
      Math.min(MAX_COST_DECIMAL_MAGNITUDE, unit),
    )
    return new Prisma.Decimal(bounded)
  }

  /**
   * Assure pour chaque ligne de commande un `InventoryItem` + `ChannelProductMapping`
   * (variances identifiées par `sourceVariantId` dans le canal).
   */
  async ensureChannelMappingsFromOrderLines(
    tenantId: string | null | undefined,
    channelType: ChannelType,
    lines: NormalizedOrderLineItem[],
    channelIntegrationId?: string | null,
  ): Promise<void> {
    const tid = tenantId?.trim()
    if (!tid) return
    const integId = channelIntegrationId?.trim() || null

    for (const line of lines) {
      const vid = line.sourceVariantId?.trim()
      if (!vid) continue

      const designation = line.name.trim() || 'Article'
      const channelSku =
        typeof line.channelSku === 'string' && line.channelSku.trim()
          ? line.channelSku.trim()
          : null
      const skuInternal = channelSku ? normalizeSku(channelSku) : null
      const priceDec = this.costDecimalForCatalogPrice(line.price)

      try {
        if (integId) {
          const byWebsiteChannel = await this.prisma.channelProductMapping.findUnique({
            where: {
              channelIntegrationId_sourceVariantId: {
                channelIntegrationId: integId,
                sourceVariantId: vid,
              },
            },
          })
          if (byWebsiteChannel?.isActive) continue
        }

        const existing = await this.prisma.channelProductMapping.findUnique({
          where: {
            tenantId_channelType_sourceVariantId: {
              tenantId: tid,
              channelType,
              sourceVariantId: vid,
            },
          },
        })

        if (!existing) {
          let inventoryItemId: string
          if (channelType === 'MANUAL') {
            const storefrontProduct = await this.prisma.storefrontProduct.findFirst({
              where: { id: vid, tenantId: tid },
              select: { inventoryItemId: true },
            })
            if (storefrontProduct) {
              inventoryItemId = storefrontProduct.inventoryItemId
            } else {
            const linkedItem = await this.prisma.inventoryItem.findFirst({
              where: { id: vid, tenantId: tid },
              select: { id: true },
            })
            if (linkedItem) {
              inventoryItemId = linkedItem.id
            } else {
              const inv = await this.prisma.inventoryItem.create({
                data: {
                  tenantId: tid,
                  designation,
                  sku: skuInternal,
                  costPrice: priceDec,
                  quantityInternal: 0,
                  quantityReserved: 0,
                  quantityIncoming: 0,
                  quantityFulfillment: 0,
                },
              })
              inventoryItemId = inv.id
            }
            }
          } else {
            const inv = await this.prisma.inventoryItem.create({
              data: {
                tenantId: tid,
                designation,
                sku: skuInternal,
                costPrice: priceDec,
                quantityInternal: 0,
                quantityReserved: 0,
                quantityIncoming: 0,
                quantityFulfillment: 0,
              },
            })
            inventoryItemId = inv.id
          }
          if (integId) {
            await this.prisma.channelProductMapping.upsert({
              where: {
                channelIntegrationId_sourceVariantId: {
                  channelIntegrationId: integId,
                  sourceVariantId: vid,
                },
              },
              create: {
                tenantId: tid,
                channelIntegrationId: integId,
                inventoryItemId,
                channelType,
                sourceVariantId: vid,
                sourceProductId: line.sourceProductId?.trim() || null,
                channelSku,
                channelName: line.name.trim() || null,
                isActive: true,
              },
              update: {
                inventoryItemId,
                channelName: line.name.trim() || null,
                isActive: true,
                ...(channelSku != null ? { channelSku } : {}),
              },
            })
          } else {
          await this.prisma.channelProductMapping.create({
            data: {
              tenantId: tid,
              inventoryItemId,
              channelType,
              sourceVariantId: vid,
              sourceProductId: line.sourceProductId?.trim() || null,
              channelSku,
              channelName: line.name.trim() || null,
            },
          })
          }
        } else {
          await this.prisma.channelProductMapping.update({
            where: { id: existing.id },
            data: {
              channelName: designation,
              ...(channelSku != null ? { channelSku } : {}),
              sourceProductId: line.sourceProductId?.trim()
                ? line.sourceProductId.trim()
                : existing.sourceProductId,
            },
          })
        }
      } catch (e: unknown) {
        this.logger.warn(
          `[ingest-order] mapping variante ${vid}: ${e instanceof Error ? e.message : String(e)}`,
        )
      }
    }
  }

  async listChannelIntegrationsForTenant(tenantId: string) {
    const activeStores = await this.prisma.shopifyStore.findMany({
      where: { tenantId, isActive: true },
      select: { shopDomain: true },
    })
    const activeShopifyDomains = activeStores.map((s) => s.shopDomain)

    const rows = await this.prisma.channelIntegration.findMany({
      where: {
        tenantId,
        status: { not: 'DISCONNECTED' },
        AND: [
          {
            OR: [
              { type: { not: 'SHOPIFY' } },
              { type: 'SHOPIFY', shopDomain: { in: activeShopifyDomains } },
            ],
          },
        ],
      },
      select: {
        id: true,
        type: true,
        name: true,
        shopDomain: true,
        status: true,
        lastSyncAt: true,
      },
      orderBy: [{ lastSyncAt: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    })
    return rows
  }

  async listChannelMappings(tenantId: string, inventoryItemId?: string) {
    const itemId = inventoryItemId?.trim()
    const rows = await this.prisma.channelProductMapping.findMany({
      where: {
        tenantId,
        ...(itemId ? { inventoryItemId: itemId } : {}),
      },
      include: {
        inventoryItem: {
          select: { id: true, designation: true, sku: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: 500,
    })
    return rows.map((r) => ({
      id: r.id,
      tenantId: r.tenantId,
      channelType: r.channelType,
      sourceVariantId: r.sourceVariantId,
      sourceProductId: r.sourceProductId,
      channelSku: r.channelSku,
      channelName: r.channelName,
      isActive: r.isActive,
      inventoryItemId: r.inventoryItemId,
      inventoryItem: r.inventoryItem
        ? {
            id: r.inventoryItem.id,
            designation: r.inventoryItem.designation,
            sku: r.inventoryItem.sku,
          }
        : null,
      createdAt: this.coerceDateIso(r.createdAt),
      updatedAt: this.coerceDateIso(r.updatedAt),
    }))
  }

  async createChannelMapping(tenantId: string, dto: CreateChannelProductMappingDto) {
    const item = await this.prisma.inventoryItem.findFirst({
      where: { id: dto.inventoryItemId.trim(), tenantId },
      select: { id: true },
    })
    if (!item) throw new NotFoundException('Article inventaire introuvable pour ce tenant.')

    const sourceVariantId = dto.sourceVariantId.trim()
    if (!sourceVariantId) throw new BadRequestException('sourceVariantId requis.')

    try {
      const row = await this.prisma.channelProductMapping.create({
        data: {
          tenantId,
          inventoryItemId: item.id,
          channelType: dto.channelType,
          sourceVariantId,
          sourceProductId: dto.sourceProductId?.trim() || null,
          channelSku: dto.channelSku?.trim() || null,
          channelName: dto.channelName?.trim() || null,
          isActive: dto.isActive ?? true,
        },
      })
      return row
    } catch (e: unknown) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Cette variante canal est déjà liée.')
      }
      throw e
    }
  }

  async deleteChannelMapping(tenantId: string, mappingId: string) {
    try {
      await this.prisma.channelProductMapping.delete({
        where: { id: mappingId, tenantId },
      })
      return { ok: true as const }
    } catch (e: unknown) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') {
        throw new NotFoundException('Lien canal introuvable.')
      }
      throw e
    }
  }

  private async catalogRowsIntoMappings(params: {
    tenantId: string
    channelType: ChannelType
    channelIntegrationId?: string | null
    variants: ChannelCatalogVariant[]
  }): Promise<{ synced: number; created: number; updated: number }> {
    const { tenantId, channelType, channelIntegrationId, variants } = params
    let created = 0
    let updated = 0
    let synced = 0

    for (const v of variants) {
      synced += 1
      const vid = v.sourceVariantId.trim()
      if (!vid) continue

      const channelSku =
        typeof v.channelSku === 'string' && v.channelSku.trim()
          ? v.channelSku.trim()
          : null
      const skuInternal = channelSku ? normalizeSku(channelSku) : null
      const designation = v.name.trim() || `Variante ${vid}`
      const priceDec = this.costDecimalForCatalogPrice(
        v.price != null ? v.price : null,
      )

      const existingMap = await this.prisma.channelProductMapping.findUnique({
        where: {
          tenantId_channelType_sourceVariantId: {
            tenantId,
            channelType,
            sourceVariantId: vid,
          },
        },
      })

      if (!existingMap) {
        const inv = await this.prisma.inventoryItem.create({
          data: {
            tenantId,
            designation,
            sku: skuInternal,
            costPrice: priceDec,
            quantityInternal: 0,
            quantityReserved: 0,
            quantityIncoming: 0,
            quantityFulfillment: 0,
          },
        })
        await this.prisma.channelProductMapping.create({
          data: {
            tenantId,
              channelIntegrationId: channelIntegrationId ?? null,
            inventoryItemId: inv.id,
            channelType,
            sourceVariantId: vid,
            sourceProductId: v.sourceProductId,
            channelSku,
            channelName: designation,
          },
        })
        created += 1
      } else {
        await this.prisma.channelProductMapping.update({
          where: { id: existingMap.id },
          data: {
            channelIntegrationId: channelIntegrationId ?? existingMap.channelIntegrationId,
            channelName: designation,
            ...(channelSku != null ? { channelSku } : {}),
            sourceProductId: v.sourceProductId ?? existingMap.sourceProductId,
          },
        })
        updated += 1
      }
    }

    return { synced, created, updated }
  }

  async syncInventoryFromChannelIntegration(
    tenantId: string,
    channelIntegrationId: string,
  ): Promise<{ synced: number; created: number; updated: number }> {
    const tid = tenantId.trim()
    const integ = await this.prisma.channelIntegration.findFirst({
      where: { id: channelIntegrationId.trim(), tenantId: tid },
    })
    if (!integ) {
      throw new NotFoundException('Intégration canal introuvable pour cette organisation.')
    }
    const adapter = this.adapterForChannelType(integ.type)
    let variants: ChannelCatalogVariant[]
    try {
      variants = await adapter.syncProducts({
        shopDomain: integ.shopDomain,
        accessToken: integ.accessToken,
        apiKey: integ.apiKey,
        apiSecret: integ.apiSecret,
      })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      this.logger.warn(`[sync-from-channel] erreur adaptateur: ${msg}`)
      throw new BadGatewayException(
        `Impossible de récupérer le catalogue du canal : ${msg.slice(0, 280)}`,
      )
    }
    const result = await this.catalogRowsIntoMappings({
      tenantId: tid,
      channelType: integ.type,
      channelIntegrationId: integ.id,
      variants,
    })
    this.logger.log(
      `[sync-from-channel] tenant=${tid} integration=${integ.id} type=${integ.type} ` +
        `synced=${result.synced} created=${result.created} updated=${result.updated}`,
    )
    await this.prisma.channelIntegration.update({
      where: { id: integ.id },
      data: { lastSyncAt: new Date() },
    })
    return result
  }

  async importCatalogVariantsForIntegration(
    tenantId: string,
    channelIntegrationId: string,
    variants: ChannelCatalogVariant[],
  ): Promise<{ synced: number; created: number; updated: number }> {
    const tid = tenantId.trim()
    const integ = await this.prisma.channelIntegration.findFirst({
      where: { id: channelIntegrationId.trim(), tenantId: tid },
    })
    if (!integ) {
      throw new NotFoundException('Intégration canal introuvable pour cette organisation.')
    }
    return this.catalogRowsIntoMappings({
      tenantId: tid,
      channelType: integ.type,
      channelIntegrationId: integ.id,
      variants,
    })
  }

  /** Quantités « en stock » côté ERP pour l’éligibilité à l’import initial (interne + réservé + FC). */
  private tenantInventoryNonZeroCount(tenantId: string) {
    return this.prisma.inventoryItem.count({
      where: {
        tenantId,
        OR: [
          { quantityInternal: { not: 0 } },
          { quantityReserved: { not: 0 } },
          { quantityFulfillment: { not: 0 } },
        ],
      },
    })
  }

  /**
   * Même source que `UniversalOrder.fulfillmentConfig` : config liée au canal si présente, sinon défaut tenant.
   * Utilisé pour `inventorySourceMode` / import Shopify initial au niveau fulfilment.
   */
  private async fulfillmentConfigForInventorySource(params: {
    tenantId: string
    channelIntegrationId?: string | null
  }): Promise<{
    id: string
    inventorySourceMode: 'ERP_MANAGED' | 'CHANNEL_SYNC'
    shopifyInitialStockImportedAt: Date | null
  } | null> {
    const tid = params.tenantId.trim()
    const integId = params.channelIntegrationId?.trim()
    if (integId) {
      const linked = await this.prisma.fulfillmentConfig.findFirst({
        where: { tenantId: tid, channelIntegrationId: integId },
        select: {
          id: true,
          inventorySourceMode: true,
          shopifyInitialStockImportedAt: true,
        },
      })
      if (linked) return linked
    }
    const defaultFc = await this.prisma.fulfillmentConfig.findFirst({
      where: { tenantId: tid, isDefault: true },
      select: {
        id: true,
        inventorySourceMode: true,
        shopifyInitialStockImportedAt: true,
      },
      orderBy: { id: 'asc' },
    })
    if (defaultFc) return defaultFc
    return this.prisma.fulfillmentConfig.findFirst({
      where: { tenantId: tid },
      select: {
        id: true,
        inventorySourceMode: true,
        shopifyInitialStockImportedAt: true,
      },
      orderBy: { id: 'asc' },
    })
  }

  async getInventorySourceStatus(tenantId: string): Promise<{
    inventorySourceMode: 'ERP_MANAGED' | 'CHANNEL_SYNC'
    shopifyInitialStockImportedAt: string | null
    allItemsQuantityOnHandZero: boolean
    hasShopifyIntegration: boolean
    canRunInitialImport: boolean
  }> {
    await this.assertInventoryEnabled(tenantId)
    const tid = tenantId.trim()
    const fc = await this.fulfillmentConfigForInventorySource({ tenantId: tid })
    const nonZero = await this.tenantInventoryNonZeroCount(tid)
    const allItemsQuantityOnHandZero = nonZero === 0
    const hasShopifyIntegration =
      (await this.prisma.channelIntegration.count({
        where: {
          tenantId: tid,
          type: 'SHOPIFY',
          accessToken: { not: null },
        },
      })) > 0

    const mode = fc?.inventorySourceMode ?? 'ERP_MANAGED'
    const importedAt = fc?.shopifyInitialStockImportedAt ?? null

    const canRunInitialImport =
      mode === 'ERP_MANAGED' &&
      importedAt == null &&
      allItemsQuantityOnHandZero &&
      hasShopifyIntegration

    return {
      inventorySourceMode: mode,
      shopifyInitialStockImportedAt: importedAt ? this.coerceDateIso(importedAt) : null,
      allItemsQuantityOnHandZero,
      hasShopifyIntegration,
      canRunInitialImport,
    }
  }

  /**
   * Import unique des quantités Shopify → `quantityInternal` (mode ERP_MANAGED).
   * Ne met pas à jour Shopify ensuite ; le catalogue peut être resynchronisé sans écraser les quantités.
   */
  async initialStockImportFromShopify(
    tenantId: string,
    channelIntegrationId: string,
  ): Promise<{
    synced: number
    created: number
    updated: number
    quantitiesApplied: number
    shopifyInitialStockImportedAt: string
  }> {
    await this.assertInventoryEnabled(tenantId)
    const tid = tenantId.trim()
    const id = channelIntegrationId.trim()

    const fc = await this.fulfillmentConfigForInventorySource({
      tenantId: tid,
      channelIntegrationId: id,
    })
    if (!fc) {
      throw new BadRequestException(
        'Aucune configuration de fulfilment pour cette organisation — impossible de déterminer le mode stock.',
      )
    }
    if (fc.inventorySourceMode !== 'ERP_MANAGED') {
      throw new BadRequestException(
        'L’import initial depuis Shopify est réservé au mode « Stock géré par l’ERP ».',
      )
    }
    if (fc.shopifyInitialStockImportedAt != null) {
      throw new ConflictException('Le stock initial a déjà été importé pour cette organisation.')
    }

    const nonZero = await this.tenantInventoryNonZeroCount(tid)
    if (nonZero > 0) {
      throw new BadRequestException(
        'Import initial impossible : au moins un article a une quantité non nulle (interne, réservée ou centre logistique). Remettez tout à zéro ou contactez un administrateur.',
      )
    }

    const integ = await this.prisma.channelIntegration.findFirst({
      where: { id, tenantId: tid, type: 'SHOPIFY' },
    })
    if (!integ?.accessToken?.trim()) {
      throw new NotFoundException(
        'Intégration Shopify introuvable ou sans jeton pour cette organisation.',
      )
    }

    const catalogResult = await this.syncInventoryFromChannelIntegration(tid, id)

    const adapter = this.adapterForChannelType(integ.type)
    let variants: ChannelCatalogVariant[]
    try {
      variants = await adapter.syncProducts({
        shopDomain: integ.shopDomain,
        accessToken: integ.accessToken,
        apiKey: integ.apiKey,
        apiSecret: integ.apiSecret,
      })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      this.logger.warn(`[initial-stock-import] erreur adaptateur: ${msg}`)
      throw new BadGatewayException(
        `Impossible de récupérer les quantités Shopify : ${msg.slice(0, 280)}`,
      )
    }

    let quantitiesApplied = 0
    for (const v of variants) {
      const vid = v.sourceVariantId?.trim()
      if (!vid) continue
      if (v.inventoryQuantity == null || !Number.isFinite(v.inventoryQuantity)) continue
      const q = Math.max(0, Math.trunc(v.inventoryQuantity))

      const mapping = await this.prisma.channelProductMapping.findUnique({
        where: {
          tenantId_channelType_sourceVariantId: {
            tenantId: tid,
            channelType: 'SHOPIFY',
            sourceVariantId: vid,
          },
        },
      })
      if (!mapping?.isActive) continue

      const warehouseId = await ensureDefaultWarehouse(this.prisma, tid)
      await this.applyMovement({
        quantity: q,
        movementType: 'IMPORT',
        trigger: 'MANUAL_ADJUSTMENT',
        tenantId: tid,
        inventoryItemIdHint: mapping.inventoryItemId,
        warehouseId,
        note: 'Import initial stock Shopify',
        strict: true,
      })
      quantitiesApplied += 1
    }

    const at = new Date()
    await this.prisma.fulfillmentConfig.update({
      where: { id: fc.id },
      data: { shopifyInitialStockImportedAt: at },
    })

    this.logger.log(
      `[initial-stock-import] tenant=${tid} integration=${id} fulfillmentConfig=${fc.id} ` +
        `catalogSynced=${catalogResult.synced} quantitiesApplied=${quantitiesApplied} at=${at.toISOString()}`,
    )

    return {
      synced: catalogResult.synced,
      created: catalogResult.created,
      updated: catalogResult.updated,
      quantitiesApplied,
      shopifyInitialStockImportedAt: at.toISOString(),
    }
  }

  /**
   * Intégration Shopify pour l’endpoint historique `sync-from-stores` (sélection par `shopDomain`).
   */
  private async resolveShopifyChannelIntegrationId(params: {
    tenantId: string
    normalizedShopDomain?: string | undefined
  }): Promise<string> {
    const { tenantId } = params
    const rows = await this.prisma.channelIntegration.findMany({
      where: {
        tenantId,
        type: 'SHOPIFY',
        accessToken: { not: null },
      },
      orderBy: [{ lastSyncAt: 'desc' }, { createdAt: 'desc' }],
      take: 50,
      select: {
        id: true,
        shopDomain: true,
        accessToken: true,
      },
    })

    type Row = (typeof rows)[number]
    const withToken = rows.filter((r): r is Row & { shopDomain: string; accessToken: string } =>
      Boolean(r.shopDomain?.trim() && r.accessToken?.trim()),
    )

    const canon = (raw: string) => this.normalizeShopDomainForFetch(raw.trim())

    if (params.normalizedShopDomain) {
      const want = params.normalizedShopDomain
      const match = withToken.find((r) => {
        try {
          return canon(r.shopDomain) === want
        } catch {
          return false
        }
      })
      const shopCandidates = withToken.map((r) => {
        try {
          return canon(r.shopDomain)
        } catch {
          return r.shopDomain
        }
      })
      if (!match) {
        this.logger.warn(
          `[sync-from-stores] aucune ChannelIntegration tenant=${tenantId} pour shop=${want} — domaines présents : ${JSON.stringify(shopCandidates)}`,
        )
        throw new NotFoundException(
          `Aucune intégration Shopify pour « ${want} » sur cette organisation.`,
        )
      }
      return match.id
    }

    const first = withToken[0]
    if (!first) {
      this.logger.warn(
        `[sync-from-stores] aucune ChannelIntegration SHOPIFY avec jeton pour tenant=${tenantId}`,
      )
      throw new NotFoundException(
        'Aucune boutique Shopify connectée (jeton manquant ou intégration absente).',
      )
    }
    this.logger.log(
      `[sync-from-stores] intégration choisie id=${first.id} shop=${canon(first.shopDomain.trim())} tenant=${tenantId}`,
    )
    return first.id
  }

  /**
   * Alias historique : résout une intégration Shopify puis applique `sync-from-channel`.
   *
   * @param shopDomainHint Si fourni, **doit** correspondre à une intégration du tenant (sinon **404**).
   */
  async syncInventoryFromStores(
    tenantId: string,
    shopDomainHint?: string | null,
  ): Promise<{ synced: number }> {
    try {
      const tid = tenantId.trim()
      this.logger.log(
        `[sync-from-stores] début tenantId=${tid} shopDomainHint=${shopDomainHint?.trim() ?? 'none'}`,
      )

      const tenantOk = await this.prisma.tenant.findUnique({
        where: { id: tid },
        select: { id: true },
      })
      if (!tenantOk) {
        throw new BadRequestException(
          'Organisation ERP introuvable pour ce compte (identifiant tenant invalide ou supprimé).',
        )
      }

      let normalizedHint: string | undefined
      const rawHint = shopDomainHint?.trim()
      if (rawHint) {
        try {
          normalizedHint = this.normalizeShopDomainForFetch(rawHint)
        } catch {
          throw new BadRequestException(
            'Paramètre shopDomain invalide (attendu sous-domaine ou *.myshopify.com).',
          )
        }
      }

      const integrationId = await this.resolveShopifyChannelIntegrationId({
        tenantId: tid,
        normalizedShopDomain: normalizedHint,
      })
      const r = await this.syncInventoryFromChannelIntegration(tid, integrationId)
      this.logger.log(`[sync-from-stores] fin tenant=${tid} synced=${r.synced}`)
      return { synced: r.synced }
    } catch (err) {
      if (err instanceof HttpException) throw err
      const stack = err instanceof Error ? err.stack : undefined
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error(`[sync-from-stores] échec inattendu: ${msg}`, stack)
      throw new InternalServerErrorException(
        `Synchronisation catalogue interrompue: ${msg.slice(0, 280)}`,
      )
    }
  }

  private async assertInventoryEnabled(tenantId: string) {
    const modes = await this.appSettings.getFulfillmentActiveModes(tenantId)
    const onlyFulfillmentCenter =
      modes.length > 0 && modes.every((mode) => mode === 'FULFILLMENT_CENTER')
    if (onlyFulfillmentCenter) {
      throw new ForbiddenException(
        'Le module inventaire est indisponible avec la configuration fulfillment center uniquement.',
      )
    }
  }

  private serialize(row: {
    id: string
    sku: string | null
    designation: string
    quantityInternal: number
    quantityReserved?: number
    quantityFulfillment: number
    createdAt: unknown
    updatedAt: unknown
  }) {
    return {
      id: row.id,
      sku: row.sku,
      name: row.designation,
      designation: row.designation,
      quantityInternal: row.quantityInternal,
      quantityReserved: row.quantityReserved ?? 0,
      quantityFulfillment: row.quantityFulfillment,
      createdAt: this.coerceDateIso(row.createdAt),
      updatedAt: this.coerceDateIso(row.updatedAt),
    }
  }

  private movementFromTrigger(trigger: InventoryMovementTrigger): InventoryMovementType {
    return INVENTORY_MOVEMENT_BY_TRIGGER[trigger]
  }

  async list(tenantId: string) {
    const rows = await this.prisma.inventoryItem.findMany({
      where: { tenantId },
      orderBy: { designation: 'asc' },
    })
    return rows.map((r) => this.serialize(r))
  }

  async create(tenantId: string, dto: CreateInventoryItemDto) {
    await this.assertInventoryEnabled(tenantId)
    const designation =
      (dto.designation ?? dto.name ?? '').trim() ||
      (dto.sku?.trim() ? dto.sku.trim() : '')
    if (!designation) {
      throw new BadRequestException('La désignation (ou un SKU libellé) est requise.')
    }
    const skuRaw = dto.sku?.trim() ?? ''
    const sku = skuRaw ? normalizeSku(skuRaw) : null
    const qi = dto.quantityInternal ?? 0
    const qf = dto.quantityFulfillment ?? 0
    if (qi < 0 || qf < 0) {
      throw new BadRequestException('Les quantités ne peuvent pas être négatives.')
    }
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.inventoryItem.create({
        data: {
          tenantId,
          sku,
          designation,
          quantityInternal: qi,
          quantityFulfillment: qf,
        },
      })
      if (qi > 0 || qf > 0) {
        const warehouseId = await ensureDefaultWarehouse(tx, tenantId)
        await getOrCreateInventoryLevel(tx, tenantId, created.id, warehouseId)
        await tx.inventoryLevel.updateMany({
          where: { inventoryItemId: created.id, warehouseId },
          data: { quantityInternal: qi, quantityFulfillment: qf },
        })
        await tx.inventoryItem.update({
          where: { id: created.id },
          data: { warehouseId },
        })
      }
      return created
    })
    return this.serialize(row)
  }

  /**
   * Article natif + niveau entrepôt + mouvement d’ouverture (INBOUND) — chemin ledger officiel.
   * Accepte un client transactionnel pour composition atomique (ex. fiche vitrine).
   */
  async createNativeItemWithOpeningStock(
    tenantId: string,
    input: {
      designation: string
      sku?: string | null
      openingQty: number
      warehouseId?: string | null
      openingStockByWarehouse?: Array<{ warehouseId: string; qty: number }>
      note?: string | null
    },
    txClient?: Prisma.TransactionClient,
  ): Promise<{ id: string; sku: string | null; designation: string }> {
    await this.assertInventoryEnabled(tenantId)
    const designation = input.designation.trim()
    if (!designation) {
      throw new BadRequestException('La désignation est requise.')
    }
    const openingQty = Math.max(0, Math.trunc(input.openingQty ?? 0))

    const run = async (tx: Prisma.TransactionClient) => {
      let sku: string | null = null
      const skuRaw = input.sku?.trim() ?? ''
      if (skuRaw) {
        sku = normalizeSku(skuRaw)
        const duplicate = await tx.inventoryItem.findFirst({
          where: { tenantId, sku },
          select: { id: true },
        })
        if (duplicate) {
          throw new ConflictException('Ce SKU est déjà utilisé pour un autre article.')
        }
      } else {
        sku = await this.allocateAutoNativeSku(tx, tenantId)
      }

      const created = await tx.inventoryItem.create({
        data: {
          tenantId,
          sku,
          designation,
          quantityInternal: 0,
          quantityFulfillment: 0,
        },
      })

      const inboundNote = input.note?.trim() || 'Stock initial — article natif'
      const byWarehouse = (input.openingStockByWarehouse ?? [])
        .map((row) => ({
          warehouseId: row.warehouseId.trim(),
          qty: Math.max(0, Math.trunc(row.qty ?? 0)),
        }))
        .filter((row) => row.warehouseId)

      if (byWarehouse.length > 0) {
        const seenWarehouseIds = new Set<string>()
        let primaryWarehouseId: string | null = null

        for (const row of byWarehouse) {
          if (seenWarehouseIds.has(row.warehouseId)) {
            throw new BadRequestException(
              'Chaque entrepôt ne peut apparaître qu’une fois dans le stock d’ouverture.',
            )
          }
          seenWarehouseIds.add(row.warehouseId)

          const wh = await tx.warehouse.findFirst({
            where: { id: row.warehouseId, tenantId },
            select: { id: true },
          })
          if (!wh) {
            throw new BadRequestException('Entrepôt introuvable pour cette organisation.')
          }

          await getOrCreateInventoryLevel(tx, tenantId, created.id, row.warehouseId)
          if (!primaryWarehouseId) primaryWarehouseId = row.warehouseId

          if (row.qty > 0) {
            const movement = await this.applyMovement(
              {
                quantity: row.qty,
                movementType: 'INBOUND',
                trigger: 'MANUAL_ADJUSTMENT',
                tenantId,
                inventoryItemIdHint: created.id,
                warehouseId: row.warehouseId,
                note: inboundNote,
                strict: true,
              },
              tx as unknown as PrismaClient,
            )
            if (!movement.ok) {
              throw new BadRequestException(
                movement.warning ?? 'Impossible d’enregistrer le stock initial.',
              )
            }
          }
        }

        await tx.inventoryItem.update({
          where: { id: created.id },
          data: { warehouseId: primaryWarehouseId },
        })
      } else {
        let warehouseId = input.warehouseId?.trim() || null
        if (!warehouseId) {
          warehouseId =
            (await findDefaultWarehouseId(tx, tenantId)) ??
            (await ensureDefaultWarehouse(tx, tenantId))
        }

        const wh = await tx.warehouse.findFirst({
          where: { id: warehouseId, tenantId },
          select: { id: true },
        })
        if (!wh) {
          throw new BadRequestException('Entrepôt introuvable pour cette organisation.')
        }

        await getOrCreateInventoryLevel(tx, tenantId, created.id, warehouseId)

        if (openingQty > 0) {
          const movement = await this.applyMovement(
            {
              quantity: openingQty,
              movementType: 'INBOUND',
              trigger: 'MANUAL_ADJUSTMENT',
              tenantId,
              inventoryItemIdHint: created.id,
              warehouseId,
              note: inboundNote,
              strict: true,
            },
            tx as unknown as PrismaClient,
          )
          if (!movement.ok) {
            throw new BadRequestException(
              movement.warning ?? 'Impossible d’enregistrer le stock initial.',
            )
          }
        } else {
          await tx.inventoryItem.update({
            where: { id: created.id },
            data: { warehouseId },
          })
        }
      }

      return { id: created.id, sku, designation }
    }

    if (txClient) return run(txClient)
    return this.prisma.$transaction(run)
  }

  private async allocateAutoNativeSku(
    tx: Prisma.TransactionClient,
    tenantId: string,
  ): Promise<string> {
    const stamp = Date.now()
    let candidate = normalizeSku(`VD${stamp}`)
    let suffix = 1
    // eslint-disable-next-line no-await-in-loop
    while (await tx.inventoryItem.findFirst({ where: { tenantId, sku: candidate } })) {
      candidate = normalizeSku(`VD${stamp}-${suffix}`)
      suffix += 1
    }
    return candidate
  }

  async update(tenantId: string, id: string, dto: UpdateInventoryItemDto) {
    await this.assertInventoryEnabled(tenantId)
    const designation = (dto.designation ?? dto.name ?? '').trim()
    if (!designation) {
      throw new BadRequestException('La désignation est requise.')
    }
    try {
      const row = await this.prisma.inventoryItem.update({
        where: { id, tenantId },
        data: { designation },
      })
      return this.serialize(row)
    } catch (e: unknown) {
      if (e && typeof e === 'object' && 'code' in e && (e as { code?: string }).code === 'P2025') {
        throw new NotFoundException('Article introuvable')
      }
      throw e
    }
  }

  async delete(tenantId: string, id: string) {
    await this.assertInventoryEnabled(tenantId)
    try {
      await this.prisma.inventoryItem.delete({ where: { id, tenantId } })
      return { ok: true as const }
    } catch (e: unknown) {
      if (e && typeof e === 'object' && 'code' in e && (e as { code?: string }).code === 'P2025') {
        throw new NotFoundException('Article introuvable')
      }
      throw e
    }
  }

  async transferToFulfillment(tenantId: string, id: string, quantity: number) {
    await this.assertInventoryEnabled(tenantId)
    if (quantity < 1) throw new BadRequestException('Quantité minimale : 1')
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.inventoryItem.findUnique({ where: { id, tenantId } })
      if (!row) throw new NotFoundException('Article introuvable')
      if (!(await this.usesInventoryLevels(tx as unknown as PrismaClient))) {
        if (row.quantityInternal < quantity) {
          throw new BadRequestException(
            `Stock interne insuffisant (${row.quantityInternal} disponible).`,
          )
        }
        const updated = await tx.inventoryItem.update({
          where: { id, tenantId },
          data: {
            quantityInternal: row.quantityInternal - quantity,
            quantityFulfillment: row.quantityFulfillment + quantity,
          },
        })
        return this.serialize(updated)
      }
      const warehouseId = row.warehouseId ?? (await ensureDefaultWarehouse(tx, tenantId))
      const level = await getOrCreateInventoryLevel(tx, tenantId, id, warehouseId)
      if (levelAvailable(level) < quantity) {
        throw new BadRequestException(
          `Stock interne insuffisant (${levelAvailable(level)} disponible).`,
        )
      }
      await tx.inventoryLevel.update({
        where: { id: level.id },
        data: {
          quantityInternal: level.quantityInternal - quantity,
          quantityFulfillment: level.quantityFulfillment + quantity,
        },
      })
      await tx.inventoryMovement.create({
        data: {
          tenantId,
          inventoryItemId: id,
          warehouseId,
          movementType: 'TRANSFER_OUT',
          trigger: 'MANUAL_ADJUSTMENT',
          sku: skuForMovementLog(row),
          quantity,
          note: 'Transfert vers stock fulfillment',
        },
      })
      await this.syncLegacyInventoryItemFromLevels(tx as unknown as PrismaClient, id, warehouseId)
      const updated = await tx.inventoryItem.findUniqueOrThrow({ where: { id, tenantId } })
      return this.serialize(updated)
    })
  }

  async transferFromFulfillment(tenantId: string, id: string, quantity: number) {
    await this.assertInventoryEnabled(tenantId)
    if (quantity < 1) throw new BadRequestException('Quantité minimale : 1')
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.inventoryItem.findUnique({ where: { id, tenantId } })
      if (!row) throw new NotFoundException('Article introuvable')
      if (!(await this.usesInventoryLevels(tx as unknown as PrismaClient))) {
        if (row.quantityFulfillment < quantity) {
          throw new BadRequestException(
            `Stock centre logistique insuffisant (${row.quantityFulfillment} disponible).`,
          )
        }
        const updated = await tx.inventoryItem.update({
          where: { id, tenantId },
          data: {
            quantityFulfillment: row.quantityFulfillment - quantity,
            quantityInternal: row.quantityInternal + quantity,
          },
        })
        return this.serialize(updated)
      }
      const warehouseId = row.warehouseId ?? (await ensureDefaultWarehouse(tx, tenantId))
      const level = await getOrCreateInventoryLevel(tx, tenantId, id, warehouseId)
      if (level.quantityFulfillment < quantity) {
        throw new BadRequestException(
          `Stock centre logistique insuffisant (${level.quantityFulfillment} disponible).`,
        )
      }
      await tx.inventoryLevel.update({
        where: { id: level.id },
        data: {
          quantityFulfillment: level.quantityFulfillment - quantity,
          quantityInternal: level.quantityInternal + quantity,
        },
      })
      await tx.inventoryMovement.create({
        data: {
          tenantId,
          inventoryItemId: id,
          warehouseId,
          movementType: 'TRANSFER_IN',
          trigger: 'MANUAL_ADJUSTMENT',
          sku: skuForMovementLog(row),
          quantity,
          note: 'Retour stock fulfillment vers entrepôt',
        },
      })
      await this.syncLegacyInventoryItemFromLevels(tx as unknown as PrismaClient, id, warehouseId)
      const updated = await tx.inventoryItem.findUniqueOrThrow({ where: { id, tenantId } })
      return this.serialize(updated)
    })
  }

  async applyManualAdjustment(
    tenantId: string,
    id: string,
    deltaInternal: number,
    warehouseIdHint?: string | null,
  ) {
    await this.assertInventoryEnabled(tenantId)
    if (!Number.isInteger(deltaInternal) || deltaInternal === 0) {
      throw new BadRequestException('Ajustement invalide (entier non nul requis).')
    }
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.inventoryItem.findUnique({ where: { id, tenantId } })
      if (!row) throw new NotFoundException('Article introuvable')
      const useLevels = await this.usesInventoryLevels(tx as unknown as PrismaClient)

      let whId = warehouseIdHint?.trim() || null
      if (!whId) {
        whId = row.warehouseId ?? (await findDefaultWarehouseId(tx, tenantId))
      }
      if (!whId) {
        whId = await ensureDefaultWarehouse(tx, tenantId)
      }

      if (!useLevels) {
        const nextInternal = row.quantityInternal + deltaInternal
        if (nextInternal < 0) {
          throw new BadRequestException(
            `Stock interne insuffisant (${row.quantityInternal} disponible).`,
          )
        }
      }

      return this.applyMovement(
        {
          quantity: Math.abs(deltaInternal),
          trigger: 'MANUAL_ADJUSTMENT',
          movementType: this.movementFromTrigger('MANUAL_ADJUSTMENT'),
          deltaForAdjustment: deltaInternal,
          tenantId,
          inventoryItemIdHint: row.id,
          warehouseId: whId,
          note: 'Manual inventory adjustment',
          strict: true,
        },
        tx as unknown as PrismaClient,
      )
    })
  }

  async getInventoryItemWarehouseStock(tenantId: string, itemId: string): Promise<{
    inventoryItemId: string
    warehouses: Array<{
      warehouseId: string
      name: string
      quantityInternal: number
      quantityReserved: number
      quantityDamaged: number
      quantityAvailable: number
    }>
  }> {
    await this.assertInventoryEnabled(tenantId)
    const item = await this.prisma.inventoryItem.findFirst({
      where: { id: itemId, tenantId },
      select: {
        id: true,
        warehouseId: true,
        quantityInternal: true,
        quantityReserved: true,
      },
    })
    if (!item) throw new NotFoundException('Article introuvable.')

    const whRows = await this.prisma.warehouse.findMany({
      where: { tenantId },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
      select: { id: true, name: true, isDefault: true },
      take: 100,
    })

    if (!(await this.usesInventoryLevels(this.prisma))) {
      const primaryId =
        item.warehouseId ?? whRows.find((w) => w.isDefault)?.id ?? whRows[0]?.id ?? null
      const mapLegacy = (w: (typeof whRows)[0]) => {
        const isPrimary = primaryId && w.id === primaryId
        const quantityInternal = isPrimary ? item.quantityInternal : 0
        const quantityReserved = isPrimary ? item.quantityReserved : 0
        return {
          warehouseId: w.id,
          name: w.name,
          quantityInternal,
          quantityReserved,
          quantityDamaged: 0,
          quantityAvailable: Math.max(0, quantityInternal - quantityReserved),
        }
      }
      return {
        inventoryItemId: item.id,
        warehouses: whRows.map(mapLegacy),
      }
    }

    const levels = await this.prisma.inventoryLevel.findMany({
      where: { inventoryItemId: itemId, tenantId },
      select: {
        warehouseId: true,
        quantityInternal: true,
        quantityReserved: true,
        quantityDamaged: true,
      },
    })
    const levelByWh = new Map(levels.map((l) => [l.warehouseId, l]))
    return {
      inventoryItemId: item.id,
      warehouses: whRows.map((w) => {
        const l = levelByWh.get(w.id)
        const quantityInternal = l?.quantityInternal ?? 0
        const quantityReserved = l?.quantityReserved ?? 0
        return {
          warehouseId: w.id,
          name: w.name,
          quantityInternal,
          quantityReserved,
          quantityDamaged: l?.quantityDamaged ?? 0,
          quantityAvailable: Math.max(0, quantityInternal - quantityReserved),
        }
      }),
    }
  }

  /**
   * Pour précontrôle COD / autres modules : true si la table `InventoryLevel` est utilisée.
   */
  async inventoryLevelsActive(prisma?: PrismaClient): Promise<boolean> {
    return this.usesInventoryLevels(prisma ?? this.prisma)
  }

  /**
   * Précontrôle stock aligné sur `resolveWarehouseForInventoryItem` + `InventoryLevel` (sans verrou).
   * Même logique que la réservation pessimiste COD, sans écrire de mouvement.
   */
  async checkResolvableStockForLines(
    tenantId: string,
    lines: Array<{ inventoryItemId: string; quantity: number }>,
    options?: {
      explicitWarehouseId?: string | null
      universalOrderId?: string | null
    },
  ): Promise<{
    ok: boolean
    lines: Array<{
      inventoryItemId: string
      quantity: number
      warehouseId: string | null
      available: number
      sufficient: boolean
    }>
    lastResolvedWarehouseId: string | null
  }> {
    const levelsActive = await this.inventoryLevelsActive(this.prisma)
    const lineResults: Array<{
      inventoryItemId: string
      quantity: number
      warehouseId: string | null
      available: number
      sufficient: boolean
    }> = []
    let explicitWarehouseId = options?.explicitWarehouseId?.trim() || null

    if (lines.length === 0) {
      return { ok: true, lines: lineResults, lastResolvedWarehouseId: explicitWarehouseId }
    }

    if (!levelsActive) {
      for (const line of lines) {
        const item = await this.prisma.inventoryItem.findFirst({
          where: { id: line.inventoryItemId, tenantId },
          select: { quantityInternal: true, quantityReserved: true },
        })
        const available = Math.max(
          0,
          (item?.quantityInternal ?? 0) - (item?.quantityReserved ?? 0),
        )
        const sufficient = line.quantity <= available
        lineResults.push({
          inventoryItemId: line.inventoryItemId,
          quantity: line.quantity,
          warehouseId: explicitWarehouseId,
          available,
          sufficient,
        })
      }
      const ok = lineResults.every((r) => r.sufficient)
      return { ok, lines: lineResults, lastResolvedWarehouseId: explicitWarehouseId }
    }

    for (const line of lines) {
      const qty = Math.max(1, Math.trunc(line.quantity || 0))
      const { warehouseId } = await this.resolveWarehouseForInventoryItem(
        this.prisma,
        tenantId,
        line.inventoryItemId,
        qty,
        {
          explicitWarehouseId,
          universalOrderId: options?.universalOrderId,
        },
      )
      let available = 0
      if (warehouseId) {
        const level = await this.prisma.inventoryLevel.findUnique({
          where: {
            inventoryItemId_warehouseId: {
              inventoryItemId: line.inventoryItemId,
              warehouseId,
            },
          },
          select: { quantityInternal: true, quantityReserved: true },
        })
        available = level ? levelAvailable(level) : 0
      }
      const sufficient = qty <= available
      lineResults.push({
        inventoryItemId: line.inventoryItemId,
        quantity: qty,
        warehouseId: warehouseId ?? null,
        available,
        sufficient,
      })
      if (warehouseId) explicitWarehouseId = warehouseId
    }

    const ok = lineResults.every((r) => r.sufficient)
    return { ok, lines: lineResults, lastResolvedWarehouseId: explicitWarehouseId }
  }

  /**
   * Quantité disponible pour réservation : `InventoryLevel` via résolution d’entrepôt (pas de miroir legacy).
   * Utilise les lignes normalisées (`UniversalOrder.lineItems`) lorsque présentes.
   */
  async checkStockAvailability(
    order: UniversalOrderForStockCheck,
    tenantId: string,
    options?: { reserveOnConfirm?: boolean },
  ): Promise<{ ok: boolean; failures: StockFailure[]; unmappedSkus: string[] }> {
    const mapTenant =
      order.tenantId && order.tenantId.trim() !== '' ? order.tenantId.trim() : tenantId
    const merged = extractOrderLines({
      rawPayload: order.rawPayload,
      lineItems: order.lineItems,
      channelIntegration: order.channelIntegration,
    })
    const failures: StockFailure[] = []
    const unmappedSkus: string[] = []
    if (merged.length === 0) {
      return { ok: true, failures, unmappedSkus }
    }

    this.logger.debug(
      `[STOCK-CHECK] ${merged.length} line(s) orderId=${order.id ?? 'n/a'} tenant=${mapTenant}`,
    )

    const levelsActive = await this.inventoryLevelsActive(this.prisma)

    type ResolvedStockLine = (typeof merged)[number] & { channelType: ChannelType }
    const resolvedLines: ResolvedStockLine[] = []
    for (const line of merged) {
      const channelType = line.channelType ?? order.channelIntegration?.type ?? null
      if (!channelType) {
        this.logger.warn(
          `[STOCK-CHECK] No channelType for variant ${line.sourceVariantId} — skipping stock check for this line`,
        )
        continue
      }
      resolvedLines.push({ ...line, channelType })
    }

    if (resolvedLines.length === 0) {
      return { ok: true, failures, unmappedSkus }
    }

    const mappingKey = (channelType: ChannelType, sourceVariantId: string) =>
      `${channelType}\0${sourceVariantId}`

    const mappings = await this.prisma.channelProductMapping.findMany({
      where: {
        tenantId: mapTenant,
        OR: resolvedLines.map((line) => ({
          channelType: line.channelType,
          sourceVariantId: line.sourceVariantId,
        })),
      },
    })
    const mappingByKey = new Map(
      mappings.map((m) => [mappingKey(m.channelType, m.sourceVariantId), m]),
    )

    const inventoryItemIds = [
      ...new Set(
        mappings
          .filter((m) => m.isActive && m.inventoryItemId)
          .map((m) => m.inventoryItemId as string),
      ),
    ]

    const itemRows =
      inventoryItemIds.length > 0
        ? await this.prisma.inventoryItem.findMany({
            where: { id: { in: inventoryItemIds } },
            select: {
              id: true,
              sku: true,
              designation: true,
            },
          })
        : []
    const itemById = new Map(itemRows.map((row) => [row.id, row]))

    type LevelRow = Prisma.InventoryLevelGetPayload<{
      include: { warehouse: { select: { id: true; name: true } } }
    }>
    const levelsByItemId = new Map<string, LevelRow[]>()
    if (levelsActive && inventoryItemIds.length > 0) {
      const allLevels = await this.prisma.inventoryLevel.findMany({
        where: { tenantId: mapTenant, inventoryItemId: { in: inventoryItemIds } },
        include: { warehouse: { select: { id: true, name: true } } },
      })
      for (const level of allLevels) {
        const bucket = levelsByItemId.get(level.inventoryItemId) ?? []
        bucket.push(level)
        levelsByItemId.set(level.inventoryItemId, bucket)
      }
    }

    type MappedStockLine = {
      inventoryItemId: string
      quantity: number
      lineLabel: string
      mapping: (typeof mappings)[number]
      itemRow: (typeof itemRows)[number]
    }
    const mappedStockLines: MappedStockLine[] = []

    for (const line of resolvedLines) {
      const mapping = mappingByKey.get(mappingKey(line.channelType, line.sourceVariantId))
      const lineLabel = line.sku?.trim() || line.sourceVariantId
      if (!mapping) {
        this.logger.warn(
          `[STOCK-CHECK] No mapping for variant ${line.sourceVariantId} channelType=${line.channelType} tenantId=${mapTenant} — skipping`,
        )
        if (!unmappedSkus.includes(lineLabel)) unmappedSkus.push(lineLabel)
        continue
      }
      if (!mapping.isActive) {
        this.logger.warn(
          `[STOCK-CHECK] Inactive mapping for variant ${line.sourceVariantId} channelType=${line.channelType} — skipping`,
        )
        if (!unmappedSkus.includes(lineLabel)) unmappedSkus.push(lineLabel)
        continue
      }

      if (!mapping.inventoryItemId) {
        this.logger.warn(
          `[STOCK-CHECK] Mapping ${mapping.id} has no inventoryItemId for variant ${line.sourceVariantId} — skipping`,
        )
        if (!unmappedSkus.includes(lineLabel)) unmappedSkus.push(lineLabel)
        continue
      }

      const itemRow = itemById.get(mapping.inventoryItemId)
      if (!itemRow) {
        this.logger.warn(
          `[STOCK-CHECK] InventoryItem ${mapping.inventoryItemId} not found — skipping`,
        )
        continue
      }

      mappedStockLines.push({
        inventoryItemId: mapping.inventoryItemId,
        quantity: line.quantity,
        lineLabel:
          (mapping.channelName && mapping.channelName.trim()) ||
          mapping.channelSku ||
          itemRow.designation,
        mapping,
        itemRow,
      })
    }

    if (mappedStockLines.length > 0) {
      const resolvable = await this.checkResolvableStockForLines(
        mapTenant,
        mappedStockLines.map((l) => ({
          inventoryItemId: l.inventoryItemId,
          quantity: l.quantity,
        })),
        {
          explicitWarehouseId: order.warehouseId,
          universalOrderId: order.id,
        },
      )
      for (let i = 0; i < mappedStockLines.length; i++) {
        const meta = mappedStockLines[i]!
        const result = resolvable.lines[i]
        if (!result || result.sufficient) continue

        const allLevels = levelsByItemId.get(meta.inventoryItemId) ?? []
        const warehouseDetails =
          levelsActive && allLevels.length > 0
            ? allLevels.map((l) => ({
                name: l.warehouse?.name?.trim() || l.warehouseId,
                available: levelAvailable(l),
              }))
            : undefined
        const bestAvailable =
          warehouseDetails && warehouseDetails.length > 0
            ? Math.max(0, ...warehouseDetails.map((w) => w.available))
            : result.available

        failures.push({
          sku: meta.itemRow.sku ?? null,
          designation: meta.lineLabel,
          requested: meta.quantity,
          available: result.available,
          ...(warehouseDetails?.length
            ? {
                availableInBestWarehouse: bestAvailable,
                warehouses: warehouseDetails,
              }
            : {}),
          reason: 'INSUFFICIENT_STOCK',
        })
      }
    }

    if (failures.length > 0) {
      this.logger.warn(
        `[STOCK-CHECK] ${failures.length} insufficient line(s) for order ${order.id ?? 'n/a'}`,
      )
      return { ok: false, failures, unmappedSkus }
    }

    const orderId = order.id?.trim()
    if (
      options?.reserveOnConfirm &&
      orderId &&
      levelsActive &&
      resolvedLines.length > 0
    ) {
      await this.reserveStockForOrderInTransaction(
        order,
        mapTenant,
        orderId,
        resolvedLines,
        mappingByKey,
        mappingKey,
      )
    }

    if (merged.length > 0) {
      this.logger.log(`[STOCK-CHECK] OK for order ${order.id ?? 'n/a'} (${merged.length} line(s))`)
    }

    if (unmappedSkus.length > 0 && order.id?.trim()) {
      await this.prisma.universalOrder.update({
        where: { id: order.id.trim() },
        data: { stockWarning: true },
      })
    }

    return { ok: true, failures, unmappedSkus }
  }

  /**
   * Verrouillage pessimiste + réservation immédiate (évite double RESERVE concurrent).
   * Les mouvements `InventoryMovement` sont créés par le lifecycle (`applyMovement` idempotent).
   */
  private async reserveStockForOrderInTransaction(
    order: UniversalOrderForStockCheck,
    tenantId: string,
    universalOrderId: string,
    resolvedLines: Array<{ channelType: ChannelType; sourceVariantId: string; quantity: number }>,
    mappingByKey: Map<string, { inventoryItemId: string | null; isActive: boolean }>,
    mappingKey: (channelType: ChannelType, sourceVariantId: string) => string,
  ): Promise<void> {
    await this.prisma.$transaction(async (rawTx) => {
      const tx = rawTx as PrismaClient
      let resolvedOrderWarehouseId = order.warehouseId?.trim() || null

      for (const line of resolvedLines) {
        const mapping = mappingByKey.get(mappingKey(line.channelType, line.sourceVariantId))
        if (!mapping?.inventoryItemId || !mapping.isActive) continue

        const { warehouseId, warning } = await this.resolveWarehouseForInventoryItem(
          tx,
          tenantId,
          mapping.inventoryItemId,
          line.quantity,
          {
            universalOrderId,
            explicitWarehouseId: resolvedOrderWarehouseId,
          },
        )
        if (warning || !warehouseId) {
          throw new BadRequestException(
            'Impossible de déterminer l’entrepôt pour la réservation stock.',
          )
        }
        resolvedOrderWarehouseId = warehouseId

        await getOrCreateInventoryLevel(tx, tenantId, mapping.inventoryItemId, warehouseId)
        const locked =
          (await lockInventoryLevel(tx, mapping.inventoryItemId, warehouseId)) ??
          (await getOrCreateInventoryLevel(tx, tenantId, mapping.inventoryItemId, warehouseId))

        const available = levelAvailable(locked)
        if (line.quantity > available) {
          throw new BadRequestException(
            `Stock insuffisant pour réserver ${line.quantity} (disponible ${available}).`,
          )
        }

        const next = applyMovementToLevelQuantities(locked, 'RESERVE', line.quantity, 0)
        await tx.inventoryLevel.update({
          where: { id: locked.id },
          data: next,
        })

        const item = await tx.inventoryItem.findUnique({
          where: { id: mapping.inventoryItemId },
          select: { id: true, sku: true },
        })
        if (!item) continue
        const movementSku = skuForMovementLog(item)
        await tx.inventoryMovement.create({
          data: {
            tenantId,
            inventoryItemId: mapping.inventoryItemId,
            universalOrderId,
            movementType: 'RESERVE',
            trigger: 'ORDER_CONFIRMED',
            sku: movementSku,
            quantity: line.quantity,
            warehouseId,
            note: 'Réservation pessimiste à la confirmation COD',
          },
        })
      }
    })
  }

  private async usesInventoryLevels(prisma: PrismaClient): Promise<boolean> {
    if (this.inventoryLevelTableReady !== null) return this.inventoryLevelTableReady
    try {
      await prisma.$queryRaw`SELECT 1 FROM "InventoryLevel" LIMIT 1`
      this.inventoryLevelTableReady = true
    } catch (e) {
      if (isMissingInventoryLevelTable(e)) {
        this.inventoryLevelTableReady = false
        this.logger.warn(
          'Table InventoryLevel absente — mode inventaire legacy (exécutez prisma/manual-apply-pending.sql sur Supabase).',
        )
      } else {
        throw e
      }
    }
    return this.inventoryLevelTableReady
  }

  /**
   * Ancien miroir `InventoryItem` ← `InventoryLevel` (déprécié).
   * Source de vérité : `InventoryLevel` uniquement — ne plus écrire sur l’article.
   */
  private async syncLegacyInventoryItemFromLevels(
    _prisma: PrismaClient,
    _inventoryItemId: string,
    _preferredWarehouseId?: string | null,
  ): Promise<void> {
    return
  }

  /**
   * Allocation entrepôt : commande explicite → entrepôt SKU → défaut tenant → meilleur stock.
   */
  async resolveWarehouseForInventoryItem(
    tx: PrismaClient,
    tenantId: string,
    inventoryItemId: string,
    quantity: number,
    options?: { explicitWarehouseId?: string | null; universalOrderId?: string | null },
  ): Promise<{ warehouseId: string | null; warning: boolean }> {
    const q = Math.max(1, Math.trunc(quantity || 0))
    const item = await tx.inventoryItem.findFirst({
      where: { id: inventoryItemId, tenantId },
      select: { id: true, warehouseId: true, quantityInternal: true, quantityReserved: true },
    })
    if (!item) return { warehouseId: null, warning: true }

    const levelsActive = await this.usesInventoryLevels(tx)
    if (!levelsActive) {
      const itemAvailable = Math.max(0, item.quantityInternal - item.quantityReserved)
      const fallbackWh =
        item.warehouseId ?? (await findDefaultWarehouseId(tx, tenantId)) ?? (await ensureDefaultWarehouse(tx, tenantId))
      return {
        warehouseId: fallbackWh,
        warning: itemAvailable < q,
      }
    }

    const explicit = options?.explicitWarehouseId?.trim()
    if (explicit) {
      const level = await tx.inventoryLevel.findUnique({
        where: { inventoryItemId_warehouseId: { inventoryItemId, warehouseId: explicit } },
      })
      if (level && levelAvailable(level) >= q) return { warehouseId: explicit, warning: false }
      // Multi-entrepôts : si l’entrepôt « préféré » (commande / résolution précédente) n’a pas la quantité,
      // continuer avec la même logique que sans préférence plutôt que de bloquer une fausse rupture.
    }

    if (options?.universalOrderId) {
      const order = await tx.universalOrder.findUnique({
        where: { id: options.universalOrderId },
        select: { warehouseId: true },
      })
      if (order?.warehouseId) {
        const level = await tx.inventoryLevel.findUnique({
          where: {
            inventoryItemId_warehouseId: { inventoryItemId, warehouseId: order.warehouseId },
          },
        })
        if (level && levelAvailable(level) >= q) {
          return { warehouseId: order.warehouseId, warning: false }
        }
      }
    }

    const candidateIds: string[] = []
    if (item.warehouseId) candidateIds.push(item.warehouseId)
    const defaultWh = await findDefaultWarehouseId(tx, tenantId)
    if (defaultWh && !candidateIds.includes(defaultWh)) candidateIds.push(defaultWh)

    const levels = await tx.inventoryLevel.findMany({
      where: { inventoryItemId, tenantId },
      select: { warehouseId: true, quantityInternal: true, quantityReserved: true },
    })

    for (const whId of candidateIds) {
      const level = levels.find((l) => l.warehouseId === whId)
      if (level && levelAvailable(level) >= q) return { warehouseId: whId, warning: false }
    }

    for (const level of levels) {
      if (levelAvailable(level) >= q) return { warehouseId: level.warehouseId, warning: false }
    }

    let best: { warehouseId: string; available: number } | null = null
    for (const level of levels) {
      const avail = levelAvailable(level)
      if (!best || avail > best.available) best = { warehouseId: level.warehouseId, available: avail }
    }
    if (best) return { warehouseId: best.warehouseId, warning: true }

    const fallbackWh = item.warehouseId ?? defaultWh ?? (await ensureDefaultWarehouse(tx, tenantId))
    return { warehouseId: fallbackWh, warning: true }
  }

  /** Chemin legacy tant que la table `InventoryLevel` n’est pas en base. */
  private async applyMovementLegacy(
    input: {
      sku?: string
      quantity: number
      movementType: InventoryMovementType
      trigger: InventoryMovementTrigger
      tenantId?: string | null
      warehouseId?: string | null
      universalOrderId?: string | null
      note?: string | null
      deltaForAdjustment?: number
      inventoryItemIdHint?: string
      strict?: boolean
      damagedQuarantineFromStock?: boolean
    },
    prisma: PrismaClient,
  ): Promise<{
    ok: boolean
    warning?: string
    movementType: InventoryMovementType
    inventoryItemId?: string
    warehouseId?: string | null
    negativeAfter?: boolean
  }> {
    const q = Math.max(0, Math.trunc(input.quantity || 0))
    const movementType = input.movementType
    const strict = input.strict === true
    const scopedTenantId = requireTenantId(
      input.tenantId,
      'Contexte tenant requis pour le mouvement inventaire.',
    )
    const hintId = input.inventoryItemIdHint?.trim()
    let item = hintId
      ? await prisma.inventoryItem.findFirst({
          where: { id: hintId, tenantId: scopedTenantId },
        })
      : null
    if (!item && input.sku?.trim()) {
      const skuNorm = normalizeSku(input.sku)
      item = await prisma.inventoryItem.findFirst({
        where: { sku: skuNorm, tenantId: scopedTenantId },
      })
    }
    if (!item) {
      return { ok: false, warning: 'Article non trouvé (SKU ou id).', movementType }
    }
    const movementSku = skuForMovementLog(item)
    const quantityReserved = item.quantityReserved ?? 0
    let nextInternal = item.quantityInternal
    let nextReserved = quantityReserved
    const adj = Number.isInteger(input.deltaForAdjustment) ? input.deltaForAdjustment! : 0

    switch (movementType) {
      case 'RESERVE':
      case 'PO_RESERVED':
        if (movementType === 'RESERVE') {
          const available = nextInternal - nextReserved
          if (q > available) {
            const msg = `Stock insuffisant pour réserver ${q} (disponible ${available}).`
            if (strict) throw new BadRequestException(msg)
            return { ok: false, warning: msg, movementType, inventoryItemId: item.id }
          }
          nextReserved += q
        }
        break
      case 'OUTBOUND':
      case 'TRANSFER_OUT': {
        const reservedConsume = Math.min(nextReserved, q)
        nextReserved -= reservedConsume
        nextInternal -= q
        break
      }
      case 'RELEASE':
        nextReserved = Math.max(0, nextReserved - Math.min(nextReserved, q))
        break
      case 'RETURN':
      case 'INBOUND':
      case 'TRANSFER_IN':
      case 'IMPORT':
      case 'PO_RECEIVED':
        nextInternal += q
        break
      case 'RETURN_DAMAGED':
        if (input.damagedQuarantineFromStock) {
          nextReserved = Math.max(0, nextReserved - Math.min(nextReserved, q))
          nextInternal -= q
        }
        break
      case 'ADJUSTMENT':
      case 'SYNC_ADJUSTMENT':
        nextInternal += adj
        break
      default:
        break
    }

    if (nextInternal < 0) {
      const msg = `Stock interne insuffisant (${item.quantityInternal} disponible).`
      if (strict) throw new BadRequestException(msg)
      return { ok: false, warning: msg, movementType, inventoryItemId: item.id }
    }

    const updated = await prisma.inventoryItem.update({
      where: { id: item.id },
      data: { quantityInternal: nextInternal, quantityReserved: Math.max(0, nextReserved) },
    })
    await prisma.inventoryMovement.create({
      data: {
        tenantId: scopedTenantId,
        inventoryItemId: item.id,
        universalOrderId: input.universalOrderId ?? null,
        movementType,
        trigger: input.trigger,
        sku: movementSku,
        quantity: movementType === 'ADJUSTMENT' || movementType === 'SYNC_ADJUSTMENT' ? adj : q,
        warehouseId: input.warehouseId ?? item.warehouseId ?? null,
        note: input.note ?? null,
      },
    })

    if (movementType === 'OUTBOUND') {
      void this.checkReorderRules(
        scopedTenantId,
        movementSku,
        input.warehouseId ?? item.warehouseId ?? null,
        updated.quantityInternal - (updated.quantityReserved ?? 0),
      )
    }

    return {
      ok: true,
      movementType,
      inventoryItemId: item.id,
      warehouseId: input.warehouseId ?? item.warehouseId ?? null,
      negativeAfter: false,
    }
  }

  async applyMovement(
    input: {
      sku?: string
      quantity: number
      movementType: InventoryMovementType
      trigger: InventoryMovementTrigger
      tenantId?: string | null
      warehouseId?: string | null
      universalOrderId?: string | null
      note?: string | null
      deltaForAdjustment?: number
      inventoryItemIdHint?: string
      strict?: boolean
      damagedQuarantineFromStock?: boolean
    },
    txClient?: PrismaClient,
  ): Promise<{
    ok: boolean
    warning?: string
    movementType: InventoryMovementType
    inventoryItemId?: string
    warehouseId?: string | null
    negativeAfter?: boolean
  }> {
    const q = Math.max(0, Math.trunc(input.quantity || 0))
    const movementType = input.movementType
    const prisma = (txClient as unknown as PrismaService | undefined) ?? this.prisma
    const strict = input.strict === true
    if (movementType !== 'ADJUSTMENT' && movementType !== 'SYNC_ADJUSTMENT' && q < 1) {
      return { ok: false, warning: 'Quantité ignorée (<= 0).', movementType }
    }

    if (!(await this.usesInventoryLevels(prisma))) {
      return this.applyMovementLegacy(input, prisma)
    }

    const scopedTenantId = requireTenantId(
      input.tenantId,
      'Contexte tenant requis pour le mouvement inventaire.',
    )
    const hintId = input.inventoryItemIdHint?.trim()
    let item = hintId
      ? await prisma.inventoryItem.findFirst({
          where: {
            id: hintId,
            tenantId: scopedTenantId,
          },
        })
      : null

    if (!item && input.sku?.trim()) {
      const skuNorm = normalizeSku(input.sku)
      item = await prisma.inventoryItem.findFirst({
        where: { sku: skuNorm, tenantId: scopedTenantId },
      })
    }

    const lookupSku = input.sku?.trim() ? normalizeSku(input.sku) : hintId ?? '—'

    if (!item) {
      this.logger.warn(
        `[INV-LIFE][5] applyMovement lookup NOT_FOUND tenant=${scopedTenantId} sku=${lookupSku} movement=${movementType} trigger=${input.trigger}`,
      )
      return { ok: false, warning: `Article non trouvé (SKU ou id).`, movementType }
    }

    const tenantId = scopedTenantId

    const movementSku = skuForMovementLog(item)

    this.logger.log(
      `[INV-LIFE][5] applyMovement lookup FOUND tenant=${tenantId} sku=${movementSku} inventoryItemId=${item.id} movement=${movementType}`,
    )

    const universalOrderId = input.universalOrderId?.trim() || null
    if (universalOrderId) {
      const existingMovement = await prisma.inventoryMovement.findFirst({
        where: {
          universalOrderId,
          trigger: input.trigger,
          movementType,
          inventoryItemId: item.id,
        },
        select: { id: true },
      })
      if (existingMovement) {
        this.logger.warn(
          `[INVENTORY] Movement already exists (order=${universalOrderId} trigger=${input.trigger} type=${movementType} item=${item.id}), skipping`,
        )
        return {
          ok: true,
          movementType,
          inventoryItemId: item.id,
          warehouseId: input.warehouseId ?? item.warehouseId ?? null,
        }
      }
    }

    let warehouseId = input.warehouseId?.trim() || item.warehouseId
    if (!warehouseId) {
      warehouseId = await findDefaultWarehouseId(prisma, tenantId)
    }
    if (!warehouseId) {
      warehouseId = await ensureDefaultWarehouse(prisma, tenantId)
    }

    await getOrCreateInventoryLevel(prisma, tenantId, item.id, warehouseId)
    const locked =
      (await lockInventoryLevel(prisma, item.id, warehouseId)) ??
      (await getOrCreateInventoryLevel(prisma, tenantId, item.id, warehouseId))

    const adj = Number.isInteger(input.deltaForAdjustment) ? input.deltaForAdjustment! : 0
    const before = {
      quantityInternal: locked.quantityInternal,
      quantityReserved: locked.quantityReserved,
      quantityIncoming: locked.quantityIncoming,
      quantityFulfillment: locked.quantityFulfillment,
      quantityDamaged: locked.quantityDamaged ?? 0,
    }

    if (movementType === 'RESERVE') {
      const available = levelAvailable(before)
      if (q > available) {
        const msg = `Stock insuffisant pour réserver ${q} (disponible ${available}).`
        if (strict) throw new BadRequestException(msg)
        return { ok: false, warning: msg, movementType, inventoryItemId: item.id, warehouseId }
      }
    }

    const next = applyMovementToLevelQuantities(before, movementType, q, adj, {
      damagedQuarantineFromStock: input.damagedQuarantineFromStock,
    })

    if (next.quantityInternal < 0) {
      const msg = `Stock interne insuffisant pour ${movementType} (${before.quantityInternal} en entrepôt).`
      if (strict) throw new BadRequestException(msg)
      return { ok: false, warning: msg, movementType, inventoryItemId: item.id, warehouseId }
    }

    this.logger.log(
      `[INV-LIFE][6] InventoryLevel BEFORE id=${locked.id} wh=${warehouseId} internal=${before.quantityInternal} reserved=${before.quantityReserved} → internal=${next.quantityInternal} reserved=${next.quantityReserved}`,
    )

    await prisma.inventoryLevel.update({
      where: { id: locked.id },
      data: next,
    })

    await this.syncLegacyInventoryItemFromLevels(prisma, item.id, warehouseId)

    const updatedItem = await prisma.inventoryItem.findUniqueOrThrow({ where: { id: item.id } })

    await prisma.inventoryMovement.create({
      data: {
        tenantId,
        inventoryItemId: item.id,
        universalOrderId: input.universalOrderId ?? null,
        movementType,
        trigger: input.trigger,
        sku: movementSku,
        quantity: movementType === 'ADJUSTMENT' || movementType === 'SYNC_ADJUSTMENT' ? adj : q,
        warehouseId,
        note: input.note ?? null,
      },
    })

    if (movementType === 'OUTBOUND') {
      const available = updatedItem.quantityInternal - (updatedItem.quantityReserved ?? 0)
      void this.checkReorderRules(tenantId, movementSku, warehouseId, available)
    }

    return {
      ok: true,
      movementType,
      inventoryItemId: item.id,
      warehouseId,
      negativeAfter: false,
    }
  }

  async checkReorderRules(
    tenantId: string | null,
    sku: string,
    warehouseId: string | null,
    quantityAvailable: number,
  ): Promise<void> {
    const threshold = 5
    if (quantityAvailable > threshold) return
    this.logger.warn(
      `Low stock detected tenant=${tenantId ?? 'none'} sku=${sku} warehouse=${warehouseId ?? 'default'} qty=${quantityAvailable}`,
    )
    try {
      await this.prisma.auditLog.create({
        data: {
          tenantId: tenantId ?? null,
          action: 'INVENTORY_LOW_STOCK',
          description: `Low stock on ${sku}: ${quantityAvailable} (threshold ${threshold})`,
          method: 'SYSTEM',
          path: '/inventory/reorder-rules',
          entityType: 'InventoryItem',
          entityId: sku,
        },
      })
    } catch {
      // Degrade gracefully: notifications/logging should never block order flow.
    }
  }

  async listLevels(
    tenantId: string,
    filters?: {
      status?: 'ok' | 'low' | 'out'
      warehouseId?: string
      search?: string
      channelIntegrationId?: string
      cursor?: string
      limit?: number
    },
  ) {
    const search = filters?.search?.trim()
    const channelIntegrationId = filters?.channelIntegrationId?.trim()
    const limit = Math.min(200, Math.max(1, Math.trunc(filters?.limit ?? 100)))
    const decodeCursor = (raw: string | undefined): { updatedAt: Date; id: string } | null => {
      if (!raw?.trim()) return null
      try {
        const parsed = JSON.parse(Buffer.from(raw.trim(), 'base64url').toString('utf8')) as {
          updatedAt?: string
          id?: string
        }
        if (!parsed.updatedAt || !parsed.id) return null
        const d = new Date(parsed.updatedAt)
        if (Number.isNaN(d.getTime())) return null
        return { updatedAt: d, id: parsed.id }
      } catch {
        return null
      }
    }
    const encodeCursor = (row: { updatedAt: Date; id: string }) =>
      Buffer.from(
        JSON.stringify({ updatedAt: row.updatedAt.toISOString(), id: row.id }),
        'utf8',
      ).toString('base64url')
    const cursor = decodeCursor(filters?.cursor)
    const inventoryAnd: Prisma.InventoryItemWhereInput[] = []
    if (search) {
      inventoryAnd.push({
        OR: [
          { sku: { contains: search, mode: Prisma.QueryMode.insensitive } },
          { designation: { contains: search, mode: Prisma.QueryMode.insensitive } },
        ],
      })
    }
    if (cursor) {
      inventoryAnd.push({
        OR: [
          { updatedAt: { lt: cursor.updatedAt } },
          { updatedAt: cursor.updatedAt, id: { lt: cursor.id } },
        ],
      })
    }

    const warehouseId = filters?.warehouseId?.trim()
    const useLevelsActive = await this.usesInventoryLevels(this.prisma)
    let defaultWarehouseId: string | null = null
    if (warehouseId) {
      defaultWarehouseId = await findDefaultWarehouseId(this.prisma, tenantId)
      const warehouseOr: Prisma.InventoryItemWhereInput[] = [{ warehouseId }]
      if (useLevelsActive) {
        warehouseOr.push({ inventoryLevels: { some: { warehouseId } } })
      }
      // Stock legacy sans `warehouseId` : visible sur l'entrepôt par défaut du tenant.
      if (defaultWarehouseId === warehouseId) {
        warehouseOr.push({
          warehouseId: null,
          OR: [
            { quantityInternal: { gt: 0 } },
            { quantityReserved: { gt: 0 } },
            { quantityIncoming: { gt: 0 } },
            { quantityFulfillment: { gt: 0 } },
          ],
        })
      }
      inventoryAnd.push({ OR: warehouseOr })
    }

    if (!search && !filters?.status) {
      const inStockOr: Prisma.InventoryItemWhereInput[] = [
        { quantityInternal: { gt: 0 } },
        { quantityReserved: { gt: 0 } },
        { quantityIncoming: { gt: 0 } },
        { quantityFulfillment: { gt: 0 } },
      ]
      if (useLevelsActive) {
        inStockOr.push({
          inventoryLevels: {
            some: {
              OR: [
                { quantityInternal: { gt: 0 } },
                { quantityReserved: { gt: 0 } },
                { quantityIncoming: { gt: 0 } },
                { quantityFulfillment: { gt: 0 } },
                { quantityDamaged: { gt: 0 } },
              ],
            },
          },
        })
      }
      inventoryAnd.push({ OR: inStockOr })
    }

    const levelsForWarehouse = Boolean(warehouseId) && useLevelsActive
    const aggregateAllLevels = useLevelsActive && !warehouseId
    const levelQtySelect = {
      quantityInternal: true,
      quantityReserved: true,
      quantityIncoming: true,
      quantityFulfillment: true,
      quantityDamaged: true,
    } as const

    const itemSelect = {
      id: true,
      sku: true,
      designation: true,
      quantityInternal: true,
      quantityReserved: true,
      quantityIncoming: true,
      quantityFulfillment: true,
      costPrice: true,
      warehouseId: true,
      updatedAt: true,
      reorderRule: {
        select: { minQuantity: true },
      },
      ...(levelsForWarehouse
        ? {
            inventoryLevels: {
              where: { warehouseId: warehouseId! },
              select: levelQtySelect,
              take: 1,
            },
          }
        : aggregateAllLevels
          ? {
              inventoryLevels: {
                select: { warehouseId: true, ...levelQtySelect },
              },
            }
          : {}),
    } as const

    const rowsPlusOne = await this.prisma.inventoryItem.findMany({
      where: {
        tenantId,
        ...(channelIntegrationId
          ? {
              channelMappings: {
                some: {
                  tenantId,
                  channelIntegrationId,
                  isActive: true,
                },
              },
            }
          : {}),
        ...(inventoryAnd.length > 0 ? { AND: inventoryAnd } : {}),
      },
      select: itemSelect,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    })
    const hasMore = rowsPlusOne.length > limit
    const rows = hasMore ? rowsPlusOne.slice(0, limit) : rowsPlusOne

    const data = rows
      .map((row) => {
        const levels = (
          row as {
            inventoryLevels?: Array<{
              warehouseId?: string
              quantityInternal: number
              quantityReserved: number
              quantityIncoming: number
              quantityFulfillment: number
              quantityDamaged: number
            }>
          }
        ).inventoryLevels

        let quantityInternal = row.quantityInternal
        let quantityReserved = row.quantityReserved ?? 0
        let quantityIncoming = row.quantityIncoming ?? 0
        let quantityFulfillment = row.quantityFulfillment
        let resolvedWarehouseId =
          warehouseId ?? (row as { warehouseId?: string | null }).warehouseId ?? null

        let quantityDamaged = 0
        if (aggregateAllLevels && levels?.length) {
          const agg = aggregateInventoryLevels(levels)
          quantityInternal = agg.quantityInternal
          quantityReserved = agg.quantityReserved
          quantityIncoming = agg.quantityIncoming
          quantityFulfillment = agg.quantityFulfillment
          quantityDamaged = agg.quantityDamaged
          const primary =
            levels.find((l) => l.quantityInternal > 0 || l.quantityReserved > 0) ?? levels[0]
          resolvedWarehouseId = primary?.warehouseId ?? resolvedWarehouseId
        } else if (warehouseId && levels?.[0]) {
          const level = levels[0]
          quantityInternal = level.quantityInternal
          quantityReserved = level.quantityReserved
          quantityIncoming = level.quantityIncoming
          quantityFulfillment = level.quantityFulfillment
          quantityDamaged = level.quantityDamaged ?? 0
          resolvedWarehouseId = warehouseId
        }

        const costPrice = Number((row as { costPrice?: { toString(): string } | null }).costPrice?.toString() ?? '0')
        const quantityAvailable = quantityInternal - quantityReserved
        const minQuantity = row.reorderRule?.minQuantity ?? null
        const status: 'ok' | 'low' | 'out' =
          quantityAvailable <= 0 ? 'out' : minQuantity != null && quantityAvailable <= minQuantity ? 'low' : 'ok'
        return {
          id: row.id,
          sku: row.sku,
          name: row.designation,
          designation: row.designation,
          quantityInternal,
          quantityReserved,
          quantityAvailable,
          quantityIncoming,
          quantityFulfillment,
          quantityDamaged,
          costPrice,
          minQuantity,
          status,
          warehouseId: resolvedWarehouseId,
          updatedAt: this.coerceDateIso(row.updatedAt),
        }
      })
      .filter((row) => {
        if (filters?.status && row.status !== filters.status) return false
        return true
      })

    const summary = await this.getStockSummary(tenantId, warehouseId)

    return {
      data,
      nextCursor: hasMore && rows.length > 0 ? encodeCursor(rows[rows.length - 1]) : null,
      hasMore,
      summary: {
        totalQuantityDamaged: summary.totalQuantityDamaged,
      },
    }
  }

  /** Totaux stock (KPI inventaire), indépendants de la pagination des lignes. */
  async getStockSummary(tenantId: string, warehouseId?: string) {
    const wh = warehouseId?.trim()
    const useLevels = await this.usesInventoryLevels(this.prisma)
    if (!useLevels) {
      return {
        usesInventoryLevels: false,
        totalQuantityDamaged: 0,
        totalQuantityInternal: 0,
        totalQuantityReserved: 0,
        totalQuantityIncoming: 0,
        totalQuantityFulfillment: 0,
      }
    }
    const agg = await this.prisma.inventoryLevel.aggregate({
      where: {
        tenantId,
        ...(wh ? { warehouseId: wh } : {}),
      },
      _sum: {
        quantityDamaged: true,
        quantityInternal: true,
        quantityReserved: true,
        quantityIncoming: true,
        quantityFulfillment: true,
      },
    })
    return {
      usesInventoryLevels: true,
      totalQuantityDamaged: agg._sum.quantityDamaged ?? 0,
      totalQuantityInternal: agg._sum.quantityInternal ?? 0,
      totalQuantityReserved: agg._sum.quantityReserved ?? 0,
      totalQuantityIncoming: agg._sum.quantityIncoming ?? 0,
      totalQuantityFulfillment: agg._sum.quantityFulfillment ?? 0,
    }
  }

  private readonly warehouseListSelectBase = {
    id: true,
    name: true,
    isDefault: true,
    createdAt: true,
    updatedAt: true,
    _count: { select: { inventoryItems: true } },
  } as const

  private readonly warehouseAddressSelect = {
    addressLine1: true,
    addressLine2: true,
    city: true,
    zip: true,
    province: true,
    country: true,
  } as const

  private warehouseAddressNulls() {
    return {
      addressLine1: null,
      addressLine2: null,
      city: null,
      zip: null,
      province: null,
      country: null,
    }
  }

  private async warehouseFindManySafe(tenantId: string) {
    try {
      return await this.prisma.warehouse.findMany({
        where: { tenantId },
        orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
        select: { ...this.warehouseListSelectBase, ...this.warehouseAddressSelect },
        take: 100,
      })
    } catch (e) {
      if (!isPrismaMissingColumn(e, 'addressLine')) throw e
      const rows = await this.prisma.warehouse.findMany({
        where: { tenantId },
        orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
        select: this.warehouseListSelectBase,
        take: 100,
      })
      return rows.map((r) => ({ ...r, ...this.warehouseAddressNulls() }))
    }
  }

  private async warehouseFindFirstSafe(tenantId: string, id: string, extra?: object) {
    try {
      return await this.prisma.warehouse.findFirst({
        where: { id, tenantId },
        select: { ...this.warehouseListSelectBase, ...this.warehouseAddressSelect, ...extra },
      })
    } catch (e) {
      if (!isPrismaMissingColumn(e, 'addressLine')) throw e
      const row = await this.prisma.warehouse.findFirst({
        where: { id, tenantId },
        select: { ...this.warehouseListSelectBase, ...extra },
      })
      return row ? { ...row, ...this.warehouseAddressNulls() } : null
    }
  }

  /**
   * Nombre de références (SKU) avec stock dans chaque entrepôt — basé sur `InventoryLevel`, pas `InventoryItem.warehouseId`.
   */
  private async warehouseItemCountsByWarehouse(tenantId: string): Promise<Map<string, number>> {
    const counts = new Map<string, number>()
    if (!(await this.usesInventoryLevels(this.prisma))) {
      return counts
    }
    const levels = await this.prisma.inventoryLevel.findMany({
      where: {
        tenantId,
        OR: [
          { quantityInternal: { gt: 0 } },
          { quantityReserved: { gt: 0 } },
          { quantityDamaged: { gt: 0 } },
        ],
      },
      select: { warehouseId: true, inventoryItemId: true },
    })
    const byWarehouse = new Map<string, Set<string>>()
    for (const level of levels) {
      let set = byWarehouse.get(level.warehouseId)
      if (!set) {
        set = new Set()
        byWarehouse.set(level.warehouseId, set)
      }
      set.add(level.inventoryItemId)
    }
    for (const [warehouseId, itemIds] of byWarehouse) {
      counts.set(warehouseId, itemIds.size)
    }
    return counts
  }

  private mapWarehouseListRow(
    r: {
      id: string
      name: string
      addressLine1?: string | null
      addressLine2?: string | null
      city?: string | null
      zip?: string | null
      province?: string | null
      country?: string | null
      isDefault: boolean
      createdAt: Date
      updatedAt: Date
      _count: { inventoryItems: number }
    },
    itemCountFromLevels?: number,
  ) {
    const itemCount =
      itemCountFromLevels !== undefined ? itemCountFromLevels : r._count.inventoryItems
    return {
      id: r.id,
      name: r.name,
      addressLine1: r.addressLine1 ?? null,
      addressLine2: r.addressLine2 ?? null,
      city: r.city ?? null,
      zip: r.zip ?? null,
      province: r.province ?? null,
      country: r.country ?? null,
      isDefault: r.isDefault,
      itemCount,
      createdAt: this.coerceDateIso(r.createdAt),
      updatedAt: this.coerceDateIso(r.updatedAt),
    }
  }

  private normalizeOptionalWarehouseText(value: string | undefined): string | null | undefined {
    if (value === undefined) return undefined
    const trimmed = value.trim()
    return trimmed.length > 0 ? trimmed : null
  }

  private warehouseAddressData(dto: {
    addressLine1?: string
    addressLine2?: string
    city?: string
    zip?: string
    province?: string
    country?: string
  }) {
    return {
      addressLine1: this.normalizeOptionalWarehouseText(dto.addressLine1),
      addressLine2: this.normalizeOptionalWarehouseText(dto.addressLine2),
      city: this.normalizeOptionalWarehouseText(dto.city),
      zip: this.normalizeOptionalWarehouseText(dto.zip),
      province: this.normalizeOptionalWarehouseText(dto.province),
      country: this.normalizeOptionalWarehouseText(dto.country),
    }
  }

  async listWarehouses(tenantId: string) {
    const count = await this.prisma.warehouse.count({ where: { tenantId } })
    if (count === 0) {
      await this.prisma.warehouse.create({
        data: {
          tenantId,
          name: 'Entrepôt principal',
          isDefault: true,
        },
      })
    }

    const rows = await this.warehouseFindManySafe(tenantId)
    const useLevels = await this.usesInventoryLevels(this.prisma)
    const levelCounts = useLevels ? await this.warehouseItemCountsByWarehouse(tenantId) : null
    return rows.map((r) =>
      this.mapWarehouseListRow(r, levelCounts ? (levelCounts.get(r.id) ?? 0) : undefined),
    )
  }

  async getWarehouse(tenantId: string, id: string) {
    const productsSelect = {
      inventoryItems: {
        select: {
          id: true,
          sku: true,
          designation: true,
          quantityInternal: true,
          quantityReserved: true,
        },
        orderBy: { designation: 'asc' as const },
        take: 100,
      },
    } as const

    type WarehouseProductRow = {
      id: string
      sku: string | null
      designation: string
      quantityInternal: number
      quantityReserved: number
    }

    let inventoryItems: WarehouseProductRow[] = []
    let warehouseRow: Parameters<typeof this.mapWarehouseListRow>[0] | null = null

    try {
      const row = await this.prisma.warehouse.findFirst({
        where: { id, tenantId },
        select: {
          ...this.warehouseListSelectBase,
          ...this.warehouseAddressSelect,
          ...productsSelect,
        },
      })
      if (!row) throw new NotFoundException('Entrepôt introuvable.')
      inventoryItems = row.inventoryItems
      const { inventoryItems: _items, ...warehouse } = row
      warehouseRow = warehouse
    } catch (e) {
      if (!isPrismaMissingColumn(e, 'addressLine')) throw e
      const row = await this.prisma.warehouse.findFirst({
        where: { id, tenantId },
        select: { ...this.warehouseListSelectBase, ...productsSelect },
      })
      if (!row) throw new NotFoundException('Entrepôt introuvable.')
      inventoryItems = row.inventoryItems
      const { inventoryItems: _items, ...warehouse } = row
      warehouseRow = { ...warehouse, ...this.warehouseAddressNulls() }
    }

    const base = this.mapWarehouseListRow(warehouseRow!)
    if (await this.usesInventoryLevels(this.prisma)) {
      const levels = await this.prisma.inventoryLevel.findMany({
        where: {
          tenantId,
          warehouseId: id,
          OR: [
            { quantityInternal: { gt: 0 } },
            { quantityReserved: { gt: 0 } },
            { quantityDamaged: { gt: 0 } },
          ],
        },
        select: {
          quantityInternal: true,
          quantityReserved: true,
          quantityDamaged: true,
          inventoryItem: {
            select: { id: true, sku: true, designation: true },
          },
        },
        orderBy: { inventoryItem: { designation: 'asc' } },
        take: 100,
      })
      const products = levels.map((level) => ({
        id: level.inventoryItem.id,
        sku: level.inventoryItem.sku,
        designation: level.inventoryItem.designation,
        quantityInternal: level.quantityInternal,
        quantityReserved: level.quantityReserved,
        quantityDamaged: level.quantityDamaged ?? 0,
        quantityAvailable: Math.max(0, level.quantityInternal - level.quantityReserved),
      }))
      return {
        ...base,
        itemCount: products.length,
        products,
      }
    }
    return {
      ...base,
      products: inventoryItems.map((item) => ({
        id: item.id,
        sku: item.sku,
        designation: item.designation,
        quantityInternal: item.quantityInternal,
        quantityReserved: item.quantityReserved,
        quantityAvailable: Math.max(0, item.quantityInternal - item.quantityReserved),
      })),
    }
  }

  async createWarehouse(
    tenantId: string,
    dto: {
      name: string
      isDefault?: boolean
      addressLine1?: string
      addressLine2?: string
      city?: string
      zip?: string
      province?: string
      country?: string
    },
  ) {
    const trimmed = dto.name.trim()
    if (!trimmed) throw new BadRequestException('Le nom de l’entrepôt est obligatoire.')

    const existingCount = await this.prisma.warehouse.count({ where: { tenantId } })
    const makeDefault = dto.isDefault === true || existingCount === 0
    const address = this.warehouseAddressData(dto)

    return this.prisma.$transaction(async (tx) => {
      if (makeDefault) {
        await tx.warehouse.updateMany({
          where: { tenantId, isDefault: true },
          data: { isDefault: false },
        })
      }
      const baseData = { tenantId, name: trimmed, isDefault: makeDefault }
      const addressData = {
        addressLine1: address.addressLine1 ?? null,
        addressLine2: address.addressLine2 ?? null,
        city: address.city ?? null,
        zip: address.zip ?? null,
        province: address.province ?? null,
        country: address.country ?? null,
      }
      const selectFull = { ...this.warehouseListSelectBase, ...this.warehouseAddressSelect }
      try {
        const row = await tx.warehouse.create({
          data: { ...baseData, ...addressData },
          select: selectFull,
        })
        return this.mapWarehouseListRow(row)
      } catch (e) {
        if (!isPrismaMissingColumn(e, 'addressLine')) throw e
        const row = await tx.warehouse.create({
          data: baseData,
          select: this.warehouseListSelectBase,
        })
        return this.mapWarehouseListRow({ ...row, ...this.warehouseAddressNulls() })
      }
    })
  }

  async updateWarehouse(
    tenantId: string,
    id: string,
    patch: {
      name?: string
      isDefault?: boolean
      addressLine1?: string
      addressLine2?: string
      city?: string
      zip?: string
      province?: string
      country?: string
    },
  ) {
    const current = await this.prisma.warehouse.findFirst({
      where: { id, tenantId },
      select: { id: true, isDefault: true },
    })
    if (!current) throw new NotFoundException('Entrepôt introuvable.')

    const name = patch.name !== undefined ? patch.name.trim() : undefined
    if (name !== undefined && !name) {
      throw new BadRequestException('Le nom de l’entrepôt est obligatoire.')
    }

    return this.prisma.$transaction(async (tx) => {
      if (patch.isDefault === true) {
        await tx.warehouse.updateMany({
          where: { tenantId, isDefault: true, id: { not: id } },
          data: { isDefault: false },
        })
      }

      const address = this.warehouseAddressData(patch)
      const coreData = {
        ...(name !== undefined ? { name } : {}),
        ...(patch.isDefault !== undefined ? { isDefault: patch.isDefault } : {}),
      }
      const addressPatch = {
        ...(address.addressLine1 !== undefined ? { addressLine1: address.addressLine1 } : {}),
        ...(address.addressLine2 !== undefined ? { addressLine2: address.addressLine2 } : {}),
        ...(address.city !== undefined ? { city: address.city } : {}),
        ...(address.zip !== undefined ? { zip: address.zip } : {}),
        ...(address.province !== undefined ? { province: address.province } : {}),
        ...(address.country !== undefined ? { country: address.country } : {}),
      }
      const selectFull = { ...this.warehouseListSelectBase, ...this.warehouseAddressSelect }
      let row
      try {
        row = await tx.warehouse.update({
          where: { id },
          data: { ...coreData, ...addressPatch },
          select: selectFull,
        })
      } catch (e) {
        if (!isPrismaMissingColumn(e, 'addressLine')) throw e
        row = await tx.warehouse.update({
          where: { id },
          data: coreData,
          select: this.warehouseListSelectBase,
        })
        row = { ...row, ...this.warehouseAddressNulls() }
      }

      if (!row.isDefault) {
        const defaultCount = await tx.warehouse.count({
          where: { tenantId, isDefault: true },
        })
        if (defaultCount === 0) {
          await tx.warehouse.update({
            where: { id: row.id },
            data: { isDefault: true },
          })
          row.isDefault = true
        }
      }

      return this.mapWarehouseListRow(row)
    })
  }

  async listBoutiqueItemsForWarehouse(
    tenantId: string,
    filters?: { warehouseId?: string; channelIntegrationId?: string },
  ) {
    await this.assertInventoryEnabled(tenantId)
    const channelIntegrationId = filters?.channelIntegrationId?.trim()

    const rows = await this.prisma.inventoryItem.findMany({
      where: {
        tenantId,
        channelMappings: {
          some: {
            isActive: true,
            ...(channelIntegrationId ? { channelIntegrationId } : {}),
          },
        },
      },
      select: {
        id: true,
        sku: true,
        designation: true,
        quantityInternal: true,
        quantityReserved: true,
        warehouseId: true,
        warehouse: { select: { id: true, name: true } },
        channelMappings: {
          where: {
            isActive: true,
            ...(channelIntegrationId ? { channelIntegrationId } : {}),
          },
          select: {
            channelName: true,
            channelSku: true,
            channelIntegrationId: true,
          },
          take: 1,
          orderBy: { updatedAt: 'desc' },
        },
      },
      orderBy: { designation: 'asc' },
      take: 500,
    })

    const warehouseId = filters?.warehouseId?.trim()
    const useLevels = await this.usesInventoryLevels(this.prisma)
    const levelByItemId = new Map<
      string,
      { quantityInternal: number; quantityReserved: number }
    >()
    if (useLevels && warehouseId) {
      const levels = await this.prisma.inventoryLevel.findMany({
        where: { tenantId, warehouseId, inventoryItemId: { in: rows.map((r) => r.id) } },
        select: {
          inventoryItemId: true,
          quantityInternal: true,
          quantityReserved: true,
        },
      })
      for (const level of levels) {
        levelByItemId.set(level.inventoryItemId, level)
      }
    }

    return rows.map((row) => {
      const mapping = row.channelMappings[0]
      const level = warehouseId ? levelByItemId.get(row.id) : undefined
      const quantityInternal = level?.quantityInternal ?? (useLevels && warehouseId ? 0 : row.quantityInternal)
      const quantityReserved = level?.quantityReserved ?? (useLevels && warehouseId ? 0 : row.quantityReserved)
      const inCurrentWarehouse = useLevels && warehouseId
        ? Boolean(level && (level.quantityInternal > 0 || level.quantityReserved > 0))
        : Boolean(warehouseId && row.warehouseId === warehouseId)
      return {
        id: row.id,
        sku: row.sku,
        designation: row.designation,
        channelName: mapping?.channelName?.trim() || mapping?.channelSku?.trim() || null,
        channelIntegrationId: mapping?.channelIntegrationId ?? null,
        quantityInternal,
        quantityReserved,
        quantityAvailable: Math.max(0, quantityInternal - quantityReserved),
        warehouseId: row.warehouseId,
        warehouseName: row.warehouse?.name ?? null,
        inCurrentWarehouse,
      }
    })
  }

  async setWarehouseStock(
    tenantId: string,
    warehouseId: string,
    assignments: { inventoryItemId: string; quantity: number }[],
  ) {
    await this.assertInventoryEnabled(tenantId)

    const warehouse = await this.prisma.warehouse.findFirst({
      where: { id: warehouseId, tenantId },
      select: { id: true },
    })
    if (!warehouse) throw new NotFoundException('Entrepôt introuvable.')

    const normalized = assignments.map((a) => ({
      inventoryItemId: a.inventoryItemId.trim(),
      quantity: Math.trunc(a.quantity),
    }))

    for (const row of normalized) {
      if (!row.inventoryItemId || row.quantity < 0) {
        throw new BadRequestException('Affectation stock invalide.')
      }
    }

    const seen = new Set<string>()
    for (const row of normalized) {
      if (seen.has(row.inventoryItemId)) {
        throw new BadRequestException('Doublon dans la liste des articles.')
      }
      seen.add(row.inventoryItemId)
    }

    const toStock = normalized.filter((a) => a.quantity > 0)

    const useLevels = await this.usesInventoryLevels(this.prisma)

    return this.prisma.$transaction(async (tx) => {
      if (!useLevels) {
        for (const { inventoryItemId, quantity } of toStock) {
          const item = await tx.inventoryItem.findFirst({
            where: { id: inventoryItemId, tenantId },
            select: {
              id: true,
              sku: true,
              quantityInternal: true,
              quantityReserved: true,
              warehouseId: true,
              channelMappings: { where: { isActive: true }, select: { id: true }, take: 1 },
            },
          })
          if (!item) throw new NotFoundException('Article introuvable.')
          if (item.channelMappings.length === 0) {
            throw new BadRequestException(
              'Seuls les produits synchronisés depuis la boutique peuvent être stockés en entrepôt.',
            )
          }
          if (quantity < item.quantityReserved) {
            throw new BadRequestException(
              `Stock insuffisant pour ${item.sku ?? item.id} : ${item.quantityReserved} unité(s) réservée(s).`,
            )
          }

          const delta = quantity - item.quantityInternal
          const sameWarehouse = item.warehouseId === warehouseId

          if (delta !== 0) {
            await this.applyMovement(
              {
                quantity: Math.abs(delta),
                movementType: this.movementFromTrigger('MANUAL_ADJUSTMENT'),
                trigger: 'MANUAL_ADJUSTMENT',
                tenantId,
                warehouseId,
                inventoryItemIdHint: item.id,
                sku: item.sku ?? undefined,
                deltaForAdjustment: delta,
                note: 'Stock entrepôt (modale)',
                strict: true,
              },
              tx as unknown as PrismaClient,
            )
          }

          await tx.inventoryItem.update({
            where: { id: inventoryItemId },
            data: { warehouseId },
          })

          if (delta === 0 && !sameWarehouse) {
            await tx.inventoryMovement.create({
              data: {
                tenantId,
                inventoryItemId: item.id,
                warehouseId,
                movementType: 'ADJUSTMENT',
                trigger: 'MANUAL_ADJUSTMENT',
                sku: skuForMovementLog({ id: item.id, sku: item.sku }),
                quantity: 0,
                note: 'Rattachement entrepôt',
              },
            })
          }
        }

        const stockedIds = toStock.map((a) => a.inventoryItemId)
        const toClear = normalized.filter((a) => a.quantity === 0).map((a) => a.inventoryItemId)

        if (toClear.length > 0) {
          const linked = await tx.inventoryItem.findMany({
            where: {
              tenantId,
              id: { in: toClear },
              warehouseId,
              channelMappings: { some: { isActive: true } },
            },
            select: { id: true, quantityReserved: true, sku: true },
          })
          for (const item of linked) {
            if (item.quantityReserved > 0) {
              throw new BadRequestException(
                `Impossible de retirer ${item.sku ?? item.id} : ${item.quantityReserved} unité(s) réservée(s) pour des commandes en cours. Traitez ou annulez ces commandes avant de retirer le produit de l'entrepôt.`,
              )
            }
            await tx.inventoryItem.update({
              where: { id: item.id },
              data: { warehouseId: null, quantityInternal: 0 },
            })
          }
        }

        return { ok: true as const, itemCount: stockedIds.length }
      }

      for (const { inventoryItemId, quantity } of toStock) {
        const item = await tx.inventoryItem.findFirst({
          where: { id: inventoryItemId, tenantId },
          select: {
            id: true,
            sku: true,
            quantityInternal: true,
            quantityReserved: true,
            warehouseId: true,
            channelMappings: { where: { isActive: true }, select: { id: true }, take: 1 },
          },
        })
        if (!item) throw new NotFoundException('Article introuvable.')
        if (item.channelMappings.length === 0) {
          throw new BadRequestException(
            'Seuls les produits synchronisés depuis la boutique peuvent être stockés en entrepôt.',
          )
        }

        const level = await getOrCreateInventoryLevel(tx, tenantId, inventoryItemId, warehouseId)
        if (quantity < level.quantityReserved) {
          throw new BadRequestException(
            `Stock insuffisant pour ${item.sku ?? item.id} : ${level.quantityReserved} unité(s) réservée(s) pour des commandes en cours dans cet entrepôt. Traitez ou annulez ces commandes avant de réduire le stock.`,
          )
        }

        const delta = quantity - level.quantityInternal
        const sameWarehouse = item.warehouseId === warehouseId

        if (delta !== 0) {
          await this.applyMovement(
            {
              quantity: Math.abs(delta),
              movementType: this.movementFromTrigger('MANUAL_ADJUSTMENT'),
              trigger: 'MANUAL_ADJUSTMENT',
              tenantId,
              warehouseId,
              inventoryItemIdHint: item.id,
              sku: item.sku ?? undefined,
              deltaForAdjustment: delta,
              note: 'Stock entrepôt (modale)',
              strict: true,
            },
            tx as unknown as PrismaClient,
          )
          await this.syncLegacyInventoryItemFromLevels(
            tx as unknown as PrismaClient,
            item.id,
            warehouseId,
          )
        } else if (!sameWarehouse) {
          await tx.inventoryItem.update({
            where: { id: inventoryItemId },
            data: { warehouseId },
          })
          await this.syncLegacyInventoryItemFromLevels(
            tx as unknown as PrismaClient,
            item.id,
            warehouseId,
          )
          await tx.inventoryMovement.create({
            data: {
              tenantId,
              inventoryItemId: item.id,
              warehouseId,
              movementType: 'ADJUSTMENT',
              trigger: 'MANUAL_ADJUSTMENT',
              sku: skuForMovementLog({ id: item.id, sku: item.sku }),
              quantity: 0,
              note: 'Rattachement entrepôt',
            },
          })
        }
      }

      const stockedIds = toStock.map((a) => a.inventoryItemId)
      const toClear = normalized.filter((a) => a.quantity === 0).map((a) => a.inventoryItemId)

      if (toClear.length > 0) {
        const levelsToClear = await tx.inventoryLevel.findMany({
          where: {
            warehouseId,
            inventoryItemId: { in: toClear },
            inventoryItem: {
              tenantId,
              channelMappings: { some: { isActive: true } },
            },
          },
          select: {
            inventoryItemId: true,
            quantityReserved: true,
            inventoryItem: { select: { sku: true } },
          },
        })
        for (const level of levelsToClear) {
          if (level.quantityReserved > 0) {
            throw new BadRequestException(
              `Impossible de retirer ${level.inventoryItem.sku ?? level.inventoryItemId} : ${level.quantityReserved} unité(s) réservée(s) pour des commandes en cours dans cet entrepôt. Traitez ou annulez ces commandes avant de retirer le produit.`,
            )
          }
          await tx.inventoryLevel.deleteMany({
            where: { inventoryItemId: level.inventoryItemId, warehouseId },
          })
          await this.syncLegacyInventoryItemFromLevels(
            tx as unknown as PrismaClient,
            level.inventoryItemId,
            warehouseId,
          )
        }
      }

      return { ok: true as const, itemCount: stockedIds.length }
    })
  }

  /** Détection d’incohérences stock (admin / jobs planifiés). */
  async reconcileInventoryLevels(tenantId: string): Promise<{
    issues: Array<{ type: string; inventoryItemId?: string; warehouseId?: string; detail: string }>
    repaired: number
  }> {
    const issues: Array<{
      type: string
      inventoryItemId?: string
      warehouseId?: string
      detail: string
    }> = []
    let repaired = 0

    const items = await this.prisma.inventoryItem.findMany({
      where: { tenantId },
      select: {
        id: true,
        quantityInternal: true,
        quantityReserved: true,
        quantityIncoming: true,
        quantityFulfillment: true,
        inventoryLevels: true,
      },
    })

    for (const item of items) {
      const agg = aggregateInventoryLevels(item.inventoryLevels)
      const mismatch =
        agg.quantityInternal !== item.quantityInternal ||
        agg.quantityReserved !== item.quantityReserved ||
        agg.quantityIncoming !== item.quantityIncoming ||
        agg.quantityFulfillment !== item.quantityFulfillment

      const itemHasLegacyQty =
        item.quantityInternal > 0 ||
        item.quantityReserved > 0 ||
        item.quantityIncoming > 0 ||
        item.quantityFulfillment > 0
      if (mismatch && itemHasLegacyQty) {
        issues.push({
          type: 'LEGACY_ITEM_STOCK',
          inventoryItemId: item.id,
          detail: `Stock encore sur InventoryItem (internal=${item.quantityInternal}) — exécutez scripts/sync-inventory-item-to-levels.ts`,
        })
      } else if (mismatch) {
        issues.push({
          type: 'LEVEL_AGG_MISMATCH',
          inventoryItemId: item.id,
          detail: `Écarts entre niveaux agrégés et article (article déjà à zéro)`,
        })
      }

      for (const level of item.inventoryLevels) {
        if (levelAvailable(level) < 0) {
          issues.push({
            type: 'NEGATIVE_AVAILABLE',
            inventoryItemId: item.id,
            warehouseId: level.warehouseId,
            detail: `Disponible négatif (internal=${level.quantityInternal}, reserved=${level.quantityReserved})`,
          })
        }
        if (level.quantityReserved > level.quantityInternal) {
          issues.push({
            type: 'ORPHAN_RESERVED',
            inventoryItemId: item.id,
            warehouseId: level.warehouseId,
            detail: 'Réservé supérieur au stock interne',
          })
        }
      }

      if (item.inventoryLevels.length === 0 && item.quantityInternal > 0) {
        issues.push({
          type: 'MISSING_LEVEL',
          inventoryItemId: item.id,
          detail: 'Article avec stock legacy mais sans InventoryLevel',
        })
        const warehouseId = await ensureDefaultWarehouse(this.prisma, tenantId)
        await getOrCreateInventoryLevel(this.prisma, tenantId, item.id, warehouseId)
        await this.prisma.inventoryLevel.update({
          where: {
            inventoryItemId_warehouseId: { inventoryItemId: item.id, warehouseId },
          },
          data: {
            quantityInternal: item.quantityInternal,
            quantityReserved: item.quantityReserved,
            quantityIncoming: item.quantityIncoming,
            quantityFulfillment: item.quantityFulfillment,
          },
        })
        repaired += 1
      }
    }

    return { issues, repaired }
  }

  async deleteWarehouse(tenantId: string, id: string) {
    const row = await this.prisma.warehouse.findFirst({
      where: { id, tenantId },
      select: {
        id: true,
        isDefault: true,
        _count: { select: { inventoryItems: true } },
      },
    })
    if (!row) throw new NotFoundException('Entrepôt introuvable.')
    if (row._count.inventoryItems > 0) {
      throw new BadRequestException(
        `Impossible de supprimer : ${row._count.inventoryItems} article(s) lié(s) à cet entrepôt.`,
      )
    }

    const total = await this.prisma.warehouse.count({ where: { tenantId } })
    if (total <= 1) {
      throw new BadRequestException('Au moins un entrepôt doit rester actif.')
    }

    await this.prisma.warehouse.delete({ where: { id } })

    if (row.isDefault) {
      const next = await this.prisma.warehouse.findFirst({
        where: { tenantId },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      })
      if (next) {
        await this.prisma.warehouse.update({
          where: { id: next.id },
          data: { isDefault: true },
        })
      }
    }

    return { ok: true }
  }

  async listMovementsForItem(tenantId: string, id: string, limit = 20) {
    const item = await this.prisma.inventoryItem.findUnique({
      where: { id, tenantId },
      select: { id: true },
    })
    if (!item) throw new NotFoundException('Article introuvable')
    const rows = await this.prisma.inventoryMovement.findMany({
      where: { inventoryItemId: id },
      orderBy: { createdAt: 'desc' },
      take: Math.max(1, Math.min(100, Math.trunc(limit))),
      select: {
        id: true,
        movementType: true,
        quantity: true,
        trigger: true,
        note: true,
        createdAt: true,
      },
    })
    return rows.map((r) => ({
      id: r.id,
      type: r.movementType,
      quantity: r.quantity,
      reason: r.note || r.trigger,
      date: this.coerceDateIso(r.createdAt),
    }))
  }

  async upsertReorderRule(tenantId: string, id: string, minQuantity: number) {
    if (!Number.isInteger(minQuantity) || minQuantity < 0) {
      throw new BadRequestException('Seuil mini invalide.')
    }
    const item = await this.prisma.inventoryItem.findUnique({
      where: { id, tenantId },
      select: { id: true, tenantId: true },
    })
    if (!item) throw new NotFoundException('Article introuvable')
    const row = await this.prisma.reorderRule.upsert({
      where: { inventoryItemId: id },
      create: {
        inventoryItemId: id,
        minQuantity,
        tenantId: item.tenantId ?? tenantId,
        autoCreatePO: false,
      },
      update: { minQuantity },
    })
    return { id: row.id, minQuantity: row.minQuantity, autoCreatePO: row.autoCreatePO }
  }
}
