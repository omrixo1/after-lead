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

import { Throttle } from '@nestjs/throttler'

import { Public } from '../common/decorators/public.decorator'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'

import {
  ChangePasswordDto,
  ConfirmEmailChangeDto,
  RequestEmailChangeDto,
  TotpCodeDto,
  TotpDisableDto,
  TransferOwnershipDto,
  UpdateAccountProfileDto,
  UpdateAvatarDto,
  UpdateNotificationsDto,
  UpdateWorkspaceSecurityDto,
} from './dto/account.dto'
import { UpdateEmailDto } from './dto/update-email.dto'
import { UpdatePasswordDto } from './dto/update-password.dto'
import { UpdatePreferencesDto } from './dto/update-preferences.dto'
import { UpdateProfileDto } from './dto/update-profile.dto'
import { UsersService } from './users.service'

type MeReq = {
  user: JwtPayloadUser
  ip?: string
  headers?: Record<string, string | string[] | undefined>
}

function metaOf(req: MeReq) {
  const ua = req.headers?.['user-agent']
  return {
    ip: req.ip ?? null,
    userAgent: typeof ua === 'string' ? ua.slice(0, 512) : null,
  }
}

// Guards: JwtAuthGuard + TenantGuard
// Profil / sessions / préférences du compte connecté.

@Controller('users')
@UseGuards(JwtAuthGuard)
export class MeController {
  constructor(private readonly users: UsersService) {}

  @Get('me/preferences')
  getPreferences(@Req() req: { user: JwtPayloadUser }) {
    return this.users.getPreferences(req.user.sub, req.user.tenantId)
  }

  @Patch('me/preferences')
  patchPreferences(
    @Req() req: { user: JwtPayloadUser },
    @Body() dto: UpdatePreferencesDto,
  ) {
    return this.users.updatePreferences(req.user.sub, dto, req.user.tenantId)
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

  /** Modules de la sidebar principale (lecture : tout membre). */
  @Get('me/sidebar-modules')
  getSidebarModules(@Req() req: { user: JwtPayloadUser }) {
    return this.users.getSidebarModules(req.user.tenantId)
  }

  /** Modules de la sidebar (OWNER / TENANT_ADMIN). */
  @Patch('me/sidebar-modules')
  @HttpCode(HttpStatus.OK)
  patchSidebarModules(
    @Req() req: { user: JwtPayloadUser },
    @Body() body: { modules?: Record<string, unknown> },
  ) {
    return this.users.updateSidebarModules(
      req.user.tenantId,
      req.user.membershipRole,
      body?.modules,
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

  /* ------------------------- Mon compte ------------------------- */

  @Get('me/account')
  getAccount(@Req() req: MeReq) {
    return this.users.getAccount(req.user.sub, req.user.tenantId)
  }

  @Patch('me/account/profile')
  @HttpCode(HttpStatus.OK)
  updateAccountProfile(@Req() req: MeReq, @Body() dto: UpdateAccountProfileDto) {
    return this.users.updateAccountProfile(req.user.sub, dto, metaOf(req))
  }

  @Patch('me/account/avatar')
  @HttpCode(HttpStatus.OK)
  updateAvatar(@Req() req: MeReq, @Body() dto: UpdateAvatarDto) {
    return this.users.updateAvatar(req.user.sub, dto.avatarDataUrl ?? null)
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('me/account/email/request')
  @HttpCode(HttpStatus.OK)
  requestEmailChange(@Req() req: MeReq, @Body() dto: RequestEmailChangeDto) {
    return this.users.requestEmailChange(req.user.sub, dto, metaOf(req))
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('me/account/email/confirm')
  @HttpCode(HttpStatus.OK)
  confirmEmailChange(@Body() dto: ConfirmEmailChangeDto) {
    return this.users.confirmEmailChange(dto.token)
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('me/account/password')
  @HttpCode(HttpStatus.OK)
  changePassword(@Req() req: MeReq, @Body() dto: ChangePasswordDto) {
    return this.users.changePassword(req.user.sub, dto, req.user.sid, metaOf(req))
  }

  /* -------------------------- Sécurité --------------------------- */

  @Get('me/security/totp')
  totpStatus(@Req() req: MeReq) {
    return this.users.totpStatus(req.user.sub)
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('me/security/totp/begin')
  @HttpCode(HttpStatus.OK)
  beginTotp(@Req() req: MeReq) {
    return this.users.beginTotpSetup(req.user.sub)
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('me/security/totp/enable')
  @HttpCode(HttpStatus.OK)
  enableTotp(@Req() req: MeReq, @Body() dto: TotpCodeDto) {
    return this.users.enableTotp(req.user.sub, dto.code, metaOf(req))
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('me/security/totp/disable')
  @HttpCode(HttpStatus.OK)
  disableTotp(@Req() req: MeReq, @Body() dto: TotpDisableDto) {
    return this.users.disableTotp(req.user.sub, dto.password, dto.code, metaOf(req))
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('me/security/totp/backup-codes')
  @HttpCode(HttpStatus.OK)
  regenerateBackupCodes(@Req() req: MeReq, @Body() dto: TotpCodeDto) {
    return this.users.regenerateTotpBackupCodes(req.user.sub, dto.code)
  }

  @Get('me/security/login-history')
  loginHistory(@Req() req: MeReq) {
    return this.users.getLoginHistory(req.user.sub)
  }

  @Get('me/security/workspace')
  workspaceSecurity(@Req() req: MeReq) {
    return this.users.getWorkspaceSecurity(req.user.tenantId)
  }

  @Patch('me/security/workspace')
  @HttpCode(HttpStatus.OK)
  updateWorkspaceSecurity(@Req() req: MeReq, @Body() dto: UpdateWorkspaceSecurityDto) {
    return this.users.updateWorkspaceSecurity(req.user.tenantId, req.user.membershipRole, {
      requireTwoFactorForAdmins: dto.requireTwoFactorForAdmins,
      singleSessionPerUser: dto.singleSessionPerUser,
    })
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('me/workspace/leave')
  @HttpCode(HttpStatus.OK)
  leaveWorkspace(@Req() req: MeReq) {
    return this.users.leaveWorkspace(req.user.sub, req.user.tenantId, metaOf(req))
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('me/workspace/transfer-ownership')
  @HttpCode(HttpStatus.OK)
  transferOwnership(@Req() req: MeReq, @Body() dto: TransferOwnershipDto) {
    return this.users.transferOwnership(
      req.user.sub,
      req.user.tenantId,
      dto.targetUserId,
      metaOf(req),
    )
  }

  /* ------------------------ Notifications ------------------------ */

  @Get('me/notification-preferences')
  notificationPreferences(@Req() req: MeReq) {
    return this.users.getNotificationPreferences(req.user.sub)
  }

  @Patch('me/notification-preferences')
  @HttpCode(HttpStatus.OK)
  updateNotificationPreferences(@Req() req: MeReq, @Body() dto: UpdateNotificationsDto) {
    return this.users.updateNotificationPreferences(req.user.sub, dto.notifications)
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
