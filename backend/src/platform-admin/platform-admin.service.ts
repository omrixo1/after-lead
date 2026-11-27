import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
import { PlatformPermission, PlatformRole } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { JwtAuthCacheService } from '../auth/jwt-auth-cache.service'
import { revokeUserSessions } from '../auth/session-revocation'
import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { PrismaService } from '../prisma/prisma.service'

import { PlatformAuditService } from './platform-audit.service'
import { assertStrongPassword } from './password-policy'

const adminSelect = {
  id: true,
  email: true,
  fullName: true,
  phone: true,
  platformRole: true,
  status: true,
  lastLoginAt: true,
  createdAt: true,
  platformPermissions: { select: { permission: true } },
} as const

@Injectable()
export class PlatformAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: PlatformAuditService,
    private readonly jwtAuthCache: JwtAuthCacheService,
  ) {}

  async list(actor: JwtPayloadUser, meta: { ip: string | null; userAgent: string | null }) {
    const rows = await this.prisma.user.findMany({
      where: { platformRole: { not: null } },
      orderBy: [{ platformRole: 'asc' }, { email: 'asc' }],
      select: adminSelect,
    })
    await this.audit.record({
      actorUserId: actor.sub,
      action: 'PLATFORM_ADMINS_LISTED',
      targetType: 'User',
      ip: meta.ip,
      userAgent: meta.userAgent,
      description: 'Liste des admins plateforme',
    })
    return rows.map(presentAdmin)
  }

  async createWithPassword(
    actor: JwtPayloadUser,
    input: { email: string; name: string; password: string; phone?: string; permissions: PlatformPermission[] },
    meta: { ip: string | null; userAgent: string | null },
  ) {
    const email = input.email.trim().toLowerCase()
    try {
      assertStrongPassword(input.password, email)
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : 'Mot de passe refusé.')
    }
    const existing = await this.prisma.user.findUnique({ where: { email }, select: { id: true } })
    if (existing) throw new ConflictException('Un compte existe déjà avec cet email.')
    const passwordHash = await bcrypt.hash(input.password, 12)
    const created = await this.prisma.user.create({
      data: {
        email,
        fullName: input.name.trim(),
        phone: input.phone?.trim() || null,
        passwordHash,
        platformRole: PlatformRole.PLATFORM_ADMIN,
        status: 'ACTIVE',
        createdById: actor.sub,
        platformPermissions: {
          create: input.permissions.map((permission) => ({ permission })),
        },
      },
      select: adminSelect,
    })
    await this.audit.record({
      actorUserId: actor.sub,
      action: 'PLATFORM_ADMIN_CREATED',
      targetType: 'User',
      targetId: created.id,
      metadata: { email, permissions: input.permissions },
      ip: meta.ip,
      userAgent: meta.userAgent,
      description: `Membre créé · ${email}`,
    })
    return presentAdmin(created)
  }

  async replacePermissions(
    actor: JwtPayloadUser,
    targetId: string,
    permissions: PlatformPermission[],
    meta: { ip: string | null; userAgent: string | null },
  ) {
    const target = await this.requirePlatformAdmin(targetId)
    this.assertMutableAdmin(actor, target)
    await this.prisma.$transaction([
      this.prisma.platformAdminPermission.deleteMany({ where: { userId: target.id } }),
      this.prisma.platformAdminPermission.createMany({
        data: permissions.map((permission) => ({ userId: target.id, permission })),
      }),
    ])
    await this.audit.record({
      actorUserId: actor.sub,
      action: 'PLATFORM_ADMIN_PERMISSIONS_UPDATED',
      targetType: 'User',
      targetId: target.id,
      metadata: { permissions },
      ip: meta.ip,
      userAgent: meta.userAgent,
      description: `Droits mis à jour · ${target.email}`,
    })
    const updated = await this.prisma.user.findUniqueOrThrow({
      where: { id: target.id },
      select: adminSelect,
    })
    return presentAdmin(updated)
  }

  async disable(
    actor: JwtPayloadUser,
    targetId: string,
    meta: { ip: string | null; userAgent: string | null },
  ) {
    const target = await this.requirePlatformAdmin(targetId)
    this.assertMutableAdmin(actor, target)
    const updated = await this.prisma.user.update({
      where: { id: target.id },
      data: { status: 'DISABLED', tokenVersion: { increment: 1 } },
      select: adminSelect,
    })
    await revokeUserSessions(this.prisma, target.id)
    this.jwtAuthCache.invalidateUser(target.id)
    await this.audit.record({
      actorUserId: actor.sub,
      action: 'PLATFORM_ADMIN_DISABLED',
      targetType: 'User',
      targetId: target.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
      description: `Admin désactivé · ${target.email}`,
    })
    return presentAdmin(updated)
  }

  async enable(
    actor: JwtPayloadUser,
    targetId: string,
    meta: { ip: string | null; userAgent: string | null },
  ) {
    const target = await this.requirePlatformAdmin(targetId)
    this.assertMutableAdmin(actor, target)
    const updated = await this.prisma.user.update({
      where: { id: target.id },
      data: { status: 'ACTIVE' },
      select: adminSelect,
    })
    await this.audit.record({
      actorUserId: actor.sub,
      action: 'PLATFORM_ADMIN_ENABLED',
      targetType: 'User',
      targetId: target.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
      description: `Admin réactivé · ${target.email}`,
    })
    return presentAdmin(updated)
  }

  private async requirePlatformAdmin(id: string) {
    const target = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, platformRole: true },
    })
    if (!target?.platformRole) throw new NotFoundException('Admin plateforme introuvable.')
    return target
  }

  private assertMutableAdmin(
    actor: JwtPayloadUser,
    target: { id: string; platformRole: PlatformRole | null },
  ) {
    if (target.platformRole === PlatformRole.SUPER_ADMIN) {
      throw new ForbiddenException('Un super admin ne peut pas être modifié par l’API.')
    }
    if (actor.sub === target.id) {
      throw new ForbiddenException('Vous ne pouvez pas modifier votre propre compte plateforme.')
    }
  }
}

function presentAdmin(user: {
  id: string
  email: string | null
  fullName: string | null
  phone: string | null
  platformRole: PlatformRole | null
  status: string
  lastLoginAt: Date | null
  createdAt: Date
  platformPermissions: { permission: PlatformPermission }[]
}) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    platformRole: user.platformRole,
    status: user.status,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    permissions:
      user.platformRole === PlatformRole.SUPER_ADMIN
        ? Object.values(PlatformPermission)
        : user.platformPermissions.map((row) => row.permission),
  }
}
