import { createHash, randomBytes } from 'crypto'

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { MembershipRole, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { JwtAuthCacheService } from '../auth/jwt-auth-cache.service'
import { revokeUserSessions } from '../auth/session-revocation'
import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { seedTenantDefaults } from '../tenant/tenant-seed'
import { slugifyTenantName } from '../tenant/tenant-provisioning.service'
import { ConnectionsService } from '../apps/core/connections.service'
import { PrismaService } from '../prisma/prisma.service'

import { assertOwnerPassword } from './owner-password-policy'
import { PlatformAuditService } from './platform-audit.service'

const BCRYPT_ROUNDS = 12

/** Owner invitation TTL — 7 days. */
const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000

function hashInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

function digitsPhone(phone: string | null | undefined): string | null {
  if (!phone?.trim()) return null
  const d = phone.replace(/\D/g, '')
  return d || null
}

export type PlatformInviteLifecycleStatus = 'invited' | 'active' | 'expired'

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
        invitations: {
          where: { role: MembershipRole.OWNER },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true,
            email: true,
            expiresAt: true,
            acceptedAt: true,
            revokedAt: true,
          },
        },
      },
    })
    return tenants.map((t) => {
      const owner = t.memberships[0]?.user ?? null
      const inv = t.invitations[0] ?? null
      const status = this.inviteLifecycleStatus(!!owner, inv)
      return {
        id: t.id,
        name: t.name,
        slug: t.slug,
        createdAt: t.createdAt,
        membersCount: t._count.memberships,
        connectionsCount: t._count.appConnections,
        ordersCount: t._count.orders,
        owner,
        status,
        invitation: inv
          ? {
              id: inv.id,
              email: inv.email,
              expiresAt: inv.expiresAt,
              acceptedAt: inv.acceptedAt,
              revokedAt: inv.revokedAt,
            }
          : null,
      }
    })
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

  async listInvitations(tenantId: string) {
    await this.get(tenantId)
    const rows = await this.prisma.tenantInvitation.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        email: true,
        role: true,
        expiresAt: true,
        acceptedAt: true,
        revokedAt: true,
        createdAt: true,
      },
    })
    return rows.map((inv) => ({
      ...inv,
      status: this.inviteLifecycleStatus(!!inv.acceptedAt, inv),
      // Raw token is never stored — resend returns a fresh link.
      inviteLink: null as string | null,
    }))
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
    input: {
      name: string
      slug?: string
      ownerEmail: string
      ownerFullName?: string
      ownerPhone?: string
      ownerPassword?: string
      warehouseGovernorate?: string
      warehouseCity?: string
      warehouseAddress?: string
    },
    meta: { ip: string | null; userAgent: string | null },
  ) {
    const name = input.name.trim()
    const slug = (input.slug?.trim() || slugifyTenantName(name)).toLowerCase()
    const ownerEmail = input.ownerEmail.toLowerCase().trim()
    const ownerFullName = input.ownerFullName?.trim() || null
    const ownerPhone = input.ownerPhone?.trim()?.slice(0, 40) || null
    const ownerPassword = input.ownerPassword?.trim() || null

    if (!ownerFullName) {
      throw new BadRequestException('Nom complet du propriétaire requis')
    }

    if (ownerPassword) {
      try {
        assertOwnerPassword(ownerPassword, ownerEmail)
      } catch (error) {
        throw new BadRequestException(
          error instanceof Error ? error.message : 'Mot de passe invalide.',
        )
      }
    }

    const slugTaken = await this.prisma.tenant.findUnique({
      where: { slug },
      select: { id: true },
    })
    if (slugTaken) throw new ConflictException('Slug déjà utilisé')

    const existingUser = await this.prisma.user.findUnique({
      where: { email: ownerEmail },
      select: { id: true, platformRole: true },
    })
    if (existingUser?.platformRole) {
      throw new BadRequestException('Email réservé à un compte After Lead')
    }
    if (existingUser) {
      throw new ConflictException('Un compte existe déjà pour cet e-mail')
    }

    const tenant = await this.prisma.tenant.create({
      data: { name, slug },
    })
    await this.prisma.$transaction((tx) => seedTenantDefaults(tx, tenant.id))
    const gov = input.warehouseGovernorate?.trim()
    const city = input.warehouseCity?.trim()
    const address = input.warehouseAddress?.trim()
    if (!gov || !city || !address) {
      throw new BadRequestException('Adresse d’expédition de l’entrepôt requise (gouvernorat, délégation, adresse)')
    }
    await this.prisma.warehouse.updateMany({
      where: { tenantId: tenant.id, isDefault: true },
      data: { governorate: gov, city, address, phone: ownerPhone },
    })
    await this.prisma.tenantCompany.upsert({
      where: { tenantId: tenant.id },
      create: {
        tenantId: tenant.id,
        tradeName: name,
        phone: ownerPhone,
        governorate: gov,
        city,
        address,
      },
      update: { governorate: gov, city, address, ...(ownerPhone ? { phone: ownerPhone } : {}) },
    })

    // Boutique inherits tenant/company name via ensureDefaultBoutique in seed.
    if (ownerPhone) {
      await this.prisma.tenantCompany.upsert({
        where: { tenantId: tenant.id },
        create: {
          tenantId: tenant.id,
          tradeName: name,
          phone: ownerPhone,
        },
        update: { phone: ownerPhone },
      })
    }

    const loginUrl = `${this.appBase()}/login`

    if (ownerPassword) {
      const passwordHash = await bcrypt.hash(ownerPassword, BCRYPT_ROUNDS)
      const user = await this.prisma.user.create({
        data: {
          email: ownerEmail,
          fullName: ownerFullName,
          phone: ownerPhone,
          passwordHash,
          status: UserStatus.ACTIVE,
          tenantId: tenant.id,
          mustChangePassword: true,
          createdById: actor.sub,
        },
        select: { id: true },
      })
      await this.prisma.membership.create({
        data: {
          userId: user.id,
          tenantId: tenant.id,
          role: MembershipRole.OWNER,
        },
      })

      await this.audit.record({
        actorUserId: actor.sub,
        tenantId: tenant.id,
        action: 'merchant.created_with_password',
        targetType: 'Tenant',
        targetId: tenant.id,
        metadata: {
          ownerEmail,
          ownerFullName,
          ownerPhone,
          ownerUserId: user.id,
          // Never the password.
        },
        ip: meta.ip,
        userAgent: meta.userAgent,
        description: `Marchand créé avec mot de passe · ${name}`,
      })

      return {
        tenant: { id: tenant.id, name: tenant.name, slug: tenant.slug },
        invitation: null,
        credentials: {
          loginUrl,
          email: ownerEmail,
          // Returned once for the admin to copy; never logged/stored after this.
          temporaryPassword: ownerPassword,
          ownerFullName,
          ownerPhone,
        },
        whatsappLink: this.buildWhatsAppCredentialsLink(
          ownerPhone,
          ownerFullName,
          name,
          loginUrl,
          ownerEmail,
          ownerPassword,
        ),
      }
    }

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
    const whatsappLink = this.buildWhatsAppInviteLink(
      ownerPhone,
      ownerFullName,
      name,
      inviteLink,
    )
    const emailSent = await this.sendOwnerInviteEmail({
      email: ownerEmail,
      ownerFullName,
      tenantName: name,
      inviteLink,
    })

    await this.audit.record({
      actorUserId: actor.sub,
      tenantId: tenant.id,
      action: 'PLATFORM_TENANT_CREATED',
      targetType: 'Tenant',
      targetId: tenant.id,
      metadata: {
        ownerEmail,
        ownerFullName,
        ownerPhone,
        invitationId: invitation.id,
        emailSent,
      },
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
        whatsappLink,
        emailSent,
        ownerFullName,
        ownerPhone,
        status: 'invited' as const,
      },
      credentials: null,
      whatsappLink,
    }
  }

  /**
   * Reset OWNER password from the admin console. Returns the temporary password once.
   * Sets mustChangePassword, bumps tokenVersion, revokes all sessions.
   */
  async resetOwnerPassword(
    actor: JwtPayloadUser,
    tenantId: string,
    password: string,
    meta: { ip: string | null; userAgent: string | null },
  ) {
    try {
      assertOwnerPassword(password)
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Mot de passe invalide.',
      )
    }

    const owner = await this.prisma.membership.findFirst({
      where: {
        tenantId,
        role: MembershipRole.OWNER,
        disabledAt: null,
        user: { status: { not: UserStatus.DISABLED } },
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        userId: true,
        user: { select: { id: true, email: true, fullName: true } },
      },
    })
    if (!owner?.user.email) {
      throw new NotFoundException('Aucun propriétaire actif pour ce marchand')
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS)
    await this.prisma.user.update({
      where: { id: owner.userId },
      data: {
        passwordHash,
        mustChangePassword: true,
        tokenVersion: { increment: 1 },
      },
    })
    await revokeUserSessions(this.prisma, owner.userId)
    this.jwtAuthCache.invalidateUser(owner.userId)
    this.tenantContext.invalidateUser(owner.userId)

    await this.audit.record({
      actorUserId: actor.sub,
      tenantId,
      action: 'merchant.owner_password_reset',
      targetType: 'User',
      targetId: owner.userId,
      metadata: { ownerEmail: owner.user.email },
      ip: meta.ip,
      userAgent: meta.userAgent,
      description: `Mot de passe propriétaire réinitialisé · ${owner.user.email}`,
    })

    const loginUrl = `${this.appBase()}/login`
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { name: true },
    })
    const company = await this.prisma.tenantCompany.findUnique({
      where: { tenantId },
      select: { phone: true },
    })

    return {
      loginUrl,
      email: owner.user.email,
      temporaryPassword: password,
      ownerFullName: owner.user.fullName,
      whatsappLink: this.buildWhatsAppCredentialsLink(
        company?.phone,
        owner.user.fullName,
        tenant.name,
        loginUrl,
        owner.user.email,
        password,
      ),
    }
  }

  async resendInvitation(
    actor: JwtPayloadUser,
    tenantId: string,
    invitationId: string,
    meta: { ip: string | null; userAgent: string | null },
  ) {
    const invitation = await this.prisma.tenantInvitation.findFirst({
      where: { id: invitationId, tenantId },
      include: { tenant: { select: { id: true, name: true } } },
    })
    if (!invitation) throw new NotFoundException('Invitation introuvable')
    if (invitation.acceptedAt) {
      throw new BadRequestException('Invitation déjà acceptée')
    }

    // Revoke old token, issue a new one (hashed, single-use, 7 days).
    const rawToken = randomBytes(32).toString('base64url')
    const updated = await this.prisma.tenantInvitation.update({
      where: { id: invitation.id },
      data: {
        tokenHash: hashInviteToken(rawToken),
        revokedAt: null,
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      },
    })

    const inviteLink = `${this.appBase()}/invite/team?token=${encodeURIComponent(rawToken)}`
    const company = await this.prisma.tenantCompany.findUnique({
      where: { tenantId },
      select: { phone: true },
    })
    const whatsappLink = this.buildWhatsAppInviteLink(
      company?.phone,
      null,
      invitation.tenant.name,
      inviteLink,
    )
    const emailSent = await this.sendOwnerInviteEmail({
      email: invitation.email,
      ownerFullName: invitation.email,
      tenantName: invitation.tenant.name,
      inviteLink,
    })

    await this.audit.record({
      actorUserId: actor.sub,
      tenantId,
      action: 'PLATFORM_TENANT_INVITE_RESENT',
      targetType: 'TenantInvitation',
      targetId: invitation.id,
      metadata: { email: invitation.email, emailSent },
      ip: meta.ip,
      userAgent: meta.userAgent,
      description: `Invitation renvoyée · ${invitation.email}`,
    })

    return {
      id: updated.id,
      email: invitation.email,
      expiresAt: updated.expiresAt,
      inviteLink,
      whatsappLink,
      emailSent,
      status: 'invited' as const,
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
    if (invitation.acceptedAt) {
      throw new BadRequestException('Invitation déjà acceptée')
    }
    if (invitation.revokedAt) {
      return { ok: true as const, alreadyRevoked: true }
    }

    await this.prisma.tenantInvitation.update({
      where: { id: invitation.id },
      data: { revokedAt: new Date() },
    })

    await this.audit.record({
      actorUserId: actor.sub,
      tenantId,
      action: 'PLATFORM_TENANT_INVITE_REVOKED',
      targetType: 'TenantInvitation',
      targetId: invitation.id,
      metadata: { email: invitation.email },
      ip: meta.ip,
      userAgent: meta.userAgent,
      description: `Invitation révoquée · ${invitation.email}`,
    })

    return { ok: true as const }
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

  private inviteLifecycleStatus(
    hasActiveOwner: boolean,
    inv: {
      expiresAt: Date
      acceptedAt: Date | null
      revokedAt: Date | null
    } | null,
  ): PlatformInviteLifecycleStatus {
    if (hasActiveOwner || inv?.acceptedAt) return 'active'
    if (!inv || inv.revokedAt || inv.expiresAt.getTime() < Date.now()) {
      return 'expired'
    }
    return 'invited'
  }

  private buildWhatsAppInviteLink(
    phone: string | null | undefined,
    ownerFullName: string | null,
    tenantName: string,
    inviteLink: string,
  ): string | null {
    const digits = digitsPhone(phone)
    if (!digits) return null
    const withCc = digits.startsWith('216') ? digits : `216${digits.replace(/^0+/, '')}`
    const greeting = ownerFullName ? `Bonjour ${ownerFullName}` : 'Bonjour'
    const text = `${greeting},\n\nVotre espace After Lead « ${tenantName} » est prêt. Activez votre compte ici :\n${inviteLink}\n\nCe lien expire dans 7 jours.`
    return `https://wa.me/${withCc}?text=${encodeURIComponent(text)}`
  }

  private buildWhatsAppCredentialsLink(
    phone: string | null | undefined,
    ownerFullName: string | null,
    tenantName: string,
    loginUrl: string,
    email: string,
    temporaryPassword: string,
  ): string | null {
    const digits = digitsPhone(phone)
    if (!digits) return null
    const withCc = digits.startsWith('216') ? digits : `216${digits.replace(/^0+/, '')}`
    const greeting = ownerFullName ? `Bonjour ${ownerFullName}` : 'Bonjour'
    const text =
      `${greeting},\n\nVotre espace After Lead « ${tenantName} » est prêt.\n` +
      `Connexion : ${loginUrl}\nE-mail : ${email}\nMot de passe temporaire : ${temporaryPassword}\n\n` +
      `Vous devrez choisir un nouveau mot de passe à la première connexion.`
    return `https://wa.me/${withCc}?text=${encodeURIComponent(text)}`
  }

  private async sendOwnerInviteEmail(input: {
    email: string
    ownerFullName: string
    tenantName: string
    inviteLink: string
  }): Promise<boolean> {
    const host = this.config.get<string>('SMTP_HOST')?.trim()
    if (!host) return false
    try {
      const loadModule = new Function('name', 'return import(name)') as (name: string) => Promise<{
        createTransport: (options: Record<string, unknown>) => {
          sendMail: (message: Record<string, string>) => Promise<unknown>
        }
      }>
      const nodemailer = await loadModule('nodemailer')
      const port = Number(this.config.get<string>('SMTP_PORT') ?? 587)
      const transport = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: {
          user: this.config.get<string>('SMTP_USER') ?? '',
          pass: this.config.get<string>('SMTP_PASSWORD') ?? '',
        },
      })
      await transport.sendMail({
        from:
          this.config.get<string>('SMTP_FROM')?.trim() ||
          'After Lead <no-reply@afterlead.io>',
        to: input.email,
        subject: `Invitation After Lead — ${input.tenantName}`,
        text: `Bonjour ${input.ownerFullName},\n\nVotre espace marchand « ${input.tenantName} » a été créé sur After Lead.\n\nActivez votre compte (lien valable 7 jours) :\n${input.inviteLink}\n\nL’équipe After Lead`,
      })
      return true
    } catch {
      return false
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
