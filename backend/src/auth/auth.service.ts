import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common'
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

import { normalizeSessionIp } from '../common/http/session-ip.util'
import { ALL_PLATFORM_PERMISSIONS } from '../platform-admin/platform-permissions'
import { PlatformAuditService } from '../platform-admin/platform-audit.service'
import { PrismaService } from '../prisma/prisma.service'
import { TenantProvisioningService, slugifyTenantName } from '../tenant/tenant-provisioning.service'

import type { RegisterDto } from './dto/register.dto'
import { JwtAuthCacheService } from './jwt-auth-cache.service'
import { TotpService } from './totp.service'
import type { JwtPayloadUser } from './strategies/jwt.strategy'
import type { GoogleOAuthProfile } from './strategies/google.strategy'
import {
  TOKEN_AUDIENCE_ADMIN,
  TOKEN_AUDIENCE_APP,
  type TokenAudience,
} from './token-audience'

const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000
/** Fenêtre de comptage des échecs login admin. */
const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000
/** Échecs max avant verrouillage temporaire. */
const ADMIN_LOGIN_MAX_FAILURES = 8

export type GoogleLookupOutcome =
  | 'existing_linked'
  | 'existing_linked_google_id'
  | 'existing_upgraded_tenant'
  | 'new_account_provisioned'

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly tenantProvisioning: TenantProvisioningService,
    private readonly audit: PlatformAuditService,
    private readonly jwtAuthCache: JwtAuthCacheService,
    private readonly totp: TotpService,
  ) {}

  /**
   * Inscription marchand : User (sans platformRole) + Tenant + Membership(OWNER).
   */
  async register(
    dto: RegisterDto,
    meta?: { userAgent?: string; ip?: string },
  ) {
    const email = dto.email.toLowerCase().trim()
    const exists = await this.prisma.user.findUnique({ where: { email } })
    if (exists) throw new ConflictException('Email already registered')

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
    const normalized = email.toLowerCase().trim()
    const user = await this.prisma.user.findUnique({
      where: { email: normalized },
      select: {
        id: true,
        passwordHash: true,
        status: true,
        platformRole: true,
        isSuperAdmin: true,
      },
    })
    const passwordOk = user ? await bcrypt.compare(password, user.passwordHash) : false
    if (!user || !passwordOk) {
      await this.recordMerchantLogin(normalized, user?.id ?? null, false, meta)
      throw new UnauthorizedException('Invalid credentials')
    }
    this.assertCanSignIn(user)
    if (user.platformRole || user.isSuperAdmin) {
      throw new ForbiddenException(
        'Compte After Lead : utilisez admin.afterlead.io',
      )
    }
    return this.completePasswordLogin(normalized, password, TOKEN_AUDIENCE_APP, meta)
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
      throw new UnauthorizedException('Invalid credentials')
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
        'Compte marchand — utilisez afterlead.io / app.afterlead.io.',
      )
    }

    const result = await this.completePasswordLogin(normalized, password, TOKEN_AUDIENCE_ADMIN, meta)
    if (!('user' in result)) {
      throw new UnauthorizedException('Invalid credentials')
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
    email: string,
    password: string,
    audience: TokenAudience,
    meta?: { userAgent?: string; ip?: string },
  ) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      select: this.authUserSelect(),
    })
    if (!user) throw new UnauthorizedException('Invalid credentials')
    const ok = await bcrypt.compare(password, user.passwordHash)
    if (!ok) throw new UnauthorizedException('Invalid credentials')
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
      throw new UnauthorizedException('Session de vérification expirée — reconnectez-vous')
    }
    if (payload.purpose !== 'totp-login' || !payload.sub) {
      throw new UnauthorizedException('Session de vérification invalide')
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: this.authUserSelect(),
    })
    if (!user) throw new UnauthorizedException('Compte introuvable')
    this.assertCanSignIn(user)
    const ok = await this.totp.verifyMerchantLogin(user.id, code)
    if (!ok) {
      await this.recordMerchantLogin(user.email, user.id, false, meta)
      throw new UnauthorizedException('Code invalide')
    }
    return this.issueSession(user, TOKEN_AUDIENCE_APP, meta)
  }

  private async issueSession(
    user: {
      id: string
      email: string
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
  ) {
    const refreshToken = crypto.randomBytes(32).toString('base64url')
    const refreshTokenHash = this.hashRefreshToken(refreshToken)

    const userAgent = meta?.userAgent ? meta.userAgent.slice(0, 512) : null
    const ip = meta?.ip ? meta.ip.slice(0, 128) : null

    await this.revokeActiveSessionsForIp(user.id, ip, audience)

    const session = await this.prisma.authSession.create({
      data: {
        userId: user.id,
        userAgent,
        ip,
        refreshTokenHash,
        audience: audience === TOKEN_AUDIENCE_ADMIN ? AuthTokenAudience.ADMIN : AuthTokenAudience.APP,
      },
    })
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    })

    const membership =
      audience === TOKEN_AUDIENCE_APP ? await this.requireActiveMembership(user.id) : null
    const { accessToken, expiresIn } = await this.issueAccessToken(
      await this.accessPayload(user, session.id, audience, membership),
    )

    if (audience === TOKEN_AUDIENCE_APP) {
      await this.recordMerchantLogin(user.email, user.id, true, meta)
    }

    // Espace exigeant la 2FA pour les admins : signaler l’activation requise.
    let mustEnrollTotp = false
    if (
      audience === TOKEN_AUDIENCE_APP &&
      membership &&
      !user.totpEnabled &&
      (membership.role === MembershipRole.OWNER ||
        membership.role === MembershipRole.TENANT_ADMIN)
    ) {
      const tenant = await this.prisma.tenant.findUnique({
        where: { id: membership.tenantId },
        select: { requireTwoFactorForAdmins: true },
      })
      mustEnrollTotp = tenant?.requireTwoFactorForAdmins ?? false
    }

    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      expiresIn,
      user: {
        ...this.sanitizeUser(user, membership),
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
        'Trop de tentatives — réessayez dans 15 minutes.',
      )
    }
    if (ip) {
      const ipFailures = await this.prisma.platformLoginAttempt.count({
        where: { ip, success: false, createdAt: { gte: since } },
      })
      if (ipFailures >= ADMIN_LOGIN_MAX_FAILURES * 2) {
        throw new ForbiddenException(
          'Trop de tentatives depuis cette adresse — réessayez plus tard.',
        )
      }
    }
  }

  private async recordPlatformLoginAttempt(email: string, ip: string | null, success: boolean) {
    await this.prisma.platformLoginAttempt.create({
      data: { email, ip, success },
    })
  }

  async loginWithGoogle(
    googleUser: GoogleOAuthProfile,
    meta?: { userAgent?: string; ip?: string; requestId?: string },
  ) {
    const email = googleUser.email.toLowerCase().trim()
    const userSelect = this.googleAuthUserSelect()
    const rid = meta?.requestId || 'n/a'

    let user = await this.prisma.user.findFirst({
      where: {
        OR: [{ googleId: googleUser.googleId }, { email }],
      },
      select: userSelect,
    })

    let lookupOutcome: GoogleLookupOutcome

    if (!user) {
      this.logger.log(
        `[${rid}] Google lookup: no account for email=${email} → provision tenant`,
      )
      user = await this.createGoogleSuperAdminAccount(googleUser, email)
      lookupOutcome = 'new_account_provisioned'
    } else if (!user.googleId) {
      this.logger.log(
        `[${rid}] Google lookup: existing email=${email} userId=${user.id} → link googleId`,
      )
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: { googleId: googleUser.googleId },
        select: userSelect,
      })
      lookupOutcome = 'existing_linked_google_id'
    } else if (!user.tenantId?.trim() && user.passwordHash === '' && !user.platformRole) {
      this.logger.log(
        `[${rid}] Google lookup: orphan google userId=${user.id} → upgrade tenant`,
      )
      user = await this.upgradeGoogleSuperAdminAccount(user.id, googleUser, email)
      lookupOutcome = 'existing_upgraded_tenant'
    } else {
      this.logger.log(
        `[${rid}] Google lookup: existing linked email=${email} userId=${user.id} status=${user.status} platformRole=${user.platformRole ?? 'null'}`,
      )
      lookupOutcome = 'existing_linked'
    }

    this.assertCanSignIn(user)
    if (user.platformRole || user.isSuperAdmin) {
      this.logger.warn(
        `[${rid}] Google login blocked: platform user email=${email} role=${user.platformRole}`,
      )
      throw new ForbiddenException(
        'Compte After Lead : utilisez admin.afterlead.io',
      )
    }

    const refreshToken = crypto.randomBytes(32).toString('base64url')
    const refreshTokenHash = this.hashRefreshToken(refreshToken)

    const userAgent = meta?.userAgent ? meta.userAgent.slice(0, 512) : null
    const ip = meta?.ip ? meta.ip.slice(0, 128) : null

    await this.revokeActiveSessionsForIp(user.id, ip, TOKEN_AUDIENCE_APP)

    const session = await this.prisma.authSession.create({
      data: {
        userId: user.id,
        userAgent,
        ip,
        refreshTokenHash,
        audience: AuthTokenAudience.APP,
      },
    })
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    })

    let membership: { tenantId: string; role: MembershipRole }
    try {
      membership = await this.requireActiveMembership(user.id)
    } catch (e) {
      this.logger.warn(
        `[${rid}] Google membership resolution failed email=${email} userId=${user.id}: ${
          e instanceof Error ? e.message : String(e)
        }`,
      )
      throw e
    }
    this.logger.log(
      `[${rid}] Google membership ok email=${email} tenantId=${membership.tenantId} role=${membership.role}`,
    )

    const { accessToken, expiresIn } = await this.issueAccessToken(
      await this.accessPayload(user, session.id, TOKEN_AUDIENCE_APP, membership),
    )

    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      expiresIn,
      lookupOutcome,
      user: {
        ...this.sanitizeUser(user, membership),
        sessionId: session.id,
      },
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
      totpEnabled: true,
      platformPermissions: { select: { permission: true } },
    } as const
  }

  private googleAuthUserSelect() {
    return this.authUserSelect()
  }

  private assertCanSignIn(user: { status: UserStatus }) {
    if (user.status === UserStatus.DISABLED) {
      throw new UnauthorizedException('Compte désactivé.')
    }
  }

  private async requireActiveMembership(userId: string): Promise<{
    tenantId: string
    role: MembershipRole
  }> {
    const membership = await this.prisma.membership.findFirst({
      where: { userId, disabledAt: null },
      orderBy: { createdAt: 'asc' },
      select: { tenantId: true, role: true },
    })
    if (!membership) {
      throw new ForbiddenException(
        'Aucune organisation active — contactez le propriétaire du compte.',
      )
    }
    return membership
  }

  private async accessPayload(
    user: {
      id: string
      email: string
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
        throw new ForbiddenException('Compte sans rôle plateforme.')
      }
      const permissions =
        platformRole === PlatformRole.SUPER_ADMIN
          ? [...ALL_PLATFORM_PERMISSIONS]
          : (user.platformPermissions?.map((row) => row.permission) ?? [])
      return {
        sub: user.id,
        email: user.email,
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
      email: user.email,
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

  private async createGoogleSuperAdminAccount(
    googleUser: GoogleOAuthProfile,
    email: string,
  ) {
    const fullName = googleUser.fullName?.trim() || null
    const tenantName = this.googleSignupTenantName(googleUser, email)

    await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          email,
          fullName,
          googleId: googleUser.googleId,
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

    return this.prisma.user.findUniqueOrThrow({
      where: { email },
      select: this.googleAuthUserSelect(),
    })
  }

  /** Comptes Google créés avant le provisionnement auto (super-admin + tenant). */
  private async upgradeGoogleSuperAdminAccount(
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

  async refreshAccessToken(refreshToken: string) {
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
      throw new UnauthorizedException('Refresh token invalide ou expiré.')
    }
    this.assertCanSignIn(session.user)
    const ageMs = Date.now() - session.createdAt.getTime()
    if (ageMs > REFRESH_TOKEN_TTL_MS) {
      await this.prisma.authSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date(), refreshTokenHash: null },
      })
      throw new UnauthorizedException('Refresh token expiré.')
    }

    const user = session.user
    const audience: TokenAudience =
      session.audience === AuthTokenAudience.ADMIN ? TOKEN_AUDIENCE_ADMIN : TOKEN_AUDIENCE_APP
    if (audience === TOKEN_AUDIENCE_APP && (user.platformRole || user.isSuperAdmin)) {
      throw new ForbiddenException(
        'Compte After Lead : utilisez admin.afterlead.io',
      )
    }
    const membership =
      audience === TOKEN_AUDIENCE_APP ? await this.requireActiveMembership(user.id) : null
    const { accessToken, expiresIn } = await this.issueAccessToken(
      await this.accessPayload(user, session.id, audience, membership),
    )

    return {
      access_token: accessToken,
      expiresIn,
      user: {
        ...this.sanitizeUser(user, membership),
        sessionId: session.id,
      },
    }
  }

  private async revokeActiveSessionsForIp(
    userId: string,
    ip: string | null,
    audience?: TokenAudience,
  ): Promise<void> {
    const targetKey = normalizeSessionIp(ip)
    const audienceFilter =
      audience === TOKEN_AUDIENCE_ADMIN
        ? AuthTokenAudience.ADMIN
        : audience === TOKEN_AUDIENCE_APP
          ? AuthTokenAudience.APP
          : undefined
    const active = await this.prisma.authSession.findMany({
      where: {
        userId,
        revokedAt: null,
        ...(audienceFilter ? { audience: audienceFilter } : {}),
      },
      select: { id: true, ip: true },
    })
    const ids = active.filter((s) => normalizeSessionIp(s.ip) === targetKey).map((s) => s.id)
    if (!ids.length) return
    await this.prisma.authSession.updateMany({
      where: { id: { in: ids } },
      data: { revokedAt: new Date(), refreshTokenHash: null },
    })
    this.jwtAuthCache.invalidateUser(userId)
  }

  async revokeSession(sessionId: string, userId: string): Promise<void> {
    await this.prisma.authSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date(), refreshTokenHash: null },
    })
    this.jwtAuthCache.invalidateSession(userId, sessionId)
  }

  async me(userId: string, sessionId?: string, audience?: TokenAudience) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: this.authUserSelect(),
    })
    const membership =
      audience !== TOKEN_AUDIENCE_ADMIN && !user.platformRole && !user.isSuperAdmin
        ? await this.prisma.membership.findFirst({
            where: { userId, disabledAt: null },
            orderBy: { createdAt: 'asc' },
            select: { tenantId: true, role: true },
          })
        : null
    const base = this.sanitizeUser(user, membership)
    return sessionId ? { ...base, sessionId } : base
  }

  sanitizeUser(
    user: {
      id: string
      email: string
      isSuperAdmin: boolean
      platformRole?: PlatformRole | null
      status?: UserStatus
      fullName?: string | null
      phone?: string | null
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
      email: user.email,
      isSuperAdmin: platformRole === PlatformRole.SUPER_ADMIN,
      platformRole,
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
