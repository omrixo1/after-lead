import { Injectable } from '@nestjs/common'

import { PrismaService } from '../../prisma/prisma.service'
import { AppRegistry } from './app-registry'
import { ConnectionsService } from './connections.service'
import {
  buildIntegrationsCatalog,
  disconnectBlock,
  uiCategoryOf,
  unifiedStatus,
  type ConnectionUsage,
  type IntegrationStatus,
  type IntegrationUiCategory,
} from './integrations-catalog'

export type UnifiedConnectionRow = {
  id: string
  kind: 'app' | 'shipper' | 'carrier'
  name: string
  provider: string
  providerName: string
  logo: string
  uiCategory: IntegrationUiCategory
  account: string
  status: IntegrationStatus
  rawStatus: string
  lastError: string | null
  usedBy: Array<{ kind: string; label: string }>
  createdAt: string
}

/**
 * Vue unifiée Réglages → Intégrations : catalogue issu du registre et
 * liste de TOUS les comptes connectés (boutiques, Shipper, transporteurs).
 */
@Injectable()
export class IntegrationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: AppRegistry,
    private readonly connectionsService: ConnectionsService,
  ) {}

  async catalog(tenantId: string) {
    const [apps, carriers, shipper] = await Promise.all([
      this.prisma.appConnection.groupBy({
        by: ['provider'],
        where: { tenantId, status: { not: 'DISCONNECTED' } },
        _count: { _all: true },
      }),
      this.prisma.carrierAccount.groupBy({
        by: ['carrierKey'],
        where: { tenantId, active: true },
        _count: { _all: true },
      }),
      this.prisma.fulfillmentAccount.findFirst({
        where: { tenantId, provider: 'shipper' },
        select: { status: true },
      }),
    ])
    const counts = new Map<string, number>()
    for (const row of apps) counts.set(row.provider, row._count._all)
    for (const row of carriers) {
      counts.set(row.carrierKey, (counts.get(row.carrierKey) ?? 0) + row._count._all)
    }
    if (shipper && shipper.status !== 'DISCONNECTED') {
      counts.set('shipper', (counts.get('shipper') ?? 0) + 1)
    }
    return buildIntegrationsCatalog(this.registry.catalog(), counts)
  }

  async connections(tenantId: string): Promise<UnifiedConnectionRow[]> {
    const metaByKey = new Map(this.registry.catalog().map((e) => [e.key, e]))
    const [apps, shipper, carriers, shippingSettings] = await Promise.all([
      this.prisma.appConnection.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          provider: true,
          name: true,
          externalAccountId: true,
          status: true,
          lastError: true,
          authFailureCount: true,
          createdAt: true,
        },
      }),
      this.prisma.fulfillmentAccount.findFirst({
        where: { tenantId, provider: 'shipper' },
        include: { warehouse: { select: { name: true } } },
      }),
      this.prisma.carrierAccount.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        include: { warehouse: { select: { name: true } } },
      }),
      this.prisma.tenantShippingSettings.findUnique({
        where: { tenantId },
        select: { defaultCarrierAccountId: true },
      }),
    ])

    const channels = apps.length
      ? await this.prisma.salesChannel.findMany({
          where: { tenantId, connectionId: { in: apps.map((a) => a.id) } },
          select: { id: true, name: true, connectionId: true },
        })
      : []
    const channelByConnection = new Map(
      channels.filter((c) => c.connectionId).map((c) => [c.connectionId!, c]),
    )

    const rows: UnifiedConnectionRow[] = apps.map((app) => {
      const meta = metaByKey.get(app.provider)
      const channel = channelByConnection.get(app.id)
      return {
        id: app.id,
        kind: 'app' as const,
        name: app.name,
        provider: app.provider,
        providerName: meta?.displayName ?? app.provider,
        logo: meta?.logo ?? '',
        uiCategory: meta ? uiCategoryOf(meta) : 'boutiques',
        account: app.externalAccountId,
        status: unifiedStatus(app.status, app.authFailureCount),
        rawStatus: app.status,
        lastError: app.lastError,
        usedBy: channel
          ? [{ kind: 'sales_channel', label: channel.name }]
          : [],
        createdAt: app.createdAt.toISOString(),
      }
    })

    if (shipper) {
      const meta = metaByKey.get('shipper')
      rows.push({
        id: shipper.id,
        kind: 'shipper',
        name: shipper.name || 'Shipper',
        provider: 'shipper',
        providerName: meta?.displayName ?? 'Shipper',
        logo: meta?.logo ?? '',
        uiCategory: 'fulfillment',
        account: shipper.orgName ?? 'Shipper',
        status: unifiedStatus(shipper.status),
        rawStatus: shipper.status,
        lastError: null,
        usedBy: shipper.warehouse
          ? [{ kind: 'warehouse', label: shipper.warehouse.name }]
          : [],
        createdAt: shipper.createdAt.toISOString(),
      })
    }

    for (const carrier of carriers) {
      const meta = metaByKey.get(carrier.carrierKey)
      const usedBy: Array<{ kind: string; label: string }> = []
      if (carrier.warehouse) usedBy.push({ kind: 'warehouse', label: carrier.warehouse.name })
      if (shippingSettings?.defaultCarrierAccountId === carrier.id) {
        usedBy.push({ kind: 'default_carrier', label: 'Transporteur par défaut' })
      }
      rows.push({
        id: carrier.id,
        kind: 'carrier',
        name: carrier.name,
        provider: carrier.carrierKey,
        providerName: meta?.displayName ?? carrier.carrierKey,
        logo: meta?.logo ?? '',
        uiCategory: 'livraison',
        account: carrier.name,
        status: carrier.active ? 'connected' : 'disconnected',
        rawStatus: carrier.active ? 'ACTIVE' : 'INACTIVE',
        lastError: null,
        usedBy,
        createdAt: carrier.createdAt.toISOString(),
      })
    }

    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  /** Usage d’une connexion applicative (garde de suppression). */
  async usage(tenantId: string, connectionId: string): Promise<ConnectionUsage> {
    await this.connectionsService.getOwned(tenantId, connectionId)
    const [channels, ordersCount] = await Promise.all([
      this.prisma.salesChannel.findMany({
        where: { tenantId, connectionId },
        select: { id: true, name: true },
      }),
      this.prisma.order.count({ where: { tenantId, connectionId } }),
    ])
    return { salesChannels: channels, ordersCount }
  }

  async disconnectBlockReason(tenantId: string, connectionId: string): Promise<string | null> {
    return disconnectBlock(await this.usage(tenantId, connectionId))
  }
}
