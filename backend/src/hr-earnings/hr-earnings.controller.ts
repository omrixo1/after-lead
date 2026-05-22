import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { SuperAdminGuard } from '../common/guards/super-admin.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { CreateHrTaskRuleDto, UpdateHrTaskRuleDto } from './dto/hr-task-rule.dto'
import { ListHrEarningsDto } from './dto/list-hr-earnings.dto'
import { HrEarningsService } from './hr-earnings.service'

@Controller('hr-earnings')
@UseGuards(JwtAuthGuard)
export class HrEarningsController {
  constructor(private readonly hrEarnings: HrEarningsService) {}

  @Get('rules')
  listRules(@Req() req: { user: JwtPayloadUser }, @Query('tenantId') tenantId?: string) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.hrEarnings.listRules(t)
  }

  @Post('rules')
  @UseGuards(SuperAdminGuard)
  createRule(
    @Body() dto: CreateHrTaskRuleDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.hrEarnings.createRule(t, dto)
  }

  @Patch('rules/:id')
  @UseGuards(SuperAdminGuard)
  updateRule(
    @Param('id') id: string,
    @Body() dto: UpdateHrTaskRuleDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.hrEarnings.updateRule(t, id, dto)
  }

  @Delete('rules/:id')
  @UseGuards(SuperAdminGuard)
  removeRule(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.hrEarnings.removeRule(t, id)
  }

  @Get()
  listEarnings(
    @Req() req: { user: JwtPayloadUser },
    @Query() dto: ListHrEarningsDto,
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.hrEarnings.listEarnings(t, dto)
  }
}
