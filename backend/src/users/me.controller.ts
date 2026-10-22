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
  Req,
  UseGuards,
} from '@nestjs/common'

import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'

import { UpdateEmailDto } from './dto/update-email.dto'
import { UpdatePasswordDto } from './dto/update-password.dto'
import { UpdatePreferencesDto } from './dto/update-preferences.dto'
import { UpdateProfileDto } from './dto/update-profile.dto'
import { UsersService } from './users.service'

// Guards: JwtAuthGuard + TenantGuard
// Profil / sessions / préférences du compte connecté.

@Controller('users')
@UseGuards(JwtAuthGuard)
export class MeController {
  constructor(private readonly users: UsersService) {}

  @Get('me/preferences')
  getPreferences(@Req() req: { user: JwtPayloadUser }) {
    return this.users.getPreferences(req.user.sub)
  }

  @Patch('me/preferences')
  patchPreferences(
    @Req() req: { user: JwtPayloadUser },
    @Body() dto: UpdatePreferencesDto,
  ) {
    return this.users.updatePreferences(req.user.sub, dto)
  }

  /** Apparence par défaut de l’espace de travail (lecture : tout membre). */
  @Get('me/workspace-appearance')
  getWorkspaceAppearance(@Req() req: { user: JwtPayloadUser }) {
    return this.users.getWorkspaceAppearance(req.user.tenantId)
  }

  /** Apparence par défaut de l’équipe (OWNER / TENANT_ADMIN). */
  @Patch('me/workspace-appearance')
  @HttpCode(HttpStatus.OK)
  patchWorkspaceAppearance(
    @Req() req: { user: JwtPayloadUser },
    @Body() body: { appearance?: Record<string, unknown> },
  ) {
    return this.users.updateWorkspaceAppearance(
      req.user.tenantId,
      req.user.membershipRole,
      body?.appearance,
    )
  }

  @Patch('me/password')
  @HttpCode(HttpStatus.OK)
  patchPassword(
    @Req() req: { user: JwtPayloadUser },
    @Body() dto: UpdatePasswordDto,
  ) {
    return this.users.updateOwnPassword(req.user.sub, dto)
  }

  @Patch('me/email')
  @HttpCode(HttpStatus.OK)
  patchEmail(@Req() req: { user: JwtPayloadUser }, @Body() dto: UpdateEmailDto) {
    return this.users.updateOwnEmail(req.user.sub, dto)
  }

  @Patch('me/profile')
  @HttpCode(HttpStatus.OK)
  patchProfile(@Req() req: { user: JwtPayloadUser }, @Body() dto: UpdateProfileDto) {
    return this.users.updateOwnProfile(req.user.sub, dto)
  }

  @Get('me/sessions')
  listSessions(@Req() req: { user: JwtPayloadUser }) {
    return this.users.listSessions(req.user.sub, req.user.sid)
  }

  @Delete('me/sessions/others')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeOtherSessions(@Req() req: { user: JwtPayloadUser }) {
    await this.users.revokeOtherSessions(req.user.sub, req.user.sid)
  }

  @Delete('me/sessions/:sessionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeSession(
    @Req() req: { user: JwtPayloadUser },
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ) {
    await this.users.revokeSession(req.user.sub, sessionId, req.user.sid)
  }
}
