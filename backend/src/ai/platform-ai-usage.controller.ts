import { Controller, Get, UseGuards } from '@nestjs/common'
import { OwnerOnly } from '../common/decorators/owner-only.decorator'
import { PlatformRole } from '@prisma/client'

import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { PlatformRoles } from '../platform-admin/decorators/platform-roles.decorator'
import { PlatformRoleGuard } from '../platform-admin/guards/platform-role.guard'
import { PlatformAiUsageService } from './platform-ai-usage.service'

/** @deprecated Prefer GET /platform/ai/usage — conservé pour le dashboard existant. */
@Controller('platform/ai-usage')
@SkipTenantCheck()
@UseGuards(PlatformRoleGuard)
export class PlatformAiUsageController {
  constructor(private readonly usage: PlatformAiUsageService) {}

  @OwnerOnly('platform console')
  @Get()
  @PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
  summary() {
    return this.usage.summary()
  }
}
