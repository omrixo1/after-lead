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

import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { SuperAdminGuard } from '../common/guards/super-admin.guard'
import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'

import { CreateAdminDto } from './dto/create-admin.dto'
import { UpdateAdminDto } from './dto/update-admin.dto'
import { UpdateUserRolesDto } from './dto/update-user-roles.dto'
import { UsersService } from './users.service'

// Guards: JwtAuthGuard + TenantGuard
// Routes admin : SuperAdminGuard ; création/màj admins avec contrôle métier côté service.

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @UseGuards(SuperAdminGuard)
  list() {
    return this.users.listAdmins()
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
  ) {
    return this.users.updateAdmin(id, dto)
  }

  @Delete('admins/:id')
  @UseGuards(SuperAdminGuard)
  deleteAdmin(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.deleteAdmin(id)
  }

  @Patch(':id/roles')
  @UseGuards(SuperAdminGuard)
  setRoles(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserRolesDto,
  ) {
    return this.users.setRoles(id, dto)
  }
}
