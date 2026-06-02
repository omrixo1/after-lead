import { Injectable, Logger, NotFoundException } from '@nestjs/common'

import { ChannelService } from '../channels/channel.service'
import { PrestaShopAdapter } from '../channels/adapters/prestashop.adapter'
import { normalizePrestaShopSiteUrl } from '../channels/adapters/prestashop.util'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class PrestaShopService {
  private readonly logger = new Logger(PrestaShopService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly channelService: ChannelService,
    private readonly psAdapter: PrestaShopAdapter,
  ) {}

  async getStatus(tenantId: string) {
    const row = await this.prisma.channelIntegration.findFirst({
      where: { tenantId, type: 'PRESTASHOP', status: 'CONNECTED' },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        shopDomain: true,
        status: true,
        lastSyncAt: true,
        createdAt: true,
      },
    })
    if (!row) {
      return { connected: false as const }
    }
    return {
      connected: true as const,
      integrationId: row.id,
      siteUrl: row.shopDomain,
      name: row.name,
      status: row.status,
      lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
      connectedAt: row.createdAt.toISOString(),
    }
  }

  async connect(tenantId: string, input: { siteUrl: string; apiKey: string }) {
    const shopDomain = normalizePrestaShopSiteUrl(input.siteUrl)
    const apiKey = input.apiKey.trim()

    await this.psAdapter.testConnection(shopDomain, apiKey)

    const name = (() => {
      try {
        return new URL(shopDomain).hostname
      } catch {
        return shopDomain
      }
    })()

    const integration = await this.prisma.channelIntegration.upsert({
      where: {
        tenantId_type_shopDomain: {
          tenantId,
          type: 'PRESTASHOP',
          shopDomain,
        },
      },
      create: {
        tenantId,
        type: 'PRESTASHOP',
        name,
        shopDomain,
        apiKey,
        status: 'CONNECTED',
      },
      update: {
        name,
        apiKey,
        status: 'CONNECTED',
      },
      select: { id: true },
    })

    try {
      await this.channelService.syncOrders(
        integration.id,
        this.channelService.buildOrderSyncParams('PRESTASHOP', null),
      )
    } catch (e) {
      this.logger.warn(
        `PrestaShop initial sync failed: ${e instanceof Error ? e.message : String(e)}`,
      )
    }

    return {
      integrationId: integration.id,
      status: 'connected' as const,
      siteUrl: shopDomain,
    }
  }

  async disconnect(tenantId: string, integrationId: string) {
    const row = await this.prisma.channelIntegration.findFirst({
      where: { id: integrationId.trim(), tenantId, type: 'PRESTASHOP' },
      select: { id: true },
    })
    if (!row) {
      throw new NotFoundException('Intégration PrestaShop introuvable.')
    }

    await this.prisma.channelIntegration.update({
      where: { id: row.id },
      data: { status: 'DISCONNECTED' },
    })

    return { ok: true as const }
  }
}
