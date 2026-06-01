import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common'
import { SkipThrottle } from '@nestjs/throttler'

import { Public } from '../common/decorators/public.decorator'
import { rawBodyUtf8, type RequestWithRawBody } from '../common/raw-body'

import { ShopifyComplianceService } from './shopify-compliance.service'
import { ShopifyWebhookAuthService } from './shopify-webhook-auth.service'

@Controller('shopify/webhooks')
export class ShopifyWebhooksController {
  private readonly logger = new Logger(ShopifyWebhooksController.name)

  constructor(
    private readonly auth: ShopifyWebhookAuthService,
    private readonly compliance: ShopifyComplianceService,
  ) {}

  @Public()
  @SkipThrottle()
  @HttpCode(HttpStatus.OK)
  @Post('customers/data_request')
  async customerDataRequest(
    @Body() payload: Record<string, unknown>,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Req() req: RequestWithRawBody,
  ) {
    return this.acceptWebhook(payload, headers, req, (ctx) =>
      this.compliance.processCustomerDataRequest(ctx, payload),
    )
  }

  @Public()
  @SkipThrottle()
  @HttpCode(HttpStatus.OK)
  @Post('customers/redact')
  async customerRedact(
    @Body() payload: Record<string, unknown>,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Req() req: RequestWithRawBody,
  ) {
    return this.acceptWebhook(payload, headers, req, (ctx) =>
      this.compliance.processCustomerRedact(ctx, payload),
    )
  }

  @Public()
  @SkipThrottle()
  @HttpCode(HttpStatus.OK)
  @Post('shop/redact')
  async shopRedact(
    @Body() payload: Record<string, unknown>,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Req() req: RequestWithRawBody,
  ) {
    return this.acceptWebhook(payload, headers, req, (ctx) =>
      this.compliance.processShopRedact(ctx, payload),
    )
  }

  @Public()
  @SkipThrottle()
  @HttpCode(HttpStatus.OK)
  @Post('app/uninstalled')
  async appUninstalled(
    @Body() payload: Record<string, unknown>,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Req() req: RequestWithRawBody,
  ) {
    return this.acceptWebhook(payload, headers, req, (ctx) =>
      this.compliance.processAppUninstalled(ctx, payload),
    )
  }

  private async acceptWebhook(
    payload: Record<string, unknown>,
    headers: Record<string, string | string[] | undefined>,
    req: RequestWithRawBody,
    handler: (ctx: {
      shopDomain: string
      tenantId: string
      integrationId: string
    }) => Promise<void>,
  ): Promise<{ ok: true }> {
    let ctx: { shopDomain: string; tenantId: string; integrationId: string }
    try {
      ctx = await this.auth.verify(payload, headers, rawBodyUtf8(req))
    } catch (e) {
      if (e instanceof UnauthorizedException) throw e
      throw new UnauthorizedException('Invalid webhook')
    }

    void handler(ctx).catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error(`[SHOPIFY-WH] async handler failed shop=${ctx.shopDomain}: ${msg}`)
    })

    return { ok: true }
  }
}
