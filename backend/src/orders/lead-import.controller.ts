import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common'
import { SkipThrottle } from '@nestjs/throttler'
import { MembershipRole } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { StoreAccessService } from '../common/tenant/store-access.service'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import type { LeadImportRowInput } from './lead-import-classify'
import { LeadImportService, type LeadImportStartBody } from './lead-import.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const

@Controller('orders/lead-imports')
@SkipThrottle()
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
@TenantRoles(...ALL)
export class LeadImportController {
  constructor(
    private readonly leads: LeadImportService,
    private readonly tenantContext: TenantContextService,
    private readonly stores: StoreAccessService,
  ) {}

  @RequirePermission('orders.import_leads')
  @Post('preview')
  async preview(@Req() req: AuthedRequest, @Body() body: { rows?: LeadImportRowInput[] }) {
    this.leads.assertManager(req.user.membershipRole)
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.leads.preview(tenantId, body?.rows ?? [])
  }

  @RequirePermission('orders.import_leads')
  @Post()
  async start(@Req() req: AuthedRequest, @Body() body: LeadImportStartBody) {
    this.leads.assertManager(req.user.membershipRole)
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.leads.start(tenantId, req.user.sub, body)
  }

  @RequirePermission('orders.import_leads')
  @Get()
  async list(@Req() req: AuthedRequest) {
    this.leads.assertManager(req.user.membershipRole)
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.leads.listBatches(tenantId, { userId: req.user.sub, role: req.user.membershipRole })
  }

  @RequirePermission('orders.import_leads', 'analytics.orders')
  @Get('report')
  async report(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const scope = await this.stores.scopeForRequest(req.user, tenantId)
    const boutiqueIds = scope.all ? null : scope.boutiqueIds
    return this.leads.report(tenantId, boutiqueIds)
  }

  @RequirePermission('orders.import_leads')
  @Get(':id')
  async get(@Req() req: AuthedRequest, @Param('id') id: string) {
    this.leads.assertManager(req.user.membershipRole)
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.leads.getBatch(tenantId, id, { userId: req.user.sub, role: req.user.membershipRole })
  }

  @RequirePermission('orders.import_leads')
  @Post(':id/retry')
  async retry(@Req() req: AuthedRequest, @Param('id') id: string) {
    this.leads.assertManager(req.user.membershipRole)
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.leads.retryErrors(tenantId, req.user.sub, id)
  }

  @RequirePermission('orders.import_leads')
  @Post(':id/cancel')
  async cancel(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.leads.cancelUntouched(tenantId, req.user.sub, id, req.user.membershipRole)
  }

  @RequirePermission('orders.import_leads')
  @Post(':id/restore')
  async restore(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.leads.restoreCancelled(tenantId, req.user.sub, id, req.user.membershipRole)
  }
}
