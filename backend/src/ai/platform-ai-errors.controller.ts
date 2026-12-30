import { Controller, Get, Query, UseGuards } from '@nestjs/common'
import { OwnerOnly } from '../common/decorators/owner-only.decorator'
import { PlatformRole } from '@prisma/client'
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator'
import { Type } from 'class-transformer'

import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { PlatformRoles } from '../platform-admin/decorators/platform-roles.decorator'
import { PlatformRoleGuard } from '../platform-admin/guards/platform-role.guard'
import { AiErrorLogService } from './ai-error-log.service'

class ListAiErrorsQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number

  @IsOptional()
  @IsString()
  code?: string

  @IsOptional()
  @IsString()
  tenantId?: string

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(720)
  sinceHours?: number
}

@Controller('platform/ai/errors')
@SkipTenantCheck()
@UseGuards(PlatformRoleGuard)
export class PlatformAiErrorsController {
  constructor(private readonly errors: AiErrorLogService) {}

  @OwnerOnly('platform console')
  @Get()
  @PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
  list(@Query() query: ListAiErrorsQuery) {
    return this.errors.list({
      limit: query.limit,
      code: query.code,
      tenantId: query.tenantId,
      sinceHours: query.sinceHours,
    })
  }
}
