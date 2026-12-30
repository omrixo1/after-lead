import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { MembershipRole } from '@prisma/client'
import type { Request } from 'express'

import { carrierAddressLine } from '@afterlead/shared'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { apiMessage, localizeApiResponse, requestLocale } from '../common/api-text'
import { Public } from '../common/decorators/public.decorator'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { assertInternalDeliveryOn } from '../common/feature-flags'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { Optional } from '@nestjs/common'
import { StoreAccessService } from '../common/tenant/store-access.service'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { WarehouseAccessService } from '../inventory/warehouse-access.service'
import { CourierService } from './courier.service'
import { ScanResolveService } from './scan-resolve.service'
import { ScanTokenService } from './scan-token.service'
import { ManifestShippingService } from '../shipping/manifest-shipping.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

const ALL = [
  MembershipRole.OWNER,
  MembershipRole.TENANT_ADMIN,
  MembershipRole.AGENT,
  MembershipRole.COURIER,
] as const

@Controller()
export class ScanController {
  constructor(
    private readonly resolveSvc: ScanResolveService,
    private readonly tokens: ScanTokenService,
    private readonly courier: CourierService,
    private readonly manifests: ManifestShippingService,
    private readonly tenantContext: TenantContextService,
    private readonly warehouseAccess: WarehouseAccessService,
    @Optional() private readonly stores?: StoreAccessService,
  ) {}

  @RequirePermission('shipping.scan', 'shipping.handover', 'orders.view', 'orders.view_assigned', 'confirmation.view', 'confirmation.view_assigned', 'warehouse.prep.pack', 'warehouse.prep.view')
  @Post('scan/resolve')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...ALL)
  async resolve(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      raw: string
      context?: 'pack' | 'manifest' | 'returns' | 'courier' | 'default'
      manifestId?: string
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const hit = await this.resolveSvc.resolve({
      tenantId,
      userId: req.user.sub,
      role: req.user.membershipRole,
      raw: body.raw ?? '',
      context: body.context,
      manifestId: body.manifestId,
    })
    if (
      this.stores &&
      hit.kind === 'order' &&
      hit.orderId &&
      req.user.membershipRole !== MembershipRole.COURIER
    ) {
      const storeScope = await this.stores.scopeForRequest(req.user, tenantId)
      if (!storeScope.all) {
        await this.stores.assertOrder(storeScope, tenantId, hit.orderId)
      }
    }
    const warehouseContext = !body.context || body.context === 'pack' || body.context === 'default'
    if (
      warehouseContext &&
      hit.kind === 'order' &&
      hit.orderId &&
      req.user.membershipRole !== MembershipRole.COURIER
    ) {
      const scope = await this.warehouseAccess.scopeFor({
        tenantId,
        userId: req.user.sub,
        role: req.user.membershipRole,
      })
      const warehouseId = scope.all ? null : await this.warehouseAccess.orderWarehouse(tenantId, hit.orderId)
      if (!this.warehouseAccess.allows(scope, warehouseId)) {
        return localizeApiResponse({ kind: 'forbidden' as const, ...apiMessage('scan.warehouseForbidden') }, requestLocale(req))
      }
    }
    return localizeApiResponse(hit, requestLocale(req))
  }

  /** Peek public minimal — ne révèle pas de PII ; login requis ensuite côté front. */
  @Public()
  @Get('scan/peek/:token')
  async peek(@Req() req: Request, @Param('token') token: string) {
    if (token.startsWith('m_')) {
      return { kind: 'manifest' as const, needsAuth: true }
    }
    const hit = await this.tokens.resolveRawToken(token)
    if (!hit) return { kind: 'not_found' as const, needsAuth: true }
    if (hit.cancelled) {
      return localizeApiResponse(
        { kind: 'cancelled' as const, needsAuth: true, ...apiMessage('scan.cancelledDoNotDeliver') },
        requestLocale(req),
      )
    }
    return { kind: 'order' as const, needsAuth: true, orderId: hit.orderId }
  }

  @RequirePermission('shipping.handover')
  @Post('shipping/manifests/:id/courier-link')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT)
  async courierLink(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { courierUserId?: string },
  ) {
    assertInternalDeliveryOn()
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.manifests.issueCourierAccess(tenantId, id, body.courierUserId)
  }

  @Public()
  @Get('courier/m/:token')
  async courierManifest(@Param('token') token: string) {
    assertInternalDeliveryOn()
    const m = await this.courier.resolveAccessToken(token)
    return {
      id: m.id,
      code: m.code,
      status: m.status,
      carrier: m.carrierAccount?.name ?? null,
      items: m.items.map((it) => ({
        orderId: it.orderId,
        ref: it.order.externalNumber,
        status: it.order.status,
        cancelled: it.order.cancelled,
        customerName: it.order.customerName,
        phone: it.order.customerPhone,
        city: it.order.shippingCity,
        gov: it.order.shippingGov,
        address: carrierAddressLine(it.order.shippingAddress, it.order.shippingCity, it.order.shippingGov),
        total: Number(it.order.total),
        currency: it.order.currency,
        isCod: it.order.isCod,
        trackingNumber: it.order.trackingNumber,
      })),
    }
  }

  @Public()
  @Get('courier/m/:token/orders/:orderId')
  async courierOrder(
    @Param('token') token: string,
    @Param('orderId') orderId: string,
  ) {
    assertInternalDeliveryOn()
    return this.courier.getOrderForCourier(token, orderId)
  }

  @Public()
  @Post('courier/m/:token/orders/:orderId/outcome')
  async courierOutcome(
    @Param('token') token: string,
    @Param('orderId') orderId: string,
    @Body()
    body: {
      outcome: 'delivered' | 'failed' | 'postponed'
      amount?: number
      reason?: string
      callbackAt?: string
    },
  ) {
    assertInternalDeliveryOn()
    return this.courier.applyOutcome({
      accessRaw: token,
      orderId,
      outcome: body.outcome,
      amount: body.amount,
      reason: body.reason,
      callbackAt: body.callbackAt,
    })
  }

  @RequirePermission('shipping.handover')
  @Get('courier/cash')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...ALL)
  async cashSummary(
    @Req() req: AuthedRequest,
    @Query('day') day?: string,
  ) {
    assertInternalDeliveryOn()
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.courier.cashSummary(
      tenantId,
      req.user.sub,
      day ? new Date(day) : undefined,
    )
  }
}
