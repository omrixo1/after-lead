import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { MembershipRole } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { StoreAccessService } from '../common/tenant/store-access.service'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { SalesChannelsService } from './sales-channels.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

const MANAGERS = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN] as const
const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const

@Controller('sales-channels')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
export class SalesChannelsController {
  constructor(
    private readonly channels: SalesChannelsService,
    private readonly tenantContext: TenantContextService,
    private readonly stores: StoreAccessService,
  ) {}

  // ── Boutiques ────────────────────────────────────────────────────────────

  @RequirePermission('settings.brands')
  @Get('boutiques')
  @TenantRoles(...MANAGERS)
  async boutiques(@Req() req: AuthedRequest) {
    return this.channels.listBoutiques(await this.tenantContext.resolveTenantId(req.user))
  }

  @RequirePermission('settings.brands')
  @Post('boutiques')
  @TenantRoles(...MANAGERS)
  async createBoutique(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.channels.createBoutique(tenantId, body as never)
  }

  @RequirePermission('settings.brands')
  @Patch('boutiques/:id')
  @TenantRoles(...MANAGERS)
  async updateBoutique(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.channels.updateBoutique(tenantId, id, body as never)
  }

  @RequirePermission('settings.brands')
  @Post('boutiques/:id/default')
  @TenantRoles(...MANAGERS)
  async defaultBoutique(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.channels.setDefaultBoutique(tenantId, id)
  }

  @RequirePermission('settings.brands_delete')
  @Delete('boutiques/:id')
  @TenantRoles(...MANAGERS)
  async deleteBoutique(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.channels.deleteBoutique(tenantId, id)
  }

  // ── Canaux de vente ──────────────────────────────────────────────────────

  @RequirePermission('settings.brands')
  @Get('channels')
  @TenantRoles(...MANAGERS)
  async channelsList(@Req() req: AuthedRequest, @Query('archived') archived?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.channels.listChannels(tenantId, { archivedOnly: archived === 'only' })
  }

  @RequirePermission('settings.brands')
  @Post('channels')
  @TenantRoles(...MANAGERS)
  async createChannel(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.channels.createChannel(tenantId, body as never)
  }

  @RequirePermission('settings.brands')
  @Patch('channels/:id')
  @TenantRoles(...MANAGERS)
  async updateChannel(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.channels.updateChannel(tenantId, id, body as never)
  }

  /** Preview (`dryRun: true`) or run « Séparer en boutique dédiée » for a multi-channel boutique. */
  @RequirePermission('settings.brands')
  @Post('channels/:id/separate')
  @TenantRoles(...MANAGERS)
  async separateChannel(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.channels.separateChannel(tenantId, id, body as never, {
      userId: req.user.sub,
      email: req.user.email,
    })
  }

  @RequirePermission('settings.brands')
  @Post('channels/:id/default')
  @TenantRoles(...MANAGERS)
  async defaultChannel(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.channels.setDefaultChannel(tenantId, id)
  }

  @RequirePermission('settings.brands')
  @Delete('channels/:id')
  @TenantRoles(...MANAGERS)
  async deleteChannel(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.channels.deleteChannel(tenantId, id, body as never, {
      userId: req.user.sub,
      email: req.user.email,
    })
  }

  @RequirePermission('settings.brands')
  @Post('channels/:id/restore')
  @TenantRoles(...MANAGERS)
  async restoreChannel(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.channels.restoreChannel(tenantId, id, {
      userId: req.user.sub,
      email: req.user.email,
    })
  }

  @RequirePermission('settings.brands')
  @Get('channels/:id/overview')
  @TenantRoles(...MANAGERS)
  async channelOverview(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.channels.channelOverview(tenantId, id)
  }

  // ── Options (filtres + création manuelle) ────────────────────────────────

  @RequirePermission('home.view', 'orders.view', 'orders.view_assigned', 'confirmation.view', 'confirmation.view_assigned', 'settings.brands')
  @Get('options')
  @TenantRoles(...ALL)
  async options(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const scope = await this.stores.scopeForRequest(req.user, tenantId)
    return this.channels.listOptions(tenantId, scope.all ? undefined : { boutiqueIds: scope.boutiqueIds })
  }
}
