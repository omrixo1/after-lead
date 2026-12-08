import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import {
  AuthTokenAudience,
  MembershipRole,
  PlatformPermission,
  PlatformRole,
  UserStatus,
} from '@prisma/client'
import * as bcrypt from 'bcrypt'
import * as crypto from 'crypto'

import { apiMessage } from '../common/api-text'
import { ALL_PLATFORM_PERMISSIONS } from '../platform-admin/platform-permissions'
import { PlatformAuditService } from '../platform-admin/platform-audit.service'
import { PrismaService } from '../prisma/prisma.service'
import { TenantProvisioningService, slugifyTenantName } from '../tenant/tenant-provisioning.service'
import { pickWorkspaceLogo, workspaceLogoFromAppearance } from '../tenant/workspace-logo'
import { isTenantArchived } from '../common/tenant/tenant-archive'

import type { CompleteGoogleSignupDto } from './dto/complete-google-signup.dto'
import type { RegisterDto } from './dto/register.dto'
import {
  parseGoogleOAuthIntent,
  signGoogleOAuthState,
  verifyGoogleOAuthState,
  type GoogleOAuthIntent,
} from './google-oauth-state'
import { JwtAuthCacheService } from './jwt-auth-cache.service'
import { normalizeTunisianPhone } from '../common/tn-phone'
import { revokeUserSessions } from './session-revocation'
import { TotpService } from './totp.service'
import type { JwtPayloadUser } from './strategies/jwt.strategy'
import type { GoogleOAuthProfile } from './strategies/google.strategy'
import {
  TOKEN_AUDIENCE_ADMIN,
  TOKEN_AUDIENCE_APP,
  type TokenAudience,
} from './token-audience'

export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000
/** Fenêtre de comptage des échecs login admin. */
const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000
/** Échecs max avant verrouillage temporaire. */
const ADMIN_LOGIN_MAX_FAILURES = 8
const GOOGLE_SIGNUP_TOKEN_TTL_SEC = 15 * 60
const GOOGLE_SIGNUP_TOKEN_TYP = 'google_signup'
const GOOGLE_SIGNUP_RATE_WINDOW_MS = 60 * 60 * 1000
const GOOGLE_SIGNUP_MAX_PER_EMAIL = 5
const GOOGLE_SIGNUP_MAX_PER_IP = 15

export type GoogleLookupOutcome =
  | 'existing_linked'
  | 'existing_linked_google_id'
  | 'existing_upgraded_tenant'
  | 'joined_via_invite'
  | 'complete_signup_required'

export type GoogleAuthSessionResult = {
  kind: 'session'
  access_token: string
  refresh_token: string
  expiresIn: number
  lookupOutcome: GoogleLookupOutcome
  alreadyHadAccount?: boolean
  joinedViaInvite?: boolean
  user: ReturnType<AuthService['sanitizeUser']> & { sessionId: string }
}

export type GoogleAuthCompleteSignupResult = {
  kind: 'complete_signup'
  token: string
  lookupOutcome: 'complete_signup_required'
}

export type GoogleAuthResult = GoogleAuthSessionResult | GoogleAuthCompleteSignupResult

