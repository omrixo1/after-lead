import { Injectable } from '@nestjs/common'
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
}

type ConnectionSettings = {
  stockSync?: { enabled?: boolean; enabledAt?: string | null }
  [key: string]: unknown
}

export function readStockSyncEnabled(settings: unknown): boolean {
  const sync = (settings as ConnectionSettings | null)?.stockSync
  return sync?.enabled !== false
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

    return connections
      .filter((connection) => providers.has(connection.provider))
      .map((connection) => {
        const sync = (connection.settings as ConnectionSettings | null)?.stockSync
        const isMaster = masterId === connection.id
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
          lastError: connection.lastError,
        }
      })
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
        lastError: connection.lastError,
      }
    }
    return row
  }
}
