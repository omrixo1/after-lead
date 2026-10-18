import { createHash, randomBytes } from 'crypto'

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { MembershipRole, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { JwtAuthCacheService } from '../auth/jwt-auth-cache.service'
import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { auditMetaFromRequest, PlatformAuditService } from '../platform-admin/platform-audit.service'
import { PrismaService } from '../prisma/prisma.service'

const INVITE_TTL_MS = 72 * 60 * 60 * 1000

function hashInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

@Injectable()
export class TeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: PlatformAuditService,
    private readonly config: ConfigService,
    private readonly jwtAuthCache: JwtAuthCacheService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async list(tenantId: string) {
    const [members, invitations] = await Promise.all([
      this.prisma.membership.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          role: true,
          disabledAt: true,
          dailyConfirmationGoal: true,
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
      }),
      this.prisma.tenantInvitation.findMany({
        where: {
          tenantId,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          role: true,
          expiresAt: true,
          createdAt: true,
        },
      }),
    ])
    return { members, invitations }
  }

  async invite(
    actor: JwtPayloadUser,
    tenantId: string,
    input: { email: string; role: MembershipRole },
    meta: { ip: string | null; userAgent: string | null },
  ) {
    this.assertCanManageRole(actor.membershipRole!, input.role)
    const email = input.email.toLowerCase().trim()

    const existingMembership = await this.prisma.membership.findFirst({
      where: { tenantId, user: { email } },
      select: { id: true, disabledAt: true },
    })
    if (existingMembership && !existingMembership.disabledAt) {
      throw new ConflictException('Cet utilisateur est déjà membre de l’espace.')
    }

    const pending = await this.prisma.tenantInvitation.findFirst({
      where: {
        tenantId,
        email,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    })
    if (pending) {
      throw new ConflictException('Une invitation est déjà en attente pour cet email.')
    }

    const rawToken = randomBytes(32).toString('base64url')
    const invitation = await this.prisma.tenantInvitation.create({
      data: {
        tenantId,
        email,
        role: input.role,
        tokenHash: hashInviteToken(rawToken),
        invitedById: actor.sub,
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      },
    })

    const inviteLink = `${this.appBase()}/invite/team?token=${encodeURIComponent(rawToken)}`
    await this.audit.record({
      actorUserId: actor.sub,
      tenantId,
      action: 'TEAM_INVITED',
      targetType: 'TenantInvitation',
      targetId: invitation.id,
      metadata: { email, role: input.role },
      ip: meta.ip,
      userAgent: meta.userAgent,
      description: `Invitation équipe · ${email} · ${input.role}`,
    })

    return {
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
      inviteLink,
    }
  }

  async revokeInvitation(
    actor: JwtPayloadUser,
    tenantId: string,
    invitationId: string,
    meta: { ip: string | null; userAgent: string | null },
  ) {
    const invitation = await this.prisma.tenantInvitation.findFirst({
      where: { id: invitationId, tenantId },
    })
    if (!invitation) throw new NotFoundException('Invitation introuvable')
    this.assertCanManageRole(actor.membershipRole!, invitation.role)
    if (invitation.acceptedAt || invitation.revokedAt) {
      throw new BadRequestException('Invitation déjà traitée')
    }
    await this.prisma.tenantInvitation.update({
      where: { id: invitation.id },
      data: { revokedAt: new Date() },
    })
    await this.audit.record({
      actorUserId: actor.sub,
      tenantId,
      action: 'TEAM_INVITE_REVOKED',
      targetType: 'TenantInvitation',
      targetId: invitation.id,
      metadata: { email: invitation.email },
      ip: meta.ip,
      userAgent: meta.userAgent,
    })
    return { ok: true }
  }

  async accept(
    input: { token: string; fullName?: string; password?: string },
    meta: { ip: string | null; userAgent: string | null },
  ) {
    const tokenHash = hashInviteToken(input.token.trim())
    const invitation = await this.prisma.tenantInvitation.findUnique({
      where: { tokenHash },
      include: { tenant: { select: { id: true, name: true } } },
    })
    if (!invitation || invitation.revokedAt || invitation.acceptedAt) {
      throw new BadRequestException('Invitation invalide ou déjà utilisée')
    }
    if (invitation.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException('Invitation expirée')
    }

    const email = invitation.email.toLowerCase()
    let user = await this.prisma.user.findUnique({ where: { email } })

    if (user?.platformRole) {
      throw new BadRequestException(
        'Compte After Lead : impossible de rejoindre un espace marchand.',
      )
    }

    if (!user) {
      if (!input.password?.trim()) {
        throw new BadRequestException('Mot de passe requis pour créer le compte')
      }
      const passwordHash = await bcrypt.hash(input.password, 12)
      user = await this.prisma.user.create({
        data: {
          email,
          passwordHash,
          fullName: input.fullName?.trim() || null,
          status: UserStatus.ACTIVE,
          platformRole: null,
          isSuperAdmin: false,
        },
      })
    }

    const existing = await this.prisma.membership.findUnique({
      where: { userId_tenantId: { userId: user.id, tenantId: invitation.tenantId } },
    })
    if (existing && !existing.disabledAt) {
      throw new ConflictException('Vous êtes déjà membre de cet espace')
    }

    await this.prisma.$transaction(async (tx) => {
      if (existing) {
        await tx.membership.update({
          where: { id: existing.id },
          data: { role: invitation.role, disabledAt: null },
        })
      } else {
        await tx.membership.create({
          data: {
            userId: user!.id,
            tenantId: invitation.tenantId,
            role: invitation.role,
          },
        })
      }
      await tx.tenantInvitation.update({
        where: { id: invitation.id },
        data: { acceptedAt: new Date() },
      })
      // Déprécié mais utile pour les outils legacy — ne pas utiliser pour l’authz.
      if (!user!.tenantId) {
        await tx.user.update({
          where: { id: user!.id },
          data: { tenantId: invitation.tenantId },
        })
      }
    })

    await this.audit.record({
      actorUserId: user.id,
      tenantId: invitation.tenantId,
      action: 'TEAM_INVITE_ACCEPTED',
      targetType: 'TenantInvitation',
      targetId: invitation.id,
      metadata: { email, role: invitation.role },
      ip: meta.ip,
      userAgent: meta.userAgent,
    })

    return {
      tenantId: invitation.tenantId,
      tenantName: invitation.tenant.name,
      role: invitation.role,
      email,
    }
  }

  async updateRole(
    actor: JwtPayloadUser,
    tenantId: string,
    membershipId: string,
    role: MembershipRole,
    meta: { ip: string | null; userAgent: string | null },
  ) {
    const membership = await this.prisma.membership.findFirst({
      where: { id: membershipId, tenantId },
      include: { user: { select: { id: true, email: true } } },
    })
    if (!membership) throw new NotFoundException('Membre introuvable')
    if (membership.userId === actor.sub) {
      throw new ForbiddenException('Vous ne pouvez pas modifier votre propre rôle')
    }

    this.assertCanManageRole(actor.membershipRole!, membership.role)
    this.assertCanManageRole(actor.membershipRole!, role)

    if (membership.role === MembershipRole.OWNER && role !== MembershipRole.OWNER) {
      await this.assertKeepsOwner(tenantId, membership.id)
    }

    await this.prisma.membership.update({
      where: { id: membership.id },
      data: { role },
    })
    await this.prisma.user.update({
      where: { id: membership.userId },
      data: { tokenVersion: { increment: 1 } },
    })
    this.jwtAuthCache.invalidateUser(membership.userId)
    this.tenantContext.invalidateUser(membership.userId)

    await this.audit.record({
      actorUserId: actor.sub,
      tenantId,
      action: 'TEAM_ROLE_UPDATED',
      targetType: 'Membership',
      targetId: membership.id,
      metadata: { email: membership.user.email, from: membership.role, to: role },
      ip: meta.ip,
      userAgent: meta.userAgent,
    })
    return { ok: true }
  }

  async setDisabled(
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
    if (membership.userId === actor.sub) {
      throw new ForbiddenException('Vous ne pouvez pas désactiver votre propre compte')
    }
    this.assertCanManageRole(actor.membershipRole!, membership.role)

    if (disabled && membership.role === MembershipRole.OWNER) {
      await this.assertKeepsOwner(tenantId, membership.id)
    }

    await this.prisma.membership.update({
      where: { id: membership.id },
      data: { disabledAt: disabled ? new Date() : null },
    })
    await this.prisma.user.update({
      where: { id: membership.userId },
      data: { tokenVersion: { increment: 1 } },
    })
    this.jwtAuthCache.invalidateUser(membership.userId)
    this.tenantContext.invalidateUser(membership.userId)

    await this.audit.record({
      actorUserId: actor.sub,
      tenantId,
      action: disabled ? 'TEAM_MEMBER_DISABLED' : 'TEAM_MEMBER_ENABLED',
      targetType: 'Membership',
      targetId: membership.id,
      metadata: { email: membership.user.email },
      ip: meta.ip,
      userAgent: meta.userAgent,
    })
    return { ok: true }
  }

  /** OWNER only → grant/remove OWNER ; TENANT_ADMIN → AGENT | TENANT_ADMIN. */
  private assertCanManageRole(actorRole: MembershipRole, targetRole: MembershipRole) {
    if (actorRole === MembershipRole.OWNER) return
    if (actorRole === MembershipRole.TENANT_ADMIN) {
      if (targetRole === MembershipRole.OWNER) {
        throw new ForbiddenException('Seul le propriétaire peut gérer le rôle OWNER')
      }
      return
    }
    throw new ForbiddenException('Permission insuffisante')
  }

  private async assertKeepsOwner(tenantId: string, excludingMembershipId: string) {
    const owners = await this.prisma.membership.count({
      where: {
        tenantId,
        role: MembershipRole.OWNER,
        disabledAt: null,
        id: { not: excludingMembershipId },
      },
    })
    if (owners < 1) {
      throw new BadRequestException('L’espace doit conserver au moins un OWNER actif')
    }
  }

  private appBase(): string {
    return (
      this.config.get<string>('PUBLIC_APP_URL')?.replace(/\/$/, '') ||
      this.config.get<string>('FRONTEND_URL')?.replace(/\/$/, '') ||
      'http://localhost:3003'
    )
  }
}

export { auditMetaFromRequest }
