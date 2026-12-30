import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common'
import { OwnerOnly } from '../common/decorators/owner-only.decorator'
import { PlatformPermission, PlatformRole } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'

import { PlatformRoles } from './decorators/platform-roles.decorator'
import { RequirePermission } from './decorators/require-permission.decorator'
import { CreatePlatformUserDto } from './dto/create-platform-user.dto'
import { ReplacePermissionsDto } from './dto/replace-permissions.dto'
import { PermissionGuard } from './guards/permission.guard'
import { PlatformRoleGuard } from './guards/platform-role.guard'
import { auditMetaFromRequest } from './platform-audit.service'
import { PlatformAdminService } from './platform-admin.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

@Controller('platform/admins')
@SkipTenantCheck()
@UseGuards(PlatformRoleGuard, PermissionGuard)
export class PlatformAdminsController {
  constructor(private readonly admins: PlatformAdminService) {}

  @Get()
  @PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
  @RequirePermission(PlatformPermission.USERS_READ)
  list(@Req() req: AuthedRequest) {
    return this.admins.list(req.user, auditMetaFromRequest(req))
  }

  @OwnerOnly('platform console')
  @Post()
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  create(@Body() dto: CreatePlatformUserDto, @Req() req: AuthedRequest) {
    return this.admins.createWithPassword(
      req.user,
      { email: dto.email, name: dto.name, password: dto.password, phone: dto.phone, permissions: dto.permissions },
      auditMetaFromRequest(req),
    )
  }

  @OwnerOnly('platform console')
  @Patch(':id/permissions')
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  replacePermissions(@Param('id') id: string, @Body() dto: ReplacePermissionsDto, @Req() req: AuthedRequest) {
    return this.admins.replacePermissions(req.user, id, dto.permissions, auditMetaFromRequest(req))
  }

  @OwnerOnly('platform console')
  @Post(':id/disable')
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  disable(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.admins.disable(req.user, id, auditMetaFromRequest(req))
  }

  @OwnerOnly('platform console')
  @Post(':id/enable')
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  enable(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.admins.enable(req.user, id, auditMetaFromRequest(req))
  }
}
