import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common'
import { MembershipRole, Prisma } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import * as bwipjs from 'bwip-js'
import { createHash, randomBytes } from 'crypto'

import { AuthService } from '../auth/auth.service'
import { TotpService } from '../auth/totp.service'
import { normalizeSessionIp } from '../common/http/session-ip.util'
import { PrismaService } from '../prisma/prisma.service'

import { sanitizeAppearance } from './appearance-sanitize'
import { sanitizeNavState } from './nav-state-sanitize'
import { sanitizeSidebarModules } from './sidebar-modules'

import type { UpdateEmailDto } from './dto/update-email.dto'
import type { UpdatePasswordDto } from './dto/update-password.dto'
import type { UpdatePreferencesDto } from './dto/update-preferences.dto'
import type { UpdateProfileDto } from './dto/update-profile.dto'

const BCRYPT_ROUNDS = 12

const accountInclude = {
  platformPermissions: { select: { permission: true } },
} as const

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly totp: TotpService,
  ) {}

  async getPreferences(userId: string) {
    const pref = await this.prisma.userPreference.findUnique({
      where: { userId },
    })
    return {
      weeklyDigest: pref?.weeklyDigest ?? true,
      securityAlerts: pref?.securityAlerts ?? true,
      locale: pref?.locale ?? 'fr',
      timezone: pref?.timezone ?? 'Europe/Paris',
      fontScale: pref?.fontScale ?? 'normal',
      cardDensity: pref?.cardDensity ?? 'comfortable',
      sidebarSize: pref?.sidebarSize ?? 'normal',
      contentWidth: pref?.contentWidth ?? 'wide',
      appearance: sanitizeAppearance(pref?.appearance),
      navState: sanitizeNavState(pref?.navState),
    }
  }

  /** Valeurs d’apparence par défaut de l’espace de travail (partielles). */
  async getWorkspaceAppearance(tenantId: string | null | undefined) {
    if (!tenantId) return { appearance: {} as Record<string, unknown> }
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { appearanceDefaults: true },
    })
    return { appearance: sanitizeAppearance(tenant?.appearanceDefaults) }
  }

  /** OWNER / TENANT_ADMIN uniquement : valeurs par défaut pour l’équipe. */
  async updateWorkspaceAppearance(
    tenantId: string | null | undefined,
    role: MembershipRole | null | undefined,
    appearance: Record<string, unknown> | undefined,
  ) {
    if (role !== MembershipRole.OWNER && role !== MembershipRole.TENANT_ADMIN) {
      throw new ForbiddenException(
        'Seuls le propriétaire et les administrateurs peuvent définir l’apparence par défaut de l’équipe',
      )
    }
    if (!tenantId) throw new BadRequestException('Espace de travail introuvable')
    const clean = sanitizeAppearance(appearance)
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { appearanceDefaults: clean as Prisma.InputJsonValue },
    })
    return { appearance: clean }
  }

  /** Modules de la sidebar principale (lecture : tout membre). */
  async getSidebarModules(tenantId: string | null | undefined) {
    if (!tenantId) return { modules: sanitizeSidebarModules(null) }
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { sidebarModules: true },
    })
    return { modules: sanitizeSidebarModules(tenant?.sidebarModules) }
  }

  /** OWNER / TENANT_ADMIN : activer / masquer des modules dans la sidebar. */
  async updateSidebarModules(
    tenantId: string | null | undefined,
    role: MembershipRole | null | undefined,
    modules: Record<string, unknown> | undefined,
  ) {
    if (role !== MembershipRole.OWNER && role !== MembershipRole.TENANT_ADMIN) {
      throw new ForbiddenException(
        'Seuls le propriétaire et les administrateurs peuvent configurer la navigation',
      )
    }
    if (!tenantId) throw new BadRequestException('Espace de travail introuvable')
    const clean = sanitizeSidebarModules(modules)
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { sidebarModules: clean as Prisma.InputJsonValue },
    })
    return { modules: clean }
  }

  async updatePreferences(userId: string, dto: UpdatePreferencesDto) {
    const row = await this.prisma.userPreference.upsert({
      where: { userId },
      create: {
        userId,
        weeklyDigest: dto.weeklyDigest ?? true,
        securityAlerts: dto.securityAlerts ?? true,
        locale: dto.locale ?? 'fr',
        timezone: dto.timezone ?? 'Europe/Paris',
        fontScale: dto.fontScale ?? 'normal',
        cardDensity: dto.cardDensity ?? 'comfortable',
        sidebarSize: dto.sidebarSize ?? 'normal',
        contentWidth: dto.contentWidth ?? 'wide',
        ...(dto.appearance !== undefined && {
          appearance: sanitizeAppearance(dto.appearance) as Prisma.InputJsonValue,
        }),
        ...(dto.navState !== undefined && {
          navState: sanitizeNavState(dto.navState) as Prisma.InputJsonValue,
        }),
      },
      update: {
        ...(dto.weeklyDigest !== undefined && { weeklyDigest: dto.weeklyDigest }),
        ...(dto.securityAlerts !== undefined && { securityAlerts: dto.securityAlerts }),
        ...(dto.locale !== undefined && { locale: dto.locale }),
        ...(dto.timezone !== undefined && { timezone: dto.timezone }),
        ...(dto.fontScale !== undefined && { fontScale: dto.fontScale }),
        ...(dto.cardDensity !== undefined && { cardDensity: dto.cardDensity }),
        ...(dto.sidebarSize !== undefined && { sidebarSize: dto.sidebarSize }),
        ...(dto.contentWidth !== undefined && { contentWidth: dto.contentWidth }),
        ...(dto.appearance !== undefined && {
          appearance: sanitizeAppearance(dto.appearance) as Prisma.InputJsonValue,
        }),
        ...(dto.navState !== undefined && {
          navState: sanitizeNavState(dto.navState) as Prisma.InputJsonValue,
        }),
      },
    })
    return {
      weeklyDigest: row.weeklyDigest,
      securityAlerts: row.securityAlerts,
      locale: row.locale,
      timezone: row.timezone,
      fontScale: row.fontScale,
      cardDensity: row.cardDensity,
      sidebarSize: row.sidebarSize,
      contentWidth: row.contentWidth,
      appearance: sanitizeAppearance(row.appearance),
      navState: sanitizeNavState(row.navState),
    }
  }

  async updateOwnEmail(userId: string, dto: UpdateEmailDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    })
    if (!user) throw new NotFoundException()

    const ok = await bcrypt.compare(dto.currentPassword, user.passwordHash)
    if (!ok) throw new UnauthorizedException('Mot de passe actuel incorrect')

    const email = dto.email.toLowerCase().trim()
    if (email === user.email.toLowerCase()) {
      throw new BadRequestException('Cette adresse est déjà associée à votre compte')
    }

    const taken = await this.prisma.user.findUnique({ where: { email } })
    if (taken) throw new ConflictException('Cette adresse e-mail est déjà utilisée')

    await this.prisma.user.update({
      where: { id: userId },
      data: { email },
    })

    const updated = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: accountInclude,
    })
    return this.authService.sanitizeUser(updated)
  }

  async updateOwnProfile(userId: string, dto: UpdateProfileDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    })
    if (!user) throw new NotFoundException()

    const ok = await bcrypt.compare(dto.currentPassword, user.passwordHash)
    if (!ok) throw new UnauthorizedException('Mot de passe actuel incorrect')

    const data: { email?: string; fullName?: string | null } = {}

    if (dto.email !== undefined) {
      const email = dto.email.toLowerCase().trim()
      if (!email) {
        throw new BadRequestException('Adresse e-mail invalide')
      }
      if (email !== user.email.toLowerCase()) {
        const taken = await this.prisma.user.findUnique({ where: { email } })
        if (taken) throw new ConflictException('Cette adresse e-mail est déjà utilisée')
        data.email = email
      }
    }

    if (dto.fullName !== undefined) {
      data.fullName = dto.fullName.trim() || null
    }

    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Aucune modification fournie')
    }

    await this.prisma.user.update({
      where: { id: userId },
      data,
    })

    const updated = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: accountInclude,
    })
    return this.authService.sanitizeUser(updated)
  }

  async updateOwnPassword(userId: string, dto: UpdatePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } })
    if (!user) throw new NotFoundException()
    const ok = await bcrypt.compare(dto.currentPassword, user.passwordHash)
    if (!ok) throw new UnauthorizedException('Mot de passe actuel incorrect')
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('Le nouveau mot de passe doit être différent')
    }
    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS)
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    })
    return { ok: true as const }
  }

  private sessionIpKey(ip: string | null): string {
    return normalizeSessionIp(ip)
  }

  async listSessions(userId: string, currentSessionId: string) {
    const rows = await this.prisma.authSession.findMany({
      where: { userId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 100,
    })

    // Web : une entrée par IP. Mobile : une entrée par device (toutes visibles pour révocation).
    const byKey = new Map<string, (typeof rows)[number]>()
    for (const row of rows) {
      const key =
        row.clientKind === 'mobile' && row.deviceId
          ? `mobile:${row.deviceId}`
          : `web:${this.sessionIpKey(row.ip)}`
      if (!byKey.has(key)) {
        byKey.set(key, row)
      }
    }

    const currentRow = rows.find((r) => r.id === currentSessionId)
    if (currentRow) {
      const key =
        currentRow.clientKind === 'mobile' && currentRow.deviceId
          ? `mobile:${currentRow.deviceId}`
          : `web:${this.sessionIpKey(currentRow.ip)}`
      byKey.set(key, currentRow)
    }

    const picked = [...byKey.values()].sort((a, b) => {
      if (a.id === currentSessionId) return -1
      if (b.id === currentSessionId) return 1
      return b.createdAt.getTime() - a.createdAt.getTime()
    })

    return picked.slice(0, 50).map((s) => ({
      id: s.id,
      createdAt: s.createdAt.toISOString(),
      userAgent: s.userAgent,
      ip: s.ip,
      current: s.id === currentSessionId,
      clientKind: s.clientKind ?? 'web',
      deviceId: s.deviceId,
      deviceModel: s.deviceModel,
      appVersion: s.appVersion,
      lastSeenAt: s.lastSeenAt?.toISOString() ?? null,
    }))
  }

  async revokeSession(userId: string, sessionId: string, currentSessionId: string) {
    if (sessionId === currentSessionId) {
      throw new BadRequestException('Impossible de révoquer la session active depuis cet écran')
    }
    const target = await this.prisma.authSession.findFirst({
      where: { id: sessionId, userId },
      select: { ip: true },
    })
    if (!target) throw new NotFoundException('Session introuvable')

    const ipKey = this.sessionIpKey(target.ip)
    const active = await this.prisma.authSession.findMany({
      where: { userId, revokedAt: null, id: { not: currentSessionId } },
      select: { id: true, ip: true },
    })
    const ids = active.filter((s) => this.sessionIpKey(s.ip) === ipKey).map((s) => s.id)
    if (!ids.length) throw new NotFoundException('Session introuvable')

    await this.prisma.authSession.deleteMany({
      where: { userId, id: { in: ids } },
    })
    return { ok: true as const }
  }

  async revokeOtherSessions(userId: string, currentSessionId: string) {
    await this.prisma.authSession.deleteMany({
      where: { userId, id: { not: currentSessionId } },
    })
    return { ok: true as const }
  }

  /* ------------------------------------------------------------------ */
  /* Mon compte / Sécurité / Notifications                               */
  /* ------------------------------------------------------------------ */

  private async audit(
    userId: string | null,
    tenantId: string | null,
    action: string,
    description: string,
    meta?: { ip?: string | null; userAgent?: string | null },
  ) {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorUserId: userId,
          userId,
          tenantId: tenantId ?? null,
          action,
          description,
          ip: meta?.ip ?? null,
          userAgent: meta?.userAgent ?? null,
        },
      })
    } catch {
      // L’audit ne doit jamais bloquer l’action principale.
    }
  }

  /** E-mail transactionnel (SMTP optionnel — no-op silencieux sans config). */
  private async sendMail(to: string, subject: string, text: string): Promise<boolean> {
    const host = process.env.SMTP_HOST?.trim()
    if (!host) return false
    try {
      const loadModule = new Function('name', 'return import(name)') as (name: string) => Promise<{
        createTransport: (options: Record<string, unknown>) => {
          sendMail: (message: Record<string, string>) => Promise<unknown>
        }
      }>
      const nodemailer = await loadModule('nodemailer')
      const port = Number(process.env.SMTP_PORT ?? 587)
      const transport = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user: process.env.SMTP_USER ?? '', pass: process.env.SMTP_PASSWORD ?? '' },
      })
      await transport.sendMail({
        from: process.env.SMTP_FROM?.trim() || 'After Lead <no-reply@afterlead.io>',
        to,
        subject,
        text,
      })
      return true
    } catch {
      return false
    }
  }

  async getAccount(userId: string, tenantId: string | null | undefined) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        jobTitle: true,
        avatarData: true,
        status: true,
        createdAt: true,
        pendingEmail: true,
        preference: { select: { locale: true } },
      },
    })
    let role: {
      membershipRole: string | null
      teams: Array<{ id: string; name: string }>
      memberSince: string | null
      tenantName: string | null
    } = { membershipRole: null, teams: [], memberSince: null, tenantName: null }
    if (tenantId) {
      const [membership, teamMembers, tenant] = await Promise.all([
        this.prisma.membership.findFirst({
          where: { userId, tenantId },
          select: { role: true, createdAt: true },
        }),
        this.prisma.workTeamMember.findMany({
          where: { userId, team: { tenantId } },
          select: { team: { select: { id: true, name: true } } },
        }),
        this.prisma.tenant.findUnique({
          where: { id: tenantId },
          select: { name: true },
        }),
      ])
      role = {
        membershipRole: membership?.role ?? null,
        teams: teamMembers.map((tm) => tm.team),
        memberSince: membership?.createdAt.toISOString() ?? null,
        tenantName: tenant?.name ?? null,
      }
    }
    return {
      id: user.id,
      email: user.email,
      pendingEmail: user.pendingEmail,
      fullName: user.fullName ?? '',
      phone: user.phone ?? '',
      jobTitle: user.jobTitle ?? '',
      avatarDataUrl: user.avatarData,
      status: user.status,
      accountCreatedAt: user.createdAt.toISOString(),
      locale: user.preference?.locale ?? 'fr',
      ...role,
    }
  }

  /** Téléphone tunisien : 8 chiffres (préfixe +216 accepté). */
  static normalizeTunisianPhone(raw: string): string {
    const cleaned = raw.replace(/[\s.-]/g, '')
    const match = /^(\+216|00216)?([24579]\d{7})$/.exec(cleaned)
    if (!match) {
      throw new BadRequestException(
        'Numéro tunisien invalide : 8 chiffres attendus (ex. 98 123 456)',
      )
    }
    return `+216${match[2]}`
  }

  async updateAccountProfile(
    userId: string,
    dto: { fullName?: string; phone?: string; jobTitle?: string },
    meta?: { ip?: string | null; userAgent?: string | null },
  ) {
    const data: { fullName?: string; phone?: string | null; jobTitle?: string | null } = {}
    if (dto.fullName !== undefined) {
      const name = dto.fullName.trim()
      if (name.length < 2 || name.length > 120) {
        throw new BadRequestException('Le nom complet doit contenir entre 2 et 120 caractères')
      }
      data.fullName = name
    }
    if (dto.phone !== undefined) {
      data.phone = dto.phone.trim() ? UsersService.normalizeTunisianPhone(dto.phone) : null
    }
    if (dto.jobTitle !== undefined) {
      const job = dto.jobTitle.trim()
      if (job.length > 80) throw new BadRequestException('Poste trop long (80 caractères max)')
      data.jobTitle = job || null
    }
    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Aucune modification fournie')
    }
    await this.prisma.user.update({ where: { id: userId }, data })
    await this.audit(userId, null, 'account.profile.updated', 'Profil mis à jour', meta)
    return this.getAccount(userId, null)
  }

  async updateAvatar(userId: string, dataUrl: string | null) {
    if (dataUrl === null) {
      await this.prisma.user.update({ where: { id: userId }, data: { avatarData: null } })
      return { avatarDataUrl: null }
    }
    const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
    if (!match) {
      throw new BadRequestException('Image invalide : PNG, JPEG ou WebP attendu')
    }
    const bytes = Buffer.from(match[2]!, 'base64')
    if (bytes.length > 300_000) {
      throw new BadRequestException('Image trop lourde (300 Ko max après recadrage)')
    }
    await this.prisma.user.update({ where: { id: userId }, data: { avatarData: dataUrl } })
    await this.audit(userId, null, 'account.avatar.updated', 'Avatar mis à jour')
    return { avatarDataUrl: dataUrl }
  }

  async requestEmailChange(
    userId: string,
    dto: { newEmail: string; currentPassword: string },
    meta?: { ip?: string | null; userAgent?: string | null },
  ) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } })
    const ok = await bcrypt.compare(dto.currentPassword, user.passwordHash)
    if (!ok) throw new UnauthorizedException('Mot de passe actuel incorrect')
    const newEmail = dto.newEmail.toLowerCase().trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
      throw new BadRequestException('Adresse e-mail invalide')
    }
    if (newEmail === user.email.toLowerCase()) {
      throw new BadRequestException('Cette adresse est déjà associée à votre compte')
    }
    const taken = await this.prisma.user.findUnique({ where: { email: newEmail } })
    if (taken) throw new ConflictException('Cette adresse e-mail est déjà utilisée')

    const token = randomBytes(32).toString('base64url')
    const tokenHash = createHash('sha256').update(token).digest('hex')
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        pendingEmail: newEmail,
        emailChangeTokenHash: tokenHash,
        emailChangeExpiresAt: new Date(Date.now() + 60 * 60_000),
      },
    })
    const base = (process.env.APP_PUBLIC_URL ?? 'http://localhost:3003').replace(/\/$/, '')
    const link = `${base}/verifier-email?token=${token}`
    const sent = await this.sendMail(
      newEmail,
      'Confirmez votre nouvelle adresse e-mail After Lead',
      `Bonjour,\n\nConfirmez votre nouvelle adresse e-mail en ouvrant ce lien (valable 1 heure) :\n${link}\n\nSi vous n’êtes pas à l’origine de cette demande, ignorez ce message.`,
    )
    await this.sendMail(
      user.email,
      'Demande de changement d’e-mail After Lead',
      `Bonjour,\n\nUne demande de changement d’adresse e-mail vers ${newEmail} a été effectuée sur votre compte. Si ce n’est pas vous, changez votre mot de passe immédiatement.`,
    )
    await this.audit(userId, null, 'account.email.change_requested', `Changement d’e-mail demandé vers ${newEmail}`, meta)
    return { pendingEmail: newEmail, emailSent: sent }
  }

  async confirmEmailChange(token: string) {
    const tokenHash = createHash('sha256').update(token.trim()).digest('hex')
    const user = await this.prisma.user.findFirst({
      where: { emailChangeTokenHash: tokenHash },
    })
    if (!user?.pendingEmail || !user.emailChangeExpiresAt) {
      throw new BadRequestException('Lien de vérification invalide')
    }
    if (user.emailChangeExpiresAt.getTime() < Date.now()) {
      throw new BadRequestException('Lien de vérification expiré — refaites la demande')
    }
    const taken = await this.prisma.user.findUnique({ where: { email: user.pendingEmail } })
    if (taken && taken.id !== user.id) {
      throw new ConflictException('Cette adresse e-mail est déjà utilisée')
    }
    const oldEmail = user.email
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        email: user.pendingEmail,
        pendingEmail: null,
        emailChangeTokenHash: null,
        emailChangeExpiresAt: null,
        tokenVersion: { increment: 1 },
      },
    })
    await this.sendMail(
      oldEmail,
      'Votre adresse e-mail After Lead a changé',
      `Bonjour,\n\nL’adresse e-mail de votre compte After Lead est désormais ${user.pendingEmail}. Si ce n’est pas vous, contactez le support immédiatement.`,
    )
    await this.audit(user.id, null, 'account.email.changed', `E-mail changé de ${oldEmail} vers ${user.pendingEmail}`)
    return { email: user.pendingEmail }
  }

  async changePassword(
    userId: string,
    dto: { currentPassword: string; newPassword: string; keepCurrentSession?: boolean },
    currentSessionId: string | undefined,
    meta?: { ip?: string | null; userAgent?: string | null },
  ) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } })
    const ok = await bcrypt.compare(dto.currentPassword, user.passwordHash)
    if (!ok) throw new UnauthorizedException('Mot de passe actuel incorrect')
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('Le nouveau mot de passe doit être différent')
    }
    if (dto.newPassword.length < 10) {
      throw new BadRequestException('Le mot de passe doit contenir au moins 10 caractères')
    }
    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS)
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash, tokenVersion: { increment: 1 } },
    })
    // Déconnexion des autres sessions (sauf l’actuelle si demandé).
    const keepId = dto.keepCurrentSession === false ? undefined : currentSessionId
    const revoked = await this.prisma.authSession.deleteMany({
      where: { userId, ...(keepId ? { id: { not: keepId } } : {}) },
    })
    await this.audit(userId, null, 'account.password.changed', 'Mot de passe modifié', meta)
    return { ok: true as const, revokedSessions: revoked.count }
  }

  async getLoginHistory(userId: string) {
    const rows = await this.prisma.loginHistory.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 20,
    })
    return rows.map((r) => ({
      id: r.id,
      success: r.success,
      suspicious: r.suspicious,
      ip: r.ip,
      userAgent: r.userAgent,
      createdAt: r.createdAt.toISOString(),
    }))
  }

  /* ------------------------- Notifications ------------------------- */

  async getNotificationPreferences(userId: string) {
    const pref = await this.prisma.userPreference.findUnique({
      where: { userId },
      select: { notifications: true, weeklyDigest: true, securityAlerts: true },
    })
    return {
      notifications: sanitizeNotificationPrefs(pref?.notifications),
      weeklyDigest: pref?.weeklyDigest ?? true,
      securityAlerts: pref?.securityAlerts ?? true,
    }
  }

  async updateNotificationPreferences(userId: string, input: unknown) {
    const notifications = sanitizeNotificationPrefs(input)
    await this.prisma.userPreference.upsert({
      where: { userId },
      create: { userId, notifications: notifications as Prisma.InputJsonValue },
      update: { notifications: notifications as Prisma.InputJsonValue },
    })
    return { notifications }
  }

  /* --------------------- Sécurité de l’espace ---------------------- */

  async getWorkspaceSecurity(tenantId: string | null | undefined) {
    if (!tenantId) return { requireTwoFactorForAdmins: false }
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { requireTwoFactorForAdmins: true },
    })
    return { requireTwoFactorForAdmins: tenant?.requireTwoFactorForAdmins ?? false }
  }

  async updateWorkspaceSecurity(
    tenantId: string | null | undefined,
    role: MembershipRole | null | undefined,
    requireTwoFactorForAdmins: boolean,
  ) {
    if (role !== MembershipRole.OWNER) {
      throw new ForbiddenException('Seul le propriétaire peut modifier ce réglage de sécurité')
    }
    if (!tenantId) throw new BadRequestException('Espace de travail introuvable')
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { requireTwoFactorForAdmins },
    })
    return { requireTwoFactorForAdmins }
  }

  async leaveWorkspace(
    userId: string,
    tenantId: string | null | undefined,
    meta?: { ip?: string | null; userAgent?: string | null },
  ) {
    if (!tenantId) throw new BadRequestException('Espace de travail introuvable')
    const membership = await this.prisma.membership.findFirst({
      where: { userId, tenantId },
    })
    if (!membership) throw new NotFoundException('Membre introuvable')
    if (membership.role === MembershipRole.OWNER) {
      const owners = await this.prisma.membership.count({
        where: { tenantId, role: MembershipRole.OWNER, disabledAt: null },
      })
      if (owners <= 1) {
        throw new BadRequestException(
          'Vous êtes le dernier propriétaire : transférez d’abord la propriété à un autre membre',
        )
      }
    }
    await this.prisma.membership.delete({ where: { id: membership.id } })
    await this.prisma.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
    })
    await this.audit(userId, tenantId, 'workspace.left', 'A quitté l’espace de travail', meta)
    return { ok: true as const }
  }

  async transferOwnership(
    userId: string,
    tenantId: string | null | undefined,
    targetUserId: string,
    meta?: { ip?: string | null; userAgent?: string | null },
  ) {
    if (!tenantId) throw new BadRequestException('Espace de travail introuvable')
    const [me, target] = await Promise.all([
      this.prisma.membership.findFirst({ where: { userId, tenantId } }),
      this.prisma.membership.findFirst({ where: { userId: targetUserId, tenantId } }),
    ])
    if (!me || me.role !== MembershipRole.OWNER) {
      throw new ForbiddenException('Seul le propriétaire peut transférer la propriété')
    }
    if (!target) throw new NotFoundException('Membre cible introuvable')
    if (target.userId === userId) {
      throw new BadRequestException('Choisissez un autre membre')
    }
    await this.prisma.$transaction([
      this.prisma.membership.update({
        where: { id: target.id },
        data: { role: MembershipRole.OWNER },
      }),
      this.prisma.membership.update({
        where: { id: me.id },
        data: { role: MembershipRole.TENANT_ADMIN },
      }),
    ])
    await this.audit(userId, tenantId, 'workspace.ownership_transferred', `Propriété transférée à ${targetUserId}`, meta)
    return { ok: true as const }
  }

  /* ------------------------------ 2FA ------------------------------ */

  async beginTotpSetup(userId: string) {
    const setup = await this.totp.beginMerchantSetup(userId)
    let qrSvg = ''
    try {
      qrSvg = await bwipjs.toSVG({
        bcid: 'qrcode',
        text: setup.otpauthUrl,
        scale: 3,
        includetext: false,
      })
    } catch {
      qrSvg = ''
    }
    return { ...setup, qrSvg }
  }

  async enableTotp(userId: string, code: string, meta?: { ip?: string | null; userAgent?: string | null }) {
    const res = await this.totp.enableMerchant(userId, code)
    await this.audit(userId, null, 'account.totp.enabled', 'Double authentification activée', meta)
    return res
  }

  async disableTotp(
    userId: string,
    password: string,
    code: string,
    meta?: { ip?: string | null; userAgent?: string | null },
  ) {
    const res = await this.totp.disableMerchant(userId, password, code)
    await this.audit(userId, null, 'account.totp.disabled', 'Double authentification désactivée', meta)
    return res
  }

  async totpStatus(userId: string) {
    return this.totp.merchantStatus(userId)
  }

  async regenerateTotpBackupCodes(userId: string, code: string) {
    return this.totp.regenerateBackupCodes(userId, code)
  }
}

/** Types de notifications personnelles (clé → canaux activés). */
export const NOTIFICATION_TYPES = [
  'connection_requests',
  'low_stock',
  'stock_available',
  'sync_alerts',
  'delivery_failures',
  'daily_reports',
] as const

export type NotificationPrefs = Record<string, { inApp: boolean; email: boolean }>

export function sanitizeNotificationPrefs(input: unknown): NotificationPrefs {
  const src =
    input && typeof input === 'object' && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {}
  const out: NotificationPrefs = {}
  for (const type of NOTIFICATION_TYPES) {
    const row = src[type] as { inApp?: unknown; email?: unknown } | undefined
    out[type] = {
      inApp: typeof row?.inApp === 'boolean' ? row.inApp : true,
      email: typeof row?.email === 'boolean' ? row.email : false,
    }
  }
  return out
}