type GoogleSignupJwtPayload = {
  typ: typeof GOOGLE_SIGNUP_TOKEN_TYP
  jti: string
  email: string
  fullName: string
  googleId: string
  picture: string | null
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly tenantProvisioning: TenantProvisioningService,
    private readonly audit: PlatformAuditService,
    private readonly jwtAuthCache: JwtAuthCacheService,
    private readonly totp: TotpService,
  ) {}

  signGoogleOAuthState(intent: GoogleOAuthIntent): string {
    return signGoogleOAuthState(intent, this.oauthStateSecret())
  }

  verifyGoogleOAuthState(raw: string | null | undefined) {
    return verifyGoogleOAuthState(raw, this.oauthStateSecret())
  }

  parseGoogleOAuthIntent(raw: unknown): GoogleOAuthIntent {
    return parseGoogleOAuthIntent(raw)
  }

  private oauthStateSecret(): string {
    return (
      this.config.get<string>('GOOGLE_OAUTH_STATE_SECRET')?.trim() ||
      this.config.getOrThrow<string>('JWT_SECRET')
    )
  }

  /**
   * Inscription marchand : User (sans platformRole) + Tenant + Membership(OWNER).
   */
  async register(
    dto: RegisterDto,
    meta?: { userAgent?: string; ip?: string },
  ) {
    const email = dto.email.toLowerCase().trim()
    const exists = await this.prisma.user.findUnique({ where: { email } })
    if (exists) throw new ConflictException(apiMessage('auth.emailAlreadyRegistered'))

    const passwordHash = await bcrypt.hash(dto.password, 12)
    const fullName = dto.fullName?.trim() || null

    await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          email,
          passwordHash,
          fullName,
          isSuperAdmin: false,
          platformRole: null,
          status: UserStatus.ACTIVE,
        },
      })
      await this.tenantProvisioning.provisionTenant(tx, {
        tenantName: dto.tenantName,
        tenantSlug: dto.tenantSlug,
        adminUserId: u.id,
      })
    })

    return this.login(email, dto.password, meta)
  }

  async login(
    email: string,
    password: string,
    meta?: { userAgent?: string; ip?: string },
  ) {
    // `email` is « e-mail ou téléphone » : a phone is normalized (+216) and resolved to its single account.
    const key = AuthService.loginKey(email)
    const normalized = key.display
    const user = key.where
      ? await this.prisma.user.findUnique({
          where: key.where,
          select: {
            id: true,
            email: true,
            passwordHash: true,
            status: true,
            platformRole: true,
            isSuperAdmin: true,
          },
        })
      : null
    const passwordOk = user ? await bcrypt.compare(password, user.passwordHash) : false
    if (!user || !passwordOk) {
      await this.recordMerchantLogin(normalized, user?.id ?? null, false, meta)
      throw new UnauthorizedException(apiMessage('auth.invalidCredentials'))
    }
    this.assertCanSignIn(user)
    if (user.platformRole || user.isSuperAdmin) {
      throw new ForbiddenException(
        apiMessage('auth.useAdminHost'),
      )
    }
    return this.completePasswordLogin({ id: user.id }, password, TOKEN_AUDIENCE_APP, meta)
  }

  /**
   * « Téléphone ou e-mail » → critère de recherche (le téléphone est accepté avec ou sans +216 / espaces).
   * Un numéro invalide ne trouve rien (même réponse qu'un mauvais mot de passe).
   */
  private static loginKey(raw: string): {
    display: string
    where: { email: string } | { phone: string } | null
  } {
    const value = (raw ?? '').trim()
    if (value.includes('@')) {
      const email = value.toLowerCase()
      return { display: email, where: { email } }
    }
    try {
      const phone = normalizeTunisianPhone(value)
      return { display: phone, where: { phone } }
    } catch {
      return { display: value.slice(0, 64), where: null }
    }
  }

  /** Historique de connexion marchand + alerte e-mail si IP inconnue. */
  private async recordMerchantLogin(
    email: string,
    userId: string | null,
    success: boolean,
    meta?: { userAgent?: string; ip?: string },
  ) {
    try {
      const ip = meta?.ip ? meta.ip.slice(0, 128) : null
      const userAgent = meta?.userAgent ? meta.userAgent.slice(0, 512) : null
      let suspicious = false
      if (success && userId && ip) {
        const [sameIp, anyPrior] = await Promise.all([
          this.prisma.loginHistory.count({
            where: { userId, success: true, ip },
          }),
          this.prisma.loginHistory.count({ where: { userId, success: true } }),
        ])
        suspicious = sameIp === 0 && anyPrior > 0
      }
      await this.prisma.loginHistory.create({
        data: { email, userId, success, suspicious, ip, userAgent },
      })
      if (suspicious) {
        await this.sendSecurityEmail(
          email,
          'Connexion After Lead depuis un nouvel appareil',
          `Bonjour,\n\nUne connexion réussie à votre compte After Lead vient d’avoir lieu depuis une adresse IP inconnue (${ip}). Si ce n’est pas vous, changez votre mot de passe et révoquez vos sessions depuis Réglages → Sécurité.`,
        )
      }
    } catch {
      // L’historique ne doit jamais bloquer la connexion.
    }
  }

  private async sendSecurityEmail(to: string, subject: string, text: string) {
    const host = process.env.SMTP_HOST?.trim()
    if (!host) return
    try {
      const loadModule = new Function('name', 'return import(name)') as (name: string) => Promise<{
        createTransport: (options: Record<string, unknown>) => {
          sendMail: (message: Record<string, string>) => Promise<unknown>
        }
      }>
      const nodemailer = await loadModule('nodemailer')
      const port = Number(process.env.SMTP_PORT ?? 587)
      const transport = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user: process.env.SMTP_USER ?? '', pass: process.env.SMTP_PASSWORD ?? '' },
      })
      await transport.sendMail({
        from: process.env.SMTP_FROM?.trim() || 'After Lead <no-reply@afterlead.io>',
        to,
        subject,
        text,
      })
    } catch {
      // silencieux
    }
  }

  /**
   * Login Super Admin (admin.afterlead.io).
   * Refuse les comptes marchand même avec mot de passe valide.
   */
  async adminLogin(
    email: string,
    password: string,
    meta?: { userAgent?: string; ip?: string },
  ) {
    const normalized = email.toLowerCase().trim()
    const ip = meta?.ip ? meta.ip.slice(0, 128) : null
    const userAgent = meta?.userAgent?.slice(0, 512) ?? null
    await this.assertPlatformLoginNotLocked(normalized, ip)

    const user = await this.prisma.user.findUnique({
      where: { email: normalized },
      select: this.authUserSelect(),
    })
    const passwordOk = user ? await bcrypt.compare(password, user.passwordHash) : false
    if (!user || !passwordOk) {
      await this.recordPlatformLoginAttempt(normalized, ip, false)
      await this.audit.record({
        actorUserId: null,
        action: 'admin.login.failure',
        targetType: 'User',
        metadata: { email: normalized },
        ip,
        userAgent,
        description: 'Échec connexion admin',
      })
      throw new UnauthorizedException(apiMessage('auth.invalidCredentials'))
    }
    this.assertCanSignIn(user)

    const platformRole = user.platformRole ?? (user.isSuperAdmin ? PlatformRole.SUPER_ADMIN : null)
    if (platformRole !== PlatformRole.SUPER_ADMIN && platformRole !== PlatformRole.PLATFORM_ADMIN) {
      await this.recordPlatformLoginAttempt(normalized, ip, false)
      await this.audit.record({
        actorUserId: null,
        action: 'admin.login.rejected_merchant',
        targetType: 'User',
        metadata: { email: normalized },
        ip,
        userAgent,
        description: 'Tentative login admin avec compte marchand',
      })
      throw new ForbiddenException(
        apiMessage('auth.useMerchantHost'),
      )
    }

    const result = await this.completePasswordLogin({ email: normalized }, password, TOKEN_AUDIENCE_ADMIN, meta)
    if (!('user' in result)) {
      throw new UnauthorizedException(apiMessage('auth.invalidCredentials'))
    }
    await this.recordPlatformLoginAttempt(normalized, ip, true)
    await this.audit.record({
      actorUserId: result.user.id,
      action: 'admin.login.success',
      targetType: 'User',
      targetId: result.user.id,
      metadata: { email: normalized, aud: TOKEN_AUDIENCE_ADMIN },
      ip,
      userAgent,
      description: 'Connexion admin réussie',
    })
    return result
  }

  private async completePasswordLogin(
    who: { id: string } | { email: string },
    password: string,
    audience: TokenAudience,
    meta?: { userAgent?: string; ip?: string },
  ) {
    const user = await this.prisma.user.findUnique({
      where: 'id' in who ? { id: who.id } : { email: who.email.toLowerCase().trim() },
      select: this.authUserSelect(),
    })
    if (!user) throw new UnauthorizedException(apiMessage('auth.invalidCredentials'))
    const ok = await bcrypt.compare(password, user.passwordHash)
    if (!ok) throw new UnauthorizedException(apiMessage('auth.invalidCredentials'))
    this.assertCanSignIn(user)

    // Porte 2FA (comptes marchands uniquement) : aucun jeton tant que le
    // code TOTP ou un code de secours n’a pas été vérifié.
    if (audience === TOKEN_AUDIENCE_APP && user.totpEnabled) {
      const challengeToken = await this.jwt.signAsync(
        { sub: user.id, purpose: 'totp-login' },
        { expiresIn: '5m' },
      )
      return { requiresTotp: true as const, challengeToken }
    }

    return this.issueSession(user, audience, meta)
  }

  /** Vérifie le code 2FA du login puis ouvre la session. */
  async verifyTotpLogin(
    challengeToken: string,
    code: string,
    meta?: { userAgent?: string; ip?: string },
  ) {
    let payload: { sub?: string; purpose?: string }
    try {
      payload = await this.jwt.verifyAsync(challengeToken)
    } catch {
      throw new UnauthorizedException(apiMessage('auth.verifySessionExpired'))
    }
    if (payload.purpose !== 'totp-login' || !payload.sub) {
      throw new UnauthorizedException(apiMessage('auth.verifySessionInvalid'))
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: this.authUserSelect(),
    })
    if (!user) throw new UnauthorizedException(apiMessage('auth.accountNotFound'))
    this.assertCanSignIn(user)
    const ok = await this.totp.verifyMerchantLogin(user.id, code)
    if (!ok) {
      await this.recordMerchantLogin(user.email ?? user.phone ?? user.id, user.id, false, meta)
      throw new UnauthorizedException(apiMessage('auth.invalidCode'))
    }
    return this.issueSession(user, TOKEN_AUDIENCE_APP, meta)
  }

  private async issueSession(
    user: {
      id: string
      email: string | null
      isSuperAdmin: boolean
      platformRole: PlatformRole | null
      status?: UserStatus
      tokenVersion: number
      tenantId: string | null
      fullName?: string | null
      phone?: string | null
      totpEnabled?: boolean
      platformPermissions?: { permission: PlatformPermission }[]
    },
    audience: TokenAudience,
    meta?: { userAgent?: string; ip?: string },
    opts?: { membership?: { tenantId: string; role: MembershipRole } },
  ) {
    const refreshToken = crypto.randomBytes(32).toString('base64url')
    const refreshTokenHash = this.hashRefreshToken(refreshToken)

    const userAgent = meta?.userAgent ? meta.userAgent.slice(0, 512) : null
    const ip = meta?.ip ? meta.ip.slice(0, 128) : null

    // Resolve workspace before creating the session so AuthSession.tenantId is pinned.
    const membership =
      audience === TOKEN_AUDIENCE_APP
        ? (opts?.membership ?? (await this.requireActiveMembership(user.id)))
        : null

    const session = await this.prisma.authSession.create({
      data: {
        userId: user.id,
        userAgent,
        ip,
        refreshTokenHash,
        audience: audience === TOKEN_AUDIENCE_ADMIN ? AuthTokenAudience.ADMIN : AuthTokenAudience.APP,
        tenantId: membership?.tenantId ?? null,
        lastSeenAt: new Date(),
      },
    })
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    })

    if (membership) await this.enforceSingleSession(user.id, membership.tenantId, session.id)
    const { accessToken, expiresIn } = await this.issueAccessToken(
      await this.accessPayload(user, session.id, audience, membership),
    )

    if (audience === TOKEN_AUDIENCE_APP) {
      await this.recordMerchantLogin(user.email ?? user.phone ?? user.id, user.id, true, meta)
    }

    // Espace exigeant la 2FA pour les admins : signaler l’activation requise.
    let mustEnrollTotp = false
    let tenantMeta: { tenantName?: string; tenantLogo?: string | null; tenantSlug?: string } = {}
    if (audience === TOKEN_AUDIENCE_APP && membership) {
      const tenant = await this.prisma.tenant.findUnique({
        where: { id: membership.tenantId },
        select: {
          name: true,
          slug: true,
          requireTwoFactorForAdmins: true,
        },
      })
      if (tenant) {
        const logoMeta = await this.resolveTenantLogoMeta(membership.tenantId)
        tenantMeta = {
          tenantName: tenant.name,
          tenantLogo: logoMeta.logo,
          tenantSlug: tenant.slug,
        }
        if (
          !user.totpEnabled &&
          (membership.role === MembershipRole.OWNER ||
            membership.role === MembershipRole.TENANT_ADMIN)
        ) {
          mustEnrollTotp = tenant.requireTwoFactorForAdmins
        }
      }
    }

    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      expiresIn,
      user: {
        ...this.sanitizeUser(user, membership),
        ...tenantMeta,
        sessionId: session.id,
        ...(mustEnrollTotp ? { mustEnrollTotp: true } : {}),
      },
    }
  }

  private async assertPlatformLoginNotLocked(email: string, ip: string | null) {
    const since = new Date(Date.now() - ADMIN_LOGIN_WINDOW_MS)
    const whereEmail = { email, success: false, createdAt: { gte: since } }
    const failures = await this.prisma.platformLoginAttempt.count({ where: whereEmail })
    if (failures >= ADMIN_LOGIN_MAX_FAILURES) {
      throw new ForbiddenException(
        apiMessage('auth.tooManyAttempts15m'),
      )
    }
    if (ip) {
      const ipFailures = await this.prisma.platformLoginAttempt.count({
        where: { ip, success: false, createdAt: { gte: since } },
      })
      if (ipFailures >= ADMIN_LOGIN_MAX_FAILURES * 2) {
        throw new ForbiddenException(
          apiMessage('auth.tooManyAttemptsIp'),
        )
      }
    }
  }

  private async recordPlatformLoginAttempt(email: string, ip: string | null, success: boolean) {
    await this.prisma.platformLoginAttempt.create({
      data: { email, ip, success },
    })
  }

  /**
   * Callback Google marchand — l’intent (login|signup) vient du state OAuth signé.
   * - login + inconnu → google_no_account
   * - signup + inconnu → jeton one-shot vers /signup/complete (pas de création encore)
   * - invitation pending → rejoint le tenant
   * - compte existant → connexion (+ lien googleId si e-mail Google vérifié)
   */
  async loginWithGoogle(
    googleUser: GoogleOAuthProfile,
    intent: GoogleOAuthIntent,
    meta?: { userAgent?: string; ip?: string; requestId?: string },
  ): Promise<GoogleAuthResult> {
    const email = googleUser.email.toLowerCase().trim()
    const userSelect = this.googleAuthUserSelect()
    const rid = meta?.requestId || 'n/a'
    const ip = meta?.ip ? meta.ip.slice(0, 128) : null
    const userAgent = meta?.userAgent ? meta.userAgent.slice(0, 512) : null

    let user = await this.prisma.user.findFirst({
      where: {
        OR: [{ googleId: googleUser.googleId }, { email }],
      },
      select: userSelect,
    })

    if (user?.platformRole || user?.isSuperAdmin) {
      this.logger.warn(
        `[${rid}] Google blocked: platform user email=${email} role=${user.platformRole}`,
      )
      throw new ForbiddenException(
        apiMessage('auth.useAdminHost'),
      )
    }

    const pendingInvite = await this.findPendingTenantInvitation(email)

    if (pendingInvite) {
      this.logger.log(
        `[${rid}] Google: pending invite tenantId=${pendingInvite.tenantId} email=${email} intent=${intent}`,
      )
      user = await this.acceptTenantInvitationWithGoogle(
        pendingInvite,
        googleUser,
        user,
      )
      const session = await this.issueAppSession(user, { ip, userAgent, rid, email })
      await this.audit.record({
        actorUserId: user.id,
        tenantId: pendingInvite.tenantId,
        action: 'GOOGLE_AUTH_INVITE_ACCEPTED',
        targetType: 'TenantInvitation',
        targetId: pendingInvite.id,
        metadata: { email, intent, googleId: googleUser.googleId },
        ip,
        userAgent,
      })
      return {
        kind: 'session',
        ...session,
        lookupOutcome: 'joined_via_invite',
        joinedViaInvite: true,
      }
    }

    if (!user) {
      if (intent === 'login') {
        this.logger.log(`[${rid}] Google login: no account email=${email}`)
        throw new UnauthorizedException(
          apiMessage('auth.googleNoAfterLeadAccount'),
        )
      }
      await this.assertGoogleSignupRateLimit(email, ip)
      const token = await this.issueGoogleSignupCompleteToken(googleUser, email)
      await this.audit.record({
        actorUserId: null,
        action: 'GOOGLE_SIGNUP_TOKEN_ISSUED',
        metadata: { email, googleId: googleUser.googleId },
        ip,
        userAgent,
        description: 'Jeton inscription Google émis',
      })
      this.logger.log(`[${rid}] Google signup: complete token issued email=${email}`)
      return { kind: 'complete_signup', token, lookupOutcome: 'complete_signup_required' }
    }

    let lookupOutcome: GoogleLookupOutcome = 'existing_linked'
    const alreadyHadAccount = intent === 'signup'

    if (!user.googleId) {
      if (!googleUser.emailVerified) {
        throw new ForbiddenException(
          apiMessage('auth.googleEmailUnverified'),
        )
      }
      this.logger.log(
        `[${rid}] Google: existing email=${email} userId=${user.id} → link googleId`,
      )
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: { googleId: googleUser.googleId },
        select: userSelect,
      })
      lookupOutcome = 'existing_linked_google_id'
    } else if (
      !user.tenantId?.trim() &&
      user.passwordHash === '' &&
      !user.platformRole
    ) {
      this.logger.log(
        `[${rid}] Google: orphan google userId=${user.id} → upgrade tenant`,
      )
      user = await this.upgradeGoogleOrphanAccount(user.id, googleUser, email)
      lookupOutcome = 'existing_upgraded_tenant'
    }

    this.assertCanSignIn(user)
    const session = await this.issueAppSession(user, { ip, userAgent, rid, email })
    await this.audit.record({
      actorUserId: user.id,
      tenantId: session.user.tenantId ?? null,
      action: intent === 'signup' ? 'GOOGLE_SIGNUP_EXISTING_LOGIN' : 'GOOGLE_LOGIN',
      metadata: { email, intent, lookupOutcome, alreadyHadAccount },
      ip,
      userAgent,
    })
    return {
      kind: 'session',
      ...session,
      lookupOutcome,
      alreadyHadAccount: alreadyHadAccount || undefined,
    }
  }

  /** Finalise l’inscription Google : Tenant + User (sans mot de passe) + OWNER. */
  async completeGoogleSignup(
    dto: CompleteGoogleSignupDto,
    meta?: { userAgent?: string; ip?: string },
  ) {
    const ip = meta?.ip ? meta.ip.slice(0, 128) : null
    const userAgent = meta?.userAgent ? meta.userAgent.slice(0, 512) : null
    const claims = await this.consumeGoogleSignupCompleteToken(dto.token.trim())
    const email = claims.email.toLowerCase().trim()

    await this.assertGoogleSignupRateLimit(email, ip)

    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ email }, { googleId: claims.googleId }] },
      select: { id: true, platformRole: true, isSuperAdmin: true },
    })
    if (existing?.platformRole || existing?.isSuperAdmin) {
      throw new ForbiddenException(
        apiMessage('auth.useAdminHost'),
      )
    }
    if (existing) {
      throw new ConflictException(apiMessage('auth.accountExistsForEmail'))
    }

    const pendingInvite = await this.findPendingTenantInvitation(email)
    if (pendingInvite) {
      const user = await this.acceptTenantInvitationWithGoogle(
        pendingInvite,
        {
          email,
          fullName: claims.fullName,
          googleId: claims.googleId,
          picture: claims.picture,
          emailVerified: true,
        },
        null,
      )
      if (dto.phone?.trim()) {
        await this.prisma.user.update({
          where: { id: user.id },
          data: { phone: dto.phone.trim().slice(0, 40) },
        })
      }
      const session = await this.issueAppSession(user, {
        ip,
        userAgent,
        rid: 'complete',
        email,
      })
      await this.audit.record({
        actorUserId: user.id,
        tenantId: pendingInvite.tenantId,
        action: 'GOOGLE_SIGNUP_COMPLETED',
        metadata: { email, via: 'invite', googleId: claims.googleId },
        ip,
        userAgent,
        description: 'Inscription Google via invitation',
      })
      return { kind: 'session' as const, ...session, joinedViaInvite: true }
    }

    const tenantName = dto.tenantName.trim()
    const fullName = claims.fullName?.trim() || null
    const phone = dto.phone?.trim()?.slice(0, 40) || null

    await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          email,
          fullName,
          phone,
          googleId: claims.googleId,
          passwordHash: '',
          isSuperAdmin: false,
          platformRole: null,
          status: UserStatus.ACTIVE,
        },
      })
      await this.tenantProvisioning.provisionTenant(tx, {
        tenantName,
        tenantSlug: slugifyTenantName(tenantName),
        adminUserId: u.id,
      })
    })

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { email },
      select: this.googleAuthUserSelect(),
    })
    const session = await this.issueAppSession(user, {
      ip,
      userAgent,
      rid: 'complete',
      email,
    })
    await this.audit.record({
      actorUserId: user.id,
      tenantId: session.user.tenantId ?? null,
      action: 'GOOGLE_SIGNUP_COMPLETED',
      metadata: { email, via: 'new_tenant', googleId: claims.googleId },
      ip,
      userAgent,
      description: 'Inscription Google finalisée',
    })
    return { kind: 'session' as const, ...session }
  }

  private async issueAppSession(
    user: {
      id: string
      email: string | null
      isSuperAdmin: boolean
      platformRole: PlatformRole | null
      status: UserStatus
      tokenVersion: number
      platformPermissions?: { permission: PlatformPermission }[]
    },
    meta: {
      ip: string | null
      userAgent: string | null
      rid: string
      email: string
    },
  ) {
    this.assertCanSignIn(user)
    if (user.platformRole || user.isSuperAdmin) {
      throw new ForbiddenException(
        apiMessage('auth.useAdminHost'),
      )
    }

    const refreshToken = crypto.randomBytes(32).toString('base64url')
    const refreshTokenHash = this.hashRefreshToken(refreshToken)

    let membership: { tenantId: string; role: MembershipRole }
    try {
      membership = await this.requireActiveMembership(user.id)
    } catch (e) {
      this.logger.warn(
        `[${meta.rid}] Google membership failed email=${meta.email} userId=${user.id}: ${
          e instanceof Error ? e.message : String(e)
        }`,
      )
      throw e
    }

    const session = await this.prisma.authSession.create({
      data: {
        userId: user.id,
        userAgent: meta.userAgent,
        ip: meta.ip,
        refreshTokenHash,
        audience: AuthTokenAudience.APP,
        tenantId: membership.tenantId,
        lastSeenAt: new Date(),
      },
    })
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    })

    await this.enforceSingleSession(user.id, membership.tenantId, session.id)

    const { accessToken, expiresIn } = await this.issueAccessToken(
      await this.accessPayload(user, session.id, TOKEN_AUDIENCE_APP, membership),
    )

    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      expiresIn,
      user: {
        ...this.sanitizeUser(user, membership),
        sessionId: session.id,
      },
    }
  }

  private async findPendingTenantInvitation(email: string) {
    return this.prisma.tenantInvitation.findFirst({
      where: {
        email,
        revokedAt: null,
        acceptedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    })
  }

  private async acceptTenantInvitationWithGoogle(
    invitation: {
      id: string
      tenantId: string
      role: MembershipRole
      teamIds: string[]
      email: string
    },
    googleUser: GoogleOAuthProfile,
    existing:
      | {
          id: string
          googleId: string | null
          platformRole: PlatformRole | null
          isSuperAdmin: boolean
        }
      | null,
  ) {
    const email = invitation.email.toLowerCase()
    let userId = existing?.id

    if (!userId) {
      const created = await this.prisma.user.create({
        data: {
          email,
          fullName: googleUser.fullName?.trim() || null,
          googleId: googleUser.googleId,
          passwordHash: '',
          isSuperAdmin: false,
          platformRole: null,
          status: UserStatus.ACTIVE,
        },
        select: { id: true },
      })
      userId = created.id
    } else if (!existing!.googleId && googleUser.emailVerified) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { googleId: googleUser.googleId },
      })
    }

    // One company per account — refuse linking into a second merchant workspace.
    // tenant-scope-ignore: cross-tenant existence check (no same-tenant filter by design)
    const otherCompany = await this.prisma.membership.findFirst({
      where: { userId: userId!, tenantId: { not: invitation.tenantId }, disabledAt: null },
      select: { id: true },
    })
    if (otherCompany) {
      throw new ConflictException(apiMessage('team.belongsToOtherCompany'))
    }

    const existingMembership = await this.prisma.membership.findUnique({
      where: { userId_tenantId: { userId, tenantId: invitation.tenantId } },
    })

    await this.prisma.$transaction(async (tx) => {
      if (existingMembership) {
        await tx.membership.update({
          where: { id: existingMembership.id },
          data: { role: invitation.role, disabledAt: null },
        })
      } else {
        await tx.membership.create({
          data: {
            userId: userId!,
            tenantId: invitation.tenantId,
            role: invitation.role,
          },
        })
      }
      await tx.tenantInvitation.update({
        where: { id: invitation.id },
        data: { acceptedAt: new Date() },
      })
      if (invitation.teamIds.length) {
        const teams = await tx.workTeam.findMany({
          where: { tenantId: invitation.tenantId, id: { in: invitation.teamIds } },
          select: { id: true },
        })
        if (teams.length) {
          await tx.workTeamMember.createMany({
            data: teams.map((team) => ({ teamId: team.id, userId: userId! })),
            skipDuplicates: true,
          })
        }
      }
      const u = await tx.user.findUnique({
        where: { id: userId! },
        select: { tenantId: true },
      })
      if (!u?.tenantId) {
        await tx.user.update({
          where: { id: userId! },
          data: { tenantId: invitation.tenantId },
        })
      }
    })

    await this.audit.record({
      actorUserId: userId,
      tenantId: invitation.tenantId,
      action: 'TEAM_INVITE_ACCEPTED',
      targetType: 'TenantInvitation',
      targetId: invitation.id,
      metadata: { email, role: invitation.role, via: 'google' },
    })

    return this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: this.googleAuthUserSelect(),
    })
  }

  private async assertGoogleSignupRateLimit(email: string, ip: string | null) {
    const since = new Date(Date.now() - GOOGLE_SIGNUP_RATE_WINDOW_MS)
    const [byEmail, byIp] = await Promise.all([
      this.prisma.googleSignupToken.count({
        where: { email, createdAt: { gte: since } },
      }),
      ip
        ? this.prisma.auditLog.count({
            where: {
              action: {
                in: ['GOOGLE_SIGNUP_TOKEN_ISSUED', 'GOOGLE_SIGNUP_COMPLETED'],
              },
              ip,
              createdAt: { gte: since },
            },
          })
        : Promise.resolve(0),
    ])
    if (byEmail >= GOOGLE_SIGNUP_MAX_PER_EMAIL || byIp >= GOOGLE_SIGNUP_MAX_PER_IP) {
      throw new HttpException(
        apiMessage('auth.tooManySignups'),
        HttpStatus.TOO_MANY_REQUESTS,
      )
    }
  }

  private async issueGoogleSignupCompleteToken(
    googleUser: GoogleOAuthProfile,
    email: string,
  ): Promise<string> {
    const jti = crypto.randomBytes(24).toString('base64url')
    const expiresAt = new Date(Date.now() + GOOGLE_SIGNUP_TOKEN_TTL_SEC * 1000)
    await this.prisma.googleSignupToken.create({
      data: {
        jti,
        email,
        googleId: googleUser.googleId,
        expiresAt,
      },
    })
    const payload: GoogleSignupJwtPayload = {
      typ: GOOGLE_SIGNUP_TOKEN_TYP,
      jti,
      email,
      fullName: googleUser.fullName?.trim() || email,
      googleId: googleUser.googleId,
      picture: googleUser.picture,
    }
    return this.jwt.signAsync(payload, { expiresIn: GOOGLE_SIGNUP_TOKEN_TTL_SEC })
  }

  private async consumeGoogleSignupCompleteToken(
    token: string,
  ): Promise<GoogleSignupJwtPayload> {
    let payload: GoogleSignupJwtPayload
    try {
      payload = await this.jwt.verifyAsync<GoogleSignupJwtPayload>(token)
    } catch {
      throw new UnauthorizedException(
        apiMessage('auth.googleSignupTokenExpiredOrInvalid'),
      )
    }
    if (
      payload.typ !== GOOGLE_SIGNUP_TOKEN_TYP ||
      !payload.jti ||
      !payload.email ||
      !payload.googleId
    ) {
      throw new UnauthorizedException(apiMessage('auth.googleSignupTokenInvalid'))
    }

    const row = await this.prisma.googleSignupToken.findUnique({
      where: { jti: payload.jti },
    })
    if (!row || row.usedAt || row.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException(
        apiMessage('auth.googleSignupTokenExpiredOrUsed'),
      )
    }
    if (row.email !== payload.email.toLowerCase().trim() || row.googleId !== payload.googleId) {
      throw new UnauthorizedException(apiMessage('auth.googleSignupTokenInvalid'))
    }

    const updated = await this.prisma.googleSignupToken.updateMany({
      where: { jti: payload.jti, usedAt: null },
      data: { usedAt: new Date() },
    })
    if (updated.count !== 1) {
      throw new UnauthorizedException(
        apiMessage('auth.googleSignupTokenUsed'),
      )
    }

    return {
      ...payload,
      email: payload.email.toLowerCase().trim(),
      picture: payload.picture ?? null,
    }
  }

  private authUserSelect() {
    return {
      id: true,
      email: true,
      passwordHash: true,
      googleId: true,
      isSuperAdmin: true,
      platformRole: true,
      status: true,
      tokenVersion: true,
      tenantId: true,
      fullName: true,
      phone: true,
      mustChangePassword: true,
      totpEnabled: true,
      platformPermissions: { select: { permission: true } },
    } as const
  }

  private googleAuthUserSelect() {
    return this.authUserSelect()
  }

  private assertCanSignIn(user: { status: UserStatus }) {
    if (user.status === UserStatus.DISABLED) {
      throw new UnauthorizedException(apiMessage('auth.accountDisabled'))
    }
  }

  /**
   * Login-default membership only: prefer `User.tenantId` (last workspace for NEXT login),
   * else the oldest active membership. Never use this for /me or refresh mid-session.
   */
  private async requireActiveMembership(userId: string): Promise<{
    tenantId: string
    role: MembershipRole
  }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { tenantId: true },
    })
    if (user?.tenantId) {
      const preferred = await this.prisma.membership.findFirst({
        where: { userId, tenantId: user.tenantId, disabledAt: null },
        select: { tenantId: true, role: true },
      })
      if (preferred) return preferred
    }
    const membership = await this.prisma.membership.findFirst({
      where: { userId, disabledAt: null },
      orderBy: { createdAt: 'asc' },
      select: { tenantId: true, role: true },
    })
    if (!membership) {
      throw new ForbiddenException(apiMessage('auth.noActiveOrgContactOwner'))
    }
    // Align User.tenantId with the membership we actually signed (login default).
    if (user?.tenantId !== membership.tenantId) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { tenantId: membership.tenantId },
      })
    }
    return membership
  }

  /** Active membership for this request/session — ALWAYS from token/session tenantId. */
  private async requireMembershipForTenant(
    userId: string,
    tenantId: string,
  ): Promise<{ tenantId: string; role: MembershipRole }> {
    const membership = await this.prisma.membership.findFirst({
      where: { userId, tenantId, disabledAt: null },
      select: { tenantId: true, role: true },
    })
    if (!membership) {
      throw new ForbiddenException(apiMessage('auth.noActiveOrgContactOwner'))
    }
    return membership
  }

  private async resolveTenantLogoMeta(tenantId: string): Promise<{
    logo: string | null
    shopDomain: string | null
  }> {
    const [tenant, company, shop] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { logoUrl: true, appearanceDefaults: true },
      }),
      this.prisma.tenantCompany.findUnique({
        where: { tenantId },
        select: { logo: true },
      }),
      this.prisma.appConnection.findFirst({
        where: { tenantId, provider: 'shopify', status: 'CONNECTED' },
        orderBy: { updatedAt: 'desc' },
        select: { externalAccountId: true },
      }),
    ])
    return {
      logo: pickWorkspaceLogo({
        companyLogo: company?.logo,
        tenantLogoUrl: tenant?.logoUrl,
        appearanceLogo: workspaceLogoFromAppearance(tenant?.appearanceDefaults),
      }),
      shopDomain: shop?.externalAccountId?.trim() || null,
    }
  }

  /**
   * Workspaces the user can enter. `activeTenantId` comes from the request token —
   * never from User.tenantId (that is only the next-login default).
   */
  async listWorkspaces(userId: string, tokenTenantId?: string | null) {
    const allRows = await this.prisma.membership.findMany({
      where: { userId, disabledAt: null },
      orderBy: { createdAt: 'asc' },
      select: {
        role: true,
        tenantId: true,
        tenant: {
          select: { id: true, name: true, slug: true, appearanceDefaults: true, logoUrl: true },
        },
      },
    })
    const rows = allRows.filter((r) => !isTenantArchived(r.tenant.appearanceDefaults))
    const tenantIds = rows.map((r) => r.tenant.id)
    const [companies, shops] = await Promise.all([
      tenantIds.length
        ? this.prisma.tenantCompany.findMany({
            where: { tenantId: { in: tenantIds } },
            select: { tenantId: true, logo: true },
          })
        : Promise.resolve([] as Array<{ tenantId: string; logo: string | null }>),
      tenantIds.length
        ? this.prisma.appConnection.findMany({
            where: { tenantId: { in: tenantIds }, provider: 'shopify', status: 'CONNECTED' },
            orderBy: { updatedAt: 'desc' },
            select: { tenantId: true, externalAccountId: true },
          })
        : Promise.resolve([] as Array<{ tenantId: string; externalAccountId: string }>),
    ])
    const companyLogo = new Map(companies.map((c) => [c.tenantId, c.logo]))
    const shopDomain = new Map<string, string>()
    for (const s of shops) {
      if (!shopDomain.has(s.tenantId) && s.externalAccountId?.trim()) {
        shopDomain.set(s.tenantId, s.externalAccountId.trim())
      }
    }
    const activeTenantId = tokenTenantId?.trim() || rows[0]?.tenantId || null
    return {
      activeTenantId,
      workspaces: rows.map((r) => ({
        tenantId: r.tenant.id,
        name: r.tenant.name,
        slug: r.tenant.slug,
        logo: pickWorkspaceLogo({
          companyLogo: companyLogo.get(r.tenant.id),
          tenantLogoUrl: r.tenant.logoUrl,
          appearanceLogo: workspaceLogoFromAppearance(r.tenant.appearanceDefaults),
        }),
        shopDomain: shopDomain.get(r.tenant.id) ?? null,
        role: r.role,
        active: r.tenant.id === activeTenantId,
      })),
    }
  }

  /**
   * Switch active workspace: verify membership, remember on User.tenantId (next login only),
   * revoke current session, issue new access + refresh scoped to the target tenant.
   * Other sessions keep their own AuthSession.tenantId.
   *
   * Hot path: membership + user in parallel; revoke + pin + new session in one transaction;
   * audit + login history fire-and-forget (do not await).
   */
  async switchWorkspace(
    userId: string,
    tenantId: string,
    currentSessionId: string | undefined,
    meta?: { userAgent?: string; ip?: string },
    fromTokenTenantId?: string | null,
  ) {
    const t0 = Date.now()
    const [membership, user] = await Promise.all([
      this.prisma.membership.findFirst({
        where: { userId, tenantId, disabledAt: null },
        select: {
          tenantId: true,
          role: true,
          tenant: {
            select: {
              id: true,
              name: true,
              slug: true,
              appearanceDefaults: true,
              requireTwoFactorForAdmins: true,
              singleSessionPerUser: true,
            },
          },
        },
      }),
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: this.authUserSelect(),
      }),
    ])
    if (!membership || isTenantArchived(membership.tenant.appearanceDefaults)) {
      throw new ForbiddenException(apiMessage('auth.noActiveOrgContactOwner'))
    }
    this.assertCanSignIn(user)
    if (user.platformRole || user.isSuperAdmin) {
      throw new ForbiddenException(apiMessage('auth.useAdminHost'))
    }

    const fromTenantId = fromTokenTenantId ?? user.tenantId
    const refreshToken = crypto.randomBytes(32).toString('base64url')
    const refreshTokenHash = this.hashRefreshToken(refreshToken)
    const userAgent = meta?.userAgent ? meta.userAgent.slice(0, 512) : null
    const ip = meta?.ip ? meta.ip.slice(0, 128) : null
    const membershipRef = { tenantId: membership.tenantId, role: membership.role }

    // Pin default workspace + revoke old session + create new session atomically.
    const session = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { tenantId: membership.tenantId, lastLoginAt: new Date() },
      })
      if (currentSessionId) {
        await tx.authSession.updateMany({
          where: { id: currentSessionId, userId, revokedAt: null },
          data: { revokedAt: new Date(), refreshTokenHash: null },
        })
      }
      return tx.authSession.create({
        data: {
          userId,
          userAgent,
          ip,
          refreshTokenHash,
          audience: AuthTokenAudience.APP,
          tenantId: membership.tenantId,
          lastSeenAt: new Date(),
        },
      })
    })

    if (currentSessionId) {
      this.jwtAuthCache.invalidateSession(userId, currentSessionId)
    }

    const [{ accessToken, expiresIn }, logoMeta] = await Promise.all([
      this.issueAccessToken(
        await this.accessPayload(user, session.id, TOKEN_AUDIENCE_APP, membershipRef),
      ),
      this.resolveTenantLogoMeta(membership.tenantId),
      membership.tenant.singleSessionPerUser
        ? revokeUserSessions(this.prisma, userId, {
            exceptSessionId: session.id,
            audience: AuthTokenAudience.APP,
          }).then((revoked) => {
            if (revoked) this.jwtAuthCache.invalidateUser(userId)
          })
        : Promise.resolve(),
    ])

    // Audit + login history must not delay the response.
    void this.prisma.auditLog
      .create({
        data: {
          tenantId: membership.tenantId,
          userId,
          actorUserId: userId,
          action: 'auth.workspace.switch',
          category: 'auth',
          description: `switch workspace → ${membership.tenant.name}`,
          method: 'POST',
          path: '/auth/switch-workspace',
          entityType: 'Tenant',
          entityId: membership.tenantId,
          entityRef: membership.tenant.name,
          metadata: { fromTenantId, toTenantId: membership.tenantId },
          summaryKey: 'activity.action.auth.workspace.switch',
          summaryParams: {
            fromTenantId: fromTenantId ?? '',
            toTenantId: membership.tenantId,
            name: membership.tenant.name,
          },
          ip: ip ?? undefined,
          userAgent: userAgent ?? undefined,
        },
      })
      .catch((err) => this.logger.warn(`workspace switch audit failed: ${String(err)}`))
    void this.recordMerchantLogin(user.email ?? user.phone ?? user.id, user.id, true, meta)

    let mustEnrollTotp = false
    if (
      !user.totpEnabled &&
      (membership.role === MembershipRole.OWNER ||
        membership.role === MembershipRole.TENANT_ADMIN) &&
      membership.tenant.requireTwoFactorForAdmins
    ) {
      mustEnrollTotp = true
    }

    this.logger.log(`switchWorkspace ${Date.now() - t0}ms tenant=${membership.tenantId}`)

    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      expiresIn,
      user: {
        ...this.sanitizeUser(user, membershipRef),
        tenantName: membership.tenant.name,
        tenantLogo: logoMeta.logo,
        tenantSlug: membership.tenant.slug,
        sessionId: session.id,
        ...(mustEnrollTotp ? { mustEnrollTotp: true } : {}),
      },
    }
  }

  /** Create a new workspace (Tenant + Owner membership + defaults) and switch into it. */
  async createWorkspace(
    userId: string,
    input: { name: string; logo?: string | null },
    currentSessionId: string | undefined,
    meta?: { userAgent?: string; ip?: string },
    fromTokenTenantId?: string | null,
  ) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: this.authUserSelect(),
    })
    this.assertCanSignIn(user)
    if (user.platformRole || user.isSuperAdmin) {
      throw new ForbiddenException(apiMessage('auth.useAdminHost'))
    }

    // One company per account: company creation is signup-only for normal users.
    // tenant-scope-ignore: cross-tenant existence check (no tenantId filter by design)
    const existingMembership = await this.prisma.membership.findFirst({
      where: { userId, disabledAt: null },
      select: { id: true },
    })
    if (existingMembership) {
      throw new ForbiddenException(apiMessage('auth.oneCompanyOnly'))
    }

    const tenant = await this.prisma.$transaction(async (tx) => {
      return this.tenantProvisioning.provisionTenant(tx, {
        tenantName: input.name,
        adminUserId: userId,
        logo: input.logo,
      })
    })

    await this.prisma.auditLog.create({
      data: {
        tenantId: tenant.id,
        userId,
        actorUserId: userId,
        action: 'auth.workspace.create',
        category: 'auth',
        description: `create workspace ${tenant.name}`,
        method: 'POST',
        path: '/auth/workspaces',
        entityType: 'Tenant',
        entityId: tenant.id,
        metadata: { tenantId: tenant.id, name: tenant.name },
        summaryKey: 'activity.action.auth.workspace.create',
        summaryParams: { name: tenant.name },
        ip: meta?.ip?.slice(0, 128) ?? undefined,
        userAgent: meta?.userAgent?.slice(0, 512) ?? undefined,
      },
    })

    return this.switchWorkspace(userId, tenant.id, currentSessionId, meta, fromTokenTenantId)
  }

  private async accessPayload(
    user: {
      id: string
      email: string | null
      isSuperAdmin: boolean
      platformRole: PlatformRole | null
      tokenVersion: number
      platformPermissions?: { permission: PlatformPermission }[]
    },
    sid: string,
    audience: TokenAudience,
    membership?: { tenantId: string; role: MembershipRole } | null,
  ): Promise<JwtPayloadUser> {
    if (audience === TOKEN_AUDIENCE_ADMIN) {
      const platformRole =
        user.platformRole ?? (user.isSuperAdmin ? PlatformRole.SUPER_ADMIN : null)
      if (!platformRole) {
        throw new ForbiddenException(apiMessage('auth.noPlatformRole'))
      }
      const permissions =
        platformRole === PlatformRole.SUPER_ADMIN
          ? [...ALL_PLATFORM_PERMISSIONS]
          : (user.platformPermissions?.map((row) => row.permission) ?? [])
      return {
        sub: user.id,
        email: user.email ?? '',
        sid,
        tokenVersion: user.tokenVersion,
        aud: audience,
        platformRole,
        permissions,
        isSuperAdmin: platformRole === PlatformRole.SUPER_ADMIN,
        tenantId: null,
        membershipRole: null,
      }
    }

    const active = membership ?? (await this.requireActiveMembership(user.id))
    return {
      sub: user.id,
      email: user.email ?? '',
      sid,
      tokenVersion: user.tokenVersion,
      aud: audience,
      tenantId: active.tenantId,
      membershipRole: active.role,
      platformRole: null,
      permissions: [],
      isSuperAdmin: false,
    }
  }

  private googleSignupTenantName(googleUser: GoogleOAuthProfile, email: string): string {
    const fromName = googleUser.fullName?.trim()
    if (fromName) return fromName
    const local = email.split('@')[0]?.trim()
    return local || 'Mon organisation'
  }

  /** Comptes Google orphelins (sans membership) créés avant le flux /signup/complete. */
  private async upgradeGoogleOrphanAccount(
    userId: string,
    googleUser: GoogleOAuthProfile,
    email: string,
  ) {
    const tenantName = this.googleSignupTenantName(googleUser, email)

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { isSuperAdmin: false, platformRole: null },
      })
      await this.tenantProvisioning.provisionTenant(tx, {
        tenantName,
        tenantSlug: slugifyTenantName(tenantName),
        adminUserId: userId,
      })
    })

    return this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: this.googleAuthUserSelect(),
    })
  }

  private hashRefreshToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex')
  }

  private async issueAccessToken(payload: JwtPayloadUser): Promise<{
    accessToken: string
    expiresIn: number
  }> {
    const accessToken = await this.jwt.signAsync(payload)
    const decoded = this.jwt.decode(accessToken) as { exp?: number; iat?: number } | null
    const expiresIn =
      decoded?.exp && decoded?.iat
        ? Math.max(60, decoded.exp - decoded.iat)
        : 3600
    return { accessToken, expiresIn }
  }

  /** Read tenantId from an access JWT without requiring it to still be valid (ignore exp). */
  private peekTenantIdFromAccessToken(accessToken: string, expectedUserId: string, sid?: string): string | null {
    try {
      const payload = this.jwt.verify(accessToken.trim(), {
        ignoreExpiration: true,
      }) as JwtPayloadUser
      if (!payload?.sub || payload.sub !== expectedUserId) return null
      if (sid && payload.sid && payload.sid !== sid) return null
      const tid = payload.tenantId?.trim()
      return tid || null
    } catch {
      return null
    }
  }

  async refreshAccessToken(refreshToken: string, accessTokenHint?: string | null) {
    const hash = this.hashRefreshToken(refreshToken.trim())
    const session = await this.prisma.authSession.findFirst({
      where: { refreshTokenHash: hash, revokedAt: null },
      include: {
        user: {
          select: this.authUserSelect(),
        },
      },
    })
    if (!session?.user) {
      throw new UnauthorizedException(apiMessage('auth.refreshInvalidOrExpired'))
    }
    this.assertCanSignIn(session.user)
    const ageMs = Date.now() - session.createdAt.getTime()
    if (ageMs > REFRESH_TOKEN_TTL_MS) {
      await this.prisma.authSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date(), refreshTokenHash: null },
      })
      throw new UnauthorizedException(apiMessage('auth.refreshExpired'))
    }

    const user = session.user
    const audience: TokenAudience =
      session.audience === AuthTokenAudience.ADMIN ? TOKEN_AUDIENCE_ADMIN : TOKEN_AUDIENCE_APP
    if (audience === TOKEN_AUDIENCE_APP && (user.platformRole || user.isSuperAdmin)) {
      throw new ForbiddenException(
        apiMessage('auth.useAdminHost'),
      )
    }
    // Refresh keeps THIS session's workspace — never User.tenantId (other tabs may have switched).
    let membership: { tenantId: string; role: MembershipRole } | null = null
    if (audience === TOKEN_AUDIENCE_APP) {
      if (session.tenantId) {
        membership = await this.requireMembershipForTenant(user.id, session.tenantId)
      } else {
        // Legacy NULL: pin from the access token's tenantId only — never User.tenantId.
        const fromToken = accessTokenHint
          ? this.peekTenantIdFromAccessToken(accessTokenHint, user.id, session.id)
          : null
        if (!fromToken) {
          throw new UnauthorizedException(apiMessage('auth.refreshInvalidOrExpired'))
        }
        membership = await this.requireMembershipForTenant(user.id, fromToken)
        await this.prisma.authSession.update({
          where: { id: session.id },
          data: { tenantId: fromToken },
        })
      }
    }
    const { accessToken, expiresIn } = await this.issueAccessToken(
      await this.accessPayload(user, session.id, audience, membership),
    )

    let tenantMeta: { tenantName?: string; tenantLogo?: string | null; tenantSlug?: string } = {}
    if (membership) {
      const tenant = await this.prisma.tenant.findUnique({
        where: { id: membership.tenantId },
        select: { name: true, slug: true },
      })
      if (tenant) {
        const logoMeta = await this.resolveTenantLogoMeta(membership.tenantId)
        tenantMeta = {
          tenantName: tenant.name,
          tenantLogo: logoMeta.logo,
          tenantSlug: tenant.slug,
        }
      }
    }

    return {
      access_token: accessToken,
      expiresIn,
      user: {
        ...this.sanitizeUser(user, membership),
        ...tenantMeta,
        sessionId: session.id,
      },
    }
  }

  /**
   * Logging in never signs the user out elsewhere, unless the workspace opted into
   * « Une seule session par utilisateur ».
   */
  private async enforceSingleSession(userId: string, tenantId: string, keepSessionId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { singleSessionPerUser: true },
    })
    if (!tenant?.singleSessionPerUser) return
    const revoked = await revokeUserSessions(this.prisma, userId, {
      exceptSessionId: keepSessionId,
      audience: AuthTokenAudience.APP,
    })
    if (revoked) this.jwtAuthCache.invalidateUser(userId)
  }

  /** « Déconnecter les autres appareils », password change, admin actions. */
  async revokeOtherSessions(userId: string, keepSessionId?: string): Promise<number> {
    const revoked = await revokeUserSessions(this.prisma, userId, { exceptSessionId: keepSessionId })
    this.jwtAuthCache.invalidateUser(userId)
    return revoked
  }

  async revokeSession(sessionId: string, userId: string): Promise<void> {
    await this.prisma.authSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date(), refreshTokenHash: null },
    })
    this.jwtAuthCache.invalidateSession(userId, sessionId)
  }

  /**
   * Profile for the current request. Active workspace ALWAYS from the JWT/session
   * tenantId — never User.tenantId (that is only the next-login default).
   */
  async me(
    userId: string,
    sessionId?: string,
    audience?: TokenAudience,
    tokenTenantId?: string | null,
  ) {
    const needMembership = audience !== TOKEN_AUDIENCE_ADMIN && Boolean(tokenTenantId)
    // Wave 1: user + membership in parallel (JWT already has tenantId for app sessions).
    const [user, membershipRow] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: this.authUserSelect(),
      }),
      needMembership
        ? this.prisma.membership.findFirst({
            where: { userId, tenantId: tokenTenantId!, disabledAt: null },
            select: { tenantId: true, role: true },
          })
        : Promise.resolve(null),
    ])
    const membership =
      audience !== TOKEN_AUDIENCE_ADMIN && !user.platformRole && !user.isSuperAdmin
        ? membershipRow ??
          (tokenTenantId
            ? await this.requireMembershipForTenant(userId, tokenTenantId)
            : await this.requireActiveMembership(userId))
        : null
    let tenantMeta: { tenantName?: string; tenantLogo?: string | null; tenantSlug?: string } = {}
    if (membership) {
      // Wave 2: tenant + company logo in one parallel batch.
      const [tenant, company] = await Promise.all([
        this.prisma.tenant.findUnique({
          where: { id: membership.tenantId },
          select: { name: true, slug: true, logoUrl: true, appearanceDefaults: true },
        }),
        this.prisma.tenantCompany.findUnique({
          where: { tenantId: membership.tenantId },
          select: { logo: true },
        }),
      ])
      if (tenant) {
        tenantMeta = {
          tenantName: tenant.name,
          tenantLogo: pickWorkspaceLogo({
            companyLogo: company?.logo,
            tenantLogoUrl: tenant.logoUrl,
            appearanceLogo: workspaceLogoFromAppearance(tenant.appearanceDefaults),
          }),
          tenantSlug: tenant.slug,
        }
      }
    }
    const base = { ...this.sanitizeUser(user, membership), ...tenantMeta }
    return sessionId ? { ...base, sessionId } : base
  }

  sanitizeUser(
    user: {
      id: string
      email: string | null
      isSuperAdmin: boolean
      platformRole?: PlatformRole | null
      status?: UserStatus
      fullName?: string | null
      phone?: string | null
      mustChangePassword?: boolean
      platformPermissions?: { permission: string }[]
    },
    membership?: { tenantId: string; role: MembershipRole } | null,
  ) {
    const platformRole = user.platformRole ?? (user.isSuperAdmin ? PlatformRole.SUPER_ADMIN : null)
    const permissions =
      platformRole === PlatformRole.SUPER_ADMIN
        ? [...ALL_PLATFORM_PERMISSIONS]
        : (user.platformPermissions?.map((row) => row.permission) ?? [])
    return {
      id: user.id,
      // Phone-only employees have no e-mail (the API keeps a string for existing clients).
      email: user.email ?? '',
      isSuperAdmin: platformRole === PlatformRole.SUPER_ADMIN,
      platformRole,
      ...(user.mustChangePassword ? { mustChangePassword: true } : {}),
      ...(user.status ? { status: user.status } : {}),
      permissions,
      ...(membership
        ? { tenantId: membership.tenantId, membershipRole: membership.role }
        : {}),
      ...(user.fullName != null && user.fullName !== '' ? { fullName: user.fullName } : {}),
      ...(user.phone != null && user.phone !== '' ? { phone: user.phone } : {}),
      roles: [] as { id: string; slug: string; name: string }[],
    }
  }
}
