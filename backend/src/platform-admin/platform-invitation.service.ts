import { createHash, randomBytes } from 'crypto'

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PlatformPermission, PlatformRole, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { PrismaService } from '../prisma/prisma.service'

import { assertStrongPassword } from './password-policy'
import { PlatformAuditService } from './platform-audit.service'

const INVITE_TTL_MS = 72 * 60 * 60 * 1000

function hashInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

@Injectable()
export class PlatformInvitationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: PlatformAuditService,
    private readonly config: ConfigService,
  ) {}

  async create(
    actor: JwtPayloadUser,
    input: { email: string; name: string; permissions: PlatformPermission[] },
    meta: { ip: string | null; userAgent: string | null },
  ) {
    const email = input.email.toLowerCase().trim()
    const existingUser = await this.prisma.user.findUnique({ where: { email }, select: { id: true } })
    if (existingUser) {
      throw new ConflictException('Un compte existe déjà avec cet email.')
    }

    const pending = await this.prisma.invitation.findFirst({
      where: {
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
    const invitation = await this.prisma.invitation.create({
      data: {
        email,
        fullName: input.name.trim(),
        tokenHash: hashInviteToken(rawToken),
        platformRole: PlatformRole.PLATFORM_ADMIN,
        permissions: input.permissions,
        invitedById: actor.sub,
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      },
    })

    const inviteLink = `${this.frontendBase()}/invite/accept?token=${encodeURIComponent(rawToken)}`
    const emailSent = await this.sendInviteEmail(email, input.name.trim(), inviteLink)

    await this.audit.record({
      actorUserId: actor.sub,
      action: 'PLATFORM_ADMIN_INVITED',
      targetType: 'Invitation',
      targetId: invitation.id,
      metadata: { email, permissions: input.permissions, emailSent },
      ip: meta.ip,
      userAgent: meta.userAgent,
      description: `Invitation admin · ${email}`,
    })

    return {
      id: invitation.id,
      email: invitation.email,
      fullName: invitation.fullName,
      permissions: invitation.permissions,
      expiresAt: invitation.expiresAt,
      inviteLink,
      emailSent,
    }
  }

  async listPending(actor: JwtPayloadUser, meta: { ip: string | null; userAgent: string | null }) {
    const rows = await this.prisma.invitation.findMany({
      where: { acceptedAt: null, revokedAt: null },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        fullName: true,
        permissions: true,
        expiresAt: true,
        createdAt: true,
        invitedBy: { select: { email: true, fullName: true } },
      },
    })
    await this.audit.record({
      actorUserId: actor.sub,
      action: 'PLATFORM_INVITATIONS_LISTED',
      targetType: 'Invitation',
      ip: meta.ip,
      userAgent: meta.userAgent,
      description: 'Liste des invitations en attente',
    })
    const now = Date.now()
    return rows.map((row) => ({ ...row, expired: row.expiresAt.getTime() <= now }))
  }

  async revoke(
    actor: JwtPayloadUser,
    id: string,
    meta: { ip: string | null; userAgent: string | null },
  ) {
    const invitation = await this.prisma.invitation.findUnique({ where: { id } })
    if (!invitation) throw new NotFoundException('Invitation introuvable.')
    if (invitation.acceptedAt) {
      throw new BadRequestException('Cette invitation a déjà été utilisée.')
    }
    if (!invitation.revokedAt) {
      await this.prisma.invitation.update({
        where: { id },
        data: { revokedAt: new Date() },
      })
      await this.audit.record({
        actorUserId: actor.sub,
        action: 'PLATFORM_INVITE_REVOKED',
        targetType: 'Invitation',
        targetId: id,
        metadata: { email: invitation.email },
        ip: meta.ip,
        userAgent: meta.userAgent,
        description: `Invitation révoquée · ${invitation.email}`,
      })
    }
    return { id, revoked: true }
  }

  async accept(
    input: { token: string; name: string; password: string },
    meta: { ip: string | null; userAgent: string | null },
  ) {
    const invitation = await this.prisma.invitation.findUnique({
      where: { tokenHash: hashInviteToken(input.token.trim()) },
    })
    if (!invitation) throw new BadRequestException('Invitation invalide.')
    if (invitation.revokedAt) throw new BadRequestException('Cette invitation a été révoquée.')
    if (invitation.acceptedAt) throw new BadRequestException('Cette invitation a déjà été utilisée.')
    if (invitation.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('Cette invitation a expiré.')
    }
    const isSuperInvite = invitation.platformRole === PlatformRole.SUPER_ADMIN
    if (!isSuperInvite && invitation.platformRole !== PlatformRole.PLATFORM_ADMIN) {
      throw new BadRequestException('Type d’invitation non supporté.')
    }

    const email = invitation.email.toLowerCase().trim()
    const taken = await this.prisma.user.findUnique({ where: { email }, select: { id: true } })
    if (taken) throw new ConflictException('Un compte existe déjà avec cet email.')

    try {
      assertStrongPassword(input.password, email)
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : 'Mot de passe trop faible.')
    }

    const passwordHash = await bcrypt.hash(input.password, 12)
    const fullName = input.name.trim()
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email,
          fullName,
          passwordHash,
          isSuperAdmin: isSuperInvite,
          platformRole: isSuperInvite ? PlatformRole.SUPER_ADMIN : PlatformRole.PLATFORM_ADMIN,
          status: UserStatus.ACTIVE,
          tenantId: null,
          platformPermissions: isSuperInvite
            ? undefined
            : {
                create: invitation.permissions.map((permission) => ({ permission })),
              },
        },
        select: { id: true, email: true, fullName: true, platformRole: true },
      })
      const accepted = await tx.invitation.updateMany({
        where: { id: invitation.id, acceptedAt: null, revokedAt: null },
        data: { acceptedAt: new Date() },
      })
      if (accepted.count !== 1) {
        throw new BadRequestException('Cette invitation a déjà été utilisée.')
      }
      return created
    })

    await this.audit.record({
      actorUserId: user.id,
      action: 'PLATFORM_INVITE_ACCEPTED',
      targetType: 'Invitation',
      targetId: invitation.id,
      metadata: { email, permissions: invitation.permissions },
      ip: meta.ip,
      userAgent: meta.userAgent,
      description: `Invitation acceptée · ${email}`,
    })

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      platformRole: user.platformRole,
    }
  }

  private frontendBase(): string {
    return (
      this.config.get<string>('FRONTEND_PUBLIC_URL')?.trim() ||
      this.config.get<string>('FRONTEND_URL')?.trim() ||
      'http://localhost:3003'
    ).replace(/\/$/, '')
  }

  private async sendInviteEmail(email: string, name: string, inviteLink: string): Promise<boolean> {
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
        from: this.config.get<string>('SMTP_FROM')?.trim() || 'After Lead <no-reply@afterlead.io>',
        to: email,
        subject: 'Invitation administrateur After Lead',
        text: `Bonjour ${name},\n\nActivez votre accès plateforme : ${inviteLink}\n\nCe lien expire dans 72 heures.`,
      })
      return true
    } catch {
      return false
    }
  }
}
