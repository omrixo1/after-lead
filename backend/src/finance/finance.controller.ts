import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { SuperAdminGuard } from '../common/guards/super-admin.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { FinanceOrdersQueryDto, FinanceSummaryQueryDto } from './dto/finance-summary-query.dto'
import { FinanceService } from './finance.service'

@Controller('finance')
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get('summary')
  summary(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query() query: FinanceSummaryQueryDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.finance.getSummary(t, query)
  }

  @Get('orders')
  orders(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query() query: FinanceOrdersQueryDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.finance.listOrders(t, query)
  }
}