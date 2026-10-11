import { Injectable, UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PassportStrategy } from '@nestjs/passport'
import { Strategy, ExtractJwt } from 'passport-jwt'

import { PrismaService } from '../../prisma/prisma.service'

export type JwtPayloadUser = {
  sub: string
  email: string
  isSuperAdmin: boolean
  sid: string
  /** Société ERP (null si super-admin non rattaché ou compte legacy non migré). */
  tenantId?: string | null
}

export type JwtPayload = JwtPayloadUser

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

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, isSuperAdmin: true, tenantId: true },
    })
    if (!user) throw new UnauthorizedException()

    const session = await this.prisma.authSession.findFirst({
      where: { id: payload.sid, userId: user.id },
    })
    if (!session || session.revokedAt) {
      throw new UnauthorizedException('Session révoquée ou expirée — reconnectez-vous.')
    }

    return {
      sub: user.id,
      email: user.email,
      isSuperAdmin: user.isSuperAdmin,
      sid: payload.sid,
      tenantId: user.tenantId ?? null,
    }
  }
}
