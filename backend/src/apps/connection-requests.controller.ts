import { Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { MembershipRole } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { ConnectionRequestsService } from './core/connection-requests.service'
import { NotificationsService } from './core/notifications.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

const MANAGE_APPS = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN] as const

@Controller('apps')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
export class ConnectionRequestsController {
  constructor(
    private readonly requests: ConnectionRequestsService,
    private readonly notifications: NotificationsService,
    private readonly tenantContext: TenantContextService,
  ) {}

  @RequirePermission('settings.brands')
  @Get('connection-states')
  async connectionStates(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.requests.catalogStates(tenantId)
  }

  @RequirePermission('settings.brands')
  @Get('notifications')
  async listNotifications(@Req() req: AuthedRequest) {
    const [items, unread] = await Promise.all([
      this.notifications.listForUser(req.user.sub, 'app'),
      this.notifications.unreadCount(req.user.sub, 'app'),
    ])
    return { items, unread }
  }

  @RequirePermission('settings.brands')
  @Post('notifications/:id/read')
  markRead(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.notifications.markRead(req.user.sub, id)
  }

  @RequirePermission('home.view', 'settings.brands')
  @Get(':provider/request')
  async getRequest(@Req() req: AuthedRequest, @Param('provider') provider: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.requests.merchantView(tenantId, provider)
  }

  @UseGuards(TenantRoleGuard)
  @TenantRoles(...MANAGE_APPS)
  @RequirePermission('settings.brands')
  @Post(':provider/request')
  async createRequest(
    @Req() req: AuthedRequest,
    @Param('provider') provider: string,
    @Body()
    body: {
      externalAccountId?: string
      shop?: string
      contactPhone?: string
      acknowledgeLookalike?: boolean
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.requests.createRequest({
      tenantId,
      userId: req.user.sub,
      provider,
      externalAccountId: body.externalAccountId || body.shop || '',
      contactPhone: body.contactPhone,
      acknowledgeLookalike: body.acknowledgeLookalike === true,
    })
  }

  @UseGuards(TenantRoleGuard)
  @TenantRoles(...MANAGE_APPS)
  @RequirePermission('settings.brands')
  @Delete(':provider/request')
  async cancelRequest(@Req() req: AuthedRequest, @Param('provider') provider: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.requests.cancelRequest(tenantId, provider, req.user.sub)
  }
}
