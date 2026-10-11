import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  ParseIntPipe,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
  Logger,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import * as crypto from 'crypto'
import { SkipThrottle, Throttle } from '@nestjs/throttler'
import type { Response } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { Public } from '../common/decorators/public.decorator'
import { resolveRequestTenantId } from '../common/request-tenant.util'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { SuperAdminGuard } from '../common/guards/super-admin.guard'

import { CreateManualCodOrderDto } from './dto/create-manual-cod-order.dto'
import { ListCodOrdersTableDto } from './dto/list-cod-orders-table.dto'
import { StartShopifyOAuthDto } from './dto/start-oauth.dto'
import { UpsertCodConfirmationDto } from './dto/upsert-cod-confirmation.dto'
import { ShopifyService, type ShopifyOrdersQuery } from './shopify.service'

function flattenQuery(
  raw: Record<string, string | string[] | undefined>,
): Record<string, string> {
  const q: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (v === undefined) continue
    q[k] = Array.isArray(v) ? String(v[0]) : String(v)
  }
  return q
}

function shopAccess(req: { user: JwtPayloadUser }, tenantQuery?: string) {
  return {
    userId: req.user.sub,
    isSuperAdmin: req.user.isSuperAdmin,
    tenantId: resolveRequestTenantId(req.user, tenantQuery),
  }
}

// Guards: JwtAuthGuard + TenantGuard
// All endpoints scoped by req.user.tenantId

@Controller('shopify')
@UseGuards(JwtAuthGuard)
export class ShopifyController {
  private readonly logger = new Logger(ShopifyController.name)
  constructor(
    private readonly shopify: ShopifyService,
    private readonly config: ConfigService,
  ) {}

