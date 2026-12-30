import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Logger,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common'
import { OwnerOnly } from '../common/decorators/owner-only.decorator'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { ConfigService } from '@nestjs/config'
import { Throttle } from '@nestjs/throttler'
import type { Request, Response } from 'express'
// Default import required: `import * as passport` + esModuleInterop drops
// Authenticator prototype methods (authenticate → not a function in dist).
import passport from 'passport'

import { apiMessage } from '../common/api-text'
import { Public } from '../common/decorators/public.decorator'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { getClientIp } from '../common/http/client-ip.util'
import { getRequestId, type RequestWithId } from '../common/request-id'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import type { JwtPayloadUser } from './strategies/jwt.strategy'
import type { GoogleOAuthProfile } from './strategies/google.strategy'
import {
  mapGoogleQueryError,
  mapLoginWithGoogleError,
  mapPassportGoogleError,
  type GoogleClientErrorCode,
} from './google-oauth-errors'
import { TOKEN_AUDIENCE_ADMIN, TOKEN_AUDIENCE_APP } from './token-audience'

import {
  assertRefreshCsrf,
  clearAuthCookies,
  readRefreshTokenFromRequest,
  reissueReadableAuthCookies,
  setAuthCookies,
  stripRefreshForWebClient,
} from './auth-cookies'
import { AuthService } from './auth.service'
import { CompleteGoogleSignupDto } from './dto/complete-google-signup.dto'
import { LoginDto, PlatformLoginDto } from './dto/login.dto'
import { RefreshTokenDto } from './dto/refresh-token.dto'
import { RegisterDto } from './dto/register.dto'
import { CreateWorkspaceDto, SwitchWorkspaceDto } from './dto/switch-workspace.dto'
import { TotpEnableDto, TotpVerifyDto } from './dto/totp.dto'
import { TurnstileService } from './turnstile.service'
import { TotpService } from './totp.service'

// Guards: JwtAuthGuard + TenantGuard
// login/register @Public() ; routes protégées selon JWT.

