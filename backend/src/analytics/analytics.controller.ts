import { Controller, ForbiddenException, Get, Header, Param, Query, Req, Res, UseGuards } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'
import type { Request, Response } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { StoreAccessService } from '../common/tenant/store-access.service'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { DashboardService, resolveQueryPeriod, type DateBase, type PeriodPreset } from '../dashboard/dashboard.service'
import { TeamService } from '../team/team.service'
import {
  AnalyticsService,
  type AnalyticsReportId,
} from './analytics.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const
const PRESETS: PeriodPreset[] = [
  'today',
  'yesterday',
  '7d',
  '30d',
  '90d',
  'month',
  'lastMonth',
  'custom',
]
export type AnalyticsCompareMode = 'previous' | 'year' | 'none'
const REPORTS: AnalyticsReportId[] = [
  'orders',
  'products',
  'agents',
  'teams',
  'confirmations',
  'presence',
  'delivery',
  'leads',
]
const REPORT_KEYS: Record<AnalyticsReportId, string> = {
  orders: 'analytics.orders',
  products: 'analytics.products',
  agents: 'analytics.agents',
  teams: 'analytics.teams',
  confirmations: 'analytics.confirmations',
  presence: 'analytics.presence',
  delivery: 'analytics.delivery',
  leads: 'analytics.leads',
}

@Controller('analytics')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
export class AnalyticsController {
  constructor(
    private readonly analytics: AnalyticsService,
    private readonly tenantContext: TenantContextService,
    private readonly stores: StoreAccessService,
    private readonly dashboard: DashboardService,
    private readonly team: TeamService,
  ) {}

