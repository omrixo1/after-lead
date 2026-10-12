import { Controller, Get, UseGuards } from '@nestjs/common'

import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { PlatformRoleGuard } from './guards/platform-role.guard'
import { PlatformDashboardService } from './platform-dashboard.service'

@Controller('platform/dashboard')
@SkipTenantCheck()
@UseGuards(PlatformRoleGuard)
export class PlatformDashboardController {
  constructor(private readonly dashboard: PlatformDashboardService) {}

  @Get()
  summary() {
    return this.dashboard.summary()
  }
}
