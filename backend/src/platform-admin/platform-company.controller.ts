import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common'
import { PlatformRole } from '@prisma/client'

import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'

import { PlatformRoles } from './decorators/platform-roles.decorator'
import { UpdatePlatformCompanyDto } from './dto/update-platform-company.dto'
import { PlatformRoleGuard } from './guards/platform-role.guard'
import { PlatformCompanyService } from './platform-company.service'

@Controller('platform/company')
@SkipTenantCheck()
@UseGuards(PlatformRoleGuard)
@PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
export class PlatformCompanyController {
  constructor(private readonly company: PlatformCompanyService) {}

  @Get()
  get() {
    return this.company.get()
  }

  @Patch()
  update(@Body() dto: UpdatePlatformCompanyDto) {
    return this.company.update(dto)
  }
}
