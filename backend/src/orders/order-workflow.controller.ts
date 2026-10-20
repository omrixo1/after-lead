import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common'
import { MembershipRole, OrderStatus } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { OrderWorkflowService } from './order-workflow.service'
import type { StageProposal } from './order-stages'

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
  @Get('stages')
  async stages(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.list(tenantId, { userId: req.user.sub, role: req.user.membershipRole })
  }

  @TenantRoles(...MANAGERS)
  @Post('propose')
  async propose(@Req() req: AuthedRequest, @Body() body: { prompt: string }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.propose(tenantId, body.prompt ?? '')
  }

  @TenantRoles(...MANAGERS)
  @Post('apply')
  async apply(@Req() req: AuthedRequest, @Body() body: { proposal: StageProposal[] }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.applyProposal(tenantId, body.proposal ?? [])
  }

  @TenantRoles(...MANAGERS)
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

  @TenantRoles(...MANAGERS)
  @Patch('stages/reorder')
  async reorder(@Req() req: AuthedRequest, @Body() body: { ids: string[] }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.reorder(tenantId, body.ids ?? [])
  }

  @TenantRoles(...MANAGERS)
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

  @TenantRoles(...MANAGERS)
  @Post('stages/:id/duplicate')
  async duplicate(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.duplicate(tenantId, id)
  }

  @TenantRoles(...MANAGERS)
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
  @Post('orders/:orderId/move')
  async move(@Req() req: AuthedRequest, @Param('orderId') orderId: string, @Body() body: { stageId: string }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.move(tenantId, orderId, body.stageId, {
      userId: req.user.sub,
      role: req.user.membershipRole,
    })
  }

  @TenantRoles(...MANAGERS)
  @Get('outcomes')
  async outcomes(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.outcomeRoutes(tenantId)
  }

  @TenantRoles(...MANAGERS)
  @Patch('outcomes/:outcome')
  async setOutcome(
    @Req() req: AuthedRequest,
    @Param('outcome') outcome: string,
    @Body() body: { stageId: string | null },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.setOutcomeRoute(tenantId, outcome, body.stageId)
  }

  @TenantRoles(...MANAGERS)
  @Get('teams')
  async teams(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.listTeams(tenantId)
  }

  @TenantRoles(...MANAGERS)
  @Post('teams')
  async createTeam(@Req() req: AuthedRequest, @Body() body: { name: string; userIds?: string[] }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.createTeam(tenantId, body.name, body.userIds ?? [])
  }

  @TenantRoles(...MANAGERS)
  @Patch('teams/:id')
  async updateTeam(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { name?: string; userIds?: string[] },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.updateTeam(tenantId, id, body)
  }

  @TenantRoles(...MANAGERS)
  @Delete('teams/:id')
  async deleteTeam(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.workflow.deleteTeam(tenantId, id)
  }
}
