import { Controller, ForbiddenException, Get, Query, Req } from '@nestjs/common'
import { OrderStatus } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { OrdersService } from './orders.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

@Controller('orders')
@SkipTenantCheck()
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  list(
    @Req() req: AuthedRequest,
    @Query('tenantId') tenantIdQuery?: string,
    @Query('status') status?: OrderStatus,
    @Query('connectionId') connectionId?: string,
    @Query('source') source?: string,
    @Query('q') q?: string,
    @Query('take') take?: string,
    @Query('skip') skip?: string,
  ) {
    const tenantId = this.resolveTenantId(req.user, tenantIdQuery)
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
  sources(@Req() req: AuthedRequest, @Query('tenantId') tenantIdQuery?: string) {
    const tenantId = this.resolveTenantId(req.user, tenantIdQuery)
    return this.orders.listSources(tenantId)
  }

  private resolveTenantId(user: JwtPayloadUser, hint?: string) {
    if (user.tenantId?.trim()) return user.tenantId.trim()
    if (
      (user.platformRole === 'SUPER_ADMIN' || user.platformRole === 'PLATFORM_ADMIN' || user.isSuperAdmin) &&
      hint?.trim()
    ) {
      return hint.trim()
    }
    throw new ForbiddenException('tenantId requis')
  }
}
