import { Injectable, Logger, NotFoundException } from '@nestjs/common'
import type { ChannelIntegrationForAdapter } from '../channels/channel-api.types'
import * as crypto from 'crypto'

import { ChannelService } from '../channels/channel.service'
import { WoocommerceAdapter } from '../channels/adapters/woocommerce.adapter'
import { normalizeWooCommerceSiteUrl } from '../channels/adapters/woocommerce.util'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class WooCommerceService {
  private readonly logger = new Logger(WooCommerceService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly channelService: ChannelService,
    private readonly wooAdapter: WoocommerceAdapter,
  ) {}

  async getStatus(tenantId: string) {
    const row = await this.prisma.channelIntegration.findFirst({
      where: { tenantId, type: 'WOOCOMMERCE', status: 'CONNECTED' },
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

  async connect(
    tenantId: string,
    input: { siteUrl: string; consumerKey: string; consumerSecret: string },
  ) {
    const shopDomain = normalizeWooCommerceSiteUrl(input.siteUrl)
    const consumerKey = input.consumerKey.trim()
    const consumerSecret = input.consumerSecret.trim()

    await this.wooAdapter.testConnection(shopDomain, consumerKey, consumerSecret)

    const webhookSecret = crypto.randomBytes(32).toString('hex')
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
          type: 'WOOCOMMERCE',
          shopDomain,
        },
      },
      create: {
        tenantId,
        type: 'WOOCOMMERCE',
        name,
        shopDomain,
        apiKey: consumerKey,
        apiSecret: consumerSecret,
        webhookSecret,
        status: 'CONNECTED',
      },
      update: {
        name,
        apiKey: consumerKey,
        apiSecret: consumerSecret,
        webhookSecret,
        status: 'CONNECTED',
      },
      select: { id: true },
    })

    let webhooksRegistered = { registered: [] as string[], skipped: [] as string[], failed: [] as string[] }
    try {
      webhooksRegistered = await this.channelService.registerWebhooksForIntegration(
        integration.id,
        { webhookSecret },
      )
    } catch (e) {
      this.logger.warn(
        `WooCommerce webhook registration failed: ${e instanceof Error ? e.message : String(e)}`,
      )
    }

    try {
      await this.channelService.syncOrders(
        integration.id,
        this.channelService.buildOrderSyncParams('WOOCOMMERCE', null),
      )
    } catch (e) {
      this.logger.warn(
        `WooCommerce initial sync failed: ${e instanceof Error ? e.message : String(e)}`,
      )
    }

    return {
      integrationId: integration.id,
      status: 'connected' as const,
      siteUrl: shopDomain,
      webhooksRegistered,
    }
  }

  async disconnect(tenantId: string, integrationId: string) {
    const row = await this.prisma.channelIntegration.findFirst({
      where: { id: integrationId.trim(), tenantId, type: 'WOOCOMMERCE' },
      select: {
        id: true,
        shopDomain: true,
        apiKey: true,
        apiSecret: true,
        accessToken: true,
        webhookSecret: true,
      },
    })
    if (!row) {
      throw new NotFoundException('Intégration WooCommerce introuvable.')
    }

    const integration: ChannelIntegrationForAdapter = {
      id: row.id,
      tenantId,
      type: 'WOOCOMMERCE',
      shopDomain: row.shopDomain,
      accessToken: row.accessToken,
      apiKey: row.apiKey,
      apiSecret: row.apiSecret,
      webhookSecret: row.webhookSecret,
    }
    try {
      const hooks = await this.wooAdapter.getRegisteredWebhooks(integration)
      for (const hook of hooks) {
        if (hook.id != null) {
          await this.wooAdapter.deleteWebhook(integration, String(hook.id))
        }
      }
    } catch (e) {
      this.logger.warn(
        `WooCommerce webhook cleanup failed: ${e instanceof Error ? e.message : String(e)}`,
      )
    }

    await this.prisma.channelIntegration.update({
      where: { id: row.id },
      data: { status: 'DISCONNECTED' },
    })

    return { ok: true as const }
  }
}
