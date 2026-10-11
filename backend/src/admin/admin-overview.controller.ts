import { Controller, Get, UseGuards } from '@nestjs/common'

import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { SuperAdminGuard } from '../common/guards/super-admin.guard'

import { AdminOverviewService } from './admin-overview.service'

@Controller('admin/overview')
@SkipTenantCheck()
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class AdminOverviewController {
  constructor(private readonly overview: AdminOverviewService) {}

  @Get()
  get() {
    return this.overview.getOverview()
  }
}
