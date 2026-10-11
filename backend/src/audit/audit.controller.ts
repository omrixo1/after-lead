import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { AuditService } from './audit.service'

// Guards: JwtAuthGuard + TenantGuard
// Journaux toujours limités au tenant du JWT (filtre userId optionnel dans le tenant).

@Controller('audit')
@UseGuards(JwtAuthGuard)
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get('logs')
  listLogs(
    @Req() req: { user: JwtPayloadUser },
    @Query('limit') limitRaw?: string,
    @Query('offset') offsetRaw?: string,
    @Query('userId') userId?: string,
    @Query('q') q?: string,
    @Query('method') method?: string,
    @Query('entityType') entityType?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    const limitParsed = Number.parseInt(limitRaw || '50', 10)
    const offsetParsed = Number.parseInt(offsetRaw || '0', 10)
    const limit = Number.isFinite(limitParsed)
      ? Math.min(200, Math.max(1, limitParsed))
      : 50
    const offset = Number.isFinite(offsetParsed)
      ? Math.max(0, offsetParsed)
      : 0

    return this.audit.listLogs({
      tenantId: resolveRequestTenantId(req.user),
      limit,
      offset,
      userId,
      q,
      method,
      entityType,
      dateFrom,
      dateTo,
    })
  }
}
