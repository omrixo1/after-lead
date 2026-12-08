import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common'
import { MembershipRole, Prisma } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import * as bwipjs from 'bwip-js'
import { createHash, randomBytes } from 'crypto'

import { AuthService, REFRESH_TOKEN_TTL_MS } from '../auth/auth.service'
import { TotpService } from '../auth/totp.service'
import { apiMessage } from '../common/api-text'
import { publicEmail } from '../common/staff-email'
import { normalizeTunisianPhone } from '../common/tn-phone'
import { StoreAccessService } from '../common/tenant/store-access.service'
import { readTenantArchiveMeta } from '../common/tenant/tenant-archive'
import { PrismaService } from '../prisma/prisma.service'

import { sanitizeAppearance } from './appearance-sanitize'
import { mergeClientPrefs, sanitizeClientPrefs } from './client-prefs-sanitize'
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
    @Optional() private readonly stores?: StoreAccessService,
  ) {}

  /** Store of the switcher in this workspace (Membership), ignoring one the member may no longer use. */
  private async selectedStore(userId: string, tenantId?: string | null): Promise<string | null> {
    if (!tenantId) return null
    const m = await this.prisma.membership.findFirst({
      where: { userId, tenantId, disabledAt: null },
      select: { selectedBoutiqueId: true },
    })
    const id = m?.selectedBoutiqueId ?? null
    if (!id || !this.stores) return id
    const scope = await this.stores.scopeFor({ tenantId, userId })
    return this.stores.allows(scope, id) ? id : null
  }

  async getPreferences(userId: string, tenantId?: string | null) {
    let clientPrefs: ReturnType<typeof sanitizeClientPrefs> = {}
    let pref: {
      weeklyDigest: boolean
      securityAlerts: boolean
      locale: string
      timezone: string
      fontScale: string
      cardDensity: string
      sidebarSize: string
      contentWidth: string
      appearance: Prisma.JsonValue | null
      navState: Prisma.JsonValue | null
      clientPrefs?: Prisma.JsonValue | null
    } | null
    try {
      pref = await this.prisma.userPreference.findUnique({ where: { userId } })
      clientPrefs = sanitizeClientPrefs(pref?.clientPrefs)
    } catch (e) {
      // Column not applied yet (migration pending on the DB this process uses).
      if (
        !(e instanceof Prisma.PrismaClientKnownRequestError) ||
        e.code !== 'P2022' ||
        !/clientPrefs/i.test(e.message)
      ) {
        throw e
      }
      pref = await this.prisma.userPreference.findUnique({
        where: { userId },
        omit: { clientPrefs: true },
      })
    }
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
      clientPrefs,
      selectedBoutiqueId: await this.selectedStore(userId, tenantId),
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
        apiMessage('users.appearanceAdminOnly'),
      )
    }
    if (!tenantId) throw new BadRequestException(apiMessage('users.workspaceNotFound'))
    const clean = sanitizeAppearance(appearance)
    const existing = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { appearanceDefaults: true },
    })
    // Preserve workspaceLogo (create-time / switcher) — sanitizeAppearance drops unknown keys.
    const prev = existing?.appearanceDefaults
    const prevLogo =
      prev && typeof prev === 'object' && !Array.isArray(prev)
        ? (prev as { workspaceLogo?: unknown }).workspaceLogo
        : null
    const archiveMeta = readTenantArchiveMeta(prev)
    const merged = {
      ...clean,
      ...(typeof prevLogo === 'string' && prevLogo.trim() ? { workspaceLogo: prevLogo.trim() } : {}),
      ...(archiveMeta ? archiveMeta : {}),
    }
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { appearanceDefaults: merged as Prisma.InputJsonValue },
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
        apiMessage('users.navAdminOnly'),
      )
    }
    if (!tenantId) throw new BadRequestException(apiMessage('users.workspaceNotFound'))
    const clean = sanitizeSidebarModules(modules)
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { sidebarModules: clean as Prisma.InputJsonValue },
    })
    return { modules: clean }
  }

  async updatePreferences(userId: string, dto: UpdatePreferencesDto, tenantId?: string | null) {
    // The store switcher lives on the membership of the ACTIVE workspace and must be one of its stores
    // that the member may use (it used to accept any id, from any workspace).
    if (dto.selectedBoutiqueId !== undefined) {
      const wanted = dto.selectedBoutiqueId?.trim() || null
      if (!tenantId) throw new BadRequestException(apiMessage('users.workspaceNotFound'))
      if (wanted) {
        const exists = await this.prisma.boutique.count({ where: { id: wanted, tenantId } })
        if (!exists) throw new BadRequestException(apiMessage('common.invalid', { field: 'selectedBoutiqueId' }))
        if (this.stores) this.stores.assert(await this.stores.scopeFor({ tenantId, userId }), wanted)
      }
      await this.prisma.membership.updateMany({
        where: { userId, tenantId, disabledAt: null },
        data: { selectedBoutiqueId: wanted },
      })
      if (wanted) {
        await this.prisma.confirmationLock.deleteMany({
          where: {
            tenantId,
            agentUserId: userId,
            order: { OR: [{ boutiqueId: null }, { boutiqueId: { not: wanted } }] },
          },
        })
      }
    }
    // Appearance is a partial object: ThemeToggle may PATCH only `{ theme }`.
    // Merge with the stored JSON so other keys are not wiped.
    let appearanceUpdate: Prisma.InputJsonValue | undefined
    if (dto.appearance !== undefined) {
      const existing = await this.prisma.userPreference.findUnique({
        where: { userId },
        select: { appearance: true },
      })
      const merged = {
        ...sanitizeAppearance(existing?.appearance),
        ...sanitizeAppearance(dto.appearance),
      }
      appearanceUpdate = merged as Prisma.InputJsonValue
    }

    let clientPrefsUpdate: Prisma.InputJsonValue | undefined
    if (dto.clientPrefs !== undefined) {
      try {
        const existing = await this.prisma.userPreference.findUnique({
          where: { userId },
          select: { clientPrefs: true },
        })
        const merged = mergeClientPrefs(existing?.clientPrefs, dto.clientPrefs)
        clientPrefsUpdate = merged as Prisma.InputJsonValue
      } catch (e) {
        if (
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === 'P2022' &&
          /clientPrefs/i.test(e.message)
        ) {
          clientPrefsUpdate = undefined
        } else {
          throw e
        }
      }
    }

    const upsertData = {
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
        ...(appearanceUpdate !== undefined && { appearance: appearanceUpdate }),
        ...(dto.navState !== undefined && {
          navState: sanitizeNavState(dto.navState) as Prisma.InputJsonValue,
        }),
        ...(clientPrefsUpdate !== undefined && { clientPrefs: clientPrefsUpdate }),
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
        ...(appearanceUpdate !== undefined && { appearance: appearanceUpdate }),
        ...(dto.navState !== undefined && {
          navState: sanitizeNavState(dto.navState) as Prisma.InputJsonValue,
        }),
        ...(clientPrefsUpdate !== undefined && { clientPrefs: clientPrefsUpdate }),
      },
    }

    type PrefRow = {
      weeklyDigest: boolean
      securityAlerts: boolean
      locale: string
      timezone: string
      fontScale: string
      cardDensity: string
      sidebarSize: string
      contentWidth: string
      appearance: Prisma.JsonValue | null
      navState: Prisma.JsonValue | null
      clientPrefs?: Prisma.JsonValue | null
    }
    let row: PrefRow
    try {
      row = await this.prisma.userPreference.upsert({ where: { userId }, ...upsertData })
    } catch (e) {
      if (
        !(e instanceof Prisma.PrismaClientKnownRequestError) ||
        e.code !== 'P2022' ||
        !/clientPrefs/i.test(e.message)
      ) {
        throw e
      }
      const { clientPrefs: _c1, ...createRest } = upsertData.create as typeof upsertData.create & {
        clientPrefs?: Prisma.InputJsonValue
      }
      const { clientPrefs: _c2, ...updateRest } = upsertData.update as typeof upsertData.update & {
        clientPrefs?: Prisma.InputJsonValue
      }
      row = await this.prisma.userPreference.upsert({
        where: { userId },
        create: createRest,
        update: updateRest,
        omit: { clientPrefs: true },
      })
    }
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
      clientPrefs: sanitizeClientPrefs(row.clientPrefs),
      selectedBoutiqueId: await this.selectedStore(userId, tenantId),
    }
  }

  async updateOwnEmail(userId: string, dto: UpdateEmailDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    })
    if (!user) throw new NotFoundException()

    const ok = await bcrypt.compare(dto.currentPassword, user.passwordHash)
    if (!ok) throw new UnauthorizedException(apiMessage('users.currentPasswordWrong'))

    const email = dto.email.toLowerCase().trim()
    if (email === user.email?.toLowerCase()) {
      throw new BadRequestException(apiMessage('users.emailAlreadyYours'))
    }

    const taken = await this.prisma.user.findUnique({ where: { email } })
    if (taken) throw new ConflictException(apiMessage('users.emailInUse'))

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
    if (!ok) throw new UnauthorizedException(apiMessage('users.currentPasswordWrong'))

    const data: { email?: string; fullName?: string | null } = {}

    if (dto.email !== undefined) {
      const email = dto.email.toLowerCase().trim()
      if (!email) {
        throw new BadRequestException(apiMessage('users.invalidEmail'))
      }
      if (email !== user.email?.toLowerCase()) {
        const taken = await this.prisma.user.findUnique({ where: { email } })
        if (taken) throw new ConflictException(apiMessage('users.emailInUse'))
        data.email = email
      }
    }

    if (dto.fullName !== undefined) {
      data.fullName = dto.fullName.trim() || null
    }

    if (Object.keys(data).length === 0) {
      throw new BadRequestException(apiMessage('users.noChangeProvided'))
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
    if (!ok) throw new UnauthorizedException(apiMessage('users.currentPasswordWrong'))
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException(apiMessage('users.passwordMustDiffer'))
    }
    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS)
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    })
    return { ok: true as const }
  }

  /** One row per signed-in device/browser (each has its own refresh token). */
  async listSessions(userId: string, currentSessionId: string) {
    const rows = await this.prisma.authSession.findMany({
      where: {
        userId,
        revokedAt: null,
        createdAt: { gt: new Date(Date.now() - REFRESH_TOKEN_TTL_MS) },
      },
      orderBy: [{ lastSeenAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      take: 50,
    })

    const picked = [...rows].sort((a, b) => Number(b.id === currentSessionId) - Number(a.id === currentSessionId))

    return picked.map((s) => ({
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
      throw new BadRequestException(apiMessage('users.cannotRevokeActiveSession'))
    }
    const target = await this.prisma.authSession.findFirst({
      where: { id: sessionId, userId, revokedAt: null },
      select: { id: true },
    })
    if (!target) throw new NotFoundException(apiMessage('users.sessionNotFound'))

    await this.authService.revokeSession(sessionId, userId)
    return { ok: true as const }
  }

  async revokeOtherSessions(userId: string, currentSessionId: string) {
    await this.authService.revokeOtherSessions(userId, currentSessionId)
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
      email: publicEmail(user.email) ?? '',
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
    return normalizeTunisianPhone(raw)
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
        throw new BadRequestException(apiMessage('users.fullNameLength'))
      }
      data.fullName = name
    }
    if (dto.phone !== undefined) {
      data.phone = dto.phone.trim() ? UsersService.normalizeTunisianPhone(dto.phone) : null
    }
    if (dto.jobTitle !== undefined) {
      const job = dto.jobTitle.trim()
      if (job.length > 80) throw new BadRequestException(apiMessage('users.jobTitleTooLong'))
      data.jobTitle = job || null
    }
    if (Object.keys(data).length === 0) {
      throw new BadRequestException(apiMessage('users.noChangeProvided'))
    }
    try {
      await this.prisma.user.update({ where: { id: userId }, data })
    } catch (e) {
      // Le téléphone est un identifiant de connexion : unique sur toute la plateforme.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException(apiMessage('team.phoneTaken'))
      }
      throw e
    }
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
      throw new BadRequestException(apiMessage('users.invalidImageType'))
    }
    const bytes = Buffer.from(match[2]!, 'base64')
    if (bytes.length > 300_000) {
      throw new BadRequestException(apiMessage('users.imageTooLarge'))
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
    if (!ok) throw new UnauthorizedException(apiMessage('users.currentPasswordWrong'))
    const newEmail = dto.newEmail.toLowerCase().trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
      throw new BadRequestException(apiMessage('users.invalidEmail'))
    }
    if (newEmail === user.email?.toLowerCase()) {
      throw new BadRequestException(apiMessage('users.emailAlreadyYours'))
    }
    const taken = await this.prisma.user.findUnique({ where: { email: newEmail } })
    if (taken) throw new ConflictException(apiMessage('users.emailInUse'))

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
    if (user.email) await this.sendMail(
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
      throw new BadRequestException(apiMessage('users.verifyLinkInvalid'))
    }
    if (user.emailChangeExpiresAt.getTime() < Date.now()) {
      throw new BadRequestException(apiMessage('users.verifyLinkExpired'))
    }
    const taken = await this.prisma.user.findUnique({ where: { email: user.pendingEmail } })
    if (taken && taken.id !== user.id) {
      throw new ConflictException(apiMessage('users.emailInUse'))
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
    if (oldEmail) await this.sendMail(
      oldEmail,
      'Votre adresse e-mail After Lead a changé',
      `Bonjour,\n\nL’adresse e-mail de votre compte After Lead est désormais ${user.pendingEmail}. Si ce n’est pas vous, contactez le support immédiatement.`,
    )
    await this.audit(user.id, null, 'account.email.changed', `E-mail ${oldEmail ? `changé de ${oldEmail}` : 'ajouté'} vers ${user.pendingEmail}`)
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
    if (!ok) throw new UnauthorizedException(apiMessage('users.currentPasswordWrong'))
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException(apiMessage('users.passwordMustDiffer'))
    }
    if (dto.newPassword.length < 10) {
      throw new BadRequestException(apiMessage('users.passwordMin10'))
    }
    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS)
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash, mustChangePassword: false, tokenVersion: { increment: 1 } },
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
    if (!tenantId) return { requireTwoFactorForAdmins: false, singleSessionPerUser: false }
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { requireTwoFactorForAdmins: true, singleSessionPerUser: true },
    })
    return {
      requireTwoFactorForAdmins: tenant?.requireTwoFactorForAdmins ?? false,
      singleSessionPerUser: tenant?.singleSessionPerUser ?? false,
    }
  }

  async updateWorkspaceSecurity(
    tenantId: string | null | undefined,
    role: MembershipRole | null | undefined,
    patch: { requireTwoFactorForAdmins?: boolean; singleSessionPerUser?: boolean },
  ) {
    if (role !== MembershipRole.OWNER) {
      throw new ForbiddenException(apiMessage('users.ownerOnlySecurity'))
    }
    if (!tenantId) throw new BadRequestException(apiMessage('users.workspaceNotFound'))
    const tenant = await this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        ...(patch.requireTwoFactorForAdmins !== undefined
          ? { requireTwoFactorForAdmins: patch.requireTwoFactorForAdmins }
          : {}),
        ...(patch.singleSessionPerUser !== undefined
          ? { singleSessionPerUser: patch.singleSessionPerUser }
          : {}),
      },
      select: { requireTwoFactorForAdmins: true, singleSessionPerUser: true },
    })
    return tenant
  }

  async leaveWorkspace(
    userId: string,
    tenantId: string | null | undefined,
    meta?: { ip?: string | null; userAgent?: string | null },
  ) {
    if (!tenantId) throw new BadRequestException(apiMessage('users.workspaceNotFound'))
    const membership = await this.prisma.membership.findFirst({
      where: { userId, tenantId },
    })
    if (!membership) throw new NotFoundException(apiMessage('confirmation.memberNotFound'))
    if (membership.role === MembershipRole.OWNER) {
      const owners = await this.prisma.membership.count({
        where: { tenantId, role: MembershipRole.OWNER, disabledAt: null },
      })
      if (owners <= 1) {
        throw new BadRequestException(
          apiMessage('users.lastOwnerTransferFirst'),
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
    if (!tenantId) throw new BadRequestException(apiMessage('users.workspaceNotFound'))
    const [me, target] = await Promise.all([
      this.prisma.membership.findFirst({ where: { userId, tenantId } }),
      this.prisma.membership.findFirst({ where: { userId: targetUserId, tenantId } }),
    ])
    if (!me || me.role !== MembershipRole.OWNER) {
      throw new ForbiddenException(apiMessage('users.ownerOnlyTransfer'))
    }
    if (!target) throw new NotFoundException(apiMessage('users.targetMemberNotFound'))
    if (target.userId === userId) {
      throw new BadRequestException(apiMessage('users.chooseOtherMember'))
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
