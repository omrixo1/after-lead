import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common'
import { ConnectionRequestStatus } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_ADMIN } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { ConnectionRequestsService } from './core/connection-requests.service'
import { NotificationsService } from './core/notifications.service'
import { SuperAdminOrTenantsManageGuard } from './guards/super-admin-or-tenants-manage.guard'

type AuthedRequest = Request & { user: JwtPayloadUser }

@Controller('platform/apps')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_ADMIN)
@UseGuards(SuperAdminOrTenantsManageGuard)
export class PlatformConnectionRequestsController {
  constructor(
    private readonly requests: ConnectionRequestsService,
    private readonly notifications: NotificationsService,
  ) {}

  @Get('requests/count')
  async openCount() {
    return { count: await this.requests.countOpen() }
  }

  @Get('requests')
  list(@Query('status') status?: string) {
    const parsed =
      status && Object.values(ConnectionRequestStatus).includes(status as ConnectionRequestStatus)
        ? (status as ConnectionRequestStatus)
        : undefined
    return this.requests.listAdmin(parsed ? { status: parsed } : undefined)
  }

  @Get('requests/:id')
  getOne(@Param('id') id: string) {
    return this.requests.getAdmin(id)
  }

  @Post('requests/:id/in-progress')
  markInProgress(@Param('id') id: string) {
    return this.requests.markInProgress(id)
  }

  @Post('requests/:id/reject')
  reject(@Param('id') id: string, @Body() body: { reason?: string }) {
    return this.requests.reject(id, body?.reason)
  }

  @Post('requests/:id/register')
  register(
    @Param('id') id: string,
    @Body()
    body: {
      clientId: string
      clientSecret: string
      name?: string
      protectedCustomerDataRequested?: boolean
    },
  ) {
    return this.requests.registerFromRequest(id, body)
  }

  @Post('requests/:id/regenerate-install-link')
  regenerateInstallLink(@Param('id') id: string) {
    return this.requests.regenerateInstallLink(id)
  }

  @Get('setup-meta/shopify')
  setupMeta() {
    return this.requests.shopifySetupMeta()
  }

  @Get('notifications')
  async listNotifications(@Req() req: AuthedRequest) {
    const [items, unread] = await Promise.all([
      this.notifications.listForUser(req.user.sub, 'admin'),
      this.notifications.unreadCount(req.user.sub, 'admin'),
    ])
    return { items, unread }
  }

  @Post('notifications/:id/read')
  markRead(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.notifications.markRead(req.user.sub, id)
  }
}
