import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common'
import { OwnerOnly } from '../../common/decorators/owner-only.decorator'
import { PlatformRole } from '@prisma/client'
import {
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
} from 'class-validator'

import { SkipTenantCheck } from '../../common/decorators/skip-tenant.decorator'
import { PlatformRoles } from '../../platform-admin/decorators/platform-roles.decorator'
import { PlatformRoleGuard } from '../../platform-admin/guards/platform-role.guard'
import { AiIntentsService } from './ai-intents.service'

class PatchIntentDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean

  @IsOptional()
  @IsObject()
  patterns?: Record<string, string[]>

  @IsOptional()
  @IsObject()
  answer?: Record<string, string>

  @IsOptional()
  @IsObject()
  template?: Record<string, string>
}

@Controller('platform/ai/intents')
@SkipTenantCheck()
@UseGuards(PlatformRoleGuard)
export class PlatformAiIntentsController {
  constructor(private readonly intents: AiIntentsService) {}

  @OwnerOnly('platform console')
  @Get()
  @PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
  list() {
    return this.intents.adminList()
  }

  @OwnerOnly('platform console')
  @Get('unmatched')
  @PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
  unmatched(@Query('limit') limit?: string) {
    return this.intents.topUnmatched(limit ? Number(limit) : 40)
  }

  @OwnerOnly('platform console')
  @Patch(':intentId')
  @PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
  patch(@Param('intentId') intentId: string, @Body() body: PatchIntentDto) {
    return this.intents.adminPatch(intentId, {
      enabled: body.enabled,
      patterns: body.patterns as never,
      answer: body.answer as never,
      template: body.template as never,
    })
  }

  @OwnerOnly('platform console')
  @Get(':intentId')
  @PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
  async one(@Param('intentId') intentId: string) {
    const all = await this.intents.adminList()
    const row = all.intents.find((i) => i.id === intentId)
    if (!row) return { error: 'not_found' }
    return row
  }
}
