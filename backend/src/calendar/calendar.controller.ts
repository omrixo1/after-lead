import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'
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
import { PrismaService } from '../prisma/prisma.service'
import { CalendarService } from './calendar.service'
import type { CalendarTone } from './calendar.types'

type AuthedRequest = Request & { user: JwtPayloadUser }

const ALL = [
  MembershipRole.OWNER,
  MembershipRole.TENANT_ADMIN,
  MembershipRole.AGENT,
  MembershipRole.PREPARATEUR,
] as const

@Controller('calendar')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
export class CalendarController {
  constructor(
    private readonly calendar: CalendarService,
    private readonly tenantContext: TenantContextService,
    private readonly stores: StoreAccessService,
    private readonly prisma: PrismaService,
  ) {}

  @RequirePermission('calendar.view')
  @Get()
  @TenantRoles(...ALL)
  async range(
    @Req() req: AuthedRequest,
    @Query('from') fromRaw?: string,
    @Query('to') toRaw?: string,
    @Query('sources') sources?: string,
    @Query('boutiqueId') boutiqueId?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const from = fromRaw ? new Date(fromRaw) : new Date()
    const to = toRaw ? new Date(toRaw) : new Date(from.getTime() + 7 * 86400_000)
    const membership = await this.prisma.membership.findUnique({
      where: { userId_tenantId: { userId: req.user.sub, tenantId } },
      select: { id: true },
    })
    return this.calendar.getRange({
      tenantId,
      from,
      to,
      sources,
      actorUserId: req.user.sub,
      actorRole: req.user.membershipRole ?? null,
      boutiqueIds: this.stores.resolve(await this.stores.scopeForRequest(req.user, tenantId), boutiqueId) ?? null,
      membershipId: membership?.id ?? null,
    })
  }

  @RequirePermission('calendar.view')
  @Get('reminders')
  @TenantRoles(...ALL)
  async reminders(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const membership = await this.prisma.membership.findUnique({
      where: { userId_tenantId: { userId: req.user.sub, tenantId } },
      select: { id: true },
    })
    return this.calendar.pollReminders({
      tenantId,
      actorUserId: req.user.sub,
      membershipId: membership?.id ?? null,
    })
  }

  @RequirePermission('calendar.manage')
  @Post('events')
  @TenantRoles(...ALL)
  async create(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      title: string
      description?: string | null
      startAt: string
      endAt?: string | null
      allDay?: boolean
      location?: string | null
      calendar?: 'personal' | 'team'
      attendeeMembershipIds?: string[]
      reminderMinutes?: number[]
      recurrenceFreq?: 'none' | 'daily' | 'weekly' | 'monthly'
      recurrenceUntil?: string | null
      colour?: CalendarTone
      visibility?: 'private' | 'team'
      kind?: 'event' | 'task'
      boutiqueId?: string | null
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.calendar.createEvent({
      tenantId,
      actorUserId: req.user.sub,
      data: body,
    })
  }

  @RequirePermission('calendar.manage')
  @Patch('events/:id')
  @TenantRoles(...ALL)
  async update(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const isAdmin =
      req.user.membershipRole === MembershipRole.OWNER ||
      req.user.membershipRole === MembershipRole.TENANT_ADMIN
    return this.calendar.updateEvent(tenantId, id, req.user.sub, isAdmin, body as never)
  }

  @RequirePermission('calendar.manage')
  @Delete('events/:id')
  @TenantRoles(...ALL)
  async remove(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const isAdmin =
      req.user.membershipRole === MembershipRole.OWNER ||
      req.user.membershipRole === MembershipRole.TENANT_ADMIN
    return this.calendar.deleteEvent(tenantId, id, req.user.sub, isAdmin)
  }

  @RequirePermission('calendar.manage')
  @Post('events/:id/restore')
  @TenantRoles(...ALL)
  async restore(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const isAdmin =
      req.user.membershipRole === MembershipRole.OWNER ||
      req.user.membershipRole === MembershipRole.TENANT_ADMIN
    return this.calendar.restoreEvent(tenantId, id, req.user.sub, isAdmin)
  }

  @RequirePermission('calendar.view')
  @Get('holidays')
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN)
  async holidays(
    @Req() req: AuthedRequest,
    @Query('from') fromRaw?: string,
    @Query('to') toRaw?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const from = fromRaw ? new Date(fromRaw) : new Date(`${new Date().getUTCFullYear()}-01-01`)
    const to = toRaw ? new Date(toRaw) : new Date(`${new Date().getUTCFullYear()}-12-31`)
    return this.calendar.listHolidays(tenantId, from, to)
  }

  @RequirePermission('calendar.manage')
  @Post('holidays')
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN)
  async upsertHoliday(
    @Req() req: AuthedRequest,
    @Body() body: { date: string; title: string; lunar?: boolean; kind?: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.calendar.upsertHoliday(tenantId, body)
  }

  @RequirePermission('calendar.manage')
  @Delete('holidays/:id')
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN)
  async deleteHoliday(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.calendar.deleteHoliday(tenantId, id)
  }
}
