import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { AuthGuard } from '@nestjs/passport'
import type { Request, Response } from 'express'
import * as passport from 'passport'

import { Public } from '../common/decorators/public.decorator'
import { getClientIp } from '../common/http/client-ip.util'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import type { JwtPayloadUser } from './strategies/jwt.strategy'
import type { GoogleOAuthProfile } from './strategies/google.strategy'

import { AuthService } from './auth.service'
import { LoginDto } from './dto/login.dto'
import { RefreshTokenDto } from './dto/refresh-token.dto'
import { RegisterDto } from './dto/register.dto'
import { TurnstileService } from './turnstile.service'

// Guards: JwtAuthGuard + TenantGuard
// login/register @Public() ; routes protégées selon JWT.

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly turnstile: TurnstileService,
    private readonly config: ConfigService,
  ) {}

  private frontendPublicUrl(): string {
    return (
      this.config.get<string>('FRONTEND_PUBLIC_URL')?.trim() ||
      this.config.get<string>('FRONTEND_URL')?.trim() ||
      'http://localhost:3003'
    )
  }

  private async assertTurnstileToken(token: string, req: Request): Promise<void> {
    const valid = await this.turnstile.verifyTurnstileToken(token, getClientIp(req))
    if (!valid) {
      throw new UnauthorizedException('Vérification bot échouée. Réessayez.')
    }
  }

  @Public()
  @Post('register')
  async register(@Body() dto: RegisterDto, @Req() req: Request) {
    await this.assertTurnstileToken(dto.cfTurnstileToken, req)
    const ip = getClientIp(req)
    return this.auth.register(dto, {
      userAgent: req.headers['user-agent'],
      ip,
    })
  }

  @Public()
  @Post('login')
  async login(@Body() dto: LoginDto, @Req() req: Request) {
    await this.assertTurnstileToken(dto.cfTurnstileToken, req)
    const ip = getClientIp(req)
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

  @Public()
  @Get('google')
  @UseGuards(AuthGuard('google'))
  googleAuth() {}

  @Public()
  @Get('google/callback')
  googleCallback(@Req() req: Request, @Res() res: Response) {
    const oauthError = req.query?.error
    const errorCode = Array.isArray(oauthError) ? oauthError[0] : oauthError
    if (errorCode) {
      return res.redirect(`${this.frontendPublicUrl()}/login?error=google_cancelled`)
    }

    const frontendUrl = this.frontendPublicUrl()
    return passport.authenticate(
      'google',
      { session: false },
      (err: Error | null, user?: GoogleOAuthProfile) => {
        if (err || !user) {
          return res.redirect(`${frontendUrl}/login?error=google_failed`)
        }

        void (async () => {
          try {
            const result = await this.auth.loginWithGoogle(user, {
              userAgent: req.headers['user-agent'],
              ip: getClientIp(req),
            })
            const params = new URLSearchParams({
              at: result.access_token,
              rt: result.refresh_token,
              ei: String(result.expiresIn),
            })
            res.redirect(`${frontendUrl}/auth/google/callback?${params}`)
          } catch {
            res.redirect(`${frontendUrl}/login?error=google_failed`)
          }
        })()
      },
    )(req, res, () => undefined)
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
