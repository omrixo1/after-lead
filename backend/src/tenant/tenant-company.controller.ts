import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { UpdateTenantCompanyDto } from './dto/update-tenant-company.dto'
import { TenantCompanyService } from './tenant-company.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

@Controller('company')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
export class TenantCompanyController {
  constructor(
    private readonly company: TenantCompanyService,
    private readonly tenantContext: TenantContextService,
  ) {}

  @RequirePermission('home.view')
  @Get()
  @TenantRoles(
    MembershipRole.OWNER,
    MembershipRole.TENANT_ADMIN,
    MembershipRole.AGENT,
  )
  async get(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.company.get(tenantId)
  }

  @Patch()
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
  @RequirePermission('settings.company')
  async patch(@Req() req: AuthedRequest, @Body() body: UpdateTenantCompanyDto) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.company.patch(tenantId, body, req.user.membershipRole!)
  }
}
