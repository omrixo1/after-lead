import { Injectable, UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PassportStrategy } from '@nestjs/passport'
import { PlatformRole } from '@prisma/client'
import { Strategy, ExtractJwt } from 'passport-jwt'

import { PrismaService } from '../../prisma/prisma.service'

export type JwtPayloadUser = {
  sub: string
  email: string
  isSuperAdmin: boolean
  sid: string
  /** Société ERP. Null pour un admin plateforme, qui n’a pas de tenant par défaut. */
  tenantId?: string | null
  tokenVersion: number
  platformRole: PlatformRole | null
}

export type JwtPayload = JwtPayloadUser

function resolvePlatformRole(
  platformRole: PlatformRole | null | undefined,
  isSuperAdmin: boolean,
): PlatformRole | null {
  if (platformRole) return platformRole
  return isSuperAdmin ? PlatformRole.SUPER_ADMIN : null
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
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

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        isSuperAdmin: true,
        tenantId: true,
        status: true,
        tokenVersion: true,
        platformRole: true,
      },
    })
    if (!user) throw new UnauthorizedException()
    if (user.status === 'DISABLED') {
      throw new UnauthorizedException('Compte désactivé.')
    }
    if (payload.tokenVersion !== user.tokenVersion) {
      throw new UnauthorizedException('Session révoquée — reconnectez-vous.')
    }

    const platformRole = resolvePlatformRole(user.platformRole, user.isSuperAdmin)
    return {
      sub: user.id,
      email: user.email,
      isSuperAdmin: platformRole === PlatformRole.SUPER_ADMIN,
      sid: payload.sid,
      tenantId: user.tenantId ?? null,
      tokenVersion: user.tokenVersion,
      platformRole,
    }
  }
}
