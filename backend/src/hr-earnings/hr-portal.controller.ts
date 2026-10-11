import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { SuperAdminGuard } from '../common/guards/super-admin.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { CreateHrTaskRuleDto, UpdateHrTaskRuleDto } from './dto/hr-task-rule.dto'
import { MarkHrEarningsPaidDto } from './dto/mark-hr-earnings-paid.dto'
import { HrEarningsService } from './hr-earnings.service'

/** Routes alias `/hr/*` (spec produit) — délègue au même service que `/hr-earnings`. */
@Controller('hr')
@UseGuards(JwtAuthGuard)
export class HrPortalController {
  constructor(private readonly hrEarnings: HrEarningsService) {}

  @Get('tenants')
  @UseGuards(SuperAdminGuard)
  listTenantsForHr(@Req() req: { user: JwtPayloadUser }) {
    return this.hrEarnings.listTenantsForRequester(resolveRequestTenantId(req.user))
  }

  @Get('task-rules')
  listTaskRules(@Req() req: { user: JwtPayloadUser }, @Query('tenantId') tenantId?: string) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.hrEarnings.listRules(t)
  }

  @Post('task-rules')
  @UseGuards(SuperAdminGuard)
  createTaskRule(
    @Body() dto: CreateHrTaskRuleDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.hrEarnings.createRule(t, dto)
  }

  @Patch('task-rules/:id')
  @UseGuards(SuperAdminGuard)
  patchTaskRule(
    @Param('id') id: string,
    @Body() dto: UpdateHrTaskRuleDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.hrEarnings.updateRule(t, id, dto)
  }

  @Get('team-performance')
  @UseGuards(SuperAdminGuard)
  teamPerformance(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.hrEarnings.teamPerformance(t, from, to)
  }

  @Get('user-performance/:userId')
  @UseGuards(SuperAdminGuard)
  userPerformance(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.hrEarnings.userPerformance(t, userId, from, to)
  }

  @Patch('earnings/mark-paid')
  @UseGuards(SuperAdminGuard)
  markPaid(
    @Body() dto: MarkHrEarningsPaidDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.hrEarnings.markEarningsPaid(t, dto)
  }
}
