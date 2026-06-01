import { Controller, Get, Header, Query, Req, UseGuards } from '@nestjs/common'
import type { ExecutionContext } from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import {
  ConfirmationKpiFiltersQueryDto,
  ConfirmationKpisQueryDto,
  ConfirmationKpisTrendsQueryDto,
} from './dto/confirmation-kpis-query.dto'
import {
  AnalyticsProductsQueryDto,
  AnalyticsSummaryQueryDto,
  AnalyticsTrendsQueryDto,
} from './dto/analytics-summary-query.dto'
import { AnalyticsService } from './analytics.service'

type RequestWithUser = Request & { user?: JwtPayloadUser }

function analyticsSummaryTracker(req: Record<string, unknown>): string {
  const r = req as unknown as RequestWithUser
  const tid = r.user?.tenantId?.trim()
  if (tid) return `analytics-summary:tenant:${tid}`
  const sub = r.user?.sub?.trim()
  return sub ? `analytics-summary:user:${sub}` : 'analytics-summary:anonymous'
}

function analyticsTrendsTracker(req: Record<string, unknown>): string {
  const r = req as unknown as RequestWithUser
  const tid = r.user?.tenantId?.trim()
  if (tid) return `analytics-trends:tenant:${tid}`
  const sub = r.user?.sub?.trim()
  return sub ? `analytics-trends:user:${sub}` : 'analytics-trends:anonymous'
}

@Controller('analytics')
@UseGuards(JwtAuthGuard)
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('summary')
  @Header('Cache-Control', 'private, max-age=60, stale-while-revalidate=30')
  @Throttle({
    default: {
      limit: 60,
      ttl: 60_000,
      getTracker: (req: Record<string, unknown>, _ctx: ExecutionContext) =>
        analyticsSummaryTracker(req),
    },
  })
  summary(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query() query: AnalyticsSummaryQueryDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.analytics.getSummary(t, query)
  }

  @Get('trends')
  @Header('Cache-Control', 'private, max-age=60, stale-while-revalidate=30')
  @Throttle({
    default: {
      limit: 10,
      ttl: 60_000,
      getTracker: (req: Record<string, unknown>, _ctx: ExecutionContext) =>
        analyticsTrendsTracker(req),
    },
  })
  trends(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query() query: AnalyticsTrendsQueryDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.analytics.getTrends(t, query)
  }

  @Get('confirmation-kpis')
  @Header('Cache-Control', 'private, max-age=60, stale-while-revalidate=30')
  @Throttle({
    default: {
      limit: 60,
      ttl: 60_000,
      getTracker: (req: Record<string, unknown>, _ctx: ExecutionContext) =>
        analyticsSummaryTracker(req),
    },
  })
  confirmationKpis(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query() query: ConfirmationKpisQueryDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.analytics.getConfirmationKpis(t, query)
  }

  @Get('confirmation-kpis/agents')
  @Header('Cache-Control', 'private, max-age=60, stale-while-revalidate=30')
  confirmationKpiAgents(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query() query: ConfirmationKpiFiltersQueryDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.analytics.listConfirmationKpiAgents(t, query)
  }

  @Get('confirmation-kpis/trends')
  @Header('Cache-Control', 'private, max-age=60, stale-while-revalidate=30')
  @Throttle({
    default: {
      limit: 30,
      ttl: 60_000,
      getTracker: (req: Record<string, unknown>, _ctx: ExecutionContext) =>
        analyticsSummaryTracker(req),
    },
  })
  confirmationKpiTrends(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query() query: ConfirmationKpisTrendsQueryDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.analytics.getConfirmationKpisTrends(t, query)
  }

  @Get('products')
  products(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query() query: AnalyticsProductsQueryDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.analytics.listProducts(t, query)
  }
}
