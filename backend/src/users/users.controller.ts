import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { SuperAdminGuard } from '../common/guards/super-admin.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { CreateAdminDto } from './dto/create-admin.dto'
import { UpdateAdminDto } from './dto/update-admin.dto'
import { UpdateUserRolesDto } from './dto/update-user-roles.dto'
import { UsersService } from './users.service'

// Guards: JwtAuthGuard + TenantGuard
// SuperAdminGuard = propriétaire du tenant (gestion équipe), pas accès cross-tenant.

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @UseGuards(SuperAdminGuard)
  list(@Req() req: { user: JwtPayloadUser }) {
    return this.users.listAdmins(resolveRequestTenantId(req.user))
  }

  @Post('admins')
  @UseGuards(SuperAdminGuard)
  createAdmin(
    @Body() dto: CreateAdminDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    return this.users.createAdmin(dto, req.user.sub)
  }

  @Patch('admins/:id')
  @UseGuards(SuperAdminGuard)
  updateAdmin(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAdminDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    return this.users.updateAdmin(id, dto, resolveRequestTenantId(req.user))
  }

  @Delete('admins/:id')
  @UseGuards(SuperAdminGuard)
  deleteAdmin(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: { user: JwtPayloadUser },
  ) {
    return this.users.deleteAdmin(id, resolveRequestTenantId(req.user))
  }

  @Patch(':id/roles')
  @UseGuards(SuperAdminGuard)
  setRoles(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserRolesDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    return this.users.setRoles(id, dto, resolveRequestTenantId(req.user))
  }
}
