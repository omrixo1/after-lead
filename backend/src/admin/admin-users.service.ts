import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import {
  Prisma,
  WalletTransactionDirection,
  WalletTransactionType,
} from '@prisma/client'
import * as bcrypt from 'bcrypt'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { PrismaService } from '../prisma/prisma.service'

import { tenantErpUserWhere } from './admin-user-scope'

import type { AdjustUserWalletDto } from './dto/adjust-user-wallet.dto'
import type { UpdatePlatformUserDto } from './dto/update-platform-user.dto'

const BCRYPT_ROUNDS = 12

const TX_TYPE_LABEL: Record<WalletTransactionType, string> = {
  TOP_UP: 'Recharge',
  ADJUSTMENT: 'Ajustement',
  SUBSCRIPTION_CHARGE: 'Abonnement',
  REFUND: 'Remboursement',
  OTHER: 'Autre',
}

function decimalToNumber(v: { toNumber: () => number } | number): number {
  return typeof v === 'number' ? v : v.toNumber()
}

function roundTnd(n: number): number {
  return Math.round(n * 1000) / 1000
}

function formatTndDisplay(n: number): string {
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(n)
}

@Injectable()
export class AdminUsersService {
  constructor(private readonly prisma: PrismaService) {}

  private serializeUser(
    u: {
      id: string
      email: string
      fullName: string | null
      phone: string | null
      isSuperAdmin: boolean
      tenantId: string | null
      createdAt: Date
      tenant: { id: string; name: string; slug: string } | null
      sessions: { id: string; createdAt: Date; revokedAt: Date | null }[]
    },
  ) {
    const lastLoginAt = u.sessions[0]?.createdAt ?? null

    return {
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      phone: u.phone,
      isSuperAdmin: u.isSuperAdmin,
      tenantId: u.tenantId,
      tenant: u.tenant,
      activeSessionCount: u.sessions.filter((s) => s.revokedAt == null).length,
      lastLoginAt: lastLoginAt?.toISOString() ?? null,
      createdAt: u.createdAt.toISOString(),
    }
  }

  async listPlatformUsers() {
    const users = await this.prisma.user.findMany({
      where: tenantErpUserWhere,
      orderBy: [{ createdAt: 'desc' }],
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        isSuperAdmin: true,
        tenantId: true,
        createdAt: true,
        tenant: { select: { id: true, name: true, slug: true } },
        sessions: {
          select: { id: true, createdAt: true, revokedAt: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    })

    return users.map((u) => this.serializeUser(u))
  }

  async updatePlatformUser(targetId: string, dto: UpdatePlatformUserDto, actor: JwtPayloadUser) {
    const target = await this.prisma.user.findUnique({
      where: { id: targetId },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        isSuperAdmin: true,
        tenantId: true,
        createdAt: true,
        tenant: { select: { id: true, name: true, slug: true } },
        sessions: {
          select: { id: true, createdAt: true, revokedAt: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    })
    if (!target) throw new NotFoundException('Utilisateur introuvable')

    if (dto.email) {
      const email = dto.email.toLowerCase().trim()
      const taken = await this.prisma.user.findFirst({
        where: { email, NOT: { id: targetId } },
        select: { id: true },
      })
      if (taken) throw new ConflictException('Cet e-mail est déjà utilisé')
    }

    if (dto.isSuperAdmin === false && target.isSuperAdmin && targetId === actor.sub) {
      throw new BadRequestException('Vous ne pouvez pas retirer vos propres droits super admin.')
    }

    const data: {
      email?: string
      fullName?: string | null
      isSuperAdmin?: boolean
      passwordHash?: string
    } = {}

    if (dto.email !== undefined) data.email = dto.email.toLowerCase().trim()
    if (dto.fullName !== undefined) data.fullName = dto.fullName.trim() || null
    if (dto.isSuperAdmin !== undefined) data.isSuperAdmin = dto.isSuperAdmin
    if (dto.password) {
      data.passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS)
    }

    const updated = await this.prisma.user.update({
      where: { id: targetId },
      data,
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        isSuperAdmin: true,
        tenantId: true,
        createdAt: true,
        tenant: { select: { id: true, name: true, slug: true } },
        sessions: {
          select: { id: true, createdAt: true, revokedAt: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    })

    return this.serializeUser(updated)
  }

  async deletePlatformUser(targetId: string, actor: JwtPayloadUser) {
    if (targetId === actor.sub) {
      throw new BadRequestException('Vous ne pouvez pas supprimer votre propre compte.')
    }

    const target = await this.prisma.user.findUnique({
      where: { id: targetId },
      select: { id: true, isSuperAdmin: true, tenantId: true },
    })
    if (!target) throw new NotFoundException('Utilisateur introuvable')

    if (target.isSuperAdmin && !target.tenantId) {
      const owners = await this.prisma.user.count({
        where: { isSuperAdmin: true, tenantId: null },
      })
      if (owners <= 1) {
        throw new ConflictException('Impossible de supprimer le dernier owner plateforme.')
      }
    }

    await this.prisma.user.delete({ where: { id: targetId } })
    return { ok: true as const }
  }

  async revokeUserSessions(targetId: string) {
    const target = await this.prisma.user.findUnique({
      where: { id: targetId },
      select: { id: true },
    })
    if (!target) throw new NotFoundException('Utilisateur introuvable')

    await this.prisma.authSession.updateMany({
      where: { userId: targetId, revokedAt: null },
      data: { revokedAt: new Date(), refreshTokenHash: null },
    })

    return { ok: true as const }
  }

  async getUserWalletSummary(targetId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: targetId },
      select: {
        id: true,
        email: true,
        fullName: true,
        tenantId: true,
        tenant: { select: { id: true, name: true, slug: true } },
      },
    })
    if (!user) throw new NotFoundException('Utilisateur introuvable')

    if (!user.tenantId) {
      return {
        userId: user.id,
        userEmail: user.email,
        userFullName: user.fullName,
        tenant: null,
        balanceTnd: null,
        currency: 'TND',
        canManage: false,
        message: 'Compte plateforme — pas de wallet tenant associé.',
        transactions: [],
      }
    }

    const wallet = await this.ensureTenantWallet(user.tenantId)
    const transactions = await this.prisma.walletTransaction.findMany({
      where: { tenantId: user.tenantId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        createdBy: { select: { id: true, email: true, fullName: true } },
      },
    })

    return {
      userId: user.id,
      userEmail: user.email,
      userFullName: user.fullName,
      tenant: user.tenant,
      balanceTnd: roundTnd(decimalToNumber(wallet.balanceTnd)),
      currency: wallet.currency,
      canManage: true,
      message: null,
      transactions: transactions.map((row) => this.serializeTenantWalletTx(row)),
    }
  }

  async adjustUserWallet(
    targetId: string,
    actorId: string,
    dto: AdjustUserWalletDto,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: targetId },
      select: { id: true, tenantId: true },
    })
    if (!user) throw new NotFoundException('Utilisateur introuvable')
    if (!user.tenantId) {
      throw new BadRequestException('Cet utilisateur n’a pas de wallet tenant.')
    }

