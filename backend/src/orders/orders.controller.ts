import { Controller, Get, Query, Req } from '@nestjs/common'
import { MembershipRole, OrderStatus } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { OrdersService } from './orders.service'
import { UseGuards } from '@nestjs/common'

type AuthedRequest = Request & { user: JwtPayloadUser }

const ALL_TENANT_ROLES = [
  MembershipRole.OWNER,
  MembershipRole.TENANT_ADMIN,
  MembershipRole.AGENT,
] as const

@Controller('orders')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
@TenantRoles(...ALL_TENANT_ROLES)
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly tenantContext: TenantContextService,
  ) {}

  @Get()
  async list(
    @Req() req: AuthedRequest,
    @Query('status') status?: OrderStatus,
    @Query('connectionId') connectionId?: string,
    @Query('source') source?: string,
    @Query('q') q?: string,
    @Query('take') take?: string,
    @Query('skip') skip?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.orders.list({
      tenantId,
      status,
      connectionId,
      source,
      q,
      take: take ? Number(take) : undefined,
      skip: skip ? Number(skip) : undefined,
    })
  }

  @Get('sources')
  async sources(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.orders.listSources(tenantId)
  }
}
