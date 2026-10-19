import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { AutomationEngine } from './automation.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

@Controller('automations')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN)
export class AutomationController {
  constructor(
    private readonly automations: AutomationEngine,
    private readonly tenantContext: TenantContextService,
  ) {}

  @Get()
  async list(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.automations.list(tenantId)
  }

  @Post('templates')
  async templates(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.automations.installTemplates(tenantId)
  }

  @Post(':id/dry-run')
  async dryRun(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.automations.dryRun(tenantId, id)
  }

  @Patch(':id')
  async update(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: { enabled?: boolean }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.automations.setEnabled(tenantId, id, Boolean(body.enabled))
  }
}
