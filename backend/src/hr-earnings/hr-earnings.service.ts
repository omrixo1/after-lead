import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { HrTaskEarningStatus, HrTaskEventType, Prisma } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'

import type { CreateHrTaskRuleDto, UpdateHrTaskRuleDto } from './dto/hr-task-rule.dto'
import type { ListHrEarningsDto } from './dto/list-hr-earnings.dto'

/** Statuts pris en compte pour agrégats « gains réels » (exclut VOID sans référencer l’enum VOID en SQL). */
const EARNING_STATUSES_FOR_AGG: HrTaskEarningStatus[] = ['PENDING', 'PAID']

@Injectable()
export class HrEarningsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Tenants accessibles depuis le JWT (un seul tenant pour les routes /hr métier). */
  async listTenantsForRequester(tenantId: string) {
    const row = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, name: true, slug: true },
    })
    return row ? [row] : []
  }

  async listRules(tenantId: string) {
    const rows = await this.prisma.hrTaskRule.findMany({
      where: { tenantId },
      orderBy: [{ eventType: 'asc' }, { updatedAt: 'desc' }],
      include: {
        role: { select: { id: true, name: true, slug: true } },
        hrTask: { select: { id: true, name: true, priceTnd: true } },
      },
    })
    return rows.map((row) => this.serializeRule(row))
  }

  async createRule(tenantId: string, dto: CreateHrTaskRuleDto) {
    await this.expectTenantRole(tenantId, dto.roleId)
    const task = await this.expectTenantTask(tenantId, dto.hrTaskId)
    const priceTnd = this.normalizePrice(dto.priceTnd ?? Number(task.priceTnd))
    try {
      const row = await this.prisma.hrTaskRule.create({
        data: {
          tenantId,
          roleId: dto.roleId,
          hrTaskId: dto.hrTaskId,
          eventType: dto.eventType,
          priceTnd,
          isActive: dto.isActive ?? true,
        },
        include: {
          role: { select: { id: true, name: true, slug: true } },
          hrTask: { select: { id: true, name: true, priceTnd: true } },
        },
      })
      return this.serializeRule(row)
    } catch (e) {
      if (this.isUniqueConstraint(e)) {
        throw new ConflictException('Une règle existe déjà pour ce poste, cette tâche et cet événement.')
      }
      throw e
    }
  }

  async updateRule(tenantId: string, id: string, dto: UpdateHrTaskRuleDto) {
    const existing = await this.prisma.hrTaskRule.findFirst({ where: { id, tenantId } })
    if (!existing) throw new NotFoundException('Règle de paiement introuvable.')
    if (dto.roleId !== undefined) await this.expectTenantRole(tenantId, dto.roleId)
    if (dto.hrTaskId !== undefined) await this.expectTenantTask(tenantId, dto.hrTaskId)

    try {
      const row = await this.prisma.hrTaskRule.update({
        where: { id },
        data: {
          ...(dto.roleId !== undefined ? { roleId: dto.roleId } : {}),
          ...(dto.hrTaskId !== undefined ? { hrTaskId: dto.hrTaskId } : {}),
          ...(dto.eventType !== undefined ? { eventType: dto.eventType } : {}),
          ...(dto.priceTnd !== undefined ? { priceTnd: this.normalizePrice(dto.priceTnd) } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        include: {
          role: { select: { id: true, name: true, slug: true } },
          hrTask: { select: { id: true, name: true, priceTnd: true } },
        },
      })
      return this.serializeRule(row)
    } catch (e) {
      if (this.isUniqueConstraint(e)) {
        throw new ConflictException('Une règle existe déjà pour ce poste, cette tâche et cet événement.')
      }
      throw e
    }
  }

  async removeRule(tenantId: string, id: string) {
    const existing = await this.prisma.hrTaskRule.findFirst({ where: { id, tenantId } })
    if (!existing) throw new NotFoundException('Règle de paiement introuvable.')
    await this.prisma.hrTaskRule.delete({ where: { id } })
  }

  async listEarnings(tenantId: string, dto: ListHrEarningsDto) {
    const where: Prisma.HrTaskEarningWhereInput = {
      tenantId,
      ...(dto.userId ? { userId: dto.userId } : {}),
      ...(dto.status ? { status: dto.status } : {}),
      ...(dto.from || dto.to
        ? {
            earnedAt: {
              ...(dto.from ? { gte: new Date(dto.from) } : {}),
              ...(dto.to ? { lte: new Date(dto.to) } : {}),
            },
          }
        : {}),
    }
    const rows = await this.prisma.hrTaskEarning.findMany({
      where,
      orderBy: { earnedAt: 'desc' },
      include: {
        user: { select: { id: true, email: true, fullName: true } },
        role: { select: { id: true, name: true, slug: true } },
        hrTask: { select: { id: true, name: true } },
        universalOrder: {
          select: { id: true, sourceOrderNumber: true, sourceOrderId: true, totalPrice: true, currency: true },
        },
      },
      take: 500,
    })
    const items = rows.map((row) => this.serializeEarning(row))
    const totalTnd = items
      .filter((row) => row.status !== 'VOID')
      .reduce((sum, row) => sum + row.amountTnd, 0)
    return { items, totalTnd: Math.round(totalTnd * 1000) / 1000 }
  }

  async recordOrderEvent(input: {
    tenantId: string | null | undefined
    eventType: HrTaskEventType
    universalOrderId: string
    actorUserId?: string | null
  }) {
    const tenantId = input.tenantId?.trim()
    const userId = input.actorUserId?.trim()
    if (!tenantId || !userId) return

    const user = await this.prisma.user.findFirst({
      where: { id: userId, tenantId },
      select: {
        id: true,
        roles: { select: { roleId: true } },
      },
    })
    if (!user) return

    const roleIds = user.roles.map((role) => role.roleId)
    if (roleIds.length === 0) return

    const rules = await this.prisma.hrTaskRule.findMany({
      where: {
        tenantId,
        eventType: input.eventType,
        isActive: true,
        roleId: { in: roleIds },
      },
      select: { id: true, roleId: true, hrTaskId: true, priceTnd: true },
    })
    if (rules.length === 0) return

    await this.prisma.hrTaskEarning.createMany({
      data: rules.map((rule) => ({
        tenantId,
        userId,
        roleId: rule.roleId,
        hrTaskId: rule.hrTaskId,
        hrTaskRuleId: rule.id,
        universalOrderId: input.universalOrderId,
        eventType: input.eventType,
        amountTnd: rule.priceTnd,
        status: HrTaskEarningStatus.PENDING,
      })),
      skipDuplicates: true,
    })
  }

  private async expectTenantRole(tenantId: string, roleId: string) {
    const role = await this.prisma.role.findFirst({ where: { id: roleId, tenantId } })
    if (!role) throw new BadRequestException('Poste introuvable pour cette organisation.')
    return role
  }

  private async expectTenantTask(tenantId: string, hrTaskId: string) {
    const task = await this.prisma.hrTask.findFirst({ where: { id: hrTaskId, tenantId } })
    if (!task) throw new BadRequestException('Tâche introuvable pour cette organisation.')
    return task
  }

  private normalizePrice(value: number) {
    if (!Number.isFinite(value) || value < 0) throw new BadRequestException('Prix de tâche invalide.')
    return Math.round(value * 1000) / 1000
  }

  private isUniqueConstraint(e: unknown) {
    return e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'
  }

  private serializeRule(row: {
    id: string
    roleId: string
    hrTaskId: string
    eventType: HrTaskEventType
    priceTnd: unknown
    isActive: boolean
    createdAt: Date
    updatedAt: Date
    role: { id: string; name: string; slug: string }
    hrTask: { id: string; name: string; priceTnd: unknown }
  }) {
    return {
      id: row.id,
      roleId: row.roleId,
      hrTaskId: row.hrTaskId,
      eventType: row.eventType,
      priceTnd: this.decimalToNumber(row.priceTnd),
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      role: row.role,
      hrTask: {
        id: row.hrTask.id,
        name: row.hrTask.name,
        priceTnd: this.decimalToNumber(row.hrTask.priceTnd),
      },
    }
  }

  private serializeEarning(row: {
    id: string
    userId: string
    roleId: string
    hrTaskId: string
    hrTaskRuleId: string
    universalOrderId: string
    eventType: HrTaskEventType
    amountTnd: unknown
    status: HrTaskEarningStatus
    earnedAt: Date
    paidAt: Date | null
    user: { id: string; email: string; fullName: string | null }
    role: { id: string; name: string; slug: string }
    hrTask: { id: string; name: string }
    universalOrder: { id: string; sourceOrderNumber: string | null; sourceOrderId: string; totalPrice: number; currency: string }
  }) {
    return {
      id: row.id,
      userId: row.userId,
      roleId: row.roleId,
      hrTaskId: row.hrTaskId,
      hrTaskRuleId: row.hrTaskRuleId,
      universalOrderId: row.universalOrderId,
      eventType: row.eventType,
      amountTnd: this.decimalToNumber(row.amountTnd),
      status: row.status,
      earnedAt: row.earnedAt.toISOString(),
      paidAt: row.paidAt?.toISOString() ?? null,
      user: row.user,
      role: row.role,
      hrTask: row.hrTask,
      order: row.universalOrder,
    }
  }

  private decimalToNumber(value: unknown) {
    const n = Number(value)
    return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0
  }

  private parsePeriod(fromIso?: string, toIso?: string): { from: Date; to: Date } {
    const now = new Date()
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999)
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
    const from = fromIso ? new Date(fromIso) : startOfMonth
    const to = toIso ? new Date(toIso) : endOfMonth
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      return { from: startOfMonth, to: endOfMonth }
    }
    return { from, to }
  }

  async teamPerformance(tenantId: string, fromIso?: string, toIso?: string) {
    const { from, to } = this.parsePeriod(fromIso, toIso)
    const grouped = await this.prisma.hrTaskEarning.groupBy({
      by: ['userId'],
      where: {
        tenantId,
        earnedAt: { gte: from, lte: to },
        status: { in: EARNING_STATUSES_FOR_AGG },
      },
      _sum: { amountTnd: true },
      _count: { _all: true },
    })
    const userIds = grouped.map((g) => g.userId)
    if (userIds.length === 0) {
      return {
        period: { from: from.toISOString(), to: to.toISOString() },
        members: [] as Array<{
          userId: string
          fullName: string | null
          email: string
          roleLabel: string
          tasksCount: number
          successRatePercent: number
          earningsTnd: number
        }>,
        totalEarningsTnd: 0,
      }
    }
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds }, tenantId },
      select: {
        id: true,
        email: true,
        fullName: true,
        roles: { take: 1, select: { role: { select: { name: true } } } },
      },
    })
    const umap = new Map(users.map((u) => [u.id, u]))
    const members = await Promise.all(
      grouped.map(async (row) => {
        const u = umap.get(row.userId)
        const earningsTnd = this.decimalToNumber(row._sum.amountTnd)
        const tasksCount = row._count._all
        const ok = await this.prisma.hrTaskEarning.count({
          where: {
            tenantId,
            userId: row.userId,
            earnedAt: { gte: from, lte: to },
            status: { in: ['PENDING', 'PAID'] },
            amountTnd: { gt: 0 },
          },
        })
        return {
          userId: row.userId,
          fullName: u?.fullName?.trim() ?? null,
          email: u?.email ?? '',
          roleLabel: u?.roles[0]?.role.name ?? '—',
          tasksCount,
          successRatePercent: tasksCount > 0 ? Math.round((ok / tasksCount) * 100) : 0,
          earningsTnd,
        }
      }),
    )
    const totalEarningsTnd = members.reduce((s, m) => s + m.earningsTnd, 0)
    return { period: { from: from.toISOString(), to: to.toISOString() }, members, totalEarningsTnd }
  }

  async userPerformance(tenantId: string, userId: string, fromIso?: string, toIso?: string) {
    const user = await this.prisma.user.findFirst({ where: { id: userId, tenantId }, select: { id: true } })
    if (!user) throw new NotFoundException('Utilisateur introuvable.')
    const { from, to } = this.parsePeriod(fromIso, toIso)
    const byEvent = await this.prisma.hrTaskEarning.groupBy({
      by: ['eventType'],
      where: { tenantId, userId, earnedAt: { gte: from, lte: to }, status: { in: EARNING_STATUSES_FOR_AGG } },
      _sum: { amountTnd: true },
      _count: { _all: true },
    })
    const timeline = await this.prisma.hrTaskEarning.findMany({
      where: { tenantId, userId, earnedAt: { gte: from, lte: to } },
      orderBy: { earnedAt: 'desc' },
      take: 80,
      include: {
        universalOrder: {
          select: { id: true, sourceOrderNumber: true, sourceOrderId: true },
        },
      },
    })
    const pendingSum = await this.prisma.hrTaskEarning.aggregate({
      where: { tenantId, userId, status: 'PENDING', earnedAt: { gte: from, lte: to } },
      _sum: { amountTnd: true },
    })
    return {
      period: { from: from.toISOString(), to: to.toISOString() },
      byEvent: byEvent.map((r) => ({
        eventType: r.eventType,
        count: r._count._all,
        totalTnd: this.decimalToNumber(r._sum.amountTnd),
      })),
      pendingTnd: this.decimalToNumber(pendingSum._sum.amountTnd),
      timeline: timeline.map((t) => {
        const ord = t.universalOrder
        const label =
          ord != null
            ? `#${ord.sourceOrderNumber ?? ord.sourceOrderId}`
            : '— (commande supprimée ou indisponible)'
        return {
          id: t.id,
          earnedAt: t.earnedAt.toISOString(),
          eventType: t.eventType,
          amountTnd: this.decimalToNumber(t.amountTnd),
          status: t.status,
          orderLabel: label,
        }
      }),
    }
  }

  async markEarningsPaid(tenantId: string, dto: { userIds: string[]; month?: string }) {
    const where: Prisma.HrTaskEarningWhereInput = {
      tenantId,
      userId: { in: dto.userIds },
      status: 'PENDING',
    }
    if (dto.month && /^\d{4}-\d{2}$/.test(dto.month)) {
      const [y, m] = dto.month.split('-').map(Number)
      const start = new Date(y, m - 1, 1, 0, 0, 0, 0)
      const end = new Date(y, m, 0, 23, 59, 59, 999)
      where.earnedAt = { gte: start, lte: end }
    }
    const res = await this.prisma.hrTaskEarning.updateMany({
      where,
      data: { status: HrTaskEarningStatus.PAID, paidAt: new Date() },
    })
    return { updated: res.count }
  }
}
