import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common'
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
import {
  DashboardService,
  DEFAULT_DASHBOARD_TZ,
  resolveQueryPeriod,
  type DateBase,
  type PeriodPreset,
} from './dashboard.service'
import { parseKpiOrderSource } from '../orders/lead-import-kpi'
import { dbTrafficMeter } from '../prisma/db-traffic-meter'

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

@Controller('dashboard')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
export class DashboardController {
  constructor(
    private readonly dashboard: DashboardService,
    private readonly tenantContext: TenantContextService,
    private readonly stores: StoreAccessService,
  ) {}

  /**
   * Accueil — 4 cartes « À traiter » uniquement (rapide).
   * AGENT : limité à ses propres commandes.
   */
  @RequirePermission('orders.view')
  @Get('attention')
  @TenantRoles(...ALL)
  async attention(
    @Req() req: AuthedRequest,
    @Query('connectionId') connectionId?: string,
    @Query('provider') provider?: string,
    @Query('members') membersRaw?: string,
    @Query('boutiqueId') boutiqueId?: string,
    @Query('orderSource') orderSourceRaw?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const now = new Date()
    return this.dashboard.getAttention({
      tenantId,
      filters: {
        preset: '30d',
        from: now,
        to: now,
        dateBase: 'created',
        memberIds: (membersRaw ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        connectionId: connectionId || null,
        provider: provider || null,
        boutiqueIds: this.stores.resolve(await this.stores.scopeForRequest(req.user, tenantId), boutiqueId) ?? null,
        orderSource: parseKpiOrderSource(orderSourceRaw),
      },
      actorUserId: req.user.sub,
      actorRole: req.user.membershipRole ?? null,
    })
  }

  /**
   * Vue Accueil : KPI + séries + appels + logistique + tops.
   * Définitions : docs/METRICS.md (une seule source, côté serveur).
   * AGENT : limité à ses propres statistiques.
   */
  @RequirePermission('orders.view')
  @Get('overview')
  @TenantRoles(...ALL)
  async overview(
    @Req() req: AuthedRequest,
    @Query('preset') presetRaw?: string,
    @Query('from') fromRaw?: string,
    @Query('to') toRaw?: string,
    @Query('dateBase') dateBaseRaw?: string,
    @Query('members') membersRaw?: string,
    @Query('connectionId') connectionId?: string,
    @Query('provider') provider?: string,
    @Query('boutiqueId') boutiqueId?: string,
    @Query('orderSource') orderSourceRaw?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const preset = PRESETS.includes(presetRaw as PeriodPreset)
      ? (presetRaw as PeriodPreset)
      : '30d'
    // Overview budget ≤3 SQL: never spend a fourth RTT on timezone (memory / Africa/Tunis).
    const timeZone = this.dashboard.peekTimezone(tenantId) ?? DEFAULT_DASHBOARD_TZ
    const period = resolveQueryPeriod(preset, fromRaw, toRaw, new Date(), timeZone)
    const boutiqueIds =
      this.stores.resolve(await this.stores.scopeForRequest(req.user, tenantId), boutiqueId) ?? null
    const data = await this.dashboard.getOverview({
      tenantId,
      filters: {
        preset,
        from: period.from,
        to: period.to,
        prevFrom: period.prevFrom,
        prevTo: period.prevTo,
        timeZone,
        dateBase: dateBaseRaw === 'action' ? ('action' as DateBase) : 'created',
        memberIds: (membersRaw ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        connectionId: connectionId || null,
        provider: provider || null,
        boutiqueIds,
        orderSource: parseKpiOrderSource(orderSourceRaw),
      },
      actorUserId: req.user.sub,
      actorRole: req.user.membershipRole ?? null,
    })
    if (!this.dashboard.peekTimezone(tenantId)) {
      dbTrafficMeter.freezeRequest()
      void this.dashboard.tenantTimezone(tenantId).catch(() => undefined)
    }
    return data
  }
}
