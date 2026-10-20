import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common'
import { MembershipRole, OrderStatus } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { OrderWorkflowService } from './order-workflow.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

const MANAGERS = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN] as const
const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER] as const

@Controller('workflow')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
export class OrderWorkflowController {
  constructor(
    private readonly workflow: OrderWorkflowService,
    private readonly tenantContext: TenantContextService,
  ) {}

  @TenantRoles(...ALL)
  @RequirePermission('orders.view', 'orders.view_assigned', 'orders.settings', 'confirmation.view')
  @Get('stages')
  async stages(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.list(tenantId, { userId: req.user.sub, role: req.user.membershipRole })
  }

  @TenantRoles(...ALL)
  @RequirePermission('orders.settings')
  @Post('stages')
  async create(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      name: string
      description?: string
      color: string
      globalStatus: OrderStatus
      allTeams?: boolean
      teamIds?: string[]
      isDefault?: boolean
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.create(tenantId, body)
  }

  @TenantRoles(...ALL)
  @RequirePermission('orders.settings')
  @Patch('stages/reorder')
  async reorder(@Req() req: AuthedRequest, @Body() body: { ids: string[] }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.reorder(tenantId, body.ids ?? [])
  }

  @TenantRoles(...ALL)
  @RequirePermission('orders.settings')
  @Patch('stages/:id')
  async update(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body: {
      name?: string
      description?: string
      color?: string
      globalStatus?: OrderStatus
      allTeams?: boolean
      teamIds?: string[]
      isDefault?: boolean
      enabled?: boolean
      reassignToStageId?: string | null
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.update(tenantId, id, body)
  }

  @TenantRoles(...ALL)
  @RequirePermission('orders.settings')
  @Post('stages/:id/duplicate')
  async duplicate(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.duplicate(tenantId, id)
  }

  @TenantRoles(...ALL)
  @RequirePermission('orders.settings')
  @Delete('stages/:id')
  async remove(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { reassignToStageId?: string | null; fallbackToSystem?: boolean },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.remove(tenantId, id, body?.reassignToStageId, body?.fallbackToSystem === true)
  }

  @TenantRoles(...ALL)
  @RequirePermission('orders.manage')
  @Post('orders/:orderId/move')
  async move(@Req() req: AuthedRequest, @Param('orderId') orderId: string, @Body() body: { stageId: string }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.move(tenantId, orderId, body.stageId, {
      userId: req.user.sub,
      role: req.user.membershipRole,
    })
  }

  @TenantRoles(...ALL)
  @RequirePermission('orders.settings', 'confirmation.settings')
  @Get('outcomes')
  async outcomes(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.outcomeRoutes(tenantId)
  }

  @TenantRoles(...ALL)
  @RequirePermission('orders.settings', 'confirmation.settings')
  @Patch('outcomes/:outcome')
  async setOutcome(
    @Req() req: AuthedRequest,
    @Param('outcome') outcome: string,
    @Body() body: { stageId: string | null },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.setOutcomeRoute(tenantId, outcome, body.stageId)
  }

  @TenantRoles(...ALL)
  @RequirePermission('orders.settings')
  @Get('teams')
  async teams(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.listTeams(tenantId)
  }

  @TenantRoles(...ALL)
  @RequirePermission('orders.settings')
  @Post('teams')
  async createTeam(@Req() req: AuthedRequest, @Body() body: { name: string; userIds?: string[] }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.createTeam(tenantId, body.name, body.userIds ?? [])
  }

  @TenantRoles(...ALL)
  @RequirePermission('orders.settings')
  @Patch('teams/:id')
  async updateTeam(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { name?: string; userIds?: string[] },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.updateTeam(tenantId, id, body)
  }

  @TenantRoles(...ALL)
  @RequirePermission('orders.settings')
  @Delete('teams/:id')
  async deleteTeam(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.deleteTeam(tenantId, id)
  }
}
