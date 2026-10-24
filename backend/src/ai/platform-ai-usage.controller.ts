import { Controller, Get, UseGuards } from '@nestjs/common'

import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { PlatformRoleGuard } from '../platform-admin/guards/platform-role.guard'
import { PlatformAiUsageService } from './platform-ai-usage.service'

@Controller('platform/ai-usage')
@SkipTenantCheck()
@UseGuards(PlatformRoleGuard)
export class PlatformAiUsageController {
  constructor(private readonly usage: PlatformAiUsageService) {}

  @Get()
  summary() {
    return this.usage.summary()
  }
}
