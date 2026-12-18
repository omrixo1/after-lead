import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'
import { PlatformPermission, PlatformRole } from '@prisma/client'
import { Throttle } from '@nestjs/throttler'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_ADMIN } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { getClientIp } from '../common/http/client-ip.util'

import { PlatformRoles } from './decorators/platform-roles.decorator'
import { RequirePermission } from './decorators/require-permission.decorator'
import { CreatePlatformTenantDto, ResetOwnerPasswordDto } from './dto/create-tenant.dto'
import { PermissionGuard } from './guards/permission.guard'
import { PlatformRoleGuard } from './guards/platform-role.guard'
import { PlatformTenantsService } from './platform-tenants.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

@Controller('platform/tenants')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_ADMIN)
@UseGuards(PlatformRoleGuard, PermissionGuard)
@PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
export class PlatformTenantsController {
  constructor(private readonly tenants: PlatformTenantsService) {}

  @Get()
  @RequirePermission(PlatformPermission.TENANTS_READ)
  list() {
    return this.tenants.list()
  }

  @Get(':id')
  @RequirePermission(PlatformPermission.TENANTS_READ)
  get(@Param('id') id: string) {
    return this.tenants.get(id)
  }

  @Get(':id/members')
  @RequirePermission(PlatformPermission.TENANTS_READ)
  members(@Param('id') id: string) {
    return this.tenants.members(id)
  }

  @Get(':id/invitations')
  @RequirePermission(PlatformPermission.TENANTS_READ)
  invitations(@Param('id') id: string) {
    return this.tenants.listInvitations(id)
  }

  @Post(':id/invitations/:invitationId/resend')
  @RequirePermission(PlatformPermission.TENANTS_MANAGE)
  resendInvitation(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('invitationId') invitationId: string,
  ) {
    return this.tenants.resendInvitation(req.user, id, invitationId, this.meta(req))
  }

  @Post(':id/invitations/:invitationId/revoke')
  @RequirePermission(PlatformPermission.TENANTS_MANAGE)
  revokeInvitation(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('invitationId') invitationId: string,
  ) {
    return this.tenants.revokeInvitation(req.user, id, invitationId, this.meta(req))
  }

  @Get(':id/connections')
  @RequirePermission(PlatformPermission.TENANTS_READ)
  connections(@Param('id') id: string) {
    return this.tenants.listConnections(id)
  }

  @Get(':id/activity')
  @RequirePermission(PlatformPermission.AUDIT_READ)
  activity(
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.tenants.activity(id, page ? Number(page) : 1, pageSize ? Number(pageSize) : 25)
  }

  @Post()
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  @RequirePermission(PlatformPermission.TENANTS_MANAGE)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  create(@Req() req: AuthedRequest, @Body() dto: CreatePlatformTenantDto) {
    return this.tenants.create(req.user, dto, this.meta(req))
  }

  @Post(':id/owner/reset-password')
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  @RequirePermission(PlatformPermission.USERS_MANAGE)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  resetOwnerPassword(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() dto: ResetOwnerPasswordDto,
  ) {
    return this.tenants.resetOwnerPassword(req.user, id, dto.password, this.meta(req))
  }

  @Post(':id/members/:membershipId/disable')
  @RequirePermission(PlatformPermission.USERS_MANAGE)
  disableMember(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('membershipId') membershipId: string,
  ) {
    return this.tenants.setMemberDisabled(req.user, id, membershipId, true, this.meta(req))
  }

  @Post(':id/members/:membershipId/enable')
  @RequirePermission(PlatformPermission.USERS_MANAGE)
  enableMember(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('membershipId') membershipId: string,
  ) {
    return this.tenants.setMemberDisabled(req.user, id, membershipId, false, this.meta(req))
  }

  private meta(req: Request) {
    const ip = getClientIp(req)?.slice(0, 128) ?? null
    const raw = req.headers['user-agent']
    const userAgent = typeof raw === 'string' ? raw.slice(0, 512) : null
    return { ip, userAgent }
  }
}
