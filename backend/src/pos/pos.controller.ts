import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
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
import { TeamService } from '../team/team.service'
import { PosService, type FinalizePosSaleInput, type PosPaymentMethod } from './pos.service'
import type { PosDiscountKind } from './pos-math'
import { OrdersEventsService } from '../orders/orders-events.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

const ALL_TENANT_ROLES = [
  MembershipRole.OWNER,
  MembershipRole.TENANT_ADMIN,
  MembershipRole.AGENT,
] as const

@Controller('pos')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
@TenantRoles(...ALL_TENANT_ROLES)
export class PosController {
  constructor(
    private readonly pos: PosService,
    private readonly tenantContext: TenantContextService,
    private readonly team: TeamService,
    private readonly stores: StoreAccessService,
    private readonly ordersEvents: OrdersEventsService,
  ) {}

  private async access(req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const role = req.user.membershipRole
    const access = await this.team.myAccess(tenantId, req.user.sub, role)
    return { tenantId, role, access }
  }

  @RequirePermission('pos.sell', 'pos.settings')
  @Get('register')
  async getRegister(@Req() req: AuthedRequest, @Query('deviceKey') deviceKey: string) {
    const { tenantId } = await this.access(req)
    const register = await this.pos.getRegister(tenantId, deviceKey)
    this.stores.assert(await this.stores.scopeForRequest(req.user, tenantId), register.boutiqueId)
    return register
  }

  @RequirePermission('pos.settings')
  @Patch('register')
  async patchRegister(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      deviceKey: string
      name?: string | null
      boutiqueId?: string
      warehouseId?: string
      completionStageId?: string | null
      printReceipt?: boolean
      allowSellWithoutStock?: boolean
      defaultCustomerName?: string
    },
  ) {
    const { tenantId, role } = await this.access(req)
    if (body.boutiqueId) {
      this.stores.assert(await this.stores.scopeForRequest(req.user, tenantId), body.boutiqueId)
    }
    return this.pos.patchRegister(tenantId, body.deviceKey, body, {
      userId: req.user.sub,
      role,
    })
  }

  @RequirePermission('pos.sell')
  @Get('catalog')
  async catalog(
    @Req() req: AuthedRequest,
    @Query('deviceKey') deviceKey: string,
    @Query('q') q?: string,
    @Query('categoryId') categoryId?: string,
    @Query('limit') limit?: string,
  ) {
    const { tenantId } = await this.access(req)
    const register = await this.pos.getRegister(tenantId, deviceKey)
    return this.pos.catalog(tenantId, {
      q,
      categoryId,
      warehouseId: register.warehouseId,
      limit: limit ? Number(limit) : undefined,
    })
  }

  @RequirePermission('pos.sell')
  @Get('categories')
  async categories(@Req() req: AuthedRequest) {
    const { tenantId } = await this.access(req)
    return this.pos.categories(tenantId)
  }

  @RequirePermission('pos.sell')
  @Get('customers')
  async customers(@Req() req: AuthedRequest, @Query('q') q = '') {
    const { tenantId } = await this.access(req)
    return this.pos.searchCustomers(tenantId, q)
  }

  @RequirePermission('pos.sell')
  @Post('sales')
  async finalize(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      deviceKey: string
      lines: FinalizePosSaleInput['lines']
      customerName?: string
      customerPhone?: string
      discountKind?: PosDiscountKind | null
      discountValue?: number | null
      paymentMethod: PosPaymentMethod
      otherNote?: string | null
      cashReceived?: number | null
    },
  ) {
    const { tenantId, role, access } = await this.access(req)
    const register = await this.pos.getRegister(tenantId, body.deviceKey)
    this.stores.assert(await this.stores.scopeForRequest(req.user, tenantId), register.boutiqueId)
    const sale = await this.pos.finalizeSale(
      tenantId,
      { userId: req.user.sub, role },
      {
        ...body,
        canEditPrice: access.isAdmin || access.permissions.includes('pos.price_edit'),
        canDiscount: access.isAdmin || access.permissions.includes('pos.discount'),
      },
    )
    this.ordersEvents.notifyCreated(tenantId, sale.id, { isCod: false })
    return sale
  }

  @RequirePermission('pos.sell')
  @Get('sales')
  async listSales(
    @Req() req: AuthedRequest,
    @Query('deviceKey') deviceKey?: string,
    @Query('sellerId') sellerId?: string,
    @Query('today') today?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    const { tenantId } = await this.access(req)
    return this.pos.listSales(tenantId, {
      deviceKey,
      sellerId,
      today: today === '1' || today === 'true',
      from,
      to,
      limit: limit ? Number(limit) : undefined,
      cursor,
    })
  }

  @RequirePermission('pos.sell')
  @Get('sales/:id')
  async getSale(@Req() req: AuthedRequest, @Param('id') id: string) {
    const { tenantId } = await this.access(req)
    return this.pos.getSale(tenantId, id)
  }

  @RequirePermission('pos.cancel', 'pos.sell')
  @Post('sales/:id/cancel')
  async cancel(@Req() req: AuthedRequest, @Param('id') id: string) {
    const { tenantId, role, access } = await this.access(req)
    return this.pos.cancelSale(
      tenantId,
      id,
      { userId: req.user.sub, role },
      access.isAdmin || access.permissions.includes('pos.cancel'),
    )
  }

  @RequirePermission('pos.sell', 'pos.settings')
  @Get('close')
  async closeSummary(
    @Req() req: AuthedRequest,
    @Query('deviceKey') deviceKey: string,
    @Query('sessionDate') sessionDate?: string,
  ) {
    const { tenantId } = await this.access(req)
    return this.pos.closeSummary(tenantId, { deviceKey, sessionDate })
  }

  @RequirePermission('pos.sell', 'pos.settings')
  @Post('close')
  async submitClose(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      deviceKey: string
      sessionDate?: string
      cashCounted: number
      notes?: string | null
    },
  ) {
    const { tenantId, role } = await this.access(req)
    return this.pos.submitClose(tenantId, { userId: req.user.sub, role }, body)
  }
}
