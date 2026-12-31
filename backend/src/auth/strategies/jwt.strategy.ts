import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PassportStrategy } from '@nestjs/passport'
import { MembershipRole, PlatformPermission, PlatformRole } from '@prisma/client'
import { Strategy, ExtractJwt } from 'passport-jwt'

import { apiMessage } from '../../common/api-text'
import { isDbUnavailableError } from '../../prisma/db-url'
import { PrismaService } from '../../prisma/prisma.service'
import { sanitizePermissionKeys } from '../../team/permissions'
import { pickWorkspaceLogo, workspaceLogoFromAppearance } from '../../tenant/workspace-logo'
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
  /** Team permission keys loaded with the JWT row (30 s cache). */
  teamPermissions?: string[]
  /** Plateforme (aud=admin) uniquement. */
  platformRole?: PlatformRole | null
  permissions?: PlatformPermission[]
  /** Compat : true si SUPER_ADMIN. */
  isSuperAdmin?: boolean
}

export type JwtPayload = JwtPayloadUser

const LAST_SEEN_WRITE_INTERVAL_MS = 5 * 60 * 1000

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
      throw new UnauthorizedException(apiMessage('auth.tokenInvalidOrStale'))
    }
    if (typeof payload.tokenVersion !== 'number') {
      throw new UnauthorizedException(apiMessage('auth.sessionRevoked'))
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

    let result: JwtPayloadUser
    try {
      result =
        aud === TOKEN_AUDIENCE_ADMIN
          ? await this.validateAdmin(payload, aud)
          : await this.validateApp(payload, aud)
    } catch (e) {
      // The session could not be checked (DB down): a valid token is not a 401 —
      // a 401 makes the app refresh / log the user out.
      if (isDbUnavailableError(e)) {
        throw new ServiceUnavailableException({ code: 'SERVICE_UNAVAILABLE', message: 'Serveur momentanément indisponible' })
      }
      throw e
    }

    this.authCache.set(cacheKey, result)
    return result
  }

  private async validateAdmin(
    payload: JwtPayloadUser,
    aud: TokenAudience,
  ): Promise<JwtPayloadUser> {
    const [user, session] = await Promise.all([
      this.prisma.user.findUnique({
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
      }),
      this.findSession(payload.sid, payload.sub),
    ])
    if (!user) throw new UnauthorizedException()
    if (user.status === 'DISABLED') {
      throw new UnauthorizedException(apiMessage('auth.accountDisabled'))
    }
    if (payload.tokenVersion !== user.tokenVersion) {
      throw new UnauthorizedException(apiMessage('auth.sessionRevoked'))
    }
    this.assertSession(session, payload.sid, aud)

    const platformRole =
      user.platformRole ?? (user.isSuperAdmin ? PlatformRole.SUPER_ADMIN : null)
    if (!platformRole) {
      throw new UnauthorizedException(apiMessage('auth.noPlatformRole'))
    }
    const permissions =
      platformRole === PlatformRole.SUPER_ADMIN
        ? (Object.values(PlatformPermission) as PlatformPermission[])
        : user.platformPermissions.map((row) => row.permission)
    return {
      sub: user.id,
      email: user.email ?? '',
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
    const tenantId = payload.tenantId?.trim() || null
    // One round trip for user + session + membership (each request after the auth cache expires).
    const [row] = await this.prisma.$queryRaw<
      Array<{
        id: string
        email: string
        status: string
        tokenVersion: number
        platformRole: PlatformRole | null
        isSuperAdmin: boolean
        fullName: string | null
        phone: string | null
        mustChangePassword: boolean
        sessionAudience: string | null
        sessionLastSeenAt: Date | null
        sessionTenantId: string | null
        membershipRole: MembershipRole | null
        tenantName: string | null
        tenantSlug: string | null
        tenantLogoUrl: string | null
        appearanceDefaults: unknown
        companyLogo: string | null
        teamPermissionsJson: unknown
      }>
    >`
      SELECT u.id, u.email, u.status::text AS status, u."tokenVersion", u."platformRole"::text AS "platformRole",
             u."isSuperAdmin", u."fullName", u.phone, u."mustChangePassword",
             s.audience::text AS "sessionAudience", s."lastSeenAt" AS "sessionLastSeenAt",
             s."tenantId" AS "sessionTenantId",
             m.role::text AS "membershipRole",
             t.name AS "tenantName", t.slug AS "tenantSlug", t."logoUrl" AS "tenantLogoUrl",
             t."appearanceDefaults" AS "appearanceDefaults",
             c.logo AS "companyLogo",
             (
               SELECT COALESCE(json_agg(wt.permissions), '[]'::json)
               FROM "WorkTeamMember" wtm
               JOIN "WorkTeam" wt ON wt.id = wtm."teamId"
               WHERE wtm."userId" = u.id AND wt."tenantId" = ${tenantId}
             ) AS "teamPermissionsJson"
      FROM "User" u
      LEFT JOIN "AuthSession" s ON s.id = ${payload.sid} AND s."userId" = u.id AND s."revokedAt" IS NULL
      LEFT JOIN LATERAL (
        SELECT mb.role FROM "Membership" mb
        WHERE mb."userId" = u.id AND mb."tenantId" = ${tenantId} AND mb."disabledAt" IS NULL
        LIMIT 1
      ) m ON true
      LEFT JOIN "Tenant" t ON t.id = ${tenantId}
      LEFT JOIN "TenantCompany" c ON c."tenantId" = ${tenantId}
      WHERE u.id = ${payload.sub}
    `
    const user = row ?? null
    const session = row?.sessionAudience
      ? {
          audience: row.sessionAudience,
          lastSeenAt: row.sessionLastSeenAt,
          tenantId: row.sessionTenantId,
        }
      : null
    const membership = row?.membershipRole ? { role: row.membershipRole } : null
    if (!user) throw new UnauthorizedException()
    if (user.status === 'DISABLED') {
      throw new UnauthorizedException(apiMessage('auth.accountDisabled'))
    }
    if (payload.tokenVersion !== user.tokenVersion) {
      throw new UnauthorizedException(apiMessage('auth.sessionRevoked'))
    }
    this.assertSession(session, payload.sid, aud)

    if (user.platformRole || user.isSuperAdmin) {
      throw new UnauthorizedException(apiMessage('auth.useAdminHost'))
    }

    if (!tenantId) {
      throw new UnauthorizedException(apiMessage('auth.noActiveOrgReconnect'))
    }

    if (!membership) {
      throw new UnauthorizedException(apiMessage('auth.membershipInactive'))
    }

    // Legacy sessions: pin JWT tenant onto the row so refresh never picks User.tenantId.
    if (session && !session.tenantId) {
      void this.prisma.authSession
        .updateMany({
          where: { id: payload.sid, userId: payload.sub, tenantId: null, revokedAt: null },
          data: { tenantId },
        })
        .catch(() => undefined)
    }

    const teamPermissions = flattenTeamPermissions(row?.teamPermissionsJson)
    const result: JwtPayloadUser = {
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
      teamPermissions,
    }
    this.authCache.setMe(user.id, tenantId, payload.sid, {
      id: user.id,
      email: user.email ?? '',
      isSuperAdmin: false,
      platformRole: null,
      ...(row?.mustChangePassword ? { mustChangePassword: true } : {}),
      ...(user.status ? { status: user.status } : {}),
      permissions: [],
      tenantId,
      membershipRole: membership.role,
      ...(row?.fullName ? { fullName: row.fullName } : {}),
      ...(row?.phone ? { phone: row.phone } : {}),
      roles: [],
      ...(row?.tenantName ? { tenantName: row.tenantName } : {}),
      tenantLogo: pickWorkspaceLogo({
        companyLogo: row?.companyLogo,
        tenantLogoUrl: row?.tenantLogoUrl,
        appearanceLogo: workspaceLogoFromAppearance(row?.appearanceDefaults),
      }),
      ...(row?.tenantSlug ? { tenantSlug: row.tenantSlug } : {}),
      sessionId: payload.sid,
    })
    return result
  }

  private findSession(sid: string, userId: string) {
    return this.prisma.authSession.findFirst({
      where: { id: sid, userId, revokedAt: null },
      select: { audience: true, lastSeenAt: true },
    })
  }

  private assertSession(
    session: { audience: string; lastSeenAt: Date | null } | null,
    sid: string,
    aud: TokenAudience,
  ) {
    if (!session) {
      throw new UnauthorizedException(apiMessage('auth.tokenInvalidOrStale'))
    }
    const sessionAud = session.audience === 'ADMIN' ? TOKEN_AUDIENCE_ADMIN : TOKEN_AUDIENCE_APP
    if (sessionAud !== aud) {
      throw new UnauthorizedException(apiMessage('auth.audienceMismatch'))
    }
    this.touchSession(sid, session.lastSeenAt)
  }

  /** « Dernière activité » for Settings › Sécurité, written at most every few minutes. */
  private touchSession(sid: string, lastSeenAt: Date | null) {
    const staleBefore = new Date(Date.now() - LAST_SEEN_WRITE_INTERVAL_MS)
    if (lastSeenAt && lastSeenAt > staleBefore) return
    void this.prisma.authSession
      .updateMany({
        where: { id: sid, OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: staleBefore } }] },
        data: { lastSeenAt: new Date() },
      })
      .catch(() => undefined)
  }
}

function flattenTeamPermissions(raw: unknown): string[] {
  const keys = new Set<string>()
  const list = Array.isArray(raw) ? raw : []
  for (const item of list) {
    for (const key of sanitizePermissionKeys(item)) keys.add(key)
  }
  return [...keys]
}
