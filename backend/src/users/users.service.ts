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

import { AuthService } from '../auth/auth.service'
import { normalizeSessionIp } from '../common/http/session-ip.util'
import { PrismaService } from '../prisma/prisma.service'

import { sanitizeAppearance } from './appearance-sanitize'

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

    const byIp = new Map<string, (typeof rows)[number]>()
    for (const row of rows) {
      const key = this.sessionIpKey(row.ip)
      if (!byIp.has(key)) {
        byIp.set(key, row)
      }
    }

    const currentRow = rows.find((r) => r.id === currentSessionId)
    if (currentRow) {
      byIp.set(this.sessionIpKey(currentRow.ip), currentRow)
    }

    const picked = [...byIp.values()].sort((a, b) => {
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
}
