import { Injectable, UnauthorizedException } from '@nestjs/common'

import { ShopifyAdapter } from '../channels/adapters/shopify.adapter'
import { ChannelService } from '../channels/channel.service'
import { PrismaService } from '../prisma/prisma.service'

import { normalizeShopifyDomain } from './shopify-domain.util'

export type VerifiedShopifyWebhookContext = {
  shopDomain: string
  tenantId: string
  integrationId: string
}

@Injectable()
export class ShopifyWebhookAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly channels: ChannelService,
    private readonly shopifyAdapter: ShopifyAdapter,
  ) {}

  async verify(
    payload: Record<string, unknown>,
    headers: Record<string, string | string[] | undefined>,
    rawBody?: string | Buffer,
  ): Promise<VerifiedShopifyWebhookContext> {
    const shopHeader = headers['x-shopify-shop-domain']
    const shopRaw = (Array.isArray(shopHeader) ? shopHeader[0] : shopHeader)?.trim()
    const shopDomain = shopRaw ? normalizeShopifyDomain(shopRaw) : this.shopDomainFromPayload(payload)
    if (!shopDomain) {
      throw new UnauthorizedException('Missing Shopify shop domain')
    }

    const integration = await this.prisma.channelIntegration.findFirst({
      where: { type: 'SHOPIFY', shopDomain },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        tenantId: true,
        shopDomain: true,
        webhookSecret: true,
      },
    })

    if (
      !this.shopifyAdapter.verifyWebhookSignature(
        payload,
        headers,
        integration,
        rawBody,
      )
    ) {
      throw new UnauthorizedException('Invalid webhook signature')
    }

    if (integration) {
      return {
        shopDomain,
        tenantId: integration.tenantId,
        integrationId: integration.id,
      }
    }

    const store = await this.prisma.shopifyStore.findUnique({
      where: { shopDomain },
      select: { tenantId: true },
    })
    if (!store?.tenantId) {
      throw new UnauthorizedException('Unknown Shopify shop')
    }

    return {
      shopDomain,
      tenantId: store.tenantId,
      integrationId: '',
    }
  }

  private shopDomainFromPayload(payload: Record<string, unknown>): string | null {
    const raw =
      (typeof payload.shop_domain === 'string' && payload.shop_domain) ||
      (typeof payload.myshopify_domain === 'string' && payload.myshopify_domain) ||
      (typeof payload.domain === 'string' && payload.domain.endsWith('.myshopify.com')
        ? payload.domain
        : null)
    return raw ? normalizeShopifyDomain(raw) : null
  }
}
