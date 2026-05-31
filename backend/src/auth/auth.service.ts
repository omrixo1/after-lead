import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import * as bcrypt from 'bcrypt'
import * as crypto from 'crypto'

import { AuditService } from '../audit/audit.service'
import { normalizeSessionIp } from '../common/http/session-ip.util'
import { PrismaService } from '../prisma/prisma.service'
import { TenantProvisioningService, slugifyTenantName } from '../tenant/tenant-provisioning.service'

import type { RegisterDto } from './dto/register.dto'
import type { JwtPayloadUser } from './strategies/jwt.strategy'
import type { GoogleOAuthProfile } from './strategies/google.strategy'

const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    private readonly tenantProvisioning: TenantProvisioningService,
  ) {}

  /**
   * Inscription SaaS : crée un **super-admin** (+ tenant provisionné comme pour un compte ERP classique).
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
          isSuperAdmin: true,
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
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        isSuperAdmin: true,
        tenantId: true,
        fullName: true,
        phone: true,
        salaryTnd: true,
        salaryPaymentType: true,
        moduleAccess: true,
        roles: {
          include: { role: true },
        },
        shopifyStoreAccess: {
          include: {
            shopifyStore: {
              select: { id: true, shopDomain: true, storeName: true },
            },
          },
        },
      },
    })
    if (!user) throw new UnauthorizedException('Invalid credentials')
    const ok = await bcrypt.compare(password, user.passwordHash)
    if (!ok) throw new UnauthorizedException('Invalid credentials')

    const refreshToken = crypto.randomBytes(32).toString('base64url')
    const refreshTokenHash = this.hashRefreshToken(refreshToken)

    const userAgent = meta?.userAgent ? meta.userAgent.slice(0, 512) : null
    const ip = meta?.ip ? meta.ip.slice(0, 128) : null

    // Une seule session active par adresse IP (évite les doublons multi-appareils / onglets).
    await this.revokeActiveSessionsForIp(user.id, ip)

    const session = await this.prisma.authSession.create({
      data: {
        userId: user.id,
        userAgent,
        ip,
        refreshTokenHash,
      },
    })

    const { accessToken, expiresIn } = await this.issueAccessToken({
      sub: user.id,
      email: user.email,
      isSuperAdmin: user.isSuperAdmin,
      sid: session.id,
      tenantId: user.tenantId ?? null,
    })

    const ipLabel = meta?.ip ? String(meta.ip).slice(0, 128) : null
    await this.audit.log({
      tenantId: user.tenantId ?? null,
      userId: user.id,
      userEmail: user.email,
      action: 'AUTH_LOGIN',
      description: ipLabel
        ? `Connexion réussie · ${user.email} · IP ${ipLabel}`
        : `Connexion réussie · ${user.email}`,
      method: 'POST',
      path: '/auth/login',
      entityType: 'auth',
      entityId: session.id,
      metadata: {
        ip: ipLabel,
        userAgent: meta?.userAgent ? String(meta.userAgent).slice(0, 256) : null,
      },
    })

    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      expiresIn,
      user: {
        ...this.sanitizeUser(user),
        assignedShopifyStores: this.mapAssignedShopifyStores(user),
        sessionId: session.id,
      },
    }
  }

  async loginWithGoogle(
    googleUser: GoogleOAuthProfile,
    meta?: { userAgent?: string; ip?: string },
  ) {
    const email = googleUser.email.toLowerCase().trim()
    const userSelect = this.googleAuthUserSelect()

    let user = await this.prisma.user.findFirst({
      where: {
        OR: [{ googleId: googleUser.googleId }, { email }],
      },
      select: userSelect,
    })

    if (!user) {
      user = await this.createGoogleSuperAdminAccount(googleUser, email)
    } else if (!user.googleId) {
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: { googleId: googleUser.googleId },
        select: userSelect,
      })
    } else if (!user.tenantId?.trim() && user.passwordHash === '') {
      user = await this.upgradeGoogleSuperAdminAccount(user.id, googleUser, email)
    }

    const refreshToken = crypto.randomBytes(32).toString('base64url')
    const refreshTokenHash = this.hashRefreshToken(refreshToken)

    const userAgent = meta?.userAgent ? meta.userAgent.slice(0, 512) : null
    const ip = meta?.ip ? meta.ip.slice(0, 128) : null

    await this.revokeActiveSessionsForIp(user.id, ip)

    const session = await this.prisma.authSession.create({
      data: {
        userId: user.id,
        userAgent,
        ip,
        refreshTokenHash,
      },
    })

    const { accessToken, expiresIn } = await this.issueAccessToken({
      sub: user.id,
      email: user.email,
      isSuperAdmin: user.isSuperAdmin,
      sid: session.id,
      tenantId: user.tenantId ?? null,
    })

    const ipLabel = meta?.ip ? String(meta.ip).slice(0, 128) : null
    await this.audit.log({
      tenantId: user.tenantId ?? null,
      userId: user.id,
      userEmail: user.email,
      action: 'AUTH_LOGIN',
      description: ipLabel
        ? `Connexion Google réussie · ${user.email} · IP ${ipLabel}`
        : `Connexion Google réussie · ${user.email}`,
      method: 'GET',
      path: '/auth/google/callback',
      entityType: 'auth',
      entityId: session.id,
      metadata: {
        ip: ipLabel,
        userAgent: meta?.userAgent ? String(meta.userAgent).slice(0, 256) : null,
        provider: 'google',
      },
    })

    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      expiresIn,
      user: {
        ...this.sanitizeUser(user),
        assignedShopifyStores: this.mapAssignedShopifyStores(user),
        sessionId: session.id,
      },
    }
  }

  private googleAuthUserSelect() {
    return {
      id: true,
      email: true,
      passwordHash: true,
      googleId: true,
      isSuperAdmin: true,
      tenantId: true,
      fullName: true,
      phone: true,
      salaryTnd: true,
      salaryPaymentType: true,
      moduleAccess: true,
      roles: {
        include: { role: true },
      },
      shopifyStoreAccess: {
        include: {
          shopifyStore: {
            select: { id: true, shopDomain: true, storeName: true },
          },
        },
      },
    } as const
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
          isSuperAdmin: true,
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
        data: { isSuperAdmin: true },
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
          select: {
            id: true,
            email: true,
            isSuperAdmin: true,
            tenantId: true,
            fullName: true,
            phone: true,
            salaryTnd: true,
            salaryPaymentType: true,
            moduleAccess: true,
            roles: { include: { role: true } },
            shopifyStoreAccess: {
              include: {
                shopifyStore: {
                  select: { id: true, shopDomain: true, storeName: true },
                },
              },
            },
          },
        },
      },
    })
    if (!session?.user) {
      throw new UnauthorizedException('Refresh token invalide ou expiré.')
    }
    const ageMs = Date.now() - session.createdAt.getTime()
    if (ageMs > REFRESH_TOKEN_TTL_MS) {
      await this.prisma.authSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date(), refreshTokenHash: null },
      })
      throw new UnauthorizedException('Refresh token expiré.')
    }

    const user = session.user
    const { accessToken, expiresIn } = await this.issueAccessToken({
      sub: user.id,
      email: user.email,
      isSuperAdmin: user.isSuperAdmin,
      sid: session.id,
      tenantId: user.tenantId ?? null,
    })

    return {
      access_token: accessToken,
      expiresIn,
      user: {
        ...this.sanitizeUser(user),
        assignedShopifyStores: this.mapAssignedShopifyStores(user),
        sessionId: session.id,
      },
    }
  }

  private async revokeActiveSessionsForIp(userId: string, ip: string | null): Promise<void> {
    const targetKey = normalizeSessionIp(ip)
    const active = await this.prisma.authSession.findMany({
      where: { userId, revokedAt: null },
      select: { id: true, ip: true },
    })
    const ids = active.filter((s) => normalizeSessionIp(s.ip) === targetKey).map((s) => s.id)
    if (!ids.length) return
    await this.prisma.authSession.updateMany({
      where: { id: { in: ids } },
      data: { revokedAt: new Date(), refreshTokenHash: null },
    })
  }

  async revokeSession(sessionId: string, userId: string): Promise<void> {
    await this.prisma.authSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date(), refreshTokenHash: null },
    })
  }

  async me(userId: string, sessionId?: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        isSuperAdmin: true,
        tenantId: true,
        fullName: true,
        phone: true,
        salaryTnd: true,
        salaryPaymentType: true,
        moduleAccess: true,
        roles: { include: { role: true } },
        shopifyStoreAccess: {
          include: {
            shopifyStore: {
              select: { id: true, shopDomain: true, storeName: true },
            },
          },
        },
      },
    })
    const base = this.sanitizeUser(user)
    const assigned = this.mapAssignedShopifyStores(user)
    return sessionId
      ? { ...base, sessionId, assignedShopifyStores: assigned }
      : { ...base, assignedShopifyStores: assigned }
  }

  private mapAssignedShopifyStores(user: {
    isSuperAdmin: boolean
    shopifyStoreAccess?: {
      shopifyStore: { id: string; shopDomain: string; storeName: string | null } | null
    }[]
  }): { id: string; shopDomain: string; storeName: string | null }[] {
    if (user.isSuperAdmin) return []
    return (
      user.shopifyStoreAccess?.flatMap((a) =>
        a.shopifyStore
          ? [
              {
                id: a.shopifyStore.id,
                shopDomain: a.shopifyStore.shopDomain,
                storeName: a.shopifyStore.storeName,
              },
            ]
          : [],
      ) ?? []
    )
  }

  private salaryTndToFiniteNumber(
    d: { toNumber: () => number; toString: () => string } | null | undefined,
  ): number | null {
    if (d == null) return null
    try {
      const n = d.toNumber()
      if (Number.isFinite(n)) return n
    } catch {
      /* ignore */
    }
    try {
      const n = Number.parseFloat(d.toString())
      if (Number.isFinite(n)) return n
    } catch {
      /* ignore */
    }
    return null
  }

  sanitizeUser(user: {
    id: string
    email: string
    isSuperAdmin: boolean
    tenantId?: string | null
    fullName?: string | null
    phone?: string | null
    salaryTnd?: { toNumber: () => number; toString: () => string } | null
    salaryPaymentType?: string | null
    moduleAccess?: string[] | null
    roles?: { role: { id: string; slug: string; name: string } }[]
  }) {
    const salaryNum = this.salaryTndToFiniteNumber(user.salaryTnd ?? null)
    return {
      id: user.id,
      email: user.email,
      isSuperAdmin: user.isSuperAdmin,
      ...(user.tenantId ? { tenantId: user.tenantId } : {}),
      ...(user.fullName != null && user.fullName !== '' ? { fullName: user.fullName } : {}),
      ...(user.phone != null && user.phone !== '' ? { phone: user.phone } : {}),
      ...(salaryNum != null
        ? {
            salaryTnd: salaryNum,
            salaryPaymentType: (user.salaryPaymentType ?? 'monthly') as
              | 'monthly'
              | 'weekly'
              | 'per_task',
          }
        : {}),
      moduleAccess: user.moduleAccess ?? [],
      roles:
        user.roles?.map((ur) => ({
          id: ur.role.id,
          slug: ur.role.slug,
          name: ur.role.name,
        })) ?? [],
    }
  }
}
