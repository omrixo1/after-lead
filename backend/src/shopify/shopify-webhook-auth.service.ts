import { Injectable, UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

import { PrismaService } from '../prisma/prisma.service'

import { normalizeShopifyDomain } from './shopify-domain.util'
import { verifyShopifyWebhookHmac } from './shopify-webhook-hmac'

export type VerifiedShopifyWebhookContext = {
  shopDomain: string
  tenantId: string
  integrationId: string
}

@Injectable()
export class ShopifyWebhookAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async verify(
    payload: Record<string, unknown>,
    headers: Record<string, string | string[] | undefined>,
    rawBody?: string | Buffer,
  ): Promise<VerifiedShopifyWebhookContext> {
    const shopDomain = this.resolveShopDomain(payload, headers)
    if (!shopDomain) {
      throw new UnauthorizedException('Missing Shopify shop domain')
    }

    const hmacHeader = headers['x-shopify-hmac-sha256']
    const hmac = Array.isArray(hmacHeader) ? hmacHeader[0] : hmacHeader
    const clientSecret = this.config.get<string>('SHOPIFY_CLIENT_SECRET')?.trim()
    if (!clientSecret) {
      throw new UnauthorizedException('SHOPIFY_CLIENT_SECRET not configured')
    }

    const bodyForHmac =
      rawBody != null
        ? rawBody
        : JSON.stringify(payload)

    if (!verifyShopifyWebhookHmac(bodyForHmac, hmac, clientSecret)) {
      throw new UnauthorizedException('Invalid webhook signature')
    }

    const integration = await this.prisma.channelIntegration.findFirst({
      where: { type: 'SHOPIFY', shopDomain },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        tenantId: true,
      },
    })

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

    return {
      shopDomain,
      tenantId: store?.tenantId ?? '',
      integrationId: '',
    }
  }

  private resolveShopDomain(
    payload: Record<string, unknown>,
    headers: Record<string, string | string[] | undefined>,
  ): string | null {
    const shopHeader = headers['x-shopify-shop-domain']
    const shopRaw = (Array.isArray(shopHeader) ? shopHeader[0] : shopHeader)?.trim()
    if (shopRaw) return normalizeShopifyDomain(shopRaw)
    return this.shopDomainFromPayload(payload)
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
