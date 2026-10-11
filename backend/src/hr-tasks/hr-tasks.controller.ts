import {
  Body,
  Controller,
  Delete,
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

import { CreateHrTaskDto } from './dto/create-hr-task.dto'
import { UpdateHrTaskDto } from './dto/update-hr-task.dto'
import { HrTasksService } from './hr-tasks.service'

// Guards: JwtAuthGuard + TenantGuard
// All endpoints scoped by req.user.tenantId

@Controller('hr-tasks')
@UseGuards(JwtAuthGuard)
export class HrTasksController {
  constructor(private readonly hrTasks: HrTasksService) {}

  @Get()
  list(@Req() req: { user: JwtPayloadUser }, @Query('tenantId') tenantId?: string) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.hrTasks.list(t)
  }

  @Post()
  @UseGuards(SuperAdminGuard)
  create(
    @Body() dto: CreateHrTaskDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.hrTasks.create(t, dto)
  }

  @Patch(':id')
  @UseGuards(SuperAdminGuard)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateHrTaskDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.hrTasks.update(t, id, dto)
  }

  @Delete(':id')
  @UseGuards(SuperAdminGuard)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.hrTasks.remove(t, id)
  }
}
