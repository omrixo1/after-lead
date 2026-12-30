import { Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { WarehouseAccessService } from './warehouse-access.service'
import { WmsTeamService, type WmsTeamQuery, type WmsTeamScope } from './wms-team.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

const WMS_OPS = [
  MembershipRole.OWNER,
  MembershipRole.TENANT_ADMIN,
  MembershipRole.AGENT,
  MembershipRole.PREPARATEUR,
] as const

type TeamQuery = WmsTeamQuery & { warehouseId?: string }

/** « Équipe entrepôt » — warehouse team performance (managers). */
@Controller('inventory/wms/team')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
export class WmsTeamController {
  constructor(
    private readonly team: WmsTeamService,
    private readonly warehouseAccess: WarehouseAccessService,
    private readonly tenantContext: TenantContextService,
  ) {}

  private async scope(req: AuthedRequest, warehouseId?: string): Promise<WmsTeamScope> {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const access = await this.warehouseAccess.scopeFor({
      tenantId,
      userId: req.user.sub,
      role: req.user.membershipRole,
    })
    const filter = this.warehouseAccess.listFilter(access, warehouseId?.trim() || null)
    return {
      tenantId,
      warehouseIds: filter === undefined ? null : typeof filter === 'string' ? [filter] : filter.in,
    }
  }

  @RequirePermission('analytics.warehouse', 'warehouse.all_warehouses')
  @Get('board')
  @TenantRoles(...WMS_OPS)
  async board(@Req() req: AuthedRequest, @Query() q: TeamQuery) {
    return this.team.board(await this.scope(req, q.warehouseId), q)
  }

  @RequirePermission('analytics.warehouse', 'warehouse.all_warehouses')
  @Get('handout')
  @TenantRoles(...WMS_OPS)
  async handout(@Req() req: AuthedRequest, @Query() q: TeamQuery) {
    return this.team.handout(await this.scope(req, q.warehouseId), q)
  }

  /** Analytique › Préparation — KPIs, series, packers, products (one round-trip). */
  @RequirePermission('analytics.warehouse', 'warehouse.all_warehouses')
  @Get('prep')
  @TenantRoles(...WMS_OPS)
  async prep(@Req() req: AuthedRequest, @Query() q: TeamQuery & { variantId?: string }) {
    return this.team.prep(await this.scope(req, q.warehouseId), q)
  }

  /** Analytique › Entrepôt — pick/pack KPIs + daily series (one round-trip). */
  @RequirePermission('analytics.warehouse', 'warehouse.all_warehouses')
  @Get('fulfillment')
  @TenantRoles(...WMS_OPS)
  async fulfillment(@Req() req: AuthedRequest, @Query() q: TeamQuery) {
    return this.team.fulfillment(await this.scope(req, q.warehouseId), q)
  }

  @RequirePermission('analytics.warehouse', 'warehouse.all_warehouses')
  @Get('workers/:userId')
  @TenantRoles(...WMS_OPS)
  async worker(@Req() req: AuthedRequest, @Param('userId') userId: string, @Query() q: TeamQuery) {
    return this.team.worker(await this.scope(req, q.warehouseId), userId, q)
  }

  @RequirePermission('warehouse.prep.pick', 'warehouse.prep.pack', 'warehouse.locations.view', 'warehouse.prep.view')
  @Get('me')
  @TenantRoles(...WMS_OPS)
  async mine(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.mine(tenantId, req.user.sub)
  }
}
