import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common'
import { OwnerOnly } from '../common/decorators/owner-only.decorator'
import { AiPlan, AiProvider, PlatformRole } from '@prisma/client'
import type { Request } from 'express'
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateIf,
} from 'class-validator'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { PlatformRoles } from '../platform-admin/decorators/platform-roles.decorator'
import { PlatformRoleGuard } from '../platform-admin/guards/platform-role.guard'
import { auditMetaFromRequest } from '../platform-admin/platform-audit.service'
import { PlatformAiSettingsService } from './platform-ai-settings.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

class UpdateAiSettingsDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean

  @IsOptional()
  @IsBoolean()
  featureAssistant?: boolean

  @IsOptional()
  @IsBoolean()
  featureBuilder?: boolean

  @IsOptional()
  @IsBoolean()
  featureInsights?: boolean

  @IsOptional()
  @IsEnum(AiProvider)
  primaryProvider?: AiProvider

  /** Write-only — omit to keep existing. */
  @IsOptional()
  @IsString()
  primaryApiKey?: string

  @IsOptional()
  @IsBoolean()
  clearPrimaryApiKey?: boolean

  @IsOptional()
  @IsString()
  primaryModel?: string

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(2)
  temperature?: number

  @IsOptional()
  @IsInt()
  @Min(256)
  @Max(16_384)
  maxOutputTokens?: number

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsEnum(AiProvider)
  fallbackProvider?: AiProvider | null

  @IsOptional()
  @IsString()
  fallbackApiKey?: string

  @IsOptional()
  @IsBoolean()
  clearFallbackApiKey?: boolean

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  fallbackModel?: string | null

  @IsOptional()
  @IsInt()
  @Min(1000)
  defaultDailyTokensPerUser?: number
}

class TenantOverrideDto {
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsBoolean()
  enabled?: boolean | null

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(1)
  monthlyMessageQuota?: number | null

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(1000)
  monthlyTokenQuota?: number | null

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(1000)
  dailyTokensPerUser?: number | null

  @IsOptional()
  @IsEnum(AiPlan)
  aiPlan?: AiPlan
}

class QuotaDefaultsDto {
  @IsOptional()
  @IsInt()
  @Min(1000)
  defaultDailyTokensPerUser?: number

  @IsOptional()
  @IsObject()
  planQuotaDefaults?: Partial<
    Record<
      'FREE' | 'GROWTH' | 'SCALE',
      {
        dailyTokensPerUser?: number
        monthlyTokens?: number
        monthlyMessages?: number
      }
    >
  >
}

class UserDailyOverrideDto {
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(1000)
  dailyTokenQuota!: number | null
}

class UnblockTodayDto {
  @IsOptional()
  @IsInt()
  @Min(1000)
  extraTokens?: number
}

class BulkDailyDto {
  @IsInt()
  @Min(1000)
  dailyTokensPerUser!: number
}

@Controller('platform/ai')
@SkipTenantCheck()
@UseGuards(PlatformRoleGuard)
export class PlatformAiSettingsController {
  constructor(private readonly settings: PlatformAiSettingsService) {}

  @OwnerOnly('platform console')
  @Get('settings')
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  getSettings() {
    return this.settings.getView()
  }

  @OwnerOnly('platform console')
  @Get('providers')
  @PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
  providers() {
    return this.settings.providers()
  }

  @OwnerOnly('platform console')
  @Patch('settings')
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  updateSettings(@Body() dto: UpdateAiSettingsDto, @Req() req: AuthedRequest) {
    return this.settings.update(req.user, dto, auditMetaFromRequest(req))
  }

  @OwnerOnly('platform console')
  @Post('settings/test')
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  test(@Req() req: AuthedRequest) {
    return this.settings.testConnection(req.user, auditMetaFromRequest(req))
  }

  @OwnerOnly('platform console')
  @Get('settings/models')
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  models(@Req() req: AuthedRequest) {
    return this.settings.listModels(req.user)
  }

  @OwnerOnly('platform console')
  @Get('tenants')
  @PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
  tenants() {
    return this.settings.listTenantOverrides()
  }

  @OwnerOnly('platform console')
  @Patch('tenants/:tenantId')
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  patchTenant(
    @Param('tenantId') tenantId: string,
    @Body() dto: TenantOverrideDto,
    @Req() req: AuthedRequest,
  ) {
    return this.settings.upsertTenantOverride(
      req.user,
      tenantId,
      dto,
      auditMetaFromRequest(req),
    )
  }

  @OwnerOnly('platform console')
  @Get('usage')
  @PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
  usage() {
    return this.settings.usageDashboard()
  }

  @OwnerOnly('platform console')
  @Get('quotas')
  @PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
  async getQuotas() {
    const view = await this.settings.getView()
    return view.quotas
  }

  @OwnerOnly('platform console')
  @Patch('quotas')
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  patchQuotas(@Body() dto: QuotaDefaultsDto, @Req() req: AuthedRequest) {
    return this.settings.updateQuotaDefaults(
      req.user,
      dto,
      auditMetaFromRequest(req),
    )
  }

  @OwnerOnly('platform console')
  @Get('tenants/:tenantId/detail')
  @PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
  tenantDetail(@Param('tenantId') tenantId: string) {
    return this.settings.tenantQuotaDetail(tenantId)
  }

  @OwnerOnly('platform console')
  @Patch('tenants/:tenantId/users/:userId')
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  patchUserQuota(
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
    @Body() dto: UserDailyOverrideDto,
    @Req() req: AuthedRequest,
  ) {
    return this.settings.setUserDailyOverride(
      req.user,
      tenantId,
      userId,
      dto.dailyTokenQuota,
      auditMetaFromRequest(req),
    )
  }

  @OwnerOnly('platform console')
  @Post('tenants/:tenantId/users/:userId/unblock-today')
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  unblockToday(
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
    @Body() dto: UnblockTodayDto,
    @Req() req: AuthedRequest,
  ) {
    return this.settings.unblockUserToday(
      req.user,
      tenantId,
      userId,
      dto.extraTokens ?? 50_000,
      auditMetaFromRequest(req),
    )
  }

  @OwnerOnly('platform console')
  @Post('tenants/:tenantId/bulk-daily')
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  bulkDaily(
    @Param('tenantId') tenantId: string,
    @Body() dto: BulkDailyDto,
    @Req() req: AuthedRequest,
  ) {
    return this.settings.bulkSetDailyLimit(
      req.user,
      tenantId,
      dto.dailyTokensPerUser,
      auditMetaFromRequest(req),
    )
  }
}
