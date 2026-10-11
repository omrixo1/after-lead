import { Injectable } from '@nestjs/common'

import { ShopifyAdapter } from '../channels/adapters/shopify.adapter'
import type { ShopifyWebhookRecord } from '../channels/adapters/shopify.adapter'
import { ChannelService } from '../channels/channel.service'
import { PrismaService } from '../prisma/prisma.service'

export { REQUIRED_SHOPIFY_WEBHOOK_TOPICS, SHOPIFY_WEBHOOK_ROUTES } from '../channels/adapters/shopify.adapter'
export { MANDATORY_SHOPIFY_GDPR_WEBHOOKS } from './shopify-mandatory-webhooks'
export type { ShopifyWebhookRecord } from '../channels/adapters/shopify.adapter'

function normalizeShopDomain(input: string): string {
  let s = input.trim().toLowerCase().replace(/^https?:\/\//, '')
  s = (s.split('/')[0] ?? s).trim()
  if (!s.endsWith('.myshopify.com')) {
    if (!s.includes('.')) s = `${s}.myshopify.com`
  }
  return s
}

/**
 * Wrapper rétrocompatible : la logique métier vit dans `ShopifyAdapter` + `ChannelService`.
 */
@Injectable()
export class ShopifyWebhookRegistrationService {
  constructor(
    private readonly channelService: ChannelService,
    private readonly shopifyAdapter: ShopifyAdapter,
    private readonly prisma: PrismaService,
  ) {}

  async getRegisteredWebhooks(
    shopDomain: string,
    accessToken: string,
  ): Promise<ShopifyWebhookRecord[]> {
    const host = normalizeShopDomain(shopDomain)
    const rows = await this.shopifyAdapter.getRegisteredWebhooks({
      id: 'compat-list',
      tenantId: 'compat',
      type: 'SHOPIFY',
      shopDomain: host,
      accessToken: accessToken.trim(),
      webhookSecret: null,
    })
    return Array.isArray(rows) ? (rows as ShopifyWebhookRecord[]) : []
  }

  async deleteWebhook(
    shopDomain: string,
    accessToken: string,
    webhookId: number,
  ): Promise<void> {
    const host = normalizeShopDomain(shopDomain)
    await this.shopifyAdapter.deleteWebhook(
      {
        id: 'compat-del',
        tenantId: 'compat',
        type: 'SHOPIFY',
        shopDomain: host,
        accessToken: accessToken.trim(),
        webhookSecret: null,
      },
      String(webhookId),
    )
  }

  async resolveStoredWebhookSecret(
    tenantId: string,
    integrationWebhookSecret: string | null,
  ): Promise<{ secret: string; usedRandomFallback: boolean }> {
    return this.channelService.resolveShopifyWebhookVerificationSecret(
      tenantId,
      integrationWebhookSecret,
    )
  }

  /**
   * @deprecated Préférez `ChannelService.registerWebhooksForIntegration` — conservé pour compatibilité.
   */
  async ensureWebhooksRegistered(
    shopDomain: string,
    _accessToken: string,
    _backendPublicUrl: string,
    _webhookSecret: string,
  ): Promise<void> {
    void _accessToken
    void _backendPublicUrl
    void _webhookSecret
    const normalized = normalizeShopDomain(shopDomain)
    const row = await this.prisma.channelIntegration.findFirst({
      where: {
        type: 'SHOPIFY',
        shopDomain: normalized,
        status: 'CONNECTED',
      },
      select: { id: true },
      orderBy: { createdAt: 'desc' },
    })
    if (row) {
      await this.channelService.registerWebhooksForIntegration(row.id)
    }
  }

  async syncWebhooksForAllStores(): Promise<{
    registered: number
    failed: number
    stores: Array<{ shopDomain: string; ok: boolean; error?: string }>
  }> {
    return this.channelService.syncWebhooksForAllStores()
  }
}
