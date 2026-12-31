import { createHash, randomBytes } from 'crypto'

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { MembershipRole, Prisma, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { JwtAuthCacheService } from '../auth/jwt-auth-cache.service'
import { revokeUserSessions } from '../auth/session-revocation'
import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { apiMessage } from '../common/api-text'
import { publicEmail } from '../common/staff-email'
import { StoreAccessService } from '../common/tenant/store-access.service'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { auditMetaFromRequest, PlatformAuditService } from '../platform-admin/platform-audit.service'
import { PrismaService } from '../prisma/prisma.service'
import { normalizeTunisianPhone } from '../common/tn-phone'
import {
  computeEffectiveAccess,
  persistPermissionKeys,
  sanitizePermissionKeys,
  type TeamAccessInput,
} from './permissions'

const INVITE_TTL_MS = 72 * 60 * 60 * 1000
/** Heartbeat lastSeenAt: at most one DB write per membership per 60s. */
export const MEMBERSHIP_LAST_SEEN_WRITE_MS = 60 * 1000
/** Drop in-process throttle entries older than this (unbounded-map guard). */
const MEMBERSHIP_LAST_SEEN_MEMORY_TTL_MS = 10 * 60 * 1000
/** In-process last successful lastSeenAt write (membershipId → epoch ms of the WRITE). */
const membershipLastSeenMemory = new Map<string, number>()

/** Test helper — clears the heartbeat write throttle map. */
export function resetMembershipLastSeenMemoryForTests() {
  membershipLastSeenMemory.clear()
}

function pruneMembershipLastSeenMemory(nowMs: number) {
  for (const [key, writtenAt] of membershipLastSeenMemory) {
    if (nowMs - writtenAt > MEMBERSHIP_LAST_SEEN_MEMORY_TTL_MS) {
      membershipLastSeenMemory.delete(key)
    }
  }
}

/**
 * Invitation flow (e-mail link): kept in the code but switched OFF. Employees are created directly
 * (« Ajouter un employé »: phone + password, no e-mail sent). Set TEAM_INVITATIONS_ENABLED=true to bring it back.
 */
export function invitationsEnabled(config: Pick<ConfigService, 'get'>): boolean {
  return config.get<string>('TEAM_INVITATIONS_ENABLED')?.trim().toLowerCase() === 'true'
}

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
    private readonly stores: StoreAccessService,
  ) {}

  invitationsEnabled(): boolean {
    return invitationsEnabled(this.config)
  }

  private assertInvitationsEnabled() {
    if (!this.invitationsEnabled()) throw new ForbiddenException(apiMessage('team.invitationsDisabled'))
  }

  async list(tenantId: string) {
    const [members, invitations] = await Promise.all([
      this.prisma.membership.findMany({
        where: {
          tenantId,
          // Floor packers (no app account) stay on the dotation list only.
          user: { status: { not: 'DISABLED' } },
        },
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
    input: { email: string; role: MembershipRole; teamIds?: string[] },
    meta: { ip: string | null; userAgent: string | null },
  ) {
    this.assertInvitationsEnabled()
    const teamIds = [...new Set(input.teamIds ?? [])]
    if (teamIds.length) {
      const found = await this.prisma.workTeam.count({ where: { tenantId, id: { in: teamIds } } })
      if (found !== teamIds.length) throw new BadRequestException(apiMessage('team.unknownTeam'))
    }
    this.assertCanManageRole(actor.membershipRole!, input.role)
    const email = input.email.toLowerCase().trim()

    const existingMembership = await this.prisma.membership.findFirst({
      where: { tenantId, user: { email } },
      select: { id: true, disabledAt: true },
    })
    if (existingMembership && !existingMembership.disabledAt) {
      throw new ConflictException(apiMessage('team.alreadyMember'))
    }

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, platformRole: true },
    })
    if (existingUser?.platformRole) {
      throw new BadRequestException(apiMessage('team.platformCannotJoinMerchant'))
    }
    if (existingUser) {
      await this.assertNotMemberOfOtherCompany(existingUser.id, tenantId)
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
      throw new ConflictException(apiMessage('team.invitePending'))
    }

    const rawToken = randomBytes(32).toString('base64url')
    const invitation = await this.prisma.tenantInvitation.create({
      data: {
        tenantId,
        email,
        role: input.role,
        teamIds,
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
    if (!invitation) throw new NotFoundException(apiMessage('team.inviteNotFound'))
    this.assertCanManageRole(actor.membershipRole!, invitation.role)
    if (invitation.acceptedAt || invitation.revokedAt) {
      throw new BadRequestException(apiMessage('team.inviteAlreadyHandled'))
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

  /**
   * Public preview for `/invite/team?token=…` — never reveals the raw token hash.
   * Returns status so the UI can show « Demandez un nouveau lien » for used/expired.
   */
  async previewInvitation(token: string) {
    const raw = token.trim()
    if (!raw) {
      return { status: 'invalid' as const, email: null, tenantName: null, role: null }
    }
    const invitation = await this.prisma.tenantInvitation.findUnique({
      where: { tokenHash: hashInviteToken(raw) },
      include: { tenant: { select: { name: true } } },
    })
    if (!invitation) {
      return { status: 'invalid' as const, email: null, tenantName: null, role: null }
    }
    if (invitation.revokedAt || invitation.acceptedAt) {
      return {
        status: 'used' as const,
        email: invitation.email,
        tenantName: invitation.tenant.name,
        role: invitation.role,
      }
    }
    if (invitation.expiresAt.getTime() < Date.now()) {
      return {
        status: 'expired' as const,
        email: invitation.email,
        tenantName: invitation.tenant.name,
        role: invitation.role,
      }
    }
    return {
      status: 'pending' as const,
      email: invitation.email,
      tenantName: invitation.tenant.name,
      role: invitation.role,
    }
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
      throw new BadRequestException(apiMessage('team.inviteInvalidOrUsed'))
    }
    if (invitation.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException(apiMessage('team.inviteExpired'))
    }

    const email = invitation.email.toLowerCase()
    let user = await this.prisma.user.findUnique({ where: { email } })

    if (user?.platformRole) {
      throw new BadRequestException(
        apiMessage('team.platformCannotJoinMerchant'),
      )
    }

    if (!user) {
      if (!input.password?.trim()) {
        throw new BadRequestException(apiMessage('team.passwordRequiredToCreate'))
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
    } else {
      await this.assertNotMemberOfOtherCompany(user.id, invitation.tenantId)
    }

    const existing = await this.prisma.membership.findUnique({
      where: { userId_tenantId: { userId: user.id, tenantId: invitation.tenantId } },
    })
    if (existing && !existing.disabledAt) {
      throw new ConflictException(apiMessage('team.youAlreadyMember'))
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
      if (invitation.teamIds.length) {
        const teams = await tx.workTeam.findMany({
          where: { tenantId: invitation.tenantId, id: { in: invitation.teamIds } },
          select: { id: true },
        })
        if (teams.length) {
          await tx.workTeamMember.createMany({
            data: teams.map((team) => ({ teamId: team.id, userId: user!.id })),
            skipDuplicates: true,
          })
        }
      }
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
      include: { user: { select: { id: true, email: true, fullName: true } } },
    })
    if (!membership) throw new NotFoundException(apiMessage('confirmation.memberNotFound'))
    if (membership.userId === actor.sub) {
      throw new ForbiddenException(apiMessage('team.cannotChangeOwnRole'))
    }

    this.assertCanManageRole(actor.membershipRole!, membership.role)
    this.assertCanManageRole(actor.membershipRole!, role)

    if (membership.role === MembershipRole.OWNER && role !== MembershipRole.OWNER) {
      await this.assertKeepsOwner(tenantId, membership.id)
    }
    const wasAdmin =
      membership.role === MembershipRole.OWNER || membership.role === MembershipRole.TENANT_ADMIN
    const staysAdmin = role === MembershipRole.OWNER || role === MembershipRole.TENANT_ADMIN
    if (wasAdmin && !staysAdmin) {
      await this.assertNotLastAdmin(tenantId, membership)
    }

    await this.prisma.$transaction(async (tx) => {
      if (staysAdmin) {
        await tx.membershipStoreAccess.deleteMany({ where: { tenantId, membershipId: membership.id } })
      }
      await tx.membership.update({
        where: { id: membership.id },
        data: { role, ...(staysAdmin ? { restrictStores: false } : {}) },
      })
      await tx.user.update({
        where: { id: membership.userId },
        data: { tokenVersion: { increment: 1 } },
      })
    })
    this.stores.invalidate(tenantId, membership.userId)
    this.jwtAuthCache.invalidateUser(membership.userId)
    this.tenantContext.invalidateUser(membership.userId)

    await this.audit.record({
      actorUserId: actor.sub,
      tenantId,
      action: 'TEAM_ROLE_UPDATED',
      targetType: 'Membership',
      targetId: membership.id,
      metadata: { userId: membership.userId, name: membership.user.fullName, from: membership.role, to: role },
      ip: meta.ip,
      userAgent: meta.userAgent,
      description: `Rôle modifié · ${membership.user.fullName ?? ''} · ${membership.role} → ${role}`.trim(),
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
      include: { user: { select: { id: true, email: true, fullName: true } } },
    })
    if (!membership) throw new NotFoundException(apiMessage('confirmation.memberNotFound'))
    if (membership.userId === actor.sub) {
      throw new ForbiddenException(apiMessage('team.cannotDisableSelf'))
    }
    this.assertCanManageRole(actor.membershipRole!, membership.role)

    if (disabled) {
      await this.assertNotLastAdmin(tenantId, membership)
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
      action: disabled ? 'TEAM_MEMBER_DISABLED' : 'TEAM_MEMBER_ENABLED',
      targetType: 'Membership',
      targetId: membership.id,
      metadata: { userId: membership.userId, name: membership.user.fullName },
      ip: meta.ip,
      userAgent: meta.userAgent,
      description: `${disabled ? 'Employé désactivé' : 'Employé réactivé'} · ${membership.user.fullName ?? ''}`.trim(),
    })
    return { ok: true }
  }

  /** Jamais de suppression du dernier admin (OWNER ou TENANT_ADMIN actif). */
  private async assertNotLastAdmin(
    tenantId: string,
    membership: { id: string; role: MembershipRole; disabledAt: Date | null },
  ) {
    const isAdmin =
      membership.role === MembershipRole.OWNER || membership.role === MembershipRole.TENANT_ADMIN
    if (!isAdmin || membership.disabledAt) return
    const admins = await this.prisma.membership.count({
      where: {
        tenantId,
        role: { in: [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN] },
        disabledAt: null,
        id: { not: membership.id },
      },
    })
    if (admins < 1) {
      throw new BadRequestException(apiMessage('team.lastAdmin'))
    }
  }

  private async teamsAccessFor(tenantId: string, userId: string): Promise<TeamAccessInput[]> {
    const rows = await this.prisma.workTeamMember.findMany({
      where: { userId, team: { tenantId } },
      select: {
        team: {
          select: {
            id: true,
            permissions: true,
            restrictStages: true,
            stageAccess: { select: { stageId: true, canView: true, canManage: true } },
          },
        },
      },
    })
    return rows.map((row) => ({
      id: row.team.id,
      permissions: sanitizePermissionKeys(row.team.permissions),
      restrictStages: row.team.restrictStages,
      stageAccess: row.team.stageAccess,
    }))
  }

  async myAccess(tenantId: string, userId: string, role: MembershipRole | null | undefined) {
    if (role === MembershipRole.OWNER || role === MembershipRole.TENANT_ADMIN) {
      return computeEffectiveAccess(true, [])
    }
    const teams = await this.teamsAccessFor(tenantId, userId)
    const access = computeEffectiveAccess(false, teams)
    if (!access.permissions.includes('home.view')) {
      access.permissions = [...access.permissions, 'home.view']
    }
    return access
  }

  /** Owner / admin: read-only preview of another member's effective access. */
  async memberAccess(tenantId: string, actorRole: MembershipRole | null | undefined, memberUserId: string) {
    if (actorRole !== MembershipRole.OWNER && actorRole !== MembershipRole.TENANT_ADMIN) {
      throw new ForbiddenException(apiMessage('team.insufficientPermission'))
    }
    const membership = await this.prisma.membership.findFirst({
      where: { tenantId, userId: memberUserId },
      select: { role: true },
    })
    if (!membership) throw new NotFoundException(apiMessage('team.unknownMember'))
    return this.myAccess(tenantId, memberUserId, membership.role)
  }

  /** Utilisateurs enrichis pour Réglages → Utilisateurs (équipes, présence, remplaçants). */
  async listUsersDetailed(tenantId: string) {
    const [members, invitations, presences, backups] = await Promise.all([
      this.prisma.membership.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          role: true,
          disabledAt: true,
          available: true,
          restrictStores: true,
          storeAccess: { select: { boutiqueId: true } },
          createdAt: true,
          user: {
            select: {
              id: true,
              email: true,
              fullName: true,
              phone: true,
              status: true,
              lastLoginAt: true,
              mustChangePassword: true,
            },
          },
        },
      }),
      // « En attente » no longer exists: invitations are only listed when the legacy flow is switched on.
      this.invitationsEnabled()
        ? this.prisma.tenantInvitation.findMany({
            where: { tenantId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
            orderBy: { createdAt: 'desc' },
            select: { id: true, email: true, role: true, teamIds: true, expiresAt: true, createdAt: true },
          })
        : Promise.resolve([]),
      this.prisma.agentPresence.findMany({ where: { tenantId }, select: { userId: true, status: true } }),
      this.prisma.membershipBackup.findMany({ where: { tenantId }, select: { userId: true, backupUserId: true } }),
    ])
    const userIds = members.map((member) => member.user.id)
    const teamRows = userIds.length
      ? await this.prisma.workTeamMember.findMany({
          where: { userId: { in: userIds }, team: { tenantId } },
          select: { userId: true, team: { select: { id: true, name: true } } },
        })
      : []
    const teamsByUser = new Map<string, Array<{ id: string; name: string }>>()
    for (const row of teamRows) {
      teamsByUser.set(row.userId, [...(teamsByUser.get(row.userId) ?? []), row.team])
    }
    const presenceByUser = new Map(presences.map((row) => [row.userId, row.status]))
    const backupsByUser = new Map<string, string[]>()
    for (const row of backups) {
      backupsByUser.set(row.userId, [...(backupsByUser.get(row.userId) ?? []), row.backupUserId])
    }
    const teams = await this.prisma.workTeam.findMany({
      where: { tenantId },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    })
    return {
      members: members.map(({ storeAccess, ...member }) => ({
        ...member,
        // No e-mail → null (the UI shows « — »). Floor packers (no login) are the DISABLED accounts.
        user: {
          ...member.user,
          email: publicEmail(member.user.email),
          hasAppAccess: member.user.status !== UserStatus.DISABLED,
        },
        storeBoutiqueIds: storeAccess.map((row) => row.boutiqueId),
        teams: teamsByUser.get(member.user.id) ?? [],
        presence: presenceByUser.get(member.user.id) ?? 'OFFLINE',
        backupUserIds: backupsByUser.get(member.user.id) ?? [],
      })),
      invitations: invitations.map((invitation) => ({
        ...invitation,
        teams: teams.filter((team) => invitation.teamIds.includes(team.id)),
      })),
      invitationsEnabled: this.invitationsEnabled(),
      teams,
    }
  }

  async resendInvitation(
    actor: JwtPayloadUser,
    tenantId: string,
    invitationId: string,
    meta: { ip: string | null; userAgent: string | null },
  ) {
    this.assertInvitationsEnabled()
    const invitation = await this.prisma.tenantInvitation.findFirst({
      where: { id: invitationId, tenantId },
    })
    if (!invitation) throw new NotFoundException(apiMessage('team.inviteNotFound'))
    if (invitation.acceptedAt || invitation.revokedAt) {
      throw new BadRequestException(apiMessage('team.inviteAlreadyHandled'))
    }
    this.assertCanManageRole(actor.membershipRole!, invitation.role)
    const rawToken = randomBytes(32).toString('base64url')
    const updated = await this.prisma.tenantInvitation.update({
      where: { id: invitation.id },
      data: {
        tokenHash: hashInviteToken(rawToken),
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      },
    })
    await this.audit.record({
      actorUserId: actor.sub,
      tenantId,
      action: 'TEAM_INVITE_RESENT',
      targetType: 'TenantInvitation',
      targetId: invitation.id,
      metadata: { email: invitation.email },
      ip: meta.ip,
      userAgent: meta.userAgent,
    })
    return {
      id: updated.id,
      email: updated.email,
      role: updated.role,
      expiresAt: updated.expiresAt,
      inviteLink: `${this.appBase()}/invite/team?token=${encodeURIComponent(rawToken)}`,
    }
  }

  async deleteMember(
    actor: JwtPayloadUser,
    tenantId: string,
    membershipId: string,
    meta: { ip: string | null; userAgent: string | null },
  ) {
    // Members are never deleted (history is kept): they are deactivated. Legacy removal only behind the flag.
    if (!invitationsEnabled(this.config)) throw new ForbiddenException(apiMessage('team.deleteDisabled'))
    const membership = await this.prisma.membership.findFirst({
      where: { id: membershipId, tenantId },
      include: { user: { select: { id: true, email: true } } },
    })
    if (!membership) throw new NotFoundException(apiMessage('confirmation.memberNotFound'))
    if (membership.userId === actor.sub) {
      throw new ForbiddenException(apiMessage('team.cannotDeleteSelf'))
    }
    this.assertCanManageRole(actor.membershipRole!, membership.role)
    await this.assertNotLastAdmin(tenantId, membership)
    await this.prisma.$transaction(async (tx) => {
      await tx.workTeamMember.deleteMany({ where: { userId: membership.userId, team: { tenantId } } })
      await tx.membershipBackup.deleteMany({
        where: { tenantId, OR: [{ userId: membership.userId }, { backupUserId: membership.userId }] },
      })
      await tx.membership.delete({ where: { id: membership.id } })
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
      action: 'TEAM_MEMBER_DELETED',
      targetType: 'Membership',
      targetId: membership.id,
      metadata: { email: membership.user.email },
      ip: meta.ip,
      userAgent: meta.userAgent,
    })
    return { ok: true }
  }

  /** Rôles qu’un admin peut donner à la création d’un employé (jamais OWNER). */
  private static readonly EMPLOYEE_ROLES: MembershipRole[] = [
    MembershipRole.AGENT,
    MembershipRole.PREPARATEUR,
    MembershipRole.COURIER,
    MembershipRole.TENANT_ADMIN,
  ]

  /**
   * One company per account: refuse when this user already has an active membership
   * in another tenant (invites, accept, Google linking).
   */
  async assertNotMemberOfOtherCompany(userId: string, exceptTenantId: string): Promise<void> {
    // tenant-scope-ignore: cross-tenant existence check (one company per account)
    const elsewhere = await this.prisma.membership.findFirst({
      where: { userId, tenantId: { not: exceptTenantId }, disabledAt: null },
      select: { id: true },
    })
    if (elsewhere) {
      throw new ConflictException(apiMessage('team.belongsToOtherCompany'))
    }
  }

  /** Phone and e-mail are global login identifiers (unique across all companies). */
  private async assertPhoneAndEmailFree(
    phone: string | null,
    email: string | null,
    tenantId: string,
    exceptUserId?: string,
  ) {
    const [byPhone, byEmail] = await Promise.all([
      phone ? this.prisma.user.findUnique({ where: { phone }, select: { id: true } }) : Promise.resolve(null),
      email ? this.prisma.user.findUnique({ where: { email }, select: { id: true } }) : Promise.resolve(null),
    ])
    for (const hit of [byPhone, byEmail]) {
      if (!hit || hit.id === exceptUserId) continue
      // tenant-scope-ignore: cross-tenant existence check (one company per account)
      const membership = await this.prisma.membership.findFirst({
        where: { userId: hit.id, disabledAt: null },
        select: { tenantId: true },
      })
      if (membership && membership.tenantId !== tenantId) {
        throw new ConflictException(apiMessage('team.belongsToOtherCompany'))
      }
      if (membership && membership.tenantId === tenantId) {
        throw new ConflictException(apiMessage('team.alreadyMember'))
      }
      throw new ConflictException(
        apiMessage(hit === byPhone ? 'team.phoneTaken' : 'team.emailTaken'),
      )
    }
  }

  private cleanOptionalEmail(raw: string | undefined): string | null {
    const email = (raw ?? '').toLowerCase().trim()
    if (!email) return null
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException(apiMessage('users.invalidEmail'))
    return email
  }

  private rethrowUnique(e: unknown): never {
    // Race with a concurrent creation: the unique indexes are the final word.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      const target = String((e.meta as { target?: unknown })?.target ?? '')
      throw new ConflictException(apiMessage(target.includes('phone') ? 'team.phoneTaken' : 'team.emailTaken'))
    }
    throw e
  }

  /**
   * THE way to create an employee (« Ajouter un employé » and « Ajouter un préparateur » in Préparation).
   * - With a password: an active account that logs in with phone (or e-mail) + password. No e-mail is ever sent.
   * - Without a password: a floor employee with no app access (name + optional phone), listed in dotations.
   * E-mail is optional and stored as NULL when absent. The password is never logged nor returned.
   * `canManageUsers` false (e.g. a Préparation manager): only password-less preparateurs may be created.
   */
  async createEmployee(
    actor: JwtPayloadUser,
    tenantId: string,
    input: {
      fullName: string
      phone?: string
      email?: string
      password?: string
      teamIds?: string[]
      role?: MembershipRole
      mustChangePassword?: boolean
    },
    meta: { ip: string | null; userAgent: string | null },
    opts: { canManageUsers: boolean } = { canManageUsers: true },
  ) {
    const fullName = (input.fullName ?? '').trim()
    if (!fullName) throw new BadRequestException(apiMessage('team.employeeNameRequired'))
    if (fullName.length > 120) throw new BadRequestException(apiMessage('users.fullNameLength'))
    const hasLogin = Boolean((input.password ?? '').length)
    if (hasLogin && input.password!.length < 8) throw new BadRequestException(apiMessage('team.passwordTooShort'))
    const role = input.role ?? (hasLogin ? MembershipRole.AGENT : MembershipRole.PREPARATEUR)
    if (!TeamService.EMPLOYEE_ROLES.includes(role)) throw new BadRequestException(apiMessage('team.invalidRole'))
    if (opts.canManageUsers) {
      this.assertCanManageRole(actor.membershipRole!, role)
    } else if (hasLogin || role !== MembershipRole.PREPARATEUR) {
      throw new ForbiddenException(apiMessage('team.insufficientPermission'))
    }
    if (!hasLogin && role !== MembershipRole.PREPARATEUR) throw new BadRequestException(apiMessage('team.passwordTooShort'))
    const rawPhone = (input.phone ?? '').trim()
    if (hasLogin && !rawPhone) throw new BadRequestException(apiMessage('team.phoneRequired'))
    const phone = rawPhone ? normalizeTunisianPhone(rawPhone) : null
    const email = this.cleanOptionalEmail(input.email)
    const teamIds = [...new Set(input.teamIds ?? [])]
    if (hasLogin && role !== MembershipRole.PREPARATEUR && !teamIds.length) {
      throw new BadRequestException(apiMessage('team.teamRequired'))
    }
    if (teamIds.length) {
      const found = await this.prisma.workTeam.count({ where: { tenantId, id: { in: teamIds } } })
      if (found !== teamIds.length) throw new BadRequestException(apiMessage('team.unknownTeam'))
    }
    await this.assertPhoneAndEmailFree(phone, email, tenantId)

    // No password → nobody can log in: random hash, status DISABLED (until « Donner un accès »).
    const passwordHash = await bcrypt.hash(hasLogin ? input.password! : randomBytes(32).toString('hex'), hasLogin ? 12 : 4)
    const mustChange = hasLogin && input.mustChangePassword !== false
    let created: { userId: string; membershipId: string }
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            passwordHash,
            fullName,
            phone,
            status: hasLogin ? UserStatus.ACTIVE : UserStatus.DISABLED,
            tenantId,
            mustChangePassword: mustChange,
            createdById: actor.sub,
          },
          select: { id: true },
        })
        const membership = await tx.membership.create({
          data: { userId: user.id, tenantId, role },
          select: { id: true },
        })
        if (teamIds.length) await tx.workTeamMember.createMany({ data: teamIds.map((teamId) => ({ teamId, userId: user.id })) })
        return { userId: user.id, membershipId: membership.id }
      })
    } catch (e) {
      this.rethrowUnique(e)
    }
    await this.audit.record({
      actorUserId: actor.sub,
      tenantId,
      action: 'TEAM_EMPLOYEE_CREATED',
      targetType: 'Membership',
      targetId: created.membershipId,
      // Never the password (nor its hash).
      metadata: {
        userId: created.userId,
        name: fullName,
        role,
        teamIds,
        hasEmail: Boolean(email),
        hasLogin,
        mustChangePassword: mustChange,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
      description: `Employé ajouté · ${fullName} · ${role}`,
    })
    return { ok: true as const, userId: created.userId, membershipId: created.membershipId, name: fullName, phone }
  }

  /** « Modifier » : nom, téléphone, e-mail, équipes (le rôle admin passe par updateRole). Journalisé. */
  async updateEmployee(
    actor: JwtPayloadUser,
    tenantId: string,
    membershipId: string,
    input: { fullName?: string; phone?: string | null; email?: string | null; teamIds?: string[] },
    meta: { ip: string | null; userAgent: string | null },
  ) {
    const membership = await this.prisma.membership.findFirst({
      where: { id: membershipId, tenantId },
      include: {
        user: { select: { id: true, email: true, phone: true, fullName: true, status: true, platformRole: true } },
      },
    })
    if (!membership) throw new NotFoundException(apiMessage('confirmation.memberNotFound'))
    this.assertCanManageRole(actor.membershipRole!, membership.role)
    const user = membership.user
    if (user.platformRole) throw new ForbiddenException(apiMessage('team.insufficientPermission'))

    const identityChange =
      input.fullName !== undefined || input.phone !== undefined || input.email !== undefined
    if (identityChange) {
      // The phone/e-mail are the account's global login: not editable when another workspace uses the same account.
      const elsewhere = await this.prisma.membership.count({ where: { userId: user.id, tenantId: { not: tenantId } } })
      if (elsewhere > 0) throw new ForbiddenException(apiMessage('team.sharedAccount'))
    }

    const data: Prisma.UserUpdateInput = {}
    const changed: string[] = []
    if (input.fullName !== undefined) {
      const name = input.fullName.trim()
      if (!name) throw new BadRequestException(apiMessage('team.employeeNameRequired'))
      if (name.length > 120) throw new BadRequestException(apiMessage('users.fullNameLength'))
      if (name !== (user.fullName ?? '')) {
        data.fullName = name
        changed.push('name')
      }
    }
    let nextPhone = user.phone
    if (input.phone !== undefined) {
      const raw = (input.phone ?? '').trim()
      nextPhone = raw ? normalizeTunisianPhone(raw) : null
      if (nextPhone !== user.phone) {
        data.phone = nextPhone
        changed.push('phone')
      }
    }
    let nextEmail = user.email
    if (input.email !== undefined) {
      nextEmail = this.cleanOptionalEmail(input.email ?? undefined)
      if (nextEmail !== user.email) {
        data.email = nextEmail
        changed.push('email')
      }
    }
    if (user.status !== UserStatus.DISABLED && !nextPhone && !nextEmail) {
      throw new BadRequestException(apiMessage('team.contactRequired'))
    }
    await this.assertPhoneAndEmailFree(
      changed.includes('phone') ? nextPhone : null,
      changed.includes('email') ? nextEmail : null,
      tenantId,
      user.id,
    )

    let teamChange: { added: string[]; removed: string[] } | null = null
    if (input.teamIds !== undefined) {
      const wanted = [...new Set(input.teamIds)]
      const teams = await this.prisma.workTeam.findMany({ where: { tenantId }, select: { id: true, name: true } })
      if (wanted.some((id) => !teams.some((t) => t.id === id))) throw new BadRequestException(apiMessage('team.unknownTeam'))
      const current = await this.prisma.workTeamMember.findMany({
        where: { userId: user.id, team: { tenantId } },
        select: { teamId: true },
      })
      const currentIds = current.map((row) => row.teamId)
      const add = wanted.filter((id) => !currentIds.includes(id))
      const remove = currentIds.filter((id) => !wanted.includes(id))
      if (add.length || remove.length) {
        const nameOf = (id: string) => teams.find((t) => t.id === id)?.name ?? id
        teamChange = { added: add.map(nameOf), removed: remove.map(nameOf) }
        changed.push('teams')
        await this.prisma.$transaction([
          ...(remove.length ? [this.prisma.workTeamMember.deleteMany({ where: { userId: user.id, teamId: { in: remove } } })] : []),
          ...(add.length ? [this.prisma.workTeamMember.createMany({ data: add.map((teamId) => ({ teamId, userId: user.id })) })] : []),
        ])
      }
    }

    if (Object.keys(data).length) {
      try {
        await this.prisma.user.update({ where: { id: user.id }, data })
      } catch (e) {
        this.rethrowUnique(e)
      }
    }
    if (!changed.length) return { ok: true as const, changed }
    this.jwtAuthCache.invalidateUser(user.id)
    this.tenantContext.invalidateUser(user.id)
    const displayName = (data.fullName as string | undefined) ?? user.fullName ?? ''
    await this.audit.record({
      actorUserId: actor.sub,
      tenantId,
      action: 'TEAM_EMPLOYEE_UPDATED',
      targetType: 'Membership',
      targetId: membership.id,
      // Field names only for login details; team names are not sensitive.
      metadata: { userId: user.id, name: displayName, changed, ...(teamChange ? { teams: teamChange } : {}) },
      ip: meta.ip,
      userAgent: meta.userAgent,
      description: `Employé modifié · ${displayName} · ${changed.join(', ')}`,
    })
    return { ok: true as const, changed }
  }

  /** Floor packer (no app account) → real employee: same user id, so history and stats are kept. */
  async grantAppAccess(
    actor: JwtPayloadUser,
    tenantId: string,
    membershipId: string,
    input: { phone: string; email?: string; password: string; mustChangePassword?: boolean },
    meta: { ip: string | null; userAgent: string | null },
  ) {
    const membership = await this.prisma.membership.findFirst({
      where: { id: membershipId, tenantId },
      include: { user: { select: { id: true, email: true, fullName: true, status: true } } },
    })
    if (!membership) throw new NotFoundException(apiMessage('confirmation.memberNotFound'))
    this.assertCanManageRole(actor.membershipRole!, membership.role)
    if (membership.user.status !== UserStatus.DISABLED) {
      throw new BadRequestException(apiMessage('team.alreadyHasAccess'))
    }
    const phone = normalizeTunisianPhone(input.phone ?? '')
    const email = this.cleanOptionalEmail(input.email)
    if ((input.password ?? '').length < 8) throw new BadRequestException(apiMessage('team.passwordTooShort'))
    await this.assertPhoneAndEmailFree(phone, email, tenantId, membership.userId)
    const passwordHash = await bcrypt.hash(input.password, 12)
    const mustChange = input.mustChangePassword !== false
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: membership.userId },
          data: {
            ...(email ? { email } : {}),
            phone,
            passwordHash,
            status: UserStatus.ACTIVE,
            mustChangePassword: mustChange,
            tokenVersion: { increment: 1 },
          },
        })
        if (membership.disabledAt) await tx.membership.update({ where: { id: membership.id }, data: { disabledAt: null } })
      })
    } catch (e) {
      this.rethrowUnique(e)
    }
    this.jwtAuthCache.invalidateUser(membership.userId)
    this.tenantContext.invalidateUser(membership.userId)
    await this.audit.record({
      actorUserId: actor.sub,
      tenantId,
      action: 'TEAM_EMPLOYEE_ACCESS_GRANTED',
      targetType: 'Membership',
      targetId: membership.id,
      metadata: { userId: membership.userId, name: membership.user.fullName, hasEmail: Boolean(email), mustChangePassword: mustChange },
      ip: meta.ip,
      userAgent: meta.userAgent,
      description: `Accès application donné · ${membership.user.fullName ?? ''}`.trim(),
    })
    return { ok: true as const }
  }

  /**
   * Réinitialisation par un admin : mot de passe choisi (sinon généré, renvoyé une seule fois).
   * Par défaut le membre devra le changer à sa prochaine connexion. Jamais journalisé.
   */
  async resetPassword(
    actor: JwtPayloadUser,
    tenantId: string,
    membershipId: string,
    input: { password?: string; mustChangePassword?: boolean },
    meta: { ip: string | null; userAgent: string | null },
  ) {
    const membership = await this.prisma.membership.findFirst({
      where: { id: membershipId, tenantId },
      include: { user: { select: { id: true, email: true, fullName: true, status: true } } },
    })
    if (!membership) throw new NotFoundException(apiMessage('confirmation.memberNotFound'))
    this.assertCanManageRole(actor.membershipRole!, membership.role)
    if (membership.user.status === UserStatus.DISABLED) throw new BadRequestException(apiMessage('team.noAppAccess'))
    const chosen = input.password?.trim() ? input.password : null
    if (chosen && chosen.length < 8) throw new BadRequestException(apiMessage('team.passwordTooShort'))
    const password = chosen ?? randomBytes(9).toString('base64url')
    const mustChange = input.mustChangePassword !== false
    const passwordHash = await bcrypt.hash(password, 12)
    await this.prisma.user.update({
      where: { id: membership.userId },
      data: { passwordHash, mustChangePassword: mustChange, tokenVersion: { increment: 1 } },
    })
    await revokeUserSessions(this.prisma, membership.userId)
    this.jwtAuthCache.invalidateUser(membership.userId)
    this.tenantContext.invalidateUser(membership.userId)
    await this.audit.record({
      actorUserId: actor.sub,
      tenantId,
      action: 'TEAM_PASSWORD_RESET',
      targetType: 'Membership',
      targetId: membership.id,
      metadata: { userId: membership.userId, name: membership.user.fullName, generated: !chosen, mustChangePassword: mustChange },
      ip: meta.ip,
      userAgent: meta.userAgent,
      description: `Mot de passe réinitialisé · ${membership.user.fullName ?? ''}`.trim(),
    })
    return chosen ? { ok: true as const } : { ok: true as const, temporaryPassword: password }
  }

  async setAvailability(tenantId: string, membershipId: string, available: boolean) {
    const membership = await this.prisma.membership.findFirst({ where: { id: membershipId, tenantId } })
    if (!membership) throw new NotFoundException(apiMessage('confirmation.memberNotFound'))
    // Bascule manuelle : l’absence n’est plus « automatique ».
    await this.prisma.membership.update({
      where: { id: membership.id },
      data: { available, absentAuto: false },
    })
    return { ok: true }
  }

  /**
   * Heartbeat frontend : trace l’activité (lastSeenAt) et, si l’absence
   * était automatique, marque le membre présent dès son retour.
   * lastSeenAt is written at most once per 60s (in-memory + conditional UPDATE).
   * Memory is updated only after a real DB write — never on the skip path —
   * so the next write is scheduled 60s after the last WRITE, not the last heartbeat.
   */
  async heartbeat(userId: string, tenantId: string) {
    const membership = await this.prisma.membership.findFirst({
      where: { userId, tenantId, disabledAt: null },
      select: { id: true, available: true, absentAuto: true, lastSeenAt: true },
    })
    if (!membership) return { ok: false }
    const back = membership.absentAuto && !membership.available
    const nowMs = Date.now()
    pruneMembershipLastSeenMemory(nowMs)
    const memKey = membership.id
    const memWrittenAt = membershipLastSeenMemory.get(memKey) ?? 0
    const staleBefore = new Date(nowMs - MEMBERSHIP_LAST_SEEN_WRITE_MS)
    const dbFresh =
      membership.lastSeenAt != null && membership.lastSeenAt.getTime() > staleBefore.getTime()
    const memFresh = nowMs - memWrittenAt < MEMBERSHIP_LAST_SEEN_WRITE_MS

    if (back) {
      const writtenAt = new Date(nowMs)
      await this.prisma.membership.update({
        where: { id: membership.id },
        data: {
          lastSeenAt: writtenAt,
          available: true,
          absentAuto: false,
        },
      })
      membershipLastSeenMemory.set(memKey, nowMs)
      return { ok: true, available: true }
    }

    // Skip: leave memory untouched so the throttle clocks from the last WRITE.
    if (memFresh || dbFresh) {
      return { ok: true, available: membership.available }
    }

    const writtenAt = new Date(nowMs)
    const res = await this.prisma.membership.updateMany({
      where: {
        id: membership.id,
        tenantId,
        OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: staleBefore } }],
      },
      data: { lastSeenAt: writtenAt },
    })
    if (res.count > 0) membershipLastSeenMemory.set(memKey, nowMs)
    return { ok: true, available: membership.available }
  }

  async setBackups(tenantId: string, membershipId: string, backupUserIds: string[]) {
    const membership = await this.prisma.membership.findFirst({
      where: { id: membershipId, tenantId },
      select: { id: true, userId: true },
    })
    if (!membership) throw new NotFoundException(apiMessage('confirmation.memberNotFound'))
    const ids = [...new Set(backupUserIds)].filter((id) => id !== membership.userId)
    if (ids.length) {
      const valid = await this.prisma.membership.count({
        where: { tenantId, userId: { in: ids }, disabledAt: null },
      })
      if (valid !== ids.length) throw new BadRequestException(apiMessage('team.replacementUnknown'))
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.membershipBackup.deleteMany({ where: { tenantId, userId: membership.userId } })
      if (ids.length) {
        await tx.membershipBackup.createMany({
          data: ids.map((backupUserId) => ({ tenantId, userId: membership.userId, backupUserId })),
        })
      }
    })
    return { ok: true }
  }

  /**
   * Allowed stores of a member (Settings › Équipe). `restrictStores=false` = every store.
   * OWNER / TENANT_ADMIN are never restricted: refusing here avoids a false sense of isolation.
   */
  async setStoreAccess(
    tenantId: string,
    membershipId: string,
    body: { restrictStores: boolean; boutiqueIds?: string[] },
  ) {
    const membership = await this.prisma.membership.findFirst({
      where: { id: membershipId, tenantId },
      select: { id: true, userId: true, role: true, selectedBoutiqueId: true },
    })
    if (!membership) throw new NotFoundException(apiMessage('confirmation.memberNotFound'))
    const restrict = body.restrictStores === true
    const ids = [...new Set((body.boutiqueIds ?? []).map((id) => String(id).trim()).filter(Boolean))]
    if (restrict) {
      if (membership.role === MembershipRole.OWNER || membership.role === MembershipRole.TENANT_ADMIN) {
        throw new BadRequestException(apiMessage('common.invalid', { field: 'restrictStores' }))
      }
      if (!ids.length) throw new BadRequestException(apiMessage('common.required', { field: 'boutiqueIds' }))
      const found = await this.prisma.boutique.count({ where: { tenantId, id: { in: ids } } })
      if (found !== ids.length) throw new BadRequestException(apiMessage('common.invalid', { field: 'boutiqueIds' }))
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.membershipStoreAccess.deleteMany({ where: { membershipId: membership.id } })
      if (restrict) {
        await tx.membershipStoreAccess.createMany({
          data: ids.map((boutiqueId) => ({ tenantId, membershipId: membership.id, boutiqueId })),
        })
        await tx.confirmationLock.deleteMany({
          where: {
            tenantId,
            agentUserId: membership.userId,
            order: { OR: [{ boutiqueId: null }, { boutiqueId: { notIn: ids } }] },
          },
        })
      }
      const keepSelected = !restrict || (membership.selectedBoutiqueId && ids.includes(membership.selectedBoutiqueId))
      await tx.membership.update({
        where: { id: membership.id },
        data: { restrictStores: restrict, ...(keepSelected ? {} : { selectedBoutiqueId: null }) },
      })
    })
    this.stores.invalidate(tenantId, membership.userId)
    return { ok: true, restrictStores: restrict, boutiqueIds: restrict ? ids : [] }
  }

  // ---------- Équipes détaillées (Réglages → Équipes) ----------

  async listWorkTeamsDetailed(tenantId: string) {
    const teams = await this.prisma.workTeam.findMany({
      where: { tenantId },
      orderBy: { name: 'asc' },
      include: {
        members: {
          select: {
            user: { select: { id: true, email: true, fullName: true } },
          },
        },
        stageAccess: { select: { stageId: true, canView: true, canManage: true } },
      },
    })
    return {
      teams: teams.map((team) => ({
        id: team.id,
        name: team.name,
        permissions: persistPermissionKeys(team.permissions),
        restrictStages: team.restrictStages,
        members: team.members.map((row) => ({ ...row.user, email: publicEmail(row.user.email) ?? '' })),
        stageAccess: team.stageAccess,
      })),
    }
  }

  async saveWorkTeam(
    tenantId: string,
    input: {
      id?: string
      name: string
      memberUserIds: string[]
      permissions: string[]
      restrictStages: boolean
      stageAccess: Array<{ stageId: string; canView: boolean; canManage: boolean }>
    },
  ) {
    const name = input.name.trim()
    if (!name) throw new BadRequestException(apiMessage('team.nameRequired'))
    const memberUserIds = [...new Set(input.memberUserIds)]
    if (memberUserIds.length) {
      const valid = await this.prisma.membership.count({
        where: { tenantId, userId: { in: memberUserIds } },
      })
      if (valid !== memberUserIds.length) throw new BadRequestException(apiMessage('team.unknownMember'))
    }
    const stageAccess = input.restrictStages
      ? input.stageAccess.filter((row) => row.canView || row.canManage)
      : []
    if (stageAccess.length) {
      const valid = await this.prisma.orderStage.count({
        where: { tenantId, id: { in: stageAccess.map((row) => row.stageId) } },
      })
      if (valid !== stageAccess.length) throw new BadRequestException(apiMessage('team.unknownStage'))
    }
    const permissions = persistPermissionKeys(input.permissions)
    const previousMemberIds = input.id
      ? (
          await this.prisma.workTeamMember.findMany({
            where: { teamId: input.id },
            select: { userId: true },
          })
        ).map((row) => row.userId)
      : []
    const saved = await this.prisma.$transaction(async (tx) => {
      const team = input.id
        ? await tx.workTeam.update({
            where: { id: input.id },
            data: { name, permissions, restrictStages: input.restrictStages },
          })
        : await tx.workTeam.create({
            data: { tenantId, name, permissions, restrictStages: input.restrictStages },
          })
      if (team.tenantId !== tenantId) throw new NotFoundException(apiMessage('team.teamNotFound'))
      await tx.workTeamMember.deleteMany({ where: { teamId: team.id } })
      if (memberUserIds.length) {
        await tx.workTeamMember.createMany({
          data: memberUserIds.map((userId) => ({ teamId: team.id, userId })),
        })
      }
      await tx.teamStageAccess.deleteMany({ where: { teamId: team.id } })
      if (stageAccess.length) {
        await tx.teamStageAccess.createMany({
          data: stageAccess.map((row) => ({
            teamId: team.id,
            stageId: row.stageId,
            canView: row.canView || row.canManage,
            canManage: row.canManage,
          })),
        })
      }
      return { id: team.id }
    })
    for (const userId of new Set([...previousMemberIds, ...memberUserIds])) {
      this.jwtAuthCache.invalidateUser(userId)
      this.tenantContext.invalidateUser(userId)
    }
    return saved
  }

  async deleteWorkTeam(tenantId: string, teamId: string) {
    const team = await this.prisma.workTeam.findFirst({
      where: { id: teamId, tenantId },
      include: { members: { select: { userId: true } } },
    })
    if (!team) throw new NotFoundException(apiMessage('team.teamNotFound'))
    await this.prisma.workTeam.delete({ where: { id: team.id } })
    for (const member of team.members) {
      this.jwtAuthCache.invalidateUser(member.userId)
      this.tenantContext.invalidateUser(member.userId)
    }
    return { ok: true }
  }

  // ---------- Présence (Réglages → Présence) ----------

  async presenceSettings(tenantId: string) {
    const row = await this.prisma.tenantPresenceSetting.findUnique({ where: { tenantId } })
    return {
      autoAbsentEnabled: row?.autoAbsentEnabled ?? false,
      idleMinutes: row?.idleMinutes ?? 15,
    }
  }

  async savePresenceSettings(tenantId: string, input: { autoAbsentEnabled: boolean; idleMinutes: number }) {
    const idleMinutes = Math.min(240, Math.max(1, Math.trunc(input.idleMinutes || 15)))
    await this.prisma.tenantPresenceSetting.upsert({
      where: { tenantId },
      create: { tenantId, autoAbsentEnabled: input.autoAbsentEnabled, idleMinutes },
      update: { autoAbsentEnabled: input.autoAbsentEnabled, idleMinutes },
    })
    return { ok: true }
  }

  /** OWNER only → grant/remove OWNER ; TENANT_ADMIN → AGENT | TENANT_ADMIN. */
  private assertCanManageRole(actorRole: MembershipRole, targetRole: MembershipRole) {
    if (actorRole === MembershipRole.OWNER) return
    if (actorRole === MembershipRole.TENANT_ADMIN) {
      if (targetRole === MembershipRole.OWNER) {
        throw new ForbiddenException(apiMessage('team.ownerOnlyManageOwner'))
      }
      return
    }
    throw new ForbiddenException(apiMessage('team.insufficientPermission'))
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
      throw new BadRequestException(apiMessage('team.mustKeepOneOwner'))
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
