import { BadRequestException, Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { StockSourceMode, type AppConnection, type Prisma } from '@prisma/client'

import { AppRegistry } from '../apps/core/app-registry'
import { ConnectionsService } from '../apps/core/connections.service'
import { apiMessage } from '../common/api-text'
import { scopeJobTenants } from '../common/jobs-scope'
import { runScheduledJob } from '../common/run-job'
import { PrismaService } from '../prisma/prisma.service'
import { channelAvailable } from './mapping-units'
import { loadOfferInfo, loadOffersOfBases, offerAvailable } from './quantity-offers'
import { LEVEL_LOCATION_SELECT, loadBagEngaged, positionOf, type BagEngaged } from './stock-position'
import {
  pushKey,
  pushScopeState,
  readStockPushConfig,
  type StockPushConfig,
} from './stock-sync.service'

export type PushSummary = { pushed: number; skipped: number; errors: number }

const SCOPE_ERROR =
  'Scope Shopify write_inventory manquant : reconnectez la boutique pour autoriser l’écriture du stock.'

/**
 * Envoi du stock After Lead → boutiques (Produits → Synchronisation du stock).
 *
 * - Pousse la quantité DISPONIBLE (onHand − reserved, ÷ unitsPerItem de la variante canal) de l’emplacement
 *   After Lead associé à chaque emplacement boutique.
 * - Débouncé ~5 s par variante après chaque mouvement du ledger.
 * - Idempotent : on ne réécrit pas une quantité déjà poussée (lastPushed),
 *   sauf reconcile forcée (nuit / bouton manuel).
 * - Jamais vers la boutique maître (mode Boutique) : elle est la source.
 * - Les échecs sont journalisés par variante, sans bloquer le ledger.
 */
@Injectable()
export class StockPushService {
  private readonly logger = new Logger(StockPushService.name)
  /** Délai de débounce après un mouvement de stock (ms). */
  debounceMs = 5_000
  private readonly timers = new Map<string, NodeJS.Timeout>()

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: AppRegistry,
    private readonly connections: ConnectionsService,
  ) {}

  // ── Débounce sur mouvement du ledger ────────────────────────────────────

  scheduleVariantPush(tenantId: string, variantId: string): void {
    const key = `${tenantId}:${variantId}`
    const existing = this.timers.get(key)
    if (existing) clearTimeout(existing)
    const timer = setTimeout(() => {
      this.timers.delete(key)
      void this.pushVariantNow(tenantId, variantId).catch((err) => {
        this.logger.warn(
          `push ${variantId}: ${err instanceof Error ? err.message : String(err)}`,
        )
      })
    }, this.debounceMs)
    timer.unref?.()
    this.timers.set(key, timer)
  }

  // ── Push effectif ───────────────────────────────────────────────────────

  async pushVariantNow(
    tenantId: string,
    variantId: string,
    opts?: { force?: boolean },
  ): Promise<PushSummary> {
    const tenantSettings = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId },
    })
    const connections = await this.prisma.appConnection.findMany({ where: { tenantId } })
    const total: PushSummary = { pushed: 0, skipped: 0, errors: 0 }
    // A base item's stock change also moves every quantity offer built on it (floor(base / N)).
    const offers = await loadOffersOfBases(this.prisma, [variantId])
    const variantIds = [variantId, ...offers.map((o) => o.offerVariantId)]
    // Every store selling the variant gets its own write (its own token); one store failing never stops the
    // others, and its error stays on that connection (Synchronisation du stock).
    for (const connection of connections) {
      const config = readStockPushConfig(connection.settings)
      if (!config.enabled) continue
      if (connection.status !== 'CONNECTED') continue
      if (this.isMaster(tenantSettings, connection.id)) continue
      try {
        for (const id of variantIds) {
          const counts = await this.pushForConnection(connection, config, id, opts?.force ?? false)
          total.pushed += counts.pushed
          total.skipped += counts.skipped
          total.errors += counts.errors
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        config.lastError = message
        total.errors += 1
        this.logger.warn(`push ${connection.provider} ${connection.id} ${variantId}: ${message}`)
      }
      await this.persistConfig(connection, config).catch((err) => {
        this.logger.warn(
          `push config ${connection.id}: ${err instanceof Error ? err.message : String(err)}`,
        )
      })
    }
    return total
  }

  /** Reconcile complète d’une boutique (bouton manuel + nuit). */
  async pushConnectionNow(
    tenantId: string,
    connectionId: string,
    opts?: { force?: boolean },
  ): Promise<PushSummary> {
    const connection = await this.connections.getOwned(tenantId, connectionId)
    const tenantSettings = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId },
    })
    const total: PushSummary = { pushed: 0, skipped: 0, errors: 0 }
    if (this.isMaster(tenantSettings, connectionId)) return total
    const config = readStockPushConfig(connection.settings)
    if (!config.enabled) return total
    const mappings = await this.prisma.productMapping.findMany({
      where: { connectionId, active: true, variantId: { not: null } },
      select: { variantId: true },
    })
    const variantIds = [...new Set(mappings.map((m) => m.variantId).filter(Boolean))] as string[]
    for (const variantId of variantIds) {
      const counts = await this.pushForConnection(
        connection,
        config,
        variantId,
        opts?.force ?? false,
      )
      total.pushed += counts.pushed
      total.skipped += counts.skipped
      total.errors += counts.errors
    }
    await this.persistConfig(connection, config)
    return total
  }

  private isMaster(
    tenantSettings: { stockSourceMode: StockSourceMode; masterConnectionId: string | null } | null,
    connectionId: string,
  ): boolean {
    return (
      tenantSettings?.stockSourceMode === StockSourceMode.CHANNEL &&
      tenantSettings.masterConnectionId === connectionId
    )
  }

  /** Units a shop may sell for one stock variant in one warehouse (before offer / units-per-item rounding). */
  async sellableFor(tenantId: string, warehouseId: string, variantId: string, bag?: BagEngaged): Promise<number> {
    const levels = await this.prisma.inventoryLevel.findMany({
      where: { variantId, warehouseId },
      include: LEVEL_LOCATION_SELECT,
    })
    const engaged = bag ?? (await loadBagEngaged(this.prisma, tenantId))
    return Math.max(0, positionOf(levels, { bagEngaged: engaged.of(warehouseId, variantId) }).available)
  }

  private async pushForConnection(
    connection: AppConnection,
    config: StockPushConfig,
    variantId: string,
    force: boolean,
  ): Promise<PushSummary> {
    const counts: PushSummary = { pushed: 0, skipped: 0, errors: 0 }
    const adapter = this.registry.tryGet?.(connection.provider)
    if (!adapter?.writeInventoryLevel || !adapter.capabilities.inventory.write) {
      config.lastError = `Écriture du stock non supportée pour ${connection.provider}.`
      counts.errors += 1
      return counts
    }
    if (pushScopeState(connection) === 'needs_reconnect') {
      config.lastError = SCOPE_ERROR
      counts.errors += 1
      return counts
    }
    const locationEntries = Object.entries(config.locationMappings)
    if (!locationEntries.length) return counts

    const mappings = await this.prisma.productMapping.findMany({
      where: { connectionId: connection.id, variantId, active: true },
      select: { inventoryItemId: true, externalProductId: true, externalVariantId: true, unitsPerItem: true },
    })
    // Quantity offer: no stock of its own; the channel gets floor(base available / N).
    const offer = (await loadOfferInfo(this.prisma, [variantId])).get(variantId)
    let bag: BagEngaged | null = null
    for (const mapping of mappings) {
      if (!mapping.inventoryItemId) continue
      for (const [externalLocationId, warehouseId] of locationEntries) {
        // THE stock rule (stock-position.ts): units inside ready bags count (En main), units with a packer do not,
        // bags reserved by orders are engaged, QC / damaged / safety stock are not sellable. Never negative.
        const stockVariantId = offer?.baseVariantId ?? variantId
        bag ??= await loadBagEngaged(this.prisma, connection.tenantId)
        const sellable = await this.sellableFor(connection.tenantId, warehouseId, stockVariantId, bag)
        const units = offer ? offerAvailable(sellable, offer.qty) : sellable
        // Channel variant sold as N units ("2 pièces"): the shop gets whole items, floor(available / N).
        const available = channelAvailable(units, mapping.unitsPerItem)
        const key = pushKey(mapping.inventoryItemId, externalLocationId)
        if (!force && config.lastPushed[key]?.quantity === available) {
          counts.skipped += 1
          continue
        }
        try {
          await adapter.writeInventoryLevel(connection, {
            inventoryItemId: mapping.inventoryItemId,
            externalLocationId,
            quantity: available,
            externalProductId: mapping.externalProductId,
            externalVariantId: mapping.externalVariantId,
          })
          config.lastPushed[key] = { quantity: available, at: new Date().toISOString() }
          config.lastPushAt = new Date().toISOString()
          delete config.variantErrors[variantId]
          counts.pushed += 1
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          config.variantErrors[variantId] = { message, at: new Date().toISOString() }
          config.lastError = message
          counts.errors += 1
          this.logger.warn(`push ${connection.provider} ${variantId}: ${message}`)
        }
      }
    }
    return counts
  }

  private async persistConfig(connection: AppConnection, config: StockPushConfig): Promise<void> {
    const settings = (connection.settings ?? {}) as Record<string, unknown>
    await this.prisma.appConnection.update({
      where: { id: connection.id },
      data: {
        settings: { ...settings, stockPush: config } as Prisma.InputJsonValue,
      },
    })
    connection.settings = { ...settings, stockPush: config } as Prisma.JsonValue
  }

  // ── Réglages par boutique (page Synchronisation du stock) ───────────────

  async setPushEnabled(
    tenantId: string,
    connectionId: string,
    enabled: boolean,
  ): Promise<{ connectionId: string; pushEnabled: boolean }> {
    const connection = await this.connections.getOwned(tenantId, connectionId)
    const tenantSettings = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId },
    })
    if (enabled && this.isMaster(tenantSettings, connectionId)) {
      throw new BadRequestException(
        apiMessage('inventory.masterShopIsSource'),
      )
    }
    const config = readStockPushConfig(connection.settings)
    if (enabled) {
      const adapter = this.registry.tryGet?.(connection.provider)
      if (!adapter?.writeInventoryLevel || !adapter.capabilities.inventory.write) {
        throw new BadRequestException(
          apiMessage('inventory.shopNoStockWrite'),
        )
      }
      if (pushScopeState(connection) === 'needs_reconnect') {
        throw new BadRequestException(SCOPE_ERROR)
      }
      if (!Object.keys(config.locationMappings).length) {
        throw new BadRequestException(
          apiMessage('inventory.mapShopLocationFirst'),
        )
      }
    }
    config.enabled = enabled
    config.enabledAt = enabled ? new Date().toISOString() : config.enabledAt
    if (enabled) config.lastError = null
    await this.persistConfig(connection, config)
    if (enabled) {
      await this.pushConnectionNow(tenantId, connectionId).catch(() => undefined)
    }
    return { connectionId, pushEnabled: enabled }
  }

  async setLocationMappings(
    tenantId: string,
    connectionId: string,
    mappings: Record<string, string>,
  ): Promise<{ connectionId: string; locationMappings: Record<string, string> }> {
    const connection = await this.connections.getOwned(tenantId, connectionId)
    const cleaned: Record<string, string> = {}
    for (const [externalLocationId, warehouseId] of Object.entries(mappings)) {
      if (!warehouseId) continue
      const warehouse = await this.prisma.warehouse.findFirst({
        where: { id: warehouseId, tenantId },
        select: { id: true },
      })
      if (!warehouse) throw new BadRequestException(apiMessage('inventory.afterLeadLocationNotFound'))
      cleaned[externalLocationId] = warehouseId
    }
    const config = readStockPushConfig(connection.settings)
    config.locationMappings = cleaned
    await this.persistConfig(connection, config)
    if (config.enabled) {
      await this.pushConnectionNow(tenantId, connectionId).catch(() => undefined)
    }
    return { connectionId, locationMappings: cleaned }
  }

  // ── Reconcile nocturne ──────────────────────────────────────────────────

  @Cron('30 3 * * *')
  async nightlyReconcile(): Promise<void> {
    await runScheduledJob('stock.pushNightly', async () => {
      const all = await this.prisma.appConnection.findMany({
        where: { status: 'CONNECTED' },
        distinct: ['tenantId'],
        select: { tenantId: true },
      })
      // Dev machines: only JOBS_TENANT_ALLOWLIST tenants (skips are logged).
      const tenants = await scopeJobTenants(this.prisma, 'stock.pushNightly', all, (t) => t.tenantId)
      for (const { tenantId } of tenants) {
        const connections = await this.prisma.appConnection.findMany({
          where: { tenantId, status: 'CONNECTED' },
          select: { id: true, settings: true },
        })
        for (const connection of connections) {
          if (!readStockPushConfig(connection.settings).enabled) continue
          await this.pushConnectionNow(tenantId, connection.id, { force: true }).catch((err) => {
            this.logger.warn(
              `reconcile nuit ${connection.id}: ${err instanceof Error ? err.message : String(err)}`,
            )
          })
        }
      }
    })
  }
}
