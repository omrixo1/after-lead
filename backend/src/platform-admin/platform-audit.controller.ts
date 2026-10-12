import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common'
import { PlatformPermission, PlatformRole } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'

import { PlatformRoles } from './decorators/platform-roles.decorator'
import { RequirePermission } from './decorators/require-permission.decorator'
import { ListAuditLogsDto } from './dto/list-audit-logs.dto'
import { PermissionGuard } from './guards/permission.guard'
import { PlatformRoleGuard } from './guards/platform-role.guard'
import { auditMetaFromRequest, PlatformAuditService } from './platform-audit.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

@Controller('platform/audit-logs')
@SkipTenantCheck()
@UseGuards(PlatformRoleGuard, PermissionGuard)
export class PlatformAuditController {
  constructor(private readonly audit: PlatformAuditService) {}

  @Get()
  @PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
  @RequirePermission(PlatformPermission.AUDIT_READ)
  async list(@Query() query: ListAuditLogsDto, @Req() req: AuthedRequest) {
    const page = await this.audit.list(query)
    await this.audit.record({
      actorUserId: req.user.sub,
      action: 'PLATFORM_AUDIT_LOGS_LISTED',
      targetType: 'AuditLog',
      metadata: {
        actorUserId: query.actorUserId ?? null,
        action: query.action ?? null,
        from: query.from ?? null,
        to: query.to ?? null,
      },
      ...auditMetaFromRequest(req),
      description: 'Consultation du journal d’audit',
    })
    return page
  }
}
