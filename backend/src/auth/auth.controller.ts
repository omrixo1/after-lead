import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common'
import type { Request } from 'express'

import { Public } from '../common/decorators/public.decorator'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import type { JwtPayloadUser } from './strategies/jwt.strategy'

import { AuthService } from './auth.service'
import { LoginDto } from './dto/login.dto'
import { RefreshTokenDto } from './dto/refresh-token.dto'
import { RegisterDto } from './dto/register.dto'

// Guards: JwtAuthGuard + TenantGuard
// login/register @Public() ; routes protégées selon JWT.

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('register')
  register(@Body() dto: RegisterDto, @Req() req: Request) {
    const fwd = req.headers['x-forwarded-for']
    const ipFromFwd =
      typeof fwd === 'string'
        ? fwd.split(',')[0]?.trim()
        : Array.isArray(fwd)
          ? fwd[0]
          : undefined
    const ip = ipFromFwd ?? req.ip ?? req.socket?.remoteAddress ?? undefined
    return this.auth.register(dto, {
      userAgent: req.headers['user-agent'],
      ip,
    })
  }

  @Public()
  @Post('login')
  login(@Body() dto: LoginDto, @Req() req: Request) {
    const fwd = req.headers['x-forwarded-for']
    const ipFromFwd =
      typeof fwd === 'string'
        ? fwd.split(',')[0]?.trim()
        : Array.isArray(fwd)
          ? fwd[0]
          : undefined
    const ip = ipFromFwd ?? req.ip ?? req.socket?.remoteAddress ?? undefined
    return this.auth.login(dto.email, dto.password, {
      userAgent: req.headers['user-agent'],
      ip,
    })
  }

  @Public()
  @Post('refresh')
  refresh(@Body() dto: RefreshTokenDto) {
    return this.auth.refreshAccessToken(dto.refreshToken)
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  async logout(@Req() req: { user: JwtPayloadUser }) {
    if (req.user.sid) {
      await this.auth.revokeSession(req.user.sid, req.user.sub)
    }
    return { ok: true }
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@Req() req: { user: JwtPayloadUser }) {
    return this.auth.me(req.user.sub, req.user.sid)
  }
}
