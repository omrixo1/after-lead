import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'
import { OwnerOnly } from '../common/decorators/owner-only.decorator'
import { MembershipRole } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { Public } from '../common/decorators/public.decorator'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { runWithPollingPrisma } from '../prisma/polling-prisma.context'
import { getClientIp } from '../common/http/client-ip.util'

import {
  AcceptTenantInvitationDto,
  CreateEmployeeDto,
  CreateTenantInvitationDto,
  GrantMemberAccessDto,
  ResetMemberPasswordDto,
  UpdateEmployeeDto,
  UpdateMembershipRoleDto,
} from './dto/team.dto'
import { TeamService } from './team.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

@Controller('team')
@SkipTenantCheck()
export class TeamController {
  constructor(
    private readonly team: TeamService,
    private readonly tenantContext: TenantContextService,
  ) {}

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Get()
  async list(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.list(tenantId)
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Post('invitations')
  async invite(@Req() req: AuthedRequest, @Body() dto: CreateTenantInvitationDto) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.invite(req.user, tenantId, dto, this.meta(req))
  }

  /**
   * The single employee-creation endpoint: Réglages › « Ajouter un employé » AND Préparation › « Ajouter un préparateur ».
   * Members who can only manage dotations (not users) may create password-less preparateurs, nothing else.
   */
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(
    MembershipRole.OWNER,
    MembershipRole.TENANT_ADMIN,
    MembershipRole.AGENT,
    MembershipRole.COURIER,
    MembershipRole.PREPARATEUR,
  )
  @RequirePermission('settings.users', 'warehouse.ready.view', 'warehouse.ready.plan', 'warehouse.ready.close', 'warehouse.ready.undo')
  @Post('employees')
  async createEmployee(@Req() req: AuthedRequest, @Body() dto: CreateEmployeeDto) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const access = await this.team.myAccess(tenantId, req.user.sub, req.user.membershipRole)
    const canManageUsers = access.isAdmin || access.permissions.includes('settings.users') || access.permissions.includes('users.manage')
    return this.team.createEmployee(req.user, tenantId, dto, this.meta(req), { canManageUsers })
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Patch('members/:membershipId')
  async updateEmployee(
    @Req() req: AuthedRequest,
    @Param('membershipId') membershipId: string,
    @Body() dto: UpdateEmployeeDto,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.updateEmployee(req.user, tenantId, membershipId, dto, this.meta(req))
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Delete('invitations/:id')
  async revoke(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.revokeInvitation(req.user, tenantId, id, this.meta(req))
  }

  @Public()
  @Get('invitations/preview')
  previewInvitation(@Query('token') token?: string) {
    return this.team.previewInvitation(typeof token === 'string' ? token : '')
  }

  @Public()
  @Post('invitations/accept')
  accept(@Req() req: Request, @Body() dto: AcceptTenantInvitationDto) {
    return this.team.accept(dto, this.meta(req))
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('home.view')
  @Post('heartbeat')
  async heartbeat(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return runWithPollingPrisma(() => this.team.heartbeat(req.user.sub, tenantId))
  }

  @RequirePermission('home.view')
  @Get('my-access')
  async myAccess(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.myAccess(tenantId, req.user.sub, req.user.membershipRole)
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN)
  @OwnerOnly('view as another member')
  @Get('members/:userId/access')
  async memberAccess(@Req() req: AuthedRequest, @Param('userId') userId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.memberAccess(tenantId, req.user.membershipRole, userId)
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Get('users')
  async users(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.listUsersDetailed(tenantId)
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Post('invitations/:id/resend')
  async resend(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.resendInvitation(req.user, tenantId, id, this.meta(req))
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Delete('members/:membershipId')
  async removeMember(@Req() req: AuthedRequest, @Param('membershipId') membershipId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.deleteMember(req.user, tenantId, membershipId, this.meta(req))
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Post('members/:membershipId/reset-password')
  async resetPassword(
    @Req() req: AuthedRequest,
    @Param('membershipId') membershipId: string,
    @Body() dto: ResetMemberPasswordDto,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.resetPassword(req.user, tenantId, membershipId, dto ?? {}, this.meta(req))
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Post('members/:membershipId/grant-access')
  async grantAccess(
    @Req() req: AuthedRequest,
    @Param('membershipId') membershipId: string,
    @Body() dto: GrantMemberAccessDto,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.grantAppAccess(req.user, tenantId, membershipId, dto, this.meta(req))
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Patch('members/:membershipId/availability')
  async availability(
    @Req() req: AuthedRequest,
    @Param('membershipId') membershipId: string,
    @Body() body: { available: boolean },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.setAvailability(tenantId, membershipId, body?.available === true)
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Patch('members/:membershipId/stores')
  async stores(
    @Req() req: AuthedRequest,
    @Param('membershipId') membershipId: string,
    @Body() body: { restrictStores: boolean; boutiqueIds?: string[] },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    // Store access is a security boundary: only owners / admins edit it (never a delegated 'users.manage').
    if (req.user.membershipRole !== MembershipRole.OWNER && req.user.membershipRole !== MembershipRole.TENANT_ADMIN) {
      throw new ForbiddenException('Seuls le propriétaire et les administrateurs gèrent les boutiques autorisées.')
    }
    return this.team.setStoreAccess(tenantId, membershipId, body ?? { restrictStores: false })
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Patch('members/:membershipId/backups')
  async backups(
    @Req() req: AuthedRequest,
    @Param('membershipId') membershipId: string,
    @Body() body: { backupUserIds: string[] },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.setBackups(tenantId, membershipId, body?.backupUserIds ?? [])
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Get('work-teams')
  async workTeams(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.listWorkTeamsDetailed(tenantId)
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Post('work-teams')
  async createWorkTeam(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      name: string
      memberUserIds: string[]
      permissions: string[]
      restrictStages: boolean
      stageAccess: Array<{ stageId: string; canView: boolean; canManage: boolean }>
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.saveWorkTeam(tenantId, { ...body, memberUserIds: body?.memberUserIds ?? [], permissions: body?.permissions ?? [], restrictStages: body?.restrictStages === true, stageAccess: body?.stageAccess ?? [] })
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Patch('work-teams/:id')
  async updateWorkTeam(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body: {
      name: string
      memberUserIds: string[]
      permissions: string[]
      restrictStages: boolean
      stageAccess: Array<{ stageId: string; canView: boolean; canManage: boolean }>
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const existing = await this.team.listWorkTeamsDetailed(tenantId)
    if (!existing.teams.some((team) => team.id === id)) {
      return { id }
    }
    return this.team.saveWorkTeam(tenantId, { ...body, id, memberUserIds: body?.memberUserIds ?? [], permissions: body?.permissions ?? [], restrictStages: body?.restrictStages === true, stageAccess: body?.stageAccess ?? [] })
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Delete('work-teams/:id')
  async deleteWorkTeam(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.deleteWorkTeam(tenantId, id)
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Get('presence-settings')
  async presenceSettings(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.presenceSettings(tenantId)
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Patch('presence-settings')
  async savePresenceSettings(
    @Req() req: AuthedRequest,
    @Body() body: { autoAbsentEnabled: boolean; idleMinutes: number },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.savePresenceSettings(tenantId, {
      autoAbsentEnabled: body?.autoAbsentEnabled === true,
      idleMinutes: Number(body?.idleMinutes ?? 15),
    })
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Patch(':membershipId/role')
  async updateRole(
    @Req() req: AuthedRequest,
    @Param('membershipId') membershipId: string,
    @Body() dto: UpdateMembershipRoleDto,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.updateRole(req.user, tenantId, membershipId, dto.role, this.meta(req))
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Post(':membershipId/disable')
  async disable(@Req() req: AuthedRequest, @Param('membershipId') membershipId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.setDisabled(req.user, tenantId, membershipId, true, this.meta(req))
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.users')
  @Post(':membershipId/enable')
  async enable(@Req() req: AuthedRequest, @Param('membershipId') membershipId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.setDisabled(req.user, tenantId, membershipId, false, this.meta(req))
  }

  private meta(req: Request) {
    const ip = getClientIp(req)?.slice(0, 128) ?? null
    const raw = req.headers['user-agent']
    const userAgent = typeof raw === 'string' ? raw.slice(0, 512) : null
    return { ip, userAgent }
  }
}