  private async assertReportAccess(req: AuthedRequest, reportId: AnalyticsReportId) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const membership = await this.tenantContext.requireActiveMembership(req.user)
    const access = await this.team.myAccess(tenantId, req.user.sub, membership.role)
    if (access.isAdmin) return
    const key = REPORT_KEYS[reportId]
    if (access.permissions.includes('analytics.overview') || access.permissions.includes(key)) return
    throw new ForbiddenException('Vous n’avez pas la permission requise.')
  }

  @RequirePermission('analytics.overview', 'analytics.orders', 'analytics.confirmations', 'analytics.agents', 'analytics.teams', 'analytics.presence', 'analytics.warehouse', 'analytics.preparation', 'analytics.delivery', 'analytics.products', 'analytics.leads')
  @Get('index')
  @TenantRoles(...ALL)
  index() {
    return this.analytics.index()
  }

  @RequirePermission('analytics.overview', 'analytics.orders', 'analytics.confirmations', 'analytics.agents', 'analytics.teams', 'analytics.presence', 'analytics.warehouse', 'analytics.preparation', 'analytics.delivery', 'analytics.products', 'analytics.leads')
  @Get('hub')
  @TenantRoles(...ALL)
  async hub(
    @Req() req: AuthedRequest,
    @Query('preset') presetRaw?: string,
    @Query('from') fromRaw?: string,
    @Query('to') toRaw?: string,
    @Query('dateBase') dateBaseRaw?: string,
    @Query('boutiqueId') boutiqueId?: string,
    @Query('compare') compareRaw?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const compare: AnalyticsCompareMode =
      compareRaw === 'year' || compareRaw === 'none' ? compareRaw : 'previous'
    const timeZone = await this.dashboard.tenantTimezone(tenantId)
    const filters = this.parseFilters(
      presetRaw,
      fromRaw,
      toRaw,
      dateBaseRaw,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      this.stores.resolve(await this.stores.scopeForRequest(req.user, tenantId), boutiqueId),
      timeZone,
    )
    return this.analytics.hub({
      tenantId,
      filters,
      compare,
      actorUserId: req.user.sub,
      actorRole: req.user.membershipRole ?? null,
    })
  }

  @RequirePermission('analytics.overview', 'analytics.orders', 'analytics.confirmations', 'analytics.agents', 'analytics.teams', 'analytics.presence', 'analytics.warehouse', 'analytics.preparation', 'analytics.delivery', 'analytics.products', 'analytics.leads')
  @Get('reports/:reportId')
  @TenantRoles(...ALL)
  async report(
    @Req() req: AuthedRequest,
    @Param('reportId') reportIdRaw: string,
    @Query('preset') presetRaw?: string,
    @Query('from') fromRaw?: string,
    @Query('to') toRaw?: string,
    @Query('dateBase') dateBaseRaw?: string,
    @Query('members') membersRaw?: string,
    @Query('connectionId') connectionId?: string,
    @Query('provider') provider?: string,
    @Query('agentId') agentId?: string,
    @Query('productId') productId?: string,
    @Query('excludeDupFake') excludeDupFakeRaw?: string,
    @Query('boutiqueId') boutiqueId?: string,
  ) {
    const reportId = REPORTS.includes(reportIdRaw as AnalyticsReportId)
      ? (reportIdRaw as AnalyticsReportId)
      : 'orders'
    await this.assertReportAccess(req, reportId)
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const timeZone = await this.dashboard.tenantTimezone(tenantId)
    const filters = this.parseFilters(
      presetRaw,
      fromRaw,
      toRaw,
      dateBaseRaw,
      membersRaw,
      connectionId,
      provider,
      productId,
      excludeDupFakeRaw,
      this.stores.resolve(await this.stores.scopeForRequest(req.user, tenantId), boutiqueId),
      timeZone,
    )
    return this.analytics.report(reportId, {
      tenantId,
      filters,
      actorUserId: req.user.sub,
      actorRole: req.user.membershipRole ?? null,
      agentId: agentId || null,
    })
  }

  @RequirePermission('analytics.overview', 'analytics.orders', 'analytics.confirmations', 'analytics.agents', 'analytics.teams', 'analytics.presence', 'analytics.warehouse', 'analytics.preparation', 'analytics.delivery', 'analytics.products', 'analytics.leads')
  @Get('reports/:reportId/export')
  @TenantRoles(...ALL)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async export(
    @Req() req: AuthedRequest,
    @Res() res: Response,
    @Param('reportId') reportIdRaw: string,
    @Query('table') table = 'rows',
    @Query('preset') presetRaw?: string,
    @Query('from') fromRaw?: string,
    @Query('to') toRaw?: string,
    @Query('dateBase') dateBaseRaw?: string,
    @Query('members') membersRaw?: string,
    @Query('connectionId') connectionId?: string,
    @Query('provider') provider?: string,
    @Query('agentId') agentId?: string,
    @Query('productId') productId?: string,
    @Query('excludeDupFake') excludeDupFakeRaw?: string,
    @Query('boutiqueId') boutiqueId?: string,
  ) {
    const reportId = REPORTS.includes(reportIdRaw as AnalyticsReportId)
      ? (reportIdRaw as AnalyticsReportId)
      : 'orders'
    await this.assertReportAccess(req, reportId)
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const timeZone = await this.dashboard.tenantTimezone(tenantId)
    const filters = this.parseFilters(
      presetRaw,
      fromRaw,
      toRaw,
      dateBaseRaw,
      membersRaw,
      connectionId,
      provider,
      productId,
      excludeDupFakeRaw,
      this.stores.resolve(await this.stores.scopeForRequest(req.user, tenantId), boutiqueId),
      timeZone,
    )
    const { filename, csv } = await this.analytics.exportCsv(reportId, table, {
      tenantId,
      filters,
      actorUserId: req.user.sub,
      actorRole: req.user.membershipRole ?? null,
      agentId: agentId || null,
    })
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.send(csv)
  }

  private parseFilters(
    presetRaw?: string,
    fromRaw?: string,
    toRaw?: string,
    dateBaseRaw?: string,
    membersRaw?: string,
    connectionId?: string,
    provider?: string,
    productId?: string,
    excludeDupFakeRaw?: string,
    boutiqueIds?: string[],
    timeZone?: string,
  ) {
    const preset = PRESETS.includes(presetRaw as PeriodPreset)
      ? (presetRaw as PeriodPreset)
      : '30d'
    const period = resolveQueryPeriod(preset, fromRaw, toRaw, new Date(), timeZone)
    const exclude =
      excludeDupFakeRaw === '1' ||
      excludeDupFakeRaw === 'true' ||
      excludeDupFakeRaw === 'yes'
    return {
      preset,
      from: period.from,
      to: period.to,
      dateBase: (dateBaseRaw === 'action' ? 'action' : 'created') as DateBase,
      memberIds: (membersRaw ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      connectionId: connectionId || null,
      provider: provider || null,
      productId: productId || null,
      excludeDupFake: exclude,
      boutiqueIds: boutiqueIds ?? null,
    }
  }
}