    const amount = roundTnd(dto.amountTnd)
    if (amount <= 0) throw new BadRequestException('Le montant doit être positif')

    const type =
      dto.direction === WalletTransactionDirection.CREDIT
        ? WalletTransactionType.TOP_UP
        : WalletTransactionType.ADJUSTMENT

    return this.prisma.$transaction(async (tx) => {
      const wallet = await this.ensureTenantWallet(user.tenantId!, tx)
      const current = decimalToNumber(wallet.balanceTnd)
      const delta =
        dto.direction === WalletTransactionDirection.CREDIT ? amount : -amount
      const next = roundTnd(current + delta)
      if (next < 0) {
        throw new BadRequestException(
          `Solde insuffisant (solde actuel : ${formatTndDisplay(current)} TND)`,
        )
      }

      const row = await tx.walletTransaction.create({
        data: {
          tenantId: user.tenantId!,
          walletId: wallet.id,
          type,
          direction: dto.direction,
          amountTnd: amount,
          balanceAfterTnd: next,
          note: dto.note?.trim() || null,
          createdById: actorId,
        },
        include: {
          createdBy: { select: { id: true, email: true, fullName: true } },
        },
      })

      await tx.tenantWallet.update({
        where: { id: wallet.id },
        data: { balanceTnd: next },
      })

      return this.serializeTenantWalletTx(row)
    })
  }

  private async ensureTenantWallet(tenantId: string, tx?: Prisma.TransactionClient) {
    const client = tx ?? this.prisma
    const existing = await client.tenantWallet.findUnique({ where: { tenantId } })
    if (existing) return existing
    return client.tenantWallet.create({ data: { tenantId } })
  }

  private serializeTenantWalletTx(row: {
    id: string
    type: WalletTransactionType
    direction: WalletTransactionDirection
    amountTnd: Prisma.Decimal
    balanceAfterTnd: Prisma.Decimal
    note: string | null
    createdAt: Date
    createdBy: { id: string; email: string; fullName: string | null } | null
  }) {
    return {
      id: row.id,
      type: row.type,
      typeLabel: TX_TYPE_LABEL[row.type],
      direction: row.direction,
      amountTnd: decimalToNumber(row.amountTnd),
      balanceAfterTnd: decimalToNumber(row.balanceAfterTnd),
      note: row.note,
      createdAt: row.createdAt.toISOString(),
      createdBy: row.createdBy,
    }
  }
}
