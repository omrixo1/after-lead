import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common'
import { MembershipRole } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { Public } from '../common/decorators/public.decorator'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { getClientIp } from '../common/http/client-ip.util'

import {
  AcceptTenantInvitationDto,
  CreateTenantInvitationDto,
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
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN)
  @Get()
  async list(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.list(tenantId)
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN)
  @Post('invitations')
  async invite(@Req() req: AuthedRequest, @Body() dto: CreateTenantInvitationDto) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.invite(req.user, tenantId, dto, this.meta(req))
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN)
  @Delete('invitations/:id')
  async revoke(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.revokeInvitation(req.user, tenantId, id, this.meta(req))
  }

  @Public()
  @Post('invitations/accept')
  accept(@Req() req: Request, @Body() dto: AcceptTenantInvitationDto) {
    return this.team.accept(dto, this.meta(req))
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN)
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
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN)
  @Post(':membershipId/disable')
  async disable(@Req() req: AuthedRequest, @Param('membershipId') membershipId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.team.setDisabled(req.user, tenantId, membershipId, true, this.meta(req))
  }

  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN)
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
