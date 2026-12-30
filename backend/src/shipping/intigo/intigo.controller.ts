import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'
import { MembershipRole } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../../auth/token-audience'
import { apiMessage } from '../../common/api-text'
import { RequireAudience } from '../../common/decorators/require-audience.decorator'
import { RequirePermission } from '../../common/decorators/require-permission.decorator'
import { SkipTenantCheck } from '../../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../../common/guards/tenant-role.guard'
import { TenantContextService } from '../../common/tenant/tenant-context.service'
import { IntigoService, type IntigoPickupSyncRow } from './intigo.service'
import { IntigoActionsService } from './intigo-actions.service'
import { IntigoWebhookService } from './intigo-webhook.service'
import { intigoForcedApiBase, type IntigoSettings } from './intigo-settings'

type AuthedRequest = Request & { user: JwtPayloadUser }

const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const

@Controller('shipping/intigo')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
@TenantRoles(...ALL)
export class IntigoController {
  constructor(
    private readonly intigo: IntigoService,
    private readonly actions: IntigoActionsService,
    private readonly webhooks: IntigoWebhookService,
    private readonly tenantContext: TenantContextService,
  ) {}

  private actor(req: AuthedRequest) {
    return { userId: req.user.sub, email: req.user.email ?? null }
  }

  // ————— Connexion —————

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Post('test')
  test(@Body() body: { apiKey?: string; environment?: 'production' | 'staging' }) {
    return this.intigo.testKey(body.apiKey ?? '', {
      environment: body.environment === 'staging' ? 'staging' : 'production',
    })
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Post('connect')
  async connect(
    @Req() req: AuthedRequest,
    @Body() body: { apiKey?: string; name?: string; environment?: 'production' | 'staging' },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const { account, pickups } = await this.intigo.connect({
      tenantId,
      apiKey: body.apiKey ?? '',
      name: body.name,
      environment: body.environment === 'staging' ? 'staging' : 'production',
    })
    return {
      accountId: account.id,
      name: account.name,
      pickups,
      settings: this.intigo.settingsOf(account),
    }
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Post('accounts/:id/disconnect')
  async disconnect(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.intigo.disconnect(tenantId, id)
    return { ok: true as const }
  }

  @RequirePermission('shipping.view', 'settings.shipping')
  @Get('account')
  async account(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const forcedApiBase = intigoForcedApiBase()
    const account = await this.intigo.findAccount(tenantId)
    if (!account) return { connected: false as const, forcedApiBase }
    const hasCredentials = Boolean(this.intigo.apiKeyOf(account))
    const resolved = await this.webhooks.resolveWebhookPublicBase()
    let pickupSync: IntigoPickupSyncRow[] = []
    if (hasCredentials) {
      try {
        const synced = await this.intigo.syncWarehousePickups(tenantId, account.id)
        pickupSync = synced.items
      } catch {
        pickupSync = await this.intigo.describePickupSync(tenantId, account.id).catch(() => [])
      }
    }
    const fresh = await this.intigo.requireAccount(tenantId, account.id)
    const health = await this.webhooks.webhookHealth(fresh)
    return {
      connected: true as const,
      accountId: account.id,
      name: account.name,
      active: account.active,
      isDefault: account.isDefault,
      hasCredentials,
      forcedApiBase,
      settings: this.intigo.settingsOf(fresh),
      pickupSync,
      webhook: {
        url: resolved.base ? this.webhooks.webhookUrl(account.id, resolved.base) : null,
        hasSecret: Boolean(account.webhookSecretEnc),
        lastWebhookAt: account.lastWebhookAt?.toISOString() ?? null,
        warning: resolved.warning,
        activeParcels: health.activeParcels,
        stale: health.stale,
      },
    }
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Post('accounts/:id/webhook-test')
  async testWebhook(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.webhooks.testWebhook(tenantId, id)
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Post('accounts/:id/webhook-secret')
  async generateWebhookSecret(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.webhooks.generateWebhookSecret(tenantId, id)
  }

  @RequirePermission('settings.shipping')
  @Patch('accounts/:id/settings')
  async updateSettings(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Partial<IntigoSettings>,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const settings = await this.intigo.updateSettings(tenantId, id, body)
    return { settings }
  }

  @RequirePermission('shipping.view', 'settings.shipping')
  @Get('accounts/:id/pickup-addresses')
  async pickupAddresses(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const account = await this.intigo.requireAccount(tenantId, id)
    const items = await this.intigo.clientFor(account).listPickupAddresses()
    return { items }
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Post('accounts/:id/pickup-addresses/sync')
  async syncPickupAddresses(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body?: {
      /** warehouseId → Intigo city_id when auto-map failed */
      cityOverrides?: Record<string, number>
      warehouseId?: string
      cityId?: number
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.intigo.requireAccount(tenantId, id)
    const cityOverrides: Record<string, number> = { ...(body?.cityOverrides ?? {}) }
    if (body?.warehouseId && body.cityId != null && Number.isFinite(Number(body.cityId))) {
      cityOverrides[body.warehouseId] = Math.trunc(Number(body.cityId))
    }
    return this.intigo.syncWarehousePickups(tenantId, id, {
      cityOverrides: Object.keys(cityOverrides).length ? cityOverrides : undefined,
    })
  }

  /** @deprecated Manual street create removed — use pickup-addresses/sync. Kept for old clients. */
  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Post('accounts/:id/pickup-addresses')
  async createPickupAddress(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body: {
      street_address?: string
      city_id?: number
      district_id?: number
      neighborhood_id?: number
      is_primary?: boolean
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const account = await this.intigo.requireAccount(tenantId, id)
    const created = await this.intigo.clientFor(account).createPickupAddress({
      street_address: String(body.street_address ?? ''),
      city_id: Number(body.city_id),
      district_id: body.district_id != null ? Number(body.district_id) : undefined,
      neighborhood_id: body.neighborhood_id != null ? Number(body.neighborhood_id) : undefined,
      is_primary: Boolean(body.is_primary),
    })
    return created
  }

  // ————— Régions —————

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Post('accounts/:id/regions/sync')
  async syncRegions(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { neighborhoods?: boolean },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const account = await this.intigo.requireAccount(tenantId, id)
    return this.intigo.syncRegions(account.id, { neighborhoods: Boolean(body?.neighborhoods) })
  }

  @RequirePermission('shipping.view', 'settings.shipping')
  @Get('regions')
  async regions(@Query('level') level?: string) {
    const items = await this.intigo.listRegions(level === 'district' ? 'district' : 'city')
    return {
      items: items.map((r) => ({
        id: r.id,
        level: r.level,
        externalId: r.externalId,
        parentExternalId: r.parentExternalId,
        name: r.name,
        nameAr: r.nameAr,
        matchedGov: r.matchedGov,
        matchedDelegation: r.matchedDelegation,
        matchKind: r.matchKind,
      })),
    }
  }

  // ————— Actions colis (par commande) —————

  @RequirePermission('shipping.retry_cancel', 'orders.cancel')
  @Post('orders/:orderId/cancel')
  async cancel(@Req() req: AuthedRequest, @Param('orderId') orderId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.actions.cancel(tenantId, orderId, this.actor(req))
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print', 'orders.edit')
  @Post('orders/:orderId/change-address')
  async changeAddress(
    @Req() req: AuthedRequest,
    @Param('orderId') orderId: string,
    @Body() body: { address?: string; city_id?: number; district_id?: number; neighborhood_id?: number },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.actions.changeAddress(
      tenantId,
      orderId,
      {
        address: String(body.address ?? ''),
        city_id: body.city_id != null ? Number(body.city_id) : undefined,
        district_id: body.district_id != null ? Number(body.district_id) : undefined,
        neighborhood_id: body.neighborhood_id != null ? Number(body.neighborhood_id) : undefined,
      },
      this.actor(req),
    )
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print', 'orders.edit')
  @Post('orders/:orderId/change-phone')
  async changePhone(
    @Req() req: AuthedRequest,
    @Param('orderId') orderId: string,
    @Body() body: { phone?: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.actions.changePhone(tenantId, orderId, String(body.phone ?? ''), this.actor(req))
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print', 'orders.edit')
  @Post('orders/:orderId/change-price')
  async changePrice(
    @Req() req: AuthedRequest,
    @Param('orderId') orderId: string,
    @Body() body: { price?: number },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.actions.changePrice(tenantId, orderId, Number(body.price), this.actor(req))
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print', 'orders.edit')
  @Patch('orders/:orderId')
  async patch(
    @Req() req: AuthedRequest,
    @Param('orderId') orderId: string,
    @Body() body: Record<string, unknown>,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.actions.patch(tenantId, orderId, body, this.actor(req))
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print', 'orders.edit')
  @Post('orders/:orderId/relance')
  async relance(
    @Req() req: AuthedRequest,
    @Param('orderId') orderId: string,
    @Body() body: { accept_fee?: boolean; fee?: number },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const fee = body?.fee != null ? Number(body.fee) : null
    return this.actions.relance(
      tenantId,
      orderId,
      Boolean(body?.accept_fee),
      this.actor(req),
      undefined,
      fee != null && Number.isFinite(fee) ? fee : null,
    )
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print', 'orders.edit')
  @Post('orders/:orderId/report-delay')
  async reportDelay(
    @Req() req: AuthedRequest,
    @Param('orderId') orderId: string,
    @Body() body: { reason?: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.actions.reportDelay(tenantId, orderId, body?.reason, this.actor(req))
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print', 'orders.edit')
  @Post('orders/:orderId/reroute')
  async reroute(
    @Req() req: AuthedRequest,
    @Param('orderId') orderId: string,
    @Body()
    body: {
      client_name?: string
      client_phone?: string
      address?: string
      city_id?: number
      district_id?: number
      neighborhood_id?: number
      price?: number
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.actions.reroute(
      tenantId,
      orderId,
      {
        client_name: String(body.client_name ?? ''),
        client_phone: String(body.client_phone ?? ''),
        address: String(body.address ?? ''),
        city_id: Number(body.city_id),
        district_id: body.district_id != null ? Number(body.district_id) : undefined,
        neighborhood_id: body.neighborhood_id != null ? Number(body.neighborhood_id) : undefined,
        price: Number(body.price),
      },
      this.actor(req),
    )
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print', 'orders.edit')
  @Post('orders/:orderId/exchange')
  async exchange(
    @Req() req: AuthedRequest,
    @Param('orderId') orderId: string,
    @Body()
    body: { exchange_price?: number; description?: string; pickup_index?: number; package_size?: number },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.actions.exchange(
      tenantId,
      orderId,
      {
        exchange_price: Number(body.exchange_price),
        description: String(body.description ?? ''),
        pickup_index: body.pickup_index != null ? Number(body.pickup_index) : undefined,
        package_size: body.package_size != null ? Number(body.package_size) : undefined,
      },
      this.actor(req),
    )
  }

  // ————— Finance —————

  @RequirePermission('shipping.view', 'settings.shipping')
  @Get('accounts/:id/finance/payment-requests')
  async paymentRequests(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.actions.listPaymentRequests(tenantId, id)
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Post('accounts/:id/finance/payment-request')
  async createPaymentRequest(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { payment_type?: number; warehouse_id?: number },
  ) {
    if (req.user.membershipRole !== MembershipRole.OWNER) {
      throw new ForbiddenException(apiMessage('shipping.paymentOwnerOnly'))
    }
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const created = await this.actions.createPaymentRequest(
      tenantId,
      id,
      {
        payment_type: body.payment_type != null ? Number(body.payment_type) : 2,
        warehouse_id: body.warehouse_id != null ? Number(body.warehouse_id) : undefined,
      },
      this.actor(req),
    )
    return created ?? { ok: true }
  }
}
