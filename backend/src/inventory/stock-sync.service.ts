import { Injectable } from '@nestjs/common'
import { rewriteShopifyProtectedCustomerDataError } from '@afterlead/shared'
import { StockSourceMode, type Prisma } from '@prisma/client'

import { AppRegistry } from '../apps/core/app-registry'
import { ConnectionsService } from '../apps/core/connections.service'
import { PrismaService } from '../prisma/prisma.service'

export type StockSyncDirection = 'FROM_AFTERLEAD' | 'TO_AFTERLEAD'
export type StockSyncHealth = 'ok' | 'action_required' | 'pending' | 'disconnected'

export type StockSyncRow = {
  connectionId: string
  name: string
  provider: string
  account: string
  connectionStatus: string
  enabled: boolean
  enabledAt: string | null
  direction: StockSyncDirection
  isMaster: boolean
  health: StockSyncHealth
  lastSyncAt: string | null
  lastWebhookAt: string | null
  lastError: string | null
  /** Mode global du tenant : AFTER_LEAD ou CHANNEL (boutique maître). */
  sourceMode: 'AFTER_LEAD' | 'CHANNEL'
  /** Envoi du stock After Lead → cette boutique (jamais la boutique maître). */
  pushEnabled: boolean
  /** Shopify : 'needs_reconnect' si le scope write_inventory n’est pas accordé. */
  pushScopeState: 'ok' | 'needs_reconnect'
  /** Emplacement boutique (id externe) → entrepôt After Lead (id). */
  locationMappings: Record<string, string>
  /** Emplacements de la boutique (pour le mapping). */
  locations: Array<{ id: string; name: string }>
  lastPushAt: string | null
  pushError: string | null
  variantErrors: Array<{ variantId: string; message: string; at: string }>
}

type ConnectionSettings = {
  stockSync?: { enabled?: boolean; enabledAt?: string | null }
  stockPush?: Partial<StockPushConfig>
  grantedScopes?: unknown
  [key: string]: unknown
}

export function readStockSyncEnabled(settings: unknown): boolean {
  const sync = (settings as ConnectionSettings | null)?.stockSync
  return sync?.enabled !== false
}

// ── Envoi du stock After Lead → boutique (settings.stockPush) ─────────────

export type StockPushConfig = {
  enabled: boolean
  enabledAt: string | null
  /** Emplacement boutique (id externe) → entrepôt After Lead (id). */
  locationMappings: Record<string, string>
  lastPushAt: string | null
  lastError: string | null
  variantErrors: Record<string, { message: string; at: string }>
  /** Dernière quantité poussée par `inventoryItemId@locationId` (idempotence + écho). */
  lastPushed: Record<string, { quantity: number; at: string }>
}

export function readStockPushConfig(settings: unknown): StockPushConfig {
  const push = (settings as ConnectionSettings | null)?.stockPush ?? {}
  return {
    enabled: push.enabled === true,
    enabledAt: push.enabledAt ?? null,
    locationMappings:
      push.locationMappings && typeof push.locationMappings === 'object'
        ? { ...(push.locationMappings as Record<string, string>) }
        : {},
    lastPushAt: push.lastPushAt ?? null,
    lastError: push.lastError ?? null,
    variantErrors:
      push.variantErrors && typeof push.variantErrors === 'object'
        ? { ...(push.variantErrors as Record<string, { message: string; at: string }>) }
        : {},
    lastPushed:
      push.lastPushed && typeof push.lastPushed === 'object'
        ? { ...(push.lastPushed as Record<string, { quantity: number; at: string }>) }
        : {},
  }
}

export function pushKey(inventoryItemId: string, externalLocationId: string): string {
  return `${inventoryItemId}@${externalLocationId}`
}

const ECHO_WINDOW_MS = 15 * 60_000

/**
 * Écho de notre propre push : le webhook inventaire annonce exactement la
 * quantité que l’on vient d’écrire (< 15 min) → à ignorer, ce n’est pas un
 * changement fait dans la boutique.
 */
export function isPushEcho(
  settings: unknown,
  inventoryItemId: string,
  externalLocationId: string | null | undefined,
  quantity: number | null | undefined,
  now: number = Date.now(),
): boolean {
  if (quantity == null || !Number.isFinite(quantity)) return false
  const config = readStockPushConfig(settings)
  const candidates = externalLocationId
    ? [pushKey(inventoryItemId, externalLocationId)]
    : Object.keys(config.lastPushed).filter((k) => k.startsWith(`${inventoryItemId}@`))
  for (const key of candidates) {
    const last = config.lastPushed[key]
    if (!last) continue
    if (last.quantity !== quantity) continue
    if (now - new Date(last.at).getTime() <= ECHO_WINDOW_MS) return true
  }
  return false
}

/** Shopify exige le scope write_inventory pour écrire le stock. */
export function pushScopeState(connection: {
  provider: string
  settings: unknown
}): 'ok' | 'needs_reconnect' {
  if (connection.provider !== 'shopify') return 'ok'
  const granted = (connection.settings as ConnectionSettings | null)?.grantedScopes
  if (!Array.isArray(granted)) return 'needs_reconnect'
  return granted.map(String).includes('write_inventory') ? 'ok' : 'needs_reconnect'
}

