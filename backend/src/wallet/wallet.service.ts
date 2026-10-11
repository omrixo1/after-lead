import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import {
  Prisma,
  WalletTransactionDirection,
  WalletTransactionType,
} from '@prisma/client'

import { requireTenantId } from '../common/require-tenant.util'
import { PrismaService } from '../prisma/prisma.service'

import type { CreateWalletTransactionDto } from './dto/create-wallet-transaction.dto'

const PLATFORM_WALLET_ID = 'platform'

const TX_TYPE_LABEL: Record<WalletTransactionType, string> = {
  TOP_UP: 'Recharge',
  ADJUSTMENT: 'Ajustement',
  SUBSCRIPTION_CHARGE: 'Abonnement',
  REFUND: 'Remboursement',
  OTHER: 'Autre',
}

function decimalToNumber(v: Prisma.Decimal | number): number {
  return typeof v === 'number' ? v : Number(v)
}

function roundTnd(n: number): number {
  return Math.round(n * 1000) / 1000
}

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}

  private async ensurePlatformWallet(tx?: Prisma.TransactionClient) {
    const client = tx ?? this.prisma
    const existing = await client.platformWallet.findUnique({
      where: { id: PLATFORM_WALLET_ID },
    })
    if (existing) return existing
    return client.platformWallet.create({
      data: { id: PLATFORM_WALLET_ID },
    })
  }

  /** Solde universel super admin + tenants (référence optionnelle uniquement). */
  async getPlatformOverview() {
    const wallet = await this.ensurePlatformWallet()
    const balanceTnd = roundTnd(decimalToNumber(wallet.balanceTnd))

    const [recentTransactions, tenants] = await Promise.all([
      this.prisma.platformWalletTransaction.findMany({
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: {
          tenant: { select: { id: true, name: true, slug: true } },
          createdBy: { select: { id: true, email: true, fullName: true } },
        },
      }),
      this.prisma.tenant.findMany({
        select: { id: true, name: true, slug: true },
        orderBy: { name: 'asc' },
      }),
    ])

    return {
      balanceTnd,
      totalBalanceTnd: balanceTnd,
      currency: wallet.currency,
      tenants: tenants.map((t) => ({
        id: t.id,
        name: t.name,
        slug: t.slug,
      })),
      recentTransactions: recentTransactions.map((row) =>
        this.serializeTransaction(row),
      ),
    }
  }

  async listTransactions(tenantId: string, limit = 50) {
    const tid = requireTenantId(tenantId)
    const rows = await this.prisma.platformWalletTransaction.findMany({
      where: { tenantId: tid },
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        tenant: { select: { id: true, name: true, slug: true } },
        createdBy: { select: { id: true, email: true, fullName: true } },
      },
    })

    return rows.map((row) => this.serializeTransaction(row))
  }

  async createTransaction(createdById: string, dto: CreateWalletTransactionDto) {
    if (dto.tenantId) {
      const tenant = await this.prisma.tenant.findUnique({
        where: { id: dto.tenantId },
        select: { id: true },
      })
      if (!tenant) throw new NotFoundException('Tenant introuvable')
    }

    const amount = roundTnd(dto.amountTnd)
    if (amount <= 0) throw new BadRequestException('Le montant doit être positif')

    return this.prisma.$transaction(async (tx) => {
      const wallet = await this.ensurePlatformWallet(tx)
      const current = decimalToNumber(wallet.balanceTnd)
      const delta =
        dto.direction === WalletTransactionDirection.CREDIT ? amount : -amount
      const next = roundTnd(current + delta)
      if (next < 0) {
        throw new BadRequestException(
          `Solde insuffisant (solde actuel : ${current} TND)`,
        )
      }

      const row = await tx.platformWalletTransaction.create({
        data: {
          walletId: PLATFORM_WALLET_ID,
          tenantId: dto.tenantId ?? null,
          type: dto.type,
          direction: dto.direction,
          amountTnd: amount,
          balanceAfterTnd: next,
          note: dto.note?.trim() || null,
          createdById,
        },
        include: {
          tenant: { select: { id: true, name: true, slug: true } },
          createdBy: { select: { id: true, email: true, fullName: true } },
        },
      })

      await tx.platformWallet.update({
        where: { id: PLATFORM_WALLET_ID },
        data: { balanceTnd: next },
      })

      return this.serializeTransaction(row)
    })
  }

  private serializeTransaction(row: {
    id: string
    tenantId: string | null
    walletId: string
    type: WalletTransactionType
    direction: WalletTransactionDirection
    amountTnd: Prisma.Decimal
    balanceAfterTnd: Prisma.Decimal
    note: string | null
    createdAt: Date
    tenant: { id: string; name: string; slug: string } | null
    createdBy: { id: string; email: string; fullName: string | null } | null
  }) {
    return {
      id: row.id,
      tenantId: row.tenantId,
      walletId: row.walletId,
      type: row.type,
      typeLabel: TX_TYPE_LABEL[row.type],
      direction: row.direction,
      amountTnd: decimalToNumber(row.amountTnd),
      balanceAfterTnd: decimalToNumber(row.balanceAfterTnd),
      note: row.note,
      createdAt: row.createdAt.toISOString(),
      tenant: row.tenant,
      createdBy: row.createdBy
        ? {
            id: row.createdBy.id,
            email: row.createdBy.email,
            fullName: row.createdBy.fullName,
          }
        : null,
    }
  }
}
