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

import { CreateRoleDto } from './dto/create-role.dto'
import { UpdateRoleDto } from './dto/update-role.dto'
import { RolesService } from './roles.service'

// Guards: JwtAuthGuard + TenantGuard
// All endpoints scoped by req.user.tenantId

@Controller('roles')
@UseGuards(JwtAuthGuard)
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  /** Liste des postes / rôles — affectation employés. */
  @Get()
  list(@Req() req: { user: JwtPayloadUser }, @Query('tenantId') tenantId?: string) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.roles.list(t)
  }

  @Post()
  @UseGuards(SuperAdminGuard)
  create(
    @Body() dto: CreateRoleDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.roles.create(t, dto)
  }

  @Patch(':id')
  @UseGuards(SuperAdminGuard)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.roles.update(t, id, dto)
  }

  @Delete(':id')
  @UseGuards(SuperAdminGuard)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.roles.remove(t, id)
  }
}
