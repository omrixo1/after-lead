import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  Param,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common'
import type { Request } from 'express'
import type { ChannelType } from '@prisma/client'
import { SkipThrottle } from '@nestjs/throttler'

import { Public } from '../common/decorators/public.decorator'
import { PrismaService } from '../prisma/prisma.service'

import { rawBodyUtf8, type RequestWithRawBody } from '../common/raw-body'

import { normalizeWooCommerceSiteUrl } from './adapters/woocommerce.util'
import { ChannelService } from './channel.service'

// Guards: JwtAuthGuard + TenantGuard
// Webhooks @Public(): auth signature canal ; tenant résolu via intégration.

@Controller('webhooks')
export class ChannelsController {
  constructor(
    private readonly channels: ChannelService,
    private readonly prisma: PrismaService,
  ) {}

  private parseChannelType(raw: string): ChannelType {
    const normalized = raw.trim().toUpperCase()
    if (normalized === 'SHOPIFY') return 'SHOPIFY'
    if (normalized === 'WOOCOMMERCE') return 'WOOCOMMERCE'
    if (normalized === 'MANUAL') return 'MANUAL'
    throw new UnauthorizedException('Unsupported channel type')
  }

  private async resolveTenantIdForWebhook(
    channelType: ChannelType,
    headers: Record<string, string | string[] | undefined>,
  ): Promise<string> {
    const tenantHeader = headers['x-tenant-id']
    const explicitTenant = Array.isArray(tenantHeader) ? tenantHeader[0] : tenantHeader
    if (explicitTenant?.trim()) return explicitTenant.trim()

    if (channelType === 'SHOPIFY') {
      const shopHeader = headers['x-shopify-shop-domain']
      const shopDomain = (Array.isArray(shopHeader) ? shopHeader[0] : shopHeader)?.trim().toLowerCase()
      if (shopDomain) {
        const integration = await this.prisma.channelIntegration.findFirst({
          where: { type: 'SHOPIFY', shopDomain },
          select: { tenantId: true },
        })
        if (integration?.tenantId) return integration.tenantId
      }
    }

    if (channelType === 'WOOCOMMERCE') {
      const wcHeader = headers['x-wc-webhook-source']
      const wcSource = (Array.isArray(wcHeader) ? wcHeader[0] : wcHeader)?.trim()
      if (wcSource) {
        let shopDomain: string
        try {
          shopDomain = normalizeWooCommerceSiteUrl(wcSource)
        } catch {
          shopDomain = wcSource.replace(/\/$/, '')
        }
        const candidates = await this.prisma.channelIntegration.findMany({
          where: { type: 'WOOCOMMERCE', status: 'CONNECTED' },
          select: { tenantId: true, shopDomain: true },
        })
        const integration = candidates.find((c) => {
          if (!c.shopDomain?.trim()) return false
          try {
            return normalizeWooCommerceSiteUrl(c.shopDomain) === shopDomain
          } catch {
            return c.shopDomain.trim().toLowerCase() === shopDomain.toLowerCase()
          }
        })
        if (integration?.tenantId) return integration.tenantId
      }
    }

    throw new UnauthorizedException('Unable to resolve tenant from webhook')
  }

  @Public()
  @SkipThrottle()
  @Post(':channelType')
  async receiveWebhook(
    @Param('channelType') channelTypeRaw: string,
    @Body() payload: Record<string, unknown>,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Req() req: RequestWithRawBody,
  ) {
    const channelType = this.parseChannelType(channelTypeRaw)
    if (channelType === 'MANUAL') {
      throw new BadRequestException(
        'Manual channel does not support webhooks. Create orders via POST /shopify/cod-confirmations (manual COD flow).',
      )
    }
    const tenantId = await this.resolveTenantIdForWebhook(channelType, headers)
    await this.channels.handleWebhook(
      channelType,
      payload,
      headers,
      tenantId,
      rawBodyUtf8(req),
    )
    return { ok: true }
  }

  @Public()
  @SkipThrottle()
  @Post('shopify')
  async receiveShopifyWebhook(
    @Body() payload: Record<string, unknown>,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Req() req: RequestWithRawBody,
  ) {
    const tenantId = await this.resolveTenantIdForWebhook('SHOPIFY', headers)
    await this.channels.handleWebhook(
      'SHOPIFY',
      payload,
      headers,
      tenantId,
      rawBodyUtf8(req),
    )
    return { ok: true }
  }
}
