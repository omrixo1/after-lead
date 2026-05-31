import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common'
import { randomBytes } from 'node:crypto'
import * as bcrypt from 'bcrypt'
import { Prisma } from '@prisma/client'

import { AuthService } from '../auth/auth.service'
import { normalizeSessionIp } from '../common/http/session-ip.util'
import { PrismaService } from '../prisma/prisma.service'

import type { CreateAdminDto } from './dto/create-admin.dto'
import type { UpdateAdminDto } from './dto/update-admin.dto'
import type { UpdateEmailDto } from './dto/update-email.dto'
import type { UpdatePasswordDto } from './dto/update-password.dto'
import type { UpdatePreferencesDto } from './dto/update-preferences.dto'
import type { UpdateProfileDto } from './dto/update-profile.dto'
import type { UpdateUserRolesDto } from './dto/update-user-roles.dto'

const BCRYPT_ROUNDS = 12

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
  ) {}

  private assertUserInTenant(
    target: { tenantId: string | null },
    tenantId: string,
  ): void {
    if (target.tenantId !== tenantId) {
      throw new ForbiddenException('Utilisateur hors de votre organisation.')
    }
  }

  async listAdmins(tenantId: string) {
    const users = await this.prisma.user.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      include: {
        roles: { include: { role: true } },
        creator: { select: { id: true, email: true, fullName: true } },
        shopifyStoreAccess: {
          include: {
            shopifyStore: {
              select: { id: true, shopDomain: true, storeName: true },
            },
          },
        },
      },
    })
    return users.map((u) => ({
      ...this.authService.sanitizeUser(u),
      assignedShopifyStores: u.isSuperAdmin
        ? []
        : u.shopifyStoreAccess.flatMap((a) =>
            a.shopifyStore
              ? [
                  {
                    id: a.shopifyStore.id,
                    shopDomain: a.shopifyStore.shopDomain,
                    storeName: a.shopifyStore.storeName,
                  },
                ]
              : [],
          ),
      createdAt: u.createdAt,
      createdBy: u.creator
        ? { id: u.creator.id, email: u.creator.email, fullName: u.creator.fullName }
        : null,
    }))
  }

  async createAdmin(dto: CreateAdminDto, creatorId: string) {
    const email = dto.email.toLowerCase().trim()
    const exists = await this.prisma.user.findUnique({ where: { email } })
    if (exists) throw new ConflictException('Email already registered')
    const creator = await this.prisma.user.findUnique({
      where: { id: creatorId },
      select: { tenantId: true },
    })
    if (!creator?.tenantId) {
      throw new BadRequestException('Organisation introuvable pour le créateur.')
    }

    const rawPassword =
      dto.dashboardAccess === false
        ? randomBytes(48).toString('base64url')
        : dto.password
    if (!rawPassword || rawPassword.length < 8) {
      throw new BadRequestException(
        'Mot de passe requis (min. 8 caractères) lorsque l’accès au tableau de bord est activé.',
      )
    }
    const passwordHash = await bcrypt.hash(rawPassword, BCRYPT_ROUNDS)
    const fullName = dto.fullName?.trim() || null
    const phone = dto.phone?.trim() || null
    const salaryTnd =
      dto.salaryTnd != null && Number.isFinite(dto.salaryTnd)
        ? new Prisma.Decimal(dto.salaryTnd)
        : null
    const salaryPaymentType =
      salaryTnd != null ? dto.salaryPaymentType ?? 'monthly' : null

    const user = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          email,
          passwordHash,
          fullName: fullName || null,
          phone: phone || null,
          salaryTnd,
          salaryPaymentType,
          moduleAccess: dto.moduleAccess ?? [],
          isSuperAdmin: false,
          tenantId: creator.tenantId,
          createdById: creatorId,
        },
      })

      const roleIds = dto.roleIds ?? []
      if (roleIds.length > 0) {
        const roles = await tx.role.findMany({
          where: { id: { in: roleIds }, tenantId: creator.tenantId },
        })
        if (roles.length !== roleIds.length) {
          throw new NotFoundException('Un ou plusieurs rôles sont introuvables')
        }
        await tx.userRole.createMany({
          data: roleIds.map((roleId) => ({ userId: u.id, roleId })),
        })
      }

      const storeIds = dto.shopifyStoreIds
      const stores = await tx.shopifyStore.findMany({
        where: {
          id: { in: storeIds },
          isActive: true,
          tenantId: creator.tenantId,
        },
        select: { id: true },
      })
      if (stores.length !== storeIds.length) {
        throw new NotFoundException(
          'Une ou plusieurs boutiques Shopify sont introuvables ou inactives.',
        )
      }
      await tx.userShopifyStore.createMany({
        data: storeIds.map((shopifyStoreId) => ({ userId: u.id, shopifyStoreId })),
      })

      return tx.user.findUniqueOrThrow({
        where: { id: u.id },
        include: {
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
    })

    return {
      ...this.authService.sanitizeUser(user),
      assignedShopifyStores: user.shopifyStoreAccess.map((a) => ({
        id: a.shopifyStore.id,
        shopDomain: a.shopifyStore.shopDomain,
        storeName: a.shopifyStore.storeName,
      })),
    }
  }

  async updateAdmin(userId: string, dto: UpdateAdminDto, requesterTenantId: string) {
    const target = await this.prisma.user.findUnique({ where: { id: userId } })
    if (!target) throw new NotFoundException('User not found')
    this.assertUserInTenant(target, requesterTenantId)
    if (target.isSuperAdmin) {
      throw new ConflictException('Cannot edit a super admin account')
    }

    const hasPayload =
      dto.fullName !== undefined ||
      dto.email !== undefined ||
      dto.phone !== undefined ||
      dto.salaryTnd !== undefined ||
      dto.salaryPaymentType !== undefined ||
      dto.moduleAccess !== undefined ||
      (dto.password !== undefined && dto.password.length > 0) ||
      dto.roleIds !== undefined ||
      dto.shopifyStoreIds !== undefined
    if (!hasPayload) {
      throw new BadRequestException('Aucune modification fournie')
    }

    let email: string | undefined
    if (dto.email !== undefined) {
      email = dto.email.toLowerCase().trim()
      if (email !== target.email.toLowerCase()) {
        const taken = await this.prisma.user.findUnique({ where: { email } })
        if (taken) throw new ConflictException('Email already registered')
      }
    }

    let fullName: string | null | undefined
    if (dto.fullName !== undefined) {
      fullName = dto.fullName.trim() || null
    }

    let phone: string | null | undefined
    if (dto.phone !== undefined) {
      phone = dto.phone.trim() || null
    }

    let passwordHash: string | undefined
    if (dto.password !== undefined && dto.password.length > 0) {
      passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS)
    }

    let salaryTnd: Prisma.Decimal | null | undefined
    let salaryPaymentType: string | null | undefined
    if (dto.salaryTnd !== undefined) {
      salaryTnd = dto.salaryTnd === null ? null : new Prisma.Decimal(dto.salaryTnd)
      salaryPaymentType =
        dto.salaryTnd === null
          ? null
          : (dto.salaryPaymentType ?? target.salaryPaymentType ?? 'monthly')
    } else if (dto.salaryPaymentType !== undefined) {
      if (target.salaryTnd == null && dto.salaryPaymentType !== null) {
        throw new BadRequestException(
          'Indiquez un montant de rémunération avant de choisir le type de paiement.',
        )
      }
      salaryPaymentType = dto.salaryPaymentType
    }

    await this.prisma.$transaction(async (tx) => {
      const data: {
        email?: string
        fullName?: string | null
        phone?: string | null
        passwordHash?: string
        salaryTnd?: Prisma.Decimal | null
        salaryPaymentType?: string | null
        moduleAccess?: string[]
      } = {}
      if (email !== undefined) data.email = email
      if (fullName !== undefined) data.fullName = fullName
      if (phone !== undefined) data.phone = phone
      if (passwordHash !== undefined) data.passwordHash = passwordHash
      if (salaryTnd !== undefined) data.salaryTnd = salaryTnd
      if (salaryPaymentType !== undefined) data.salaryPaymentType = salaryPaymentType
      if (dto.moduleAccess !== undefined) data.moduleAccess = dto.moduleAccess

      if (Object.keys(data).length > 0) {
        await tx.user.update({ where: { id: userId }, data })
      }

      if (dto.roleIds !== undefined) {
        const roles = await tx.role.findMany({
          where: { id: { in: dto.roleIds }, tenantId: requesterTenantId },
        })
        if (roles.length !== dto.roleIds.length) {
          throw new NotFoundException('Un ou plusieurs rôles sont introuvables')
        }
        await tx.userRole.deleteMany({ where: { userId } })
        if (dto.roleIds.length > 0) {
          await tx.userRole.createMany({
            data: dto.roleIds.map((roleId) => ({ userId, roleId })),
          })
        }
      }

      if (dto.shopifyStoreIds !== undefined) {
        const storeIds = dto.shopifyStoreIds
        const stores = await tx.shopifyStore.findMany({
          where: {
            id: { in: storeIds },
            isActive: true,
            tenantId: requesterTenantId,
          },
          select: { id: true },
        })
        if (stores.length !== storeIds.length) {
          throw new NotFoundException(
            'Une ou plusieurs boutiques Shopify sont introuvables ou inactives.',
          )
        }
        await tx.userShopifyStore.deleteMany({ where: { userId } })
        await tx.userShopifyStore.createMany({
          data: storeIds.map((shopifyStoreId) => ({ userId, shopifyStoreId })),
        })
      }
    })

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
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
    return {
      ...this.authService.sanitizeUser(user),
      assignedShopifyStores: user.shopifyStoreAccess.map((a) => ({
        id: a.shopifyStore.id,
        shopDomain: a.shopifyStore.shopDomain,
        storeName: a.shopifyStore.storeName,
      })),
    }
  }

  async deleteAdmin(userId: string, requesterTenantId: string) {
    const target = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, isSuperAdmin: true, email: true, tenantId: true },
    })
    if (!target) throw new NotFoundException('User not found')
    this.assertUserInTenant(target, requesterTenantId)
    if (target.isSuperAdmin) {
      throw new ConflictException('Cannot delete a super admin account')
    }

    await this.prisma.user.delete({ where: { id: userId } })
    return { ok: true as const }
  }

  async setRoles(userId: string, dto: UpdateUserRolesDto, requesterTenantId: string) {
    const target = await this.prisma.user.findUnique({ where: { id: userId } })
    if (!target) throw new NotFoundException('User not found')
    this.assertUserInTenant(target, requesterTenantId)
    if (target.isSuperAdmin) {
      throw new ConflictException('Cannot change roles of a super admin')
    }

    const roles = await this.prisma.role.findMany({
      where: { id: { in: dto.roleIds }, tenantId: requesterTenantId },
    })
    if (roles.length !== dto.roleIds.length) {
      throw new NotFoundException('One or more roles not found')
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({ where: { userId } })
      if (dto.roleIds.length > 0) {
        await tx.userRole.createMany({
          data: dto.roleIds.map((roleId) => ({ userId, roleId })),
        })
      }
    })

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { roles: { include: { role: true } } },
    })
    return this.authService.sanitizeUser(user)
  }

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
    }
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
    }
  }

  async updateOwnEmail(userId: string, dto: UpdateEmailDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { roles: { include: { role: true } } },
    })
    if (!user) throw new NotFoundException()
    if (!user.isSuperAdmin) {
      throw new ForbiddenException('Seuls les super admins peuvent modifier leur adresse e-mail')
    }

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
      include: { roles: { include: { role: true } } },
    })
    return this.authService.sanitizeUser(updated)
  }

  async updateOwnProfile(userId: string, dto: UpdateProfileDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { roles: { include: { role: true } } },
    })
    if (!user) throw new NotFoundException()
    if (!user.isSuperAdmin) {
      throw new ForbiddenException('Seuls les super admins peuvent modifier leur profil')
    }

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
      include: { roles: { include: { role: true } } },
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
