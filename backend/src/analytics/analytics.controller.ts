import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { AnalyticsSummaryQueryDto } from './dto/analytics-summary-query.dto'
import { AnalyticsService } from './analytics.service'

@Controller('analytics')
@UseGuards(JwtAuthGuard)
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('summary')
  summary(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query() query: AnalyticsSummaryQueryDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.analytics.getSummary(t, query)
  }
}
