import { Injectable, UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PassportStrategy } from '@nestjs/passport'
import { MembershipRole, PlatformPermission, PlatformRole } from '@prisma/client'
import { Strategy, ExtractJwt } from 'passport-jwt'

import { PrismaService } from '../../prisma/prisma.service'
import { JwtAuthCacheService } from '../jwt-auth-cache.service'
import {
  isTokenAudience,
  TOKEN_AUDIENCE_ADMIN,
  TOKEN_AUDIENCE_APP,
  type TokenAudience,
} from '../token-audience'

export type JwtPayloadUser = {
  sub: string
  email: string
  sid: string
  tokenVersion: number
  aud: TokenAudience
  /** Marchand (aud=app) — issu de Membership active, pas User.tenantId. */
  tenantId?: string | null
  membershipRole?: MembershipRole | null
  /** Plateforme (aud=admin) uniquement. */
  platformRole?: PlatformRole | null
  permissions?: PlatformPermission[]
  /** Compat : true si SUPER_ADMIN. */
  isSuperAdmin?: boolean
}

export type JwtPayload = JwtPayloadUser

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly authCache: JwtAuthCacheService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
    })
  }

  async validate(payload: JwtPayloadUser): Promise<JwtPayloadUser> {
    if (!payload?.sid || typeof payload.sid !== 'string') {
      throw new UnauthorizedException('Jeton invalide ou session obsolète — reconnectez-vous.')
    }
    if (typeof payload.tokenVersion !== 'number') {
      throw new UnauthorizedException('Session révoquée — reconnectez-vous.')
    }

    const aud: TokenAudience = isTokenAudience(payload.aud) ? payload.aud : TOKEN_AUDIENCE_APP
    const cacheKey = JwtAuthCacheService.cacheKey({
      sub: payload.sub,
      sid: payload.sid,
      tokenVersion: payload.tokenVersion,
      aud,
      tenantId: payload.tenantId,
    })
    const hit = this.authCache.get(cacheKey)
    if (hit) return hit

    const result =
      aud === TOKEN_AUDIENCE_ADMIN
        ? await this.validateAdmin(payload, aud)
        : await this.validateApp(payload, aud)

    this.authCache.set(cacheKey, result)
    return result
  }

  private async validateAdmin(
    payload: JwtPayloadUser,
    aud: TokenAudience,
  ): Promise<JwtPayloadUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        status: true,
        tokenVersion: true,
        platformRole: true,
        isSuperAdmin: true,
        platformPermissions: { select: { permission: true } },
      },
    })
    if (!user) throw new UnauthorizedException()
    if (user.status === 'DISABLED') {
      throw new UnauthorizedException('Compte désactivé.')
    }
    if (payload.tokenVersion !== user.tokenVersion) {
      throw new UnauthorizedException('Session révoquée — reconnectez-vous.')
    }
    await this.assertSession(payload.sid, user.id, aud)

    const platformRole =
      user.platformRole ?? (user.isSuperAdmin ? PlatformRole.SUPER_ADMIN : null)
    if (!platformRole) {
      throw new UnauthorizedException('Compte sans rôle plateforme.')
    }
    const permissions =
      platformRole === PlatformRole.SUPER_ADMIN
        ? (Object.values(PlatformPermission) as PlatformPermission[])
        : user.platformPermissions.map((row) => row.permission)
    return {
      sub: user.id,
      email: user.email,
      sid: payload.sid,
      tokenVersion: user.tokenVersion,
      aud,
      platformRole,
      permissions,
      isSuperAdmin: platformRole === PlatformRole.SUPER_ADMIN,
      tenantId: null,
      membershipRole: null,
    }
  }

  private async validateApp(
    payload: JwtPayloadUser,
    aud: TokenAudience,
  ): Promise<JwtPayloadUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        status: true,
        tokenVersion: true,
        platformRole: true,
        isSuperAdmin: true,
      },
    })
    if (!user) throw new UnauthorizedException()
    if (user.status === 'DISABLED') {
      throw new UnauthorizedException('Compte désactivé.')
    }
    if (payload.tokenVersion !== user.tokenVersion) {
      throw new UnauthorizedException('Session révoquée — reconnectez-vous.')
    }
    await this.assertSession(payload.sid, user.id, aud)

    if (user.platformRole || user.isSuperAdmin) {
      throw new UnauthorizedException('Compte After Lead : utilisez admin.afterlead.io')
    }

    const tenantId = payload.tenantId?.trim()
    if (!tenantId) {
      throw new UnauthorizedException('Aucune organisation active — reconnectez-vous.')
    }

    const membership = await this.prisma.membership.findFirst({
      where: { userId: user.id, tenantId, disabledAt: null },
      select: { role: true },
    })
    if (!membership) {
      throw new UnauthorizedException('Membership inactive — reconnectez-vous.')
    }

    return {
      sub: user.id,
      email: user.email,
      sid: payload.sid,
      tokenVersion: user.tokenVersion,
      aud,
      tenantId,
      membershipRole: membership.role,
      platformRole: null,
      permissions: [],
      isSuperAdmin: false,
    }
  }

  private async assertSession(sid: string, userId: string, aud: TokenAudience) {
    const session = await this.prisma.authSession.findFirst({
      where: { id: sid, userId, revokedAt: null },
      select: { audience: true },
    })
    if (!session) {
      throw new UnauthorizedException('Jeton invalide ou session obsolète — reconnectez-vous.')
    }
    const sessionAud = session.audience === 'ADMIN' ? TOKEN_AUDIENCE_ADMIN : TOKEN_AUDIENCE_APP
    if (sessionAud !== aud) {
      throw new UnauthorizedException('Audience de session incohérente — reconnectez-vous.')
    }
  }
}
