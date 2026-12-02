import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import * as bcrypt from 'bcrypt'
import * as crypto from 'crypto'

import { AuthService } from '../auth/auth.service'
import { apiMessage } from '../common/api-text'
import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { PrismaService } from '../prisma/prisma.service'
import { JwtAuthCacheService } from '../auth/jwt-auth-cache.service'

const MOBILE_ACCESS_TTL = '15m'
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000

@Injectable()
export class MobileAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly auth: AuthService,
    private readonly config: ConfigService,
    private readonly jwtAuthCache: JwtAuthCacheService,
  ) {}

  private hashRefreshToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex')
  }

  async login(args: {
    email: string
    password: string
    deviceId: string
    model?: string
    appVersion?: string
    pin?: string
    meta?: { userAgent?: string; ip?: string | null }
  }) {
    // Réutilise le login marchand (mots de passe / Turnstile géré au controller).
    const base = await this.auth.login(args.email, args.password, {
      userAgent: args.meta?.userAgent,
      ip: args.meta?.ip ?? undefined,
    })
    if (!('user' in base)) {
      return base
    }

    const userId = base.user.id
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, mobilePinHash: true, tokenVersion: true, email: true },
    })
    if (!user) throw new UnauthorizedException(apiMessage('auth.invalidCredentials'))

    if (user.mobilePinHash) {
      if (!args.pin) {
        throw new UnauthorizedException('PIN requis')
      }
      const ok = await bcrypt.compare(args.pin, user.mobilePinHash)
      if (!ok) throw new UnauthorizedException('PIN invalide')
    }

    // Révoque l’ancienne session du même device, crée une session mobile.
    await this.prisma.authSession.updateMany({
      where: {
        userId,
        deviceId: args.deviceId,
        revokedAt: null,
        clientKind: 'mobile',
      },
      data: { revokedAt: new Date(), refreshTokenHash: null },
    })
    // Révoque aussi la session web créée par auth.login (évite double session).
    if (base.user.sessionId) {
      await this.prisma.authSession.updateMany({
        where: { id: base.user.sessionId, userId },
        data: { revokedAt: new Date(), refreshTokenHash: null },
      })
      this.jwtAuthCache.invalidateSession(userId, base.user.sessionId)
    }

    const membership = await this.prisma.membership.findFirst({
      where: { userId, disabledAt: null },
      select: { tenantId: true, role: true },
    })
    if (!membership) {
      throw new ForbiddenException('Aucun espace de travail actif.')
    }

    const refreshToken = crypto.randomBytes(32).toString('base64url')
    const session = await this.prisma.authSession.create({
      data: {
        userId,
        audience: 'APP',
        clientKind: 'mobile',
        deviceId: args.deviceId,
        deviceModel: args.model?.slice(0, 120) ?? null,
        appVersion: args.appVersion?.slice(0, 40) ?? null,
        lastSeenAt: new Date(),
        userAgent: args.meta?.userAgent?.slice(0, 512) ?? null,
        ip: args.meta?.ip?.slice(0, 128) ?? null,
        refreshTokenHash: this.hashRefreshToken(refreshToken),
        tenantId: membership.tenantId,
      },
    })

    const payload: JwtPayloadUser = {
      sub: user.id,
      email: user.email ?? '',
      sid: session.id,
      tokenVersion: user.tokenVersion,
      aud: TOKEN_AUDIENCE_APP,
      tenantId: membership.tenantId,
      membershipRole: membership.role,
    }
    const accessToken = await this.jwt.signAsync(payload, {
      expiresIn: (this.config.get<string>('MOBILE_JWT_EXPIRES_IN') ??
        MOBILE_ACCESS_TTL) as `${number}m`,
    })

    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      expiresIn: 15 * 60,
      token_type: 'Bearer',
      user: base.user,
      device: {
        deviceId: args.deviceId,
        model: args.model ?? null,
        appVersion: args.appVersion ?? null,
        sessionId: session.id,
      },
    }
  }

  /** Refresh + rotation du refresh token (mobile uniquement). */
  async refresh(args: { refreshToken: string; deviceId: string; appVersion?: string }) {
    const hash = this.hashRefreshToken(args.refreshToken.trim())
    const session = await this.prisma.authSession.findFirst({
      where: {
        refreshTokenHash: hash,
        revokedAt: null,
        clientKind: 'mobile',
        deviceId: args.deviceId,
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            status: true,
            tokenVersion: true,
            platformRole: true,
            isSuperAdmin: true,
          },
        },
      },
    })
    if (!session?.user) {
      throw new UnauthorizedException('Refresh token invalide ou expiré.')
    }
    if (session.user.status === 'DISABLED') {
      throw new UnauthorizedException('Compte désactivé.')
    }
    if (Date.now() - session.createdAt.getTime() > REFRESH_TOKEN_TTL_MS) {
      await this.prisma.authSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date(), refreshTokenHash: null },
      })
      throw new UnauthorizedException('Refresh token expiré.')
    }

    const membership = await this.prisma.membership.findFirst({
      where: { userId: session.userId, disabledAt: null },
      select: { tenantId: true, role: true },
    })
    if (!membership) throw new ForbiddenException('Aucun espace de travail actif.')

    const newRefresh = crypto.randomBytes(32).toString('base64url')
    await this.prisma.authSession.update({
      where: { id: session.id },
      data: {
        refreshTokenHash: this.hashRefreshToken(newRefresh),
        lastSeenAt: new Date(),
        appVersion: args.appVersion?.slice(0, 40) ?? session.appVersion,
      },
    })
    this.jwtAuthCache.invalidateSession(session.userId, session.id)

    const payload: JwtPayloadUser = {
      sub: session.user.id,
      email: session.user.email ?? '',
      sid: session.id,
      tokenVersion: session.user.tokenVersion,
      aud: TOKEN_AUDIENCE_APP,
      tenantId: membership.tenantId,
      membershipRole: membership.role,
    }
    const accessToken = await this.jwt.signAsync(payload, {
      expiresIn: (this.config.get<string>('MOBILE_JWT_EXPIRES_IN') ??
        MOBILE_ACCESS_TTL) as `${number}m`,
    })

    return {
      access_token: accessToken,
      refresh_token: newRefresh,
      expiresIn: 15 * 60,
      token_type: 'Bearer',
    }
  }

  async setPin(userId: string, pin: string) {
    const hash = await bcrypt.hash(pin, 12)
    await this.prisma.user.update({
      where: { id: userId },
      data: { mobilePinHash: hash },
    })
    return { ok: true as const }
  }

  async clearPin(userId: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { mobilePinHash: null },
    })
    return { ok: true as const }
  }

  async listDevices(userId: string) {
    const rows = await this.prisma.authSession.findMany({
      where: { userId, clientKind: 'mobile', revokedAt: null },
      orderBy: { lastSeenAt: 'desc' },
      select: {
        id: true,
        deviceId: true,
        deviceModel: true,
        appVersion: true,
        lastSeenAt: true,
        createdAt: true,
        ip: true,
      },
    })
    return { items: rows }
  }

  async revokeDevice(userId: string, sessionId: string) {
    await this.prisma.authSession.updateMany({
      where: { id: sessionId, userId, clientKind: 'mobile', revokedAt: null },
      data: { revokedAt: new Date(), refreshTokenHash: null },
    })
    this.jwtAuthCache.invalidateSession(userId, sessionId)
    return { ok: true as const }
  }

  /** Manager : révoquer un appareil d’un membre du tenant. */
  async revokeStaffDevice(args: {
    tenantId: string
    targetUserId: string
    sessionId: string
  }) {
    const member = await this.prisma.membership.findFirst({
      where: {
        tenantId: args.tenantId,
        userId: args.targetUserId,
        disabledAt: null,
      },
    })
    if (!member) throw new ForbiddenException('Membre introuvable.')
    await this.prisma.authSession.updateMany({
      where: {
        id: args.sessionId,
        userId: args.targetUserId,
        clientKind: 'mobile',
        revokedAt: null,
      },
      data: { revokedAt: new Date(), refreshTokenHash: null },
    })
    this.jwtAuthCache.invalidateSession(args.targetUserId, args.sessionId)
    return { ok: true as const }
  }
}