  private assertOrderStatusWebhookSecret(headerVal: string | undefined): void {
    const secret = this.config.get<string>('ORDER_STATUS_WEBHOOK_SECRET')?.trim()
    if (!secret) {
      throw new UnauthorizedException('Webhook non configuré.')
    }
    const got = (headerVal ?? '').trim()
    const a = Buffer.from(got, 'utf8')
    const b = Buffer.from(secret, 'utf8')
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new UnauthorizedException()
    }
  }

  @Get('status')
  async status(
    @Query('shopDomain') shopDomain: string | undefined,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const access = shopAccess(req, tenantId)
    if (shopDomain?.trim()) {
      await this.shopify.assertShopifyStoreAccessForUser(shopDomain.trim(), access)
      return { connected: true, shopDomain: shopDomain.trim() }
    }
    const stores = await this.shopify.listStoresForUser(
      req.user.sub,
      req.user.isSuperAdmin,
      access.tenantId,
    )
    return { connected: stores.length > 0, storesCount: stores.length }
  }

  @Get('stores')
  listStores(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const access = shopAccess(req, tenantId)
    return this.shopify.listStoresForUser(
      req.user.sub,
      req.user.isSuperAdmin,
      access.tenantId,
    )
  }

  /** Boutiques Shopify + vitrines natives — sélecteur Confirmation COD. */
  @Get('cod-sources')
  listCodSources(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const access = shopAccess(req, tenantId)
    return this.shopify.listCodSourcesForUser(
      req.user.sub,
      req.user.isSuperAdmin,
      access.tenantId,
    )
  }

  @Delete('stores/:id')
  @UseGuards(SuperAdminGuard)
  removeStore(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const hint = resolveRequestTenantId(req.user, tenantId)
    return this.shopify.deactivateStore(id, { tenantIdHint: hint })
  }

  /** OAuth start step: returns auth URL for entered shopDomain. */
  @Post('oauth/start')
  @UseGuards(SuperAdminGuard)
  async startOAuth(
    @Body() dto: StartShopifyOAuthDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, dto.tenantId)
    const authUrl = await this.shopify.buildAuthorizeUrl(dto.shopDomain, tenantId)
    return { authUrl }
  }

  /** Callback Shopify (navigateur, sans JWT) — HMAC + state vérifiés. */
  @Public()
  @SkipThrottle()
  @Get('oauth/callback')
  async oauthCallback(
    @Query() raw: Record<string, string | string[]>,
    @Res() res: Response,
  ) {
    const q = flattenQuery(raw)
    try {
      if (!q.hmac || !q.shop || !q.code || !q.state) {
        return res.redirect(
          this.shopify.oauthErrorRedirect('Paramètres OAuth manquants'),
        )
      }
      const oauthState = this.shopify.verifyOAuthState(q.state)
      const normalized = this.shopify.normalizeShopDomain(q.shop)
      if (
        normalized !== this.shopify.normalizeShopDomain(oauthState.shop)
      ) {
        return res.redirect(
          this.shopify.oauthErrorRedirect(
            'La boutique ne correspond pas à la session OAuth',
          ),
        )
      }
      const tenantId = await this.shopify.resolveOAuthCompletionTenant(
        normalized,
        oauthState,
      )
      if (!(await this.shopify.verifyShopifyHmac(q, tenantId))) {
        return res.redirect(
          this.shopify.oauthErrorRedirect('Signature HMAC invalide'),
        )
      }
      const tokenData = await this.shopify.exchangeCodeForToken(
        normalized,
        q.code,
        tenantId,
      )
      const validated = await this.shopify.validateToken(
        normalized,
        tokenData.accessToken,
      )
      await this.shopify.upsertStore(
        validated.canonicalDomain,
        tokenData.accessToken,
        validated.storeName,
        tenantId,
      )
      return res.redirect(
        this.shopify.oauthSuccessRedirect(validated.canonicalDomain),
      )
    } catch (e) {
      const msg =
        e instanceof Error ? e.message : 'Erreur lors de la connexion Shopify'
      return res.redirect(this.shopify.oauthErrorRedirect(msg))
    }
  }

  @Get('cod-orders-page')
  listCodOrdersTable(
    @Query() dto: ListCodOrdersTableDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    return this.shopify.listCodOrdersTablePage(dto, shopAccess(req, dto.tenantId))
  }

  @Get('orders')
  async listOrders(
    @Req() req: { user: JwtPayloadUser },
    @Headers('x-shopify-shop-domain') shopDomainHeader: string | undefined,
    @Query('shopDomain') shopDomainQuery?: string,
    @Query('limit') limit?: string,
    @Query('page_info') page_info?: string,
    @Query('cursor') cursor?: string,
    @Query('status') status?: ShopifyOrdersQuery['status'],
    @Query('financial_status') financial_status?: string,
    @Query('fulfillment_status') fulfillment_status?: string,
    @Query('fulfillment_type') fulfillment_type?: string,
    @Query('created_at_min') created_at_min?: string,
    @Query('created_at_max') created_at_max?: string,
    @Query('include_cod') include_cod?: string,
  ) {
    const t0 = Date.now()
    this.logger.log('orders fetch START')
    const shopDomain = (shopDomainHeader || shopDomainQuery || '').trim()
    if (!shopDomain) {
      throw new BadRequestException(
        'shopDomain requis (query `shopDomain` ou en-tête `x-shopify-shop-domain`).',
      )
    }
    const lim = limit ? Number.parseInt(limit, 10) : undefined
    const access = shopAccess(req)
    try {
      const result = await this.shopify.listOrders(
        {
          limit: Number.isFinite(lim) ? lim : undefined,
          page_info: page_info || undefined,
          cursor: cursor || undefined,
          status,
          financial_status: financial_status || undefined,
          fulfillment_status: fulfillment_status || undefined,
          fulfillment_type:
            fulfillment_type === 'FULFILLMENT_CENTER' ||
            fulfillment_type === 'LIVRAISON_INTERNE' ||
            fulfillment_type === 'LIVRAISON_EXTERNE'
              ? fulfillment_type
              : undefined,
          created_at_min: created_at_min?.trim() || undefined,
          created_at_max: created_at_max?.trim() || undefined,
          include_cod:
            include_cod === '1' ||
            include_cod === 'true' ||
            include_cod === 'yes',
        },
        shopDomain,
        access,
      )
      this.logger.log(`orders fetch DONE in ${Date.now() - t0}ms`)
      return result
    } catch (e) {
      this.logger.warn(
        `orders fetch FAILED in ${Date.now() - t0}ms: ${e instanceof Error ? e.message : String(e)}`,
      )
      throw e
    }
  }

  @Post('orders/:universalOrderId/mark-fc-shipped')
  markFulfillmentCenterOrderShipped(
    @Param('universalOrderId') universalOrderId: string,
    @Req() req: { user: JwtPayloadUser },
  ) {
    return this.shopify.markFulfillmentCenterOrderShipped(universalOrderId, shopAccess(req))
  }

  /** Catalogue produits actifs (pagination Shopify agrégée côté serveur). */
  @Get('products')
  listProductsCatalog(
    @Req() req: { user: JwtPayloadUser },
    @Headers('x-shopify-shop-domain') shopDomainHeader: string | undefined,
    @Query('shopDomain') shopDomainQuery?: string,
  ) {
    const shopDomain = (shopDomainHeader || shopDomainQuery || '').trim()
    if (!shopDomain) {
      throw new BadRequestException(
        'shopDomain requis (query `shopDomain` ou en-tête `x-shopify-shop-domain`).',
      )
    }
    return this.shopify.listProductsCatalog(shopDomain, shopAccess(req))
  }

  @Get('orders/:id')
  getOrder(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: JwtPayloadUser },
    @Headers('x-shopify-shop-domain') shopDomainHeader?: string,
    @Query('shopDomain') shopDomainQuery?: string,
  ) {
    const shopDomain = (shopDomainHeader || shopDomainQuery || '').trim()
    if (!shopDomain) {
      throw new BadRequestException(
        'shopDomain requis (query `shopDomain` ou en-tête `x-shopify-shop-domain`).',
      )
    }
    return this.shopify.getOrder(id, shopDomain, shopAccess(req))
  }

  @Get('cod-confirmations/preparation-warehouses')
  codPreparationWarehouseOptions(
    @Req() req: { user: JwtPayloadUser },
    @Query('shopDomain') shopDomain?: string,
    @Query('orderId') orderIdRaw?: string,
    @Query('tenantId') tenantId?: string,
  ) {
    const domain = (shopDomain || '').trim()
    if (!domain) {
      throw new BadRequestException('shopDomain requis.')
    }
    const orderId = Number.parseInt(String(orderIdRaw ?? ''), 10)
    if (!Number.isFinite(orderId)) {
      throw new BadRequestException('orderId invalide.')
    }
    return this.shopify.codPreparationWarehouseOptions({
      shopDomain: domain,
      orderId,
      access: shopAccess(req, tenantId),
    })
  }

  /** Précontrôle inventaire pour la modale COD (sans persister). Limite = défaut global (tenant). */
  @Get('cod-confirmations/stock-preview')
  previewCodConfirmationStock(
    @Req() req: { user: JwtPayloadUser },
    @Query('shopDomain') shopDomain?: string,
    @Query('orderId') orderIdRaw?: string,
    @Query('tenantId') tenantId?: string,
    @Query('deliveryUiOption') deliveryUiOptionRaw?: string,
    @Query('deliveryType') deliveryTypeRaw?: string,
  ) {
    const domain = (shopDomain || '').trim()
    if (!domain) {
      throw new BadRequestException('shopDomain requis.')
    }
    const orderId = Number.parseInt(String(orderIdRaw ?? ''), 10)
    if (!Number.isFinite(orderId)) {
      throw new BadRequestException('orderId invalide.')
    }
    const deliveryUiOption =
      deliveryUiOptionRaw === 'internal' || deliveryUiOptionRaw === 'externe' || deliveryUiOptionRaw === 'fulfillment'
        ? deliveryUiOptionRaw
        : undefined
    const deliveryType =
      deliveryTypeRaw === 'internal' || deliveryTypeRaw === 'shipper' ? deliveryTypeRaw : undefined
    return this.shopify.previewCodConfirmationStock({
      shopDomain: domain,
      orderId,
      access: shopAccess(req, tenantId),
      deliveryUiOption,
      deliveryType,
    })
  }

  @Get('cod-confirmations')
  listCodConfirmations(
    @Req() req: { user: JwtPayloadUser },
    @Query('shopDomain') shopDomain?: string,
    @Query('orderIds') orderIdsRaw?: string,
    @Query('tenantId') tenantId?: string,
  ) {
    const domain = (shopDomain || '').trim()
    if (!domain) {
      throw new BadRequestException('shopDomain requis.')
    }
    const orderIds = (orderIdsRaw || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    return this.shopify.listCodConfirmations(domain, orderIds, shopAccess(req, tenantId))
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('manual-cod-orders')
  createManualCodOrder(
    @Body() dto: CreateManualCodOrderDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    return this.shopify.createManualCodOrder(
      dto,
      shopAccess(req, tenantId),
      req.user.sub,
      req.user.email.split('@')[0] || req.user.email,
    )
  }

  @Delete('manual-cod-orders')
  deleteManualCodOrder(
    @Query('shopDomain') shopDomain: string | undefined,
    @Query('syntheticOrderId') syntheticOrderIdRaw: string | undefined,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const domain = (shopDomain || '').trim()
    if (!domain) {
      throw new BadRequestException('shopDomain requis.')
    }
    const n = Number.parseInt(String(syntheticOrderIdRaw ?? ''), 10)
    if (!Number.isFinite(n)) {
      throw new BadRequestException('syntheticOrderId invalide.')
    }
    return this.shopify.deleteManualCodOrder(domain, n, shopAccess(req, tenantId))
  }

  /** Mises à jour fréquentes (statut, appels, confirmation) : plafond = ThrottlerModule global par tenant. */
  @Post('cod-confirmations')
  upsertCodConfirmation(
    @Body() dto: UpsertCodConfirmationDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    return this.shopify.upsertCodConfirmation({
      shopDomain: dto.shopDomain,
      orderId: dto.orderId,
      status: dto.status,
      deliveryType: dto.deliveryType,
      internalDeliveryStatus: dto.internalDeliveryStatus,
      bumpCallAttempt: dto.bumpCallAttempt,
      customerName: dto.customerName,
      customerPhone: dto.customerPhone,
      secondaryPhone: dto.secondaryPhone,
      addressLine2: dto.addressLine2,
      notes: dto.notes,
      purchaseReason: dto.purchaseReason,
      scheduledCallAt: dto.scheduledCallAt,
      scheduledDeliveryAt: dto.scheduledDeliveryAt,
      deliveryAvailableFrom: dto.deliveryAvailableFrom,
      deliveryAvailableTo: dto.deliveryAvailableTo,
      deliveryAvailableNote: dto.deliveryAvailableNote,
      disqualifiedReasonSlug: dto.disqualifiedReasonSlug,
      updatedById: req.user.sub,
      updatedByName: req.user.email.split('@')[0] || req.user.email,
      access: shopAccess(req, tenantId),
      force: dto.force === true,
      deliveryUiOption: dto.deliveryUiOption,
      warehouseId: dto.warehouseId,
    })
  }

  /** Met à jour le statut lifecycle (`ORDER_RETURNED`, `ORDER_SHIPPED`, …) via identifiant commande canal. */
  @Patch('orders/by-source/status')
  updateOrderStatusBySource(
    @Body()
    body: {
      shopDomain?: string
      orderId?: number
      status?: string
      tenantId?: string
    },
    @Req() req: { user: JwtPayloadUser },
  ) {
    const shopDomain = (body.shopDomain || '').trim()
    const status = (body.status || '').trim()
    if (!shopDomain || !status || body.orderId === undefined || body.orderId === null) {
      throw new BadRequestException('shopDomain, orderId et status requis.')
    }
    const access = shopAccess(req, body.tenantId)
    return this.shopify.changeOrderStatusByExternalId(
      shopDomain,
      Number(body.orderId),
      status,
      access,
    )
  }

  @Patch('orders/:id/status')
  updateOrderStatus(
    @Param('id') orderArchiveId: string,
    @Body() body: { status?: string; tenantId?: string },
    @Req() req: { user: JwtPayloadUser },
  ) {
    const status = (body.status || '').trim()
    if (!status) throw new BadRequestException('status requis.')
    const tenantId = resolveRequestTenantId(req.user, body.tenantId)
    return this.shopify.changeOrderStatus(orderArchiveId, status, tenantId)
  }

  @Public()
  @SkipThrottle()
  @Post('webhooks/order-updated')
  handleOrderUpdatedWebhook(
    @Headers('x-order-status-webhook-secret') webhookSecret: string | undefined,
    @Body()
    body: {
      shopDomain?: string
      orderId?: number
      status?: string
      tenantId?: string
    },
  ) {
    this.assertOrderStatusWebhookSecret(webhookSecret)
    const shopDomain = (body.shopDomain || '').trim()
    const status = (body.status || '').trim()
    if (!shopDomain || !status || !Number.isFinite(body.orderId)) {
      return { ok: true, skipped: 'invalid_payload' }
    }
    return this.shopify.changeOrderStatusByExternalId(
      shopDomain,
      Number(body.orderId),
      status,
      { userId: 'webhook', isSuperAdmin: true },
    )
  }
}
