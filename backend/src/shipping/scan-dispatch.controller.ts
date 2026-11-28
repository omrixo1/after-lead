import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Put,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'
import { MembershipRole } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { StoreAccessService } from '../common/tenant/store-access.service'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { ScanDispatchService } from './scan-dispatch.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

const OPS = [
  MembershipRole.OWNER,
  MembershipRole.TENANT_ADMIN,
  MembershipRole.AGENT,
  MembershipRole.PREPARATEUR,
] as const

/** Orders › « À étiqueter »: scan the printed parcels → send to the carrier → bordereau. */
@Controller('shipping/scan-dispatch')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
@TenantRoles(...OPS)
export class ScanDispatchController {
  constructor(
    private readonly dispatch: ScanDispatchService,
    private readonly tenantContext: TenantContextService,
    private readonly stores: StoreAccessService,
  ) {}

  private async ctx(req: AuthedRequest, boutiqueId?: string | null) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const storeIds = this.stores.resolve(await this.stores.scopeForRequest(req.user, tenantId), boutiqueId ?? undefined)
    return { tenantId, userId: req.user.sub, storeIds }
  }

  @RequirePermission('delivery.manage', 'orders.manage', 'wms.pack')
  @Get()
  async state(@Req() req: AuthedRequest) {
    const { tenantId, userId, storeIds } = await this.ctx(req)
    return this.dispatch.state(tenantId, userId, storeIds)
  }

  @RequirePermission('delivery.manage', 'orders.manage', 'wms.pack')
  @Get('to-print')
  async toPrint(@Req() req: AuthedRequest) {
    const { tenantId, storeIds } = await this.ctx(req)
    return this.dispatch.toPrint(tenantId, storeIds)
  }

  @RequirePermission('delivery.manage', 'orders.manage', 'wms.pack')
  @Get('printed')
  async printed(@Req() req: AuthedRequest) {
    const { tenantId, storeIds } = await this.ctx(req)
    return this.dispatch.printedList(tenantId, storeIds)
  }

  @RequirePermission('delivery.manage', 'orders.manage', 'wms.pack')
  @Get('missing')
  async missing(@Req() req: AuthedRequest) {
    const { tenantId, userId, storeIds } = await this.ctx(req)
    return this.dispatch.missing(tenantId, userId, storeIds)
  }

  @RequirePermission('delivery.manage', 'orders.manage', 'wms.pack')
  @Get('index')
  async index(@Req() req: AuthedRequest) {
    const { tenantId, userId, storeIds } = await this.ctx(req)
    return this.dispatch.index(tenantId, userId, storeIds)
  }

  @RequirePermission('delivery.manage', 'orders.manage', 'wms.pack')
  @Post('scan')
  async scan(@Req() req: AuthedRequest, @Body() body: { barcode?: string; boutiqueId?: string | null }) {
    const { tenantId, userId, storeIds } = await this.ctx(req, body?.boutiqueId)
    return this.dispatch.scan(tenantId, userId, { barcode: body?.barcode ?? '', storeIds })
  }

  @RequirePermission('delivery.manage', 'orders.manage', 'wms.pack')
  @Delete('items/:orderId')
  async remove(@Req() req: AuthedRequest, @Param('orderId') orderId: string) {
    const { tenantId, userId } = await this.ctx(req)
    return this.dispatch.removeItem(tenantId, userId, orderId)
  }

  @RequirePermission('delivery.manage', 'orders.manage')
  @Patch('items/:orderId')
  async correct(
    @Req() req: AuthedRequest,
    @Param('orderId') orderId: string,
    @Body() body: { customerPhone?: string; shippingAddress?: string; shippingGov?: string; shippingCity?: string },
  ) {
    const { tenantId, userId } = await this.ctx(req)
    await this.stores.assertOrder(await this.stores.scopeForRequest(req.user, tenantId), tenantId, orderId)
    return this.dispatch.correctItem(tenantId, userId, orderId, {
      ...(typeof body?.customerPhone === 'string' ? { customerPhone: body.customerPhone } : {}),
      ...(typeof body?.shippingAddress === 'string' ? { shippingAddress: body.shippingAddress } : {}),
      ...(typeof body?.shippingGov === 'string' ? { shippingGov: body.shippingGov } : {}),
      ...(typeof body?.shippingCity === 'string' ? { shippingCity: body.shippingCity } : {}),
    })
  }

  @RequirePermission('delivery.manage', 'orders.manage', 'wms.pack')
  @Post('add-printed')
  async addPrinted(@Req() req: AuthedRequest) {
    const { tenantId, userId, storeIds } = await this.ctx(req)
    return this.dispatch.addAllPrinted(tenantId, userId, storeIds)
  }

  @RequirePermission('delivery.manage', 'orders.manage', 'wms.pack')
  @Post('close')
  async close(@Req() req: AuthedRequest, @Body() body: { discard?: boolean }) {
    const { tenantId, userId } = await this.ctx(req)
    return this.dispatch.close(tenantId, userId, { discard: body?.discard === true })
  }

  @RequirePermission('delivery.manage', 'orders.manage', 'wms.pack')
  @Put('filter')
  async filter(@Req() req: AuthedRequest, @Body() body: { carrierAccountId?: string | null }) {
    const { tenantId, userId } = await this.ctx(req)
    return this.dispatch.setFilter(tenantId, userId, body?.carrierAccountId || null)
  }

  @RequirePermission('delivery.manage', 'orders.manage')
  @Post('send')
  async send(@Req() req: AuthedRequest, @Body() body: { sendKey?: string }) {
    const { tenantId, userId } = await this.ctx(req)
    return this.dispatch.send(tenantId, userId, {
      ...(typeof body?.sendKey === 'string' && body.sendKey.trim() ? { sendKey: body.sendKey.trim().slice(0, 80) } : {}),
    })
  }

  @RequirePermission('delivery.manage', 'orders.manage')
  @Post('retry')
  async retry(@Req() req: AuthedRequest, @Body() body: { orderId?: string }) {
    const { tenantId, userId } = await this.ctx(req)
    return this.dispatch.retry(tenantId, userId, { ...(body?.orderId ? { orderId: body.orderId } : {}) })
  }

  @RequirePermission('manifests.view', 'delivery.manage', 'orders.manage')
  @Get('bordereaux')
  async bordereaux(@Req() req: AuthedRequest, @Query('boutiqueId') boutiqueId?: string) {
    const { tenantId, storeIds } = await this.ctx(req, boutiqueId)
    return { items: await this.dispatch.list(tenantId, storeIds) }
  }

  @RequirePermission('manifests.view', 'delivery.manage', 'orders.manage')
  @Post('bordereaux/:id/printed')
  async bordereauPrinted(@Req() req: AuthedRequest, @Param('id') id: string) {
    const { tenantId, userId } = await this.ctx(req)
    return this.dispatch.logBordereauPrinted(tenantId, userId, id)
  }
}
