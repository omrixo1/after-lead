import { Injectable, Logger, Optional } from '@nestjs/common'
import { StockSourceMode } from '@prisma/client'

import { AppRegistry } from '../apps/core/app-registry'
import { normalizeExternalId, warehouseLocationMatches } from '../apps/core/external-id'
import type { ExternalLocation } from '../apps/core/provider-catalog.types'
import { storedReason } from '../common/stored-reason'
import { PrismaService } from '../prisma/prisma.service'
import { CatalogSyncService } from './catalog-sync.service'
import { isPushEcho, readStockSyncEnabled } from './stock-sync.service'

/**
 * Miroir stock canal → After Lead (mode Boutique uniquement).
 * Provider-agnostic : lit AppAdapter (inventory.read / locations).
 */
@Injectable()
export class ChannelInventoryService {
  private readonly logger = new Logger(ChannelInventoryService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogSyncService,
    @Optional() private readonly registry?: AppRegistry,
  ) {}

  async applyInventoryLevelWebhook(args: {
    tenantId: string
    connectionId: string
    inventoryItemId: string
    locationId?: string | null
    available?: number | null
  }): Promise<{ updated: boolean; reason?: string }> {
    const settings = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId: args.tenantId },
    })
    if (!settings || settings.stockSourceMode !== StockSourceMode.CHANNEL) {
      return { updated: false, reason: 'mode_after_lead' }
    }
    if (settings.masterConnectionId !== args.connectionId) {
      return { updated: false, reason: 'not_master_connection' }
    }
    // Interrupteur par connexion (Produits → Synchronisation du stock).
    const connection = await this.prisma.appConnection?.findFirst({
      where: { id: args.connectionId, tenantId: args.tenantId },
      select: { settings: true },
    })
    if (!readStockSyncEnabled(connection?.settings)) {
      return { updated: false, reason: 'sync_disabled' }
    }
    // Écho de notre propre envoi (After Lead → boutique) : ne pas réimporter.
    if (
      isPushEcho(connection?.settings, args.inventoryItemId, args.locationId, args.available)
    ) {
      return { updated: false, reason: 'echo_own_push' }
    }

    const itemId = normalizeExternalId(args.inventoryItemId) || String(args.inventoryItemId)
    const mapping = await this.prisma.productMapping.findFirst({
      where: {
        connectionId: args.connectionId,
        inventoryItemId: itemId,
        active: true,
        variantId: { not: null },
      },
    })
    if (!mapping?.variantId) {
      return { updated: false, reason: 'unmapped' }
    }
    // "2 pièces": the channel figure counts items of N units, never the stock of the ERP item.
    if (mapping.unitsPerItem > 1) {
      return { updated: false, reason: 'multiplied_mapping' }
    }

    const locNorm = args.locationId ? normalizeExternalId(args.locationId) : null
    let targetWarehouseId: string | null = null
    if (args.locationId || locNorm) {
      const candidates = await this.prisma.warehouse.findMany({
        where: {
          tenantId: args.tenantId,
          archivedAt: null,
          externalLocationId: { not: null },
        },
        select: { id: true, externalLocationId: true },
      })
      const mappedWh = candidates.find((w) =>
        warehouseLocationMatches(w.externalLocationId, args.locationId ?? '', locNorm),
      )
      if (mappedWh) targetWarehouseId = mappedWh.id
    }

    const locFilter = settings.channelInventoryLocationId
      ? normalizeExternalId(settings.channelInventoryLocationId)
      : null
    if (!targetWarehouseId && locFilter && args.locationId) {
      const loc = normalizeExternalId(args.locationId)
      if (loc && loc !== locFilter) {
        return { updated: false, reason: 'other_location' }
      }
    }

    let qty = args.available
    if ((!targetWarehouseId && !locFilter) || qty == null || !Number.isFinite(qty)) {
      const summed = await this.fetchAvailableSum(
        args.connectionId,
        itemId,
        targetWarehouseId ? locNorm : locFilter,
      )
      if (summed != null) qty = summed
    }
    if (qty == null || !Number.isFinite(qty)) {
      return { updated: false, reason: 'no_qty' }
    }

    await this.catalog.applyChannelStockImport({
      db: this.prisma,
      tenantId: args.tenantId,
      variantId: mapping.variantId,
      tracked: true,
      channelOnHand: qty,
      warehouseId: targetWarehouseId,
    })
    await this.prisma.inventoryMovement.updateMany({
      where: {
        tenantId: args.tenantId,
        variantId: mapping.variantId,
        reason: { in: ['Import Shopify', 'Import canal', 'Import channel'] },
        createdAt: { gte: new Date(Date.now() - 3000) },
      },
      data: storedReason('shopInventorySync'),
    })
    return { updated: true }
  }

  async fetchQtysForConnection(connectionId: string): Promise<Map<string, number>> {
    const maps = await this.prisma.productMapping.findMany({
      where: { connectionId, active: true, variantId: { not: null }, unitsPerItem: 1 },
      select: { variantId: true, inventoryItemId: true },
    })
    const out = new Map<string, number>()
    const conn = await this.prisma.appConnection.findUnique({ where: { id: connectionId } })
    if (!conn) return out
    const settings = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId: conn.tenantId },
    })
    const locFilter = settings?.channelInventoryLocationId
      ? normalizeExternalId(settings.channelInventoryLocationId)
      : null

    for (const m of maps) {
      if (!m.variantId || !m.inventoryItemId) continue
      const qty = await this.fetchAvailableSum(connectionId, m.inventoryItemId, locFilter)
      if (qty != null) out.set(m.variantId, qty)
    }
    return out
  }

  /** Qtys disponibles par emplacement canal (bascule Boutique multi-WH). */
  async fetchQtysByLocationForConnection(
    connectionId: string,
  ): Promise<Map<string, Map<string, number>>> {
    const byLoc = new Map<string, Map<string, number>>()
    const maps = await this.prisma.productMapping.findMany({
      where: { connectionId, active: true, variantId: { not: null }, unitsPerItem: 1 },
      select: { variantId: true, inventoryItemId: true },
    })
    const conn = await this.prisma.appConnection.findUnique({ where: { id: connectionId } })
    if (!conn) return byLoc

    for (const m of maps) {
      if (!m.variantId || !m.inventoryItemId) continue
      const perLoc = await this.fetchAvailableByLocation(connectionId, m.inventoryItemId)
      for (const [locKey, qty] of perLoc) {
        let bucket = byLoc.get(locKey)
        if (!bucket) {
          bucket = new Map()
          byLoc.set(locKey, bucket)
        }
        bucket.set(m.variantId, qty)
      }
    }
    return byLoc
  }

  private async fetchAvailableByLocation(
    connectionId: string,
    inventoryItemId: string,
  ): Promise<Map<string, number>> {
    const conn = await this.prisma.appConnection.findUnique({ where: { id: connectionId } })
    if (!conn) return new Map()
    const adapter = this.registry?.tryGet(conn.provider)
    if (!adapter?.capabilities.inventory.read || !adapter.fetchInventoryByLocation) {
      return new Map()
    }
    try {
      return await adapter.fetchInventoryByLocation(conn, inventoryItemId)
    } catch (err) {
      this.logger.warn(
        `fetchAvailableByLocation ${inventoryItemId}: ${err instanceof Error ? err.message : String(err)}`,
      )
      return new Map()
    }
  }

  private async fetchAvailableSum(
    connectionId: string,
    inventoryItemId: string,
    locationFilterId: string | null,
  ): Promise<number | null> {
    const conn = await this.prisma.appConnection.findUnique({ where: { id: connectionId } })
    if (!conn) return null
    const adapter = this.registry?.tryGet(conn.provider)
    if (!adapter?.capabilities.inventory.read || !adapter.fetchInventoryAvailable) {
      return null
    }
    try {
      return await adapter.fetchInventoryAvailable(conn, inventoryItemId, locationFilterId)
    } catch (err) {
      this.logger.warn(
        `fetchAvailableSum ${inventoryItemId}: ${err instanceof Error ? err.message : String(err)}`,
      )
      return null
    }
  }

  /** Emplacements de la connexion maître (mode Boutique). */
  async listLocationsForTenant(tenantId: string): Promise<ExternalLocation[]> {
    const settings = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId },
    })
    if (!settings || settings.stockSourceMode !== StockSourceMode.CHANNEL) {
      return []
    }
    if (!settings.masterConnectionId) return []
    const conn = await this.prisma.appConnection.findFirst({
      where: { id: settings.masterConnectionId, tenantId },
    })
    if (!conn) return []
    const adapter = this.registry?.tryGet(conn.provider)
    if (!adapter?.fetchLocations) return []
    if (!adapter.capabilities.inventory.read && !adapter.capabilities.locations) {
      return []
    }
    try {
      return await adapter.fetchLocations(conn)
    } catch (err) {
      this.logger.warn(
        `listLocationsForTenant: ${err instanceof Error ? err.message : String(err)}`,
      )
      return []
    }
  }
}
