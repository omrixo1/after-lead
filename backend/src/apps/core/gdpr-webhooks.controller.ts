import {
  Controller,
  HttpCode,
  Logger,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common'
import type { Request } from 'express'

import { apiMessage } from '../../common/api-text'
import { Public } from '../../common/decorators/public.decorator'
import type { RequestWithRawBody } from '../../common/raw-body'
import { PrismaService } from '../../prisma/prisma.service'
import { headerValue, requestHeaders } from './app-adapter.interface'
import { CredentialsCryptoService } from './credentials-crypto'
import { GdprWebhooksService } from './gdpr-webhooks.service'
import { verifyShopifyHmac } from '../providers/shopify/shopify-verify'

/**
 * Compliance webhooks Shopify (Dev Dashboard version URLs) — pas via webhookSubscriptionCreate.
 * HMAC = clientSecret de la AppConnection résolue par X-Shopify-Shop-Domain.
 */
@Controller('webhooks/shopify/compliance')
export class GdprWebhooksController {
  private readonly logger = new Logger(GdprWebhooksController.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CredentialsCryptoService,
    private readonly gdpr: GdprWebhooksService,
  ) {}

  @Public()
  @Post('customers-data-request')
  @HttpCode(200)
  async customersDataRequest(@Req() req: RequestWithRawBody) {
    const { connection, body } = await this.verifyAndParse(req)
    await this.gdpr.handleCustomersDataRequest(connection.id, body)
    return { ok: true }
  }

  @Public()
  @Post('customers-redact')
  @HttpCode(200)
  async customersRedact(@Req() req: RequestWithRawBody) {
    const { connection, body } = await this.verifyAndParse(req)
    await this.gdpr.handleCustomersRedact(connection.id, body)
    return { ok: true }
  }

  @Public()
  @Post('shop-redact')
  @HttpCode(200)
  async shopRedact(@Req() req: RequestWithRawBody) {
    const { connection, body } = await this.verifyAndParse(req)
    await this.gdpr.handleShopRedact(connection.id)
    void body
    return { ok: true }
  }

  private async verifyAndParse(req: RequestWithRawBody) {
    const rawBody = req.rawBody
    if (!rawBody?.length) throw new UnauthorizedException(apiMessage('apps.rawBodyMissing'))

    const headers = requestHeaders(req as Request)
    const shop = headerValue(headers, 'x-shopify-shop-domain').toLowerCase()
    if (!shop) throw new UnauthorizedException(apiMessage('apps.shopMissing'))

    const connection = await this.prisma.appConnection.findUnique({
      where: { provider_externalAccountId: { provider: 'shopify', externalAccountId: shop } },
    })
    if (!connection) {
      this.logger.warn(`GDPR webhook shop inconnu: ${shop}`)
      throw new UnauthorizedException(apiMessage('inventory.connectionNotFound'))
    }

    if (!verifyShopifyHmac(rawBody, headers, connection, this.crypto)) {
      throw new UnauthorizedException(apiMessage('apps.webhookSignatureInvalid'))
    }

    let body: unknown = req.body
    if (body == null) {
      try {
        body = JSON.parse(rawBody.toString('utf8'))
      } catch {
        body = {}
      }
    }
    return { connection, body }
  }
}
