import { Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common'
import { OwnerOnly } from '../common/decorators/owner-only.decorator'
import { Throttle } from '@nestjs/throttler'
import { PlatformPermission, PlatformRole } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { Public } from '../common/decorators/public.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'

import { PlatformRoles } from './decorators/platform-roles.decorator'
import { RequirePermission } from './decorators/require-permission.decorator'
import { AcceptInvitationDto } from './dto/accept-invitation.dto'
import { CreateInvitationDto } from './dto/create-invitation.dto'
import { PermissionGuard } from './guards/permission.guard'
import { PlatformRoleGuard } from './guards/platform-role.guard'
import { auditMetaFromRequest } from './platform-audit.service'
import { PlatformInvitationService } from './platform-invitation.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

@Controller('platform')
@SkipTenantCheck()
@UseGuards(PlatformRoleGuard, PermissionGuard)
export class PlatformInvitationsController {
  constructor(private readonly invitations: PlatformInvitationService) {}

  @OwnerOnly('platform console')
  @Post('admins/invitations')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  create(@Body() dto: CreateInvitationDto, @Req() req: AuthedRequest) {
    return this.invitations.create(
      req.user,
      { email: dto.email, name: dto.name, permissions: dto.permissions },
      auditMetaFromRequest(req),
    )
  }

  @Get('admins/invitations')
  @PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
  @RequirePermission(PlatformPermission.USERS_READ)
  list(@Req() req: AuthedRequest) {
    return this.invitations.listPending(req.user, auditMetaFromRequest(req))
  }

  @OwnerOnly('platform console')
  @Delete('admins/invitations/:id')
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  revoke(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.invitations.revoke(req.user, id, auditMetaFromRequest(req))
  }

  @Public()
  @Post('invitations/accept')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  accept(@Body() dto: AcceptInvitationDto, @Req() req: Request) {
    return this.invitations.accept(dto, auditMetaFromRequest(req))
  }
}
