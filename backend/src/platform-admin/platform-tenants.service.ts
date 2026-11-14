import { createHash, randomBytes } from 'crypto'

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { MembershipRole } from '@prisma/client'

import { JwtAuthCacheService } from '../auth/jwt-auth-cache.service'
import { revokeUserSessions } from '../auth/session-revocation'
import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { seedTenantDefaults } from '../tenant/tenant-seed'
import { slugifyTenantName } from '../tenant/tenant-provisioning.service'
import { ConnectionsService } from '../apps/core/connections.service'
import { PrismaService } from '../prisma/prisma.service'

import { PlatformAuditService } from './platform-audit.service'

const INVITE_TTL_MS = 72 * 60 * 60 * 1000

function hashInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

@Injectable()
export class PlatformTenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: PlatformAuditService,
    private readonly connections: ConnectionsService,
    private readonly config: ConfigService,
    private readonly jwtAuthCache: JwtAuthCacheService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async list() {
    const tenants = await this.prisma.tenant.findMany({
      orderBy: { createdAt: 'desc' },
      take: 500,
      select: {
        id: true,
        name: true,
        slug: true,
        createdAt: true,
        _count: {
          select: {
            memberships: true,
            appConnections: true,
            orders: true,
          },
        },
        memberships: {
          where: { role: MembershipRole.OWNER, disabledAt: null },
          take: 1,
          select: {
            user: { select: { id: true, email: true, fullName: true } },
          },
        },
      },
    })
    return tenants.map((t) => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
      createdAt: t.createdAt,
      membersCount: t._count.memberships,
      connectionsCount: t._count.appConnections,
      ordersCount: t._count.orders,
      owner: t.memberships[0]?.user ?? null,
      status: t.memberships[0] ? 'active' : 'pending_owner',
    }))
  }

  async get(id: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        slug: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: { memberships: true, appConnections: true, orders: true },
        },
      },
    })
    if (!tenant) throw new NotFoundException('Tenant introuvable')
    return tenant
  }

  async members(tenantId: string) {
    await this.get(tenantId)
    return this.prisma.membership.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        role: true,
        disabledAt: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            status: true,
            lastLoginAt: true,
          },
        },
      },
    })
  }

  async listConnections(tenantId: string) {
    await this.get(tenantId)
    return this.connections.listForTenant(tenantId)
  }

  async activity(tenantId: string, page = 1, pageSize = 25) {
    await this.get(tenantId)
    const where = { tenantId }
    const [total, rows] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          action: true,
          description: true,
          actorUserId: true,
          targetType: true,
          targetId: true,
          createdAt: true,
          metadata: true,
        },
      }),
    ])
    return { total, page, pageSize, rows }
  }

  async create(
    actor: JwtPayloadUser,
    input: { name: string; slug?: string; ownerEmail: string; ownerFullName?: string },
    meta: { ip: string | null; userAgent: string | null },
  ) {
    const name = input.name.trim()
    const slug = (input.slug?.trim() || slugifyTenantName(name)).toLowerCase()
    const ownerEmail = input.ownerEmail.toLowerCase().trim()

    const slugTaken = await this.prisma.tenant.findUnique({ where: { slug }, select: { id: true } })
    if (slugTaken) throw new ConflictException('Slug déjà utilisé')

    const existingUser = await this.prisma.user.findUnique({
      where: { email: ownerEmail },
      select: { id: true, platformRole: true },
    })
    if (existingUser?.platformRole) {
      throw new BadRequestException('Email réservé à un compte After Lead')
    }

    const tenant = await this.prisma.tenant.create({
      data: { name, slug },
    })
    await this.prisma.$transaction((tx) => seedTenantDefaults(tx, tenant.id))

    const rawToken = randomBytes(32).toString('base64url')
    const invitation = await this.prisma.tenantInvitation.create({
      data: {
        tenantId: tenant.id,
        email: ownerEmail,
        role: MembershipRole.OWNER,
        tokenHash: hashInviteToken(rawToken),
        invitedById: actor.sub,
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      },
    })

    const inviteLink = `${this.appBase()}/invite/team?token=${encodeURIComponent(rawToken)}`

    await this.audit.record({
      actorUserId: actor.sub,
      tenantId: tenant.id,
      action: 'PLATFORM_TENANT_CREATED',
      targetType: 'Tenant',
      targetId: tenant.id,
      metadata: { ownerEmail, invitationId: invitation.id },
      ip: meta.ip,
      userAgent: meta.userAgent,
      description: `Marchand créé · ${name}`,
    })

    return {
      tenant: { id: tenant.id, name: tenant.name, slug: tenant.slug },
      invitation: {
        id: invitation.id,
        email: ownerEmail,
        role: MembershipRole.OWNER,
        expiresAt: invitation.expiresAt,
        inviteLink,
        ownerFullName: input.ownerFullName?.trim() || null,
      },
    }
  }

  async setMemberDisabled(
    actor: JwtPayloadUser,
    tenantId: string,
    membershipId: string,
    disabled: boolean,
    meta: { ip: string | null; userAgent: string | null },
  ) {
    const membership = await this.prisma.membership.findFirst({
      where: { id: membershipId, tenantId },
      include: { user: { select: { id: true, email: true } } },
    })
    if (!membership) throw new NotFoundException('Membre introuvable')

    if (disabled && membership.role === MembershipRole.OWNER) {
      const otherOwners = await this.prisma.membership.count({
        where: {
          tenantId,
          role: MembershipRole.OWNER,
          disabledAt: null,
          id: { not: membership.id },
        },
      })
      if (otherOwners < 1) {
        throw new BadRequestException('Impossible de désactiver le dernier OWNER')
      }
    }

    await this.prisma.membership.update({
      where: { id: membership.id },
      data: { disabledAt: disabled ? new Date() : null },
    })
    await this.prisma.user.update({
      where: { id: membership.userId },
      data: { tokenVersion: { increment: 1 } },
    })
    if (disabled) await revokeUserSessions(this.prisma, membership.userId)
    this.jwtAuthCache.invalidateUser(membership.userId)
    this.tenantContext.invalidateUser(membership.userId)

    await this.audit.record({
      actorUserId: actor.sub,
      tenantId,
      action: disabled ? 'PLATFORM_TENANT_MEMBER_DISABLED' : 'PLATFORM_TENANT_MEMBER_ENABLED',
      targetType: 'Membership',
      targetId: membership.id,
      metadata: { email: membership.user.email },
      ip: meta.ip,
      userAgent: meta.userAgent,
    })
    return { ok: true }
  }

  private appBase(): string {
    return (
      this.config.get<string>('PUBLIC_APP_URL')?.replace(/\/$/, '') ||
      this.config.get<string>('FRONTEND_URL')?.replace(/\/$/, '') ||
      'http://localhost:3003'
    )
  }
}