function healthOf(status: string, authFailureCount: number): StockSyncHealth {
  if (status === 'CONNECTED') return authFailureCount >= 3 ? 'action_required' : 'ok'
  if (status === 'ERROR') return 'action_required'
  if (status === 'DISCONNECTED') return 'disconnected'
  return 'pending'
}

/**
 * Synchronisation du stock par connexion (Produits → Synchronisation du
 * stock) : un interrupteur par boutique connectée, persisté dans
 * `AppConnection.settings.stockSync`. La direction découle de la source
 * de vérité globale (Réglages → Inventaire) : la boutique maître envoie
 * vers After Lead, les autres reçoivent la vérité After Lead.
 */
@Injectable()
export class StockSyncService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: AppRegistry,
    private readonly connections: ConnectionsService,
  ) {}

  private storeProviders(): Set<string> {
    return new Set(
      this.registry
        .catalog()
        .filter((entry) => entry.section === 'store')
        .map((entry) => entry.key),
    )
  }

  async list(tenantId: string): Promise<StockSyncRow[]> {
    const providers = this.storeProviders()
    const [settings, connections] = await Promise.all([
      this.prisma.tenantInventorySettings.findUnique({ where: { tenantId } }),
      this.prisma.appConnection.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'asc' },
      }),
    ])
    const channelMode = settings?.stockSourceMode === StockSourceMode.CHANNEL
    const masterId = channelMode ? settings?.masterConnectionId ?? null : null

    const stores = connections.filter((connection) => providers.has(connection.provider))
    return Promise.all(
      stores.map(async (connection) => {
        const sync = (connection.settings as ConnectionSettings | null)?.stockSync
        const isMaster = masterId === connection.id
        const push = readStockPushConfig(connection.settings)
        let locations: Array<{ id: string; name: string }> = []
        const adapter = this.registry.tryGet?.(connection.provider)
        if (connection.status === 'CONNECTED' && adapter?.fetchLocations) {
          try {
            locations = (await adapter.fetchLocations(connection)).map((loc) => ({
              id: loc.id,
              name: loc.name,
            }))
          } catch {
            locations = []
          }
        }
        return {
          connectionId: connection.id,
          name: connection.name,
          provider: connection.provider,
          account: connection.externalAccountId,
          connectionStatus: connection.status,
          enabled: sync?.enabled !== false,
          enabledAt: sync?.enabledAt ?? null,
          direction: (isMaster ? 'TO_AFTERLEAD' : 'FROM_AFTERLEAD') as StockSyncDirection,
          isMaster,
          health: healthOf(connection.status, connection.authFailureCount),
          lastSyncAt: connection.lastSyncAt?.toISOString() ?? null,
          lastWebhookAt: connection.lastWebhookAt?.toISOString() ?? null,
          lastError: rewriteShopifyProtectedCustomerDataError(connection.lastError),
          sourceMode: (channelMode ? 'CHANNEL' : 'AFTER_LEAD') as 'AFTER_LEAD' | 'CHANNEL',
          pushEnabled: !isMaster && push.enabled,
          pushScopeState: pushScopeState(connection),
          locationMappings: push.locationMappings,
          locations,
          lastPushAt: push.lastPushAt,
          pushError: push.lastError,
          variantErrors: Object.entries(push.variantErrors).map(([variantId, err]) => ({
            variantId,
            message: err.message,
            at: err.at,
          })),
        }
      }),
    )
  }

  async setEnabled(
    tenantId: string,
    connectionId: string,
    enabled: boolean,
  ): Promise<StockSyncRow> {
    const connection = await this.connections.getOwned(tenantId, connectionId)
    const settings = (connection.settings ?? {}) as ConnectionSettings
    await this.prisma.appConnection.update({
      where: { id: connectionId },
      data: {
        settings: {
          ...settings,
          stockSync: { enabled, enabledAt: new Date().toISOString() },
        } as Prisma.InputJsonValue,
      },
    })
    const rows = await this.list(tenantId)
    const row = rows.find((r) => r.connectionId === connectionId)
    if (!row) {
      // La connexion n’est pas une boutique : on renvoie une ligne minimale.
      return {
        connectionId,
        name: connection.name,
        provider: connection.provider,
        account: connection.externalAccountId,
        connectionStatus: connection.status,
        enabled,
        enabledAt: new Date().toISOString(),
        direction: 'FROM_AFTERLEAD',
        isMaster: false,
        health: healthOf(connection.status, connection.authFailureCount),
        lastSyncAt: connection.lastSyncAt?.toISOString() ?? null,
        lastWebhookAt: null,
        lastError: rewriteShopifyProtectedCustomerDataError(connection.lastError),
        sourceMode: 'AFTER_LEAD',
        pushEnabled: false,
        pushScopeState: pushScopeState(connection),
        locationMappings: {},
        locations: [],
        lastPushAt: null,
        pushError: null,
        variantErrors: [],
      }
    }
    return row
  }
}