@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name)

  constructor(
    private readonly auth: AuthService,
    private readonly turnstile: TurnstileService,
    private readonly config: ConfigService,
    private readonly totp: TotpService,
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
      throw new UnauthorizedException(apiMessage('auth.botCheckFailed'))
    }
  }

  @Public()
  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    // Merchant accounts are created only from the admin dashboard (invite).
    if (process.env.PUBLIC_SIGNUP_ENABLED?.trim().toLowerCase() !== 'true') {
      throw new ForbiddenException({
        code: 'SIGNUP_DISABLED',
        message:
          'Les comptes sont créés par After Lead. Contactez-nous.',
      })
    }
    await this.assertTurnstileToken(dto.cfTurnstileToken, req)
    const ip = getClientIp(req)
    const result = await this.auth.register(dto, {
      userAgent: req.headers['user-agent'],
      ip,
    })
    return stripRefreshForWebClient(req, res, result, undefined, {
      rememberMe: dto.rememberMe !== false,
    })
  }

  @Public()
  @Post('login')
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.assertTurnstileToken(dto.cfTurnstileToken, req)
    const ip = getClientIp(req)
    const result = await this.auth.login(dto.email, dto.password, {
      userAgent: req.headers['user-agent'],
      ip,
    })
    return stripRefreshForWebClient(req, res, result, undefined, {
      rememberMe: dto.rememberMe !== false,
    })
  }

  /** Seconde étape du login marchand quand la 2FA est activée. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login/totp')
  async loginTotp(
    @Body() dto: { challengeToken: string; code: string; rememberMe?: boolean },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ip = getClientIp(req)
    const result = await this.auth.verifyTotpLogin(dto.challengeToken, dto.code, {
      userAgent: req.headers['user-agent'],
      ip,
    })
    return stripRefreshForWebClient(req, res, result, undefined, {
      rememberMe: dto.rememberMe !== false,
    })
  }

  /** Login console plateforme — audience JWT `admin` uniquement. */
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('platform/login')
  async platformLogin(@Body() dto: PlatformLoginDto, @Req() req: Request) {
    await this.assertTurnstileToken(dto.cfTurnstileToken, req)
    const ip = getClientIp(req)
    return this.auth.adminLogin(dto.email, dto.password, {
      userAgent: req.headers['user-agent'],
      ip,
    })
  }

  /** @deprecated Alias — préférer POST /auth/platform/login. */
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('admin/login')
  async adminLoginAlias(@Body() dto: PlatformLoginDto, @Req() req: Request) {
    return this.platformLogin(dto, req)
  }

  @Public()
  @Post('refresh')
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = readRefreshTokenFromRequest(req, dto.refreshToken ?? null)
    if (!parsed) {
      throw new UnauthorizedException(apiMessage('auth.refreshInvalidOrExpired'))
    }
    if (!parsed.fromCookie) {
      this.logger.warn('[auth] legacy refresh via request body')
    }
    if (parsed.fromCookie) assertRefreshCsrf(req)
    const result = await this.auth.refreshAccessToken(parsed.refreshToken, dto.accessToken)
    if (!parsed.fromCookie) {
      return stripRefreshForWebClient(req, res, {
        ...result,
        refresh_token: parsed.refreshToken,
      })
    }
    // Cookie path: re-issue CSRF on Path=/ (migrates legacy Path=/api) without rotating refresh.
    reissueReadableAuthCookies(res, parsed.refreshToken, req)
    return result
  }

  /** Démarre OAuth Google. Query `intent=login|signup` stockée dans le state signé. */
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get('google')
  googleAuth(@Req() req: Request, @Res() res: Response) {
    const intentRaw = String(req.query?.intent || 'login').toLowerCase()
    // Public Google signup is disabled — merchants are created via admin invite.
    if (intentRaw === 'signup') {
      const frontendUrl = this.frontendPublicUrl()
      return res.redirect(
        `${frontendUrl}/login?error=${encodeURIComponent('signup_disabled')}`,
      )
    }
    const intent = this.auth.parseGoogleOAuthIntent('login')
    const state = this.auth.signGoogleOAuthState(intent)
    return passport.authenticate('google', {
      session: false,
      scope: ['email', 'profile'],
      state,
    })(req, res)
  }

  /**
   * Callback Google OAuth — une seule réponse HTTP (302), jamais deux redirects
   * (ERR_HTTP_HEADERS_SENT / crash process). Passport custom callback + garde.
   */
  @Public()
  @Get('google/callback')
  async googleCallback(@Req() req: RequestWithId, @Res() res: Response): Promise<void> {
    const requestId = getRequestId(req)
    const frontendUrl = this.frontendPublicUrl()
    let settled = false
    const redirectOnce = (location: string) => {
      if (settled || res.headersSent) {
        this.logger.warn(
          `[${requestId}] Google OAuth skip redirect (already settled/headersSent) → ${location}`,
        )
        return
      }
      settled = true
      res.redirect(location)
    }
    const redirectGoogleError = (code: GoogleClientErrorCode) => {
      redirectOnce(`${frontendUrl}/login?error=${encodeURIComponent(code)}`)
    }

    const oauthErrorRaw = req.query?.error
    const oauthError = Array.isArray(oauthErrorRaw) ? oauthErrorRaw[0] : oauthErrorRaw
    if (typeof oauthError === 'string' && oauthError) {
      const descRaw = req.query?.error_description
      const desc = Array.isArray(descRaw) ? descRaw[0] : descRaw
      const mapped = mapGoogleQueryError(
        oauthError,
        typeof desc === 'string' ? desc : null,
      )
      this.logger.warn(
        `[${requestId}] Google OAuth callback aborted: ${mapped.logReason}`,
      )
      redirectGoogleError(mapped.clientCode)
      return
    }

    const stateRaw = req.query?.state
    const stateStr = Array.isArray(stateRaw) ? stateRaw[0] : stateRaw
    const statePayload = this.auth.verifyGoogleOAuthState(
      typeof stateStr === 'string' ? stateStr : null,
    )
    if (!statePayload) {
      this.logger.warn(`[${requestId}] Google OAuth invalid/expired signed state`)
      redirectGoogleError('google_state')
      return
    }
    const intent = statePayload.intent

    await new Promise<void>((resolve) => {
      let finished = false
      let passportCallbackCount = 0
      const finish = () => {
        if (finished) return
        finished = true
        resolve()
      }

      passport.authenticate(
        'google',
        { session: false },
        (err: Error | null, user?: GoogleOAuthProfile | false, info?: unknown) => {
          passportCallbackCount += 1
          // Garde anti double-done Nest (validate qui appelait done + return) :
          // un 2ᵉ callback ne doit jamais répondre à nouveau.
          if (passportCallbackCount > 1) {
            this.logger.warn(
              `[${requestId}] Ignoring duplicate passport callback (#${passportCallbackCount}) settled=${settled}`,
            )
            return
          }

          void (async () => {
            try {
              if (err || !user) {
                const mapped = err
                  ? mapPassportGoogleError(err)
                  : {
                      clientCode: 'google_failed' as const,
                      logReason: `passport_no_user: info=${
                        info == null
                          ? 'n/a'
                          : typeof info === 'string'
                            ? info
                            : JSON.stringify(info)
                      }`,
                    }
                this.logger.warn(
                  `[${requestId}] Google OAuth token/profile failed: ${mapped.logReason}`,
                )
                redirectGoogleError(mapped.clientCode)
                return
              }

              this.logger.log(
                `[${requestId}] Google OAuth profile ok email=${user.email} googleId=${user.googleId} intent=${intent}`,
              )

              try {
                const result = await this.auth.loginWithGoogle(user, intent, {
                  userAgent: req.headers['user-agent'],
                  ip: getClientIp(req),
                  requestId,
                })
                this.logger.log(
                  `[${requestId}] Google auth success email=${user.email} outcome=${result.lookupOutcome}`,
                )
                if (result.kind === 'complete_signup') {
                  redirectOnce(
                    `${frontendUrl}/signup/complete?token=${encodeURIComponent(result.token)}`,
                  )
                  return
                }
                setAuthCookies(res, result.refresh_token)
                const query = new URLSearchParams()
                if (result.alreadyHadAccount) {
                  query.set('notice', 'already_account')
                }
                if (result.joinedViaInvite) {
                  query.set('notice', 'invite_joined')
                }
                const hash = new URLSearchParams({
                  at: result.access_token,
                  ei: String(result.expiresIn),
                })
                const q = query.toString()
                redirectOnce(
                  `${frontendUrl}/auth/google/callback${q ? `?${q}` : ''}#${hash.toString()}`,
                )
              } catch (loginErr) {
                const mapped = mapLoginWithGoogleError(loginErr)
                this.logger.warn(
                  `[${requestId}] Google auth rejected email=${user.email}: ${mapped.logReason}`,
                )
                redirectGoogleError(mapped.clientCode)
              }
            } catch (unexpected) {
              this.logger.error(
                `[${requestId}] Google OAuth handler crash: ${
                  unexpected instanceof Error ? unexpected.message : String(unexpected)
                }`,
              )
              redirectGoogleError('google_failed')
            } finally {
              finish()
            }
          })()
        },
      )(req, res, (passportNextErr?: unknown) => {
        // Passport a appelé next() — ne jamais laisser fuiter une 2ᵉ réponse.
        if (passportNextErr && !settled) {
          const mapped = mapPassportGoogleError(passportNextErr)
          this.logger.warn(
            `[${requestId}] Google OAuth passport next(): ${mapped.logReason}`,
          )
          redirectGoogleError(mapped.clientCode)
        }
        // next() sans erreur : le custom callback gère finish() — ne pas
        // résoudre trop tôt (sinon la Promise se termine avant loginWithGoogle).
        if (passportNextErr) finish()
      })
    })
  }

  /** Finalise l’inscription Google (organisation + CGU + Turnstile). */
  @Public()
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @Post('google/complete-signup')
  async completeGoogleSignup(
    @Body() dto: CompleteGoogleSignupDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.assertTurnstileToken(dto.cfTurnstileToken, req)
    const result = await this.auth.completeGoogleSignup(dto, {
      userAgent: req.headers['user-agent'],
      ip: getClientIp(req),
    })
    return stripRefreshForWebClient(req, res, result)
  }

  @UseGuards(JwtAuthGuard)
  @RequirePermission('home.view')
  @Post('logout')
  async logout(
    @Req() req: { user: JwtPayloadUser },
    @Res({ passthrough: true }) res: Response,
  ) {
    if (req.user.sid) {
      await this.auth.revokeSession(req.user.sid, req.user.sub)
    }
    clearAuthCookies(res)
    return { ok: true }
  }

  @UseGuards(JwtAuthGuard)
  @RequirePermission('home.view')
  @Get('me')
  me(@Req() req: { user: JwtPayloadUser }) {
    return this.auth.me(req.user.sub, req.user.sid, req.user.aud, req.user.tenantId)
  }

  /** Memberships of the logged-in merchant (workspace switcher). */
  @UseGuards(JwtAuthGuard)
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @RequirePermission('home.view')
  @Get('workspaces')
  listWorkspaces(@Req() req: { user: JwtPayloadUser }) {
    return this.auth.listWorkspaces(req.user.sub, req.user.tenantId)
  }

  /** Switch active workspace — new access + refresh tokens for that tenant. */
  @UseGuards(JwtAuthGuard)
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @RequirePermission('home.view')
  @Post('switch-workspace')
  switchWorkspace(
    @Body() dto: SwitchWorkspaceDto,
    @Req() req: Request & { user: JwtPayloadUser },
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth
      .switchWorkspace(
        req.user.sub,
        dto.tenantId,
        req.user.sid,
        {
          userAgent: req.headers['user-agent'],
          ip: getClientIp(req),
        },
        req.user.tenantId,
      )
      .then((result) => stripRefreshForWebClient(req, res, result))
  }

  /** Create a workspace (+ Owner membership + defaults) and switch into it. */
  @UseGuards(JwtAuthGuard)
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @RequirePermission('home.view')
  @Post('workspaces')
  createWorkspace(
    @Body() dto: CreateWorkspaceDto,
    @Req() req: Request & { user: JwtPayloadUser },
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth
      .createWorkspace(
        req.user.sub,
        { name: dto.name, logo: dto.logo },
        req.user.sid,
        {
          userAgent: req.headers['user-agent'],
          ip: getClientIp(req),
        },
        req.user.tenantId,
      )
      .then((result) => stripRefreshForWebClient(req, res, result))
  }

  /** Statut TOTP (préparé — pas encore obligatoire au login). */
  @UseGuards(JwtAuthGuard)
  @RequireAudience(TOKEN_AUDIENCE_ADMIN)
  @OwnerOnly('platform totp')
  @Get('admin/totp/status')
  totpStatus(@Req() req: { user: JwtPayloadUser }) {
    return this.totp.status(req.user.sub)
  }

  @UseGuards(JwtAuthGuard)
  @RequireAudience(TOKEN_AUDIENCE_ADMIN)
  @OwnerOnly('platform totp')
  @Post('admin/totp/setup')
  totpSetup(@Req() req: { user: JwtPayloadUser }) {
    return this.totp.beginSetup(req.user.sub)
  }

  @UseGuards(JwtAuthGuard)
  @RequireAudience(TOKEN_AUDIENCE_ADMIN)
  @OwnerOnly('platform totp')
  @Post('admin/totp/enable')
  totpEnable(@Req() req: { user: JwtPayloadUser }, @Body() dto: TotpEnableDto) {
    return this.totp.enable(req.user.sub, dto.code)
  }

  @UseGuards(JwtAuthGuard)
  @RequireAudience(TOKEN_AUDIENCE_ADMIN)
  @OwnerOnly('platform totp')
  @Post('admin/totp/verify')
  async totpVerify(@Req() req: { user: JwtPayloadUser }, @Body() dto: TotpVerifyDto) {
    const ok = await this.totp.verifyForUser(req.user.sub, dto.code)
    if (!ok) throw new UnauthorizedException(apiMessage('auth.totpInvalid'))
    return { ok: true }
  }
}
