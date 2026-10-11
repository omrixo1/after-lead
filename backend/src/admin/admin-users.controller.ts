import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { SuperAdminGuard } from '../common/guards/super-admin.guard'

import { AdminUsersService } from './admin-users.service'
import { AdjustUserWalletDto } from './dto/adjust-user-wallet.dto'
import { UpdatePlatformUserDto } from './dto/update-platform-user.dto'

@Controller('admin/users')
@SkipTenantCheck()
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  list() {
    return this.users.listPlatformUsers()
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePlatformUserDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    return this.users.updatePlatformUser(id, dto, req.user)
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: { user: JwtPayloadUser },
  ) {
    return this.users.deletePlatformUser(id, req.user)
  }

  @Post(':id/revoke-sessions')
  @HttpCode(HttpStatus.OK)
  revokeSessions(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.revokeUserSessions(id)
  }

  @Get(':id/wallet')
  wallet(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.getUserWalletSummary(id)
  }

  @Post(':id/wallet/transactions')
  @HttpCode(HttpStatus.CREATED)
  adjustWallet(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdjustUserWalletDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    return this.users.adjustUserWallet(id, req.user.sub, dto)
  }
}
