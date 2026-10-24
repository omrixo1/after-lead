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
import { AiPlan, AiProvider, PlatformRole } from '@prisma/client'
import type { Request } from 'express'
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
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
  @IsEnum(AiPlan)
  aiPlan?: AiPlan
}

@Controller('platform/ai')
@SkipTenantCheck()
@UseGuards(PlatformRoleGuard)
export class PlatformAiSettingsController {
  constructor(private readonly settings: PlatformAiSettingsService) {}

  @Get('settings')
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  getSettings() {
    return this.settings.getView()
  }

  @Get('providers')
  @PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
  providers() {
    return this.settings.providers()
  }

  @Patch('settings')
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  updateSettings(@Body() dto: UpdateAiSettingsDto, @Req() req: AuthedRequest) {
    return this.settings.update(req.user, dto, auditMetaFromRequest(req))
  }

  @Post('settings/test')
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  test(@Req() req: AuthedRequest) {
    return this.settings.testConnection(req.user, auditMetaFromRequest(req))
  }

  @Get('settings/models')
  @PlatformRoles(PlatformRole.SUPER_ADMIN)
  models(@Req() req: AuthedRequest) {
    return this.settings.listModels(req.user)
  }

  @Get('tenants')
  @PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
  tenants() {
    return this.settings.listTenantOverrides()
  }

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

  @Get('usage')
  @PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
  usage() {
    return this.settings.usageDashboard()
  }
}
