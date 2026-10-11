import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { CalendarService } from './calendar.service'
import { CreateCalendarEventDto, UpdateCalendarEventDto } from './dto/calendar-event.dto'

@Controller('calendar/events')
@UseGuards(JwtAuthGuard)
export class CalendarController {
  constructor(private readonly calendar: CalendarService) {}

  @Get()
  list(
    @Req() req: { user: JwtPayloadUser },
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('tenantId') tenantId?: string,
    @Query('archived') archived?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    const archivedFilter =
      archived === 'true' ? true : archived === 'false' ? false : undefined
    return this.calendar.list(t, { from, to }, { archived: archivedFilter })
  }

  @Post()
  create(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Body() dto: CreateCalendarEventDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.calendar.create(t, dto, req.user.sub)
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Body() dto: UpdateCalendarEventDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.calendar.update(t, id, dto)
  }

  @Delete(':id')
  remove(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.calendar.remove(t, id)
  }
}
