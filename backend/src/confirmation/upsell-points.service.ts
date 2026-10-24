import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common'
import {
  OrderStatus,
  Prisma,
  UpsellPointKind,
  UpsellPointStatus,
  UpsellValidateOn,
} from '@prisma/client'

import type { SellLine } from '../analytics/sell-delta'
import { PrismaService } from '../prisma/prisma.service'
import {
  scalePoints,
  scoreUpsellPoints,
  type ProductBonusRule,
  type UpsellRuleSnapshot,
} from './upsell-points.scoring'

@Injectable()
export class UpsellPointsService {
  private readonly logger = new Logger(UpsellPointsService.name)

  constructor(private readonly prisma: PrismaService) {}

  async getActiveRules(tenantId: string, at = new Date()) {
    const row = await this.prisma.upsellPointsRuleSet.findFirst({
      where: { tenantId, validFrom: { lte: at } },
      orderBy: { validFrom: 'desc' },
    })
    if (row) return row
    return this.prisma.upsellPointsRuleSet.create({
      data: {
        tenantId,
        validFrom: new Date(0),
        pointsPerTndAdded: 0.1,
        tndPerPoint: new Prisma.Decimal(0.1),
      },
    })
  }

  async listRuleHistory(tenantId: string) {
    return this.prisma.upsellPointsRuleSet.findMany({
      where: { tenantId },
      orderBy: { validFrom: 'desc' },
      take: 50,
    })
  }

  async publishRules(
    tenantId: string,
    actorUserId: string,
    body: {
      pointsPerTndAdded?: number
      fixedPointsQuantityUpsell?: number
      fixedPointsCrossSell?: number
      fixedPointsUpgrade?: number
      productBonuses?: ProductBonusRule[]
      dailyCap?: number | null
      monthlyCap?: number | null
      tndPerPoint?: number
      validateOn?: UpsellValidateOn
      validFrom?: string
    },
  ) {
    const current = await this.getActiveRules(tenantId)
    return this.prisma.upsellPointsRuleSet.create({
      data: {
        tenantId,
        validFrom: body.validFrom ? new Date(body.validFrom) : new Date(),
        pointsPerTndAdded: body.pointsPerTndAdded ?? current.pointsPerTndAdded,
        fixedPointsQuantityUpsell:
          body.fixedPointsQuantityUpsell ?? current.fixedPointsQuantityUpsell,
        fixedPointsCrossSell:
          body.fixedPointsCrossSell ?? current.fixedPointsCrossSell,
        fixedPointsUpgrade: body.fixedPointsUpgrade ?? current.fixedPointsUpgrade,
        productBonuses: (body.productBonuses ??
          current.productBonuses ??
          []) as Prisma.InputJsonValue,
        dailyCap: body.dailyCap === undefined ? current.dailyCap : body.dailyCap,
        monthlyCap:
          body.monthlyCap === undefined ? current.monthlyCap : body.monthlyCap,
        tndPerPoint: new Prisma.Decimal(
          body.tndPerPoint ?? Number(current.tndPerPoint),
        ),
        validateOn: body.validateOn ?? current.validateOn,
        createdByUserId: actorUserId,
      },
    })
  }

  private toSnapshot(row: Awaited<ReturnType<typeof this.getActiveRules>>): UpsellRuleSnapshot {
    return {
      pointsPerTndAdded: row.pointsPerTndAdded,
      fixedPointsQuantityUpsell: row.fixedPointsQuantityUpsell,
      fixedPointsCrossSell: row.fixedPointsCrossSell,
      fixedPointsUpgrade: row.fixedPointsUpgrade,
      productBonuses: (Array.isArray(row.productBonuses)
        ? row.productBonuses
        : []) as ProductBonusRule[],
      dailyCap: row.dailyCap,
      monthlyCap: row.monthlyCap,
      tndPerPoint: Number(row.tndPerPoint),
    }
  }

  /** Preview live pour la file (sans persister). */
  async preview(tenantId: string, agentUserId: string, orderId: string, confirmedLines?: SellLine[]) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: { lines: true, originalLines: true },
    })
    if (!order) throw new NotFoundException('Commande introuvable')
    const original = (Array.isArray(order.originalLines)
      ? order.originalLines
      : order.lines) as SellLine[]
    const confirmed = (confirmedLines ??
      (Array.isArray(order.lines) ? order.lines : [])) as SellLine[]
    const rules = await this.getActiveRules(tenantId)
    const usage = await this.agentUsage(tenantId, agentUserId)
    const scored = scoreUpsellPoints({
      original,
      confirmed,
      rules: this.toSnapshot(rules),
      usedDaily: usage.dailyPoints,
      usedMonthly: usage.monthlyPoints,
    })
    return {
      ...scored,
      ruleSetId: rules.id,
      tndPerPoint: Number(rules.tndPerPoint),
      pendingValueTnd: scored.totalPoints * Number(rules.tndPerPoint),
    }
  }

  async agentUsage(tenantId: string, agentUserId: string) {
    const now = new Date()
    const dayStart = new Date(now)
    dayStart.setHours(0, 0, 0, 0)
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
    const [daily, monthly, validated, pending] = await Promise.all([
      this.prisma.upsellPointLedger.aggregate({
        where: {
          tenantId,
          agentUserId,
          status: { in: [UpsellPointStatus.PENDING, UpsellPointStatus.VALIDATED] },
          createdAt: { gte: dayStart },
          kind: { not: UpsellPointKind.DOWN_SELL },
        },
        _sum: { points: true },
      }),
      this.prisma.upsellPointLedger.aggregate({
        where: {
          tenantId,
          agentUserId,
          status: { in: [UpsellPointStatus.PENDING, UpsellPointStatus.VALIDATED] },
          createdAt: { gte: monthStart },
          kind: { not: UpsellPointKind.DOWN_SELL },
        },
        _sum: { points: true },
      }),
      this.prisma.upsellPointLedger.aggregate({
        where: {
          tenantId,
          agentUserId,
          status: UpsellPointStatus.VALIDATED,
          kind: { not: UpsellPointKind.DOWN_SELL },
        },
        _sum: { points: true },
      }),
      this.prisma.upsellPointLedger.aggregate({
        where: {
          tenantId,
          agentUserId,
          status: UpsellPointStatus.PENDING,
          kind: { not: UpsellPointKind.DOWN_SELL },
        },
        _sum: { points: true },
      }),
    ])
    return {
      dailyPoints: Number(daily._sum.points ?? 0),
      monthlyPoints: Number(monthly._sum.points ?? 0),
      validatedPoints: Number(validated._sum.points ?? 0),
      pendingPoints: Number(pending._sum.points ?? 0),
    }
  }

  async agentRank(tenantId: string, agentUserId: string) {
    const monthStart = new Date()
    monthStart.setDate(1)
    monthStart.setHours(0, 0, 0, 0)
    const rows = await this.prisma.upsellPointLedger.groupBy({
      by: ['agentUserId'],
      where: {
        tenantId,
        status: UpsellPointStatus.VALIDATED,
        validatedAt: { gte: monthStart },
        kind: { not: UpsellPointKind.DOWN_SELL },
      },
      _sum: { points: true },
      orderBy: { _sum: { points: 'desc' } },
    })
    const rank = rows.findIndex((r) => r.agentUserId === agentUserId) + 1
    return {
      rank: rank || null,
      totalAgents: rows.length,
      monthValidated: Number(
        rows.find((r) => r.agentUserId === agentUserId)?._sum.points ?? 0,
      ),
    }
  }

  /** Appelé à la confirmation : crée les ledgers PENDING. */
  async onConfirmed(args: {
    tenantId: string
    orderId: string
    agentUserId: string
  }) {
    const order = await this.prisma.order.findFirst({
      where: { id: args.orderId, tenantId: args.tenantId },
      select: {
        lines: true,
        originalLines: true,
        confirmedAt: true,
        sellChangeAgentId: true,
      },
    })
    if (!order) return

    // Remplace d’éventuels points pending de tentatives précédentes
    await this.prisma.upsellPointLedger.deleteMany({
      where: {
        orderId: args.orderId,
        status: UpsellPointStatus.PENDING,
      },
    })

    const at = order.confirmedAt ?? new Date()
    const rules = await this.getActiveRules(args.tenantId, at)
    const agentId = order.sellChangeAgentId || args.agentUserId
    const usage = await this.agentUsage(args.tenantId, agentId)
    const original = (Array.isArray(order.originalLines)
      ? order.originalLines
      : order.lines) as SellLine[]
    const confirmed = (Array.isArray(order.lines) ? order.lines : []) as SellLine[]
    const scored = scoreUpsellPoints({
      original,
      confirmed,
      rules: this.toSnapshot(rules),
      usedDaily: usage.dailyPoints,
      usedMonthly: usage.monthlyPoints,
    })

    if (!scored.lines.length) return { created: 0 }

    await this.prisma.upsellPointLedger.createMany({
      data: scored.lines.map((l) => ({
        tenantId: args.tenantId,
        orderId: args.orderId,
        agentUserId: agentId,
        ruleSetId: rules.id,
        kind: l.kind as UpsellPointKind,
        addedValueTnd: new Prisma.Decimal(l.addedValueTnd),
        points: new Prisma.Decimal(l.points),
        status: UpsellPointStatus.PENDING,
        meta: (l.meta ?? { capped: scored.capped }) as Prisma.InputJsonValue,
      })),
    })
    return { created: scored.lines.length, totalPoints: scored.totalPoints }
  }

  async onOrderStatusChange(args: {
    tenantId: string
    orderId: string
    toStatus: OrderStatus
    partialRatio?: number
  }) {
    const rules = await this.getActiveRules(args.tenantId)
    const validateOnDelivered =
      rules.validateOn === UpsellValidateOn.DELIVERED &&
      (args.toStatus === OrderStatus.DELIVERED ||
        args.toStatus === OrderStatus.PARTIALLY_DELIVERED ||
        args.toStatus === OrderStatus.PAID)
    const validateOnCod =
      rules.validateOn === UpsellValidateOn.COD_COLLECTED &&
      args.toStatus === OrderStatus.PAID

    const cancelStatuses: OrderStatus[] = [
      OrderStatus.CANCELLED,
      OrderStatus.RETURNED,
      OrderStatus.RETURN_REQUESTED,
    ]

    if (cancelStatuses.includes(args.toStatus)) {
      await this.prisma.upsellPointLedger.updateMany({
        where: {
          orderId: args.orderId,
          status: {
            in: [UpsellPointStatus.PENDING, UpsellPointStatus.VALIDATED],
          },
        },
        data: {
          status: UpsellPointStatus.CANCELLED,
          cancelledAt: new Date(),
          statusReason: `status:${args.toStatus}`,
        },
      })
      return
    }

    if (validateOnDelivered || validateOnCod) {
      const pending = await this.prisma.upsellPointLedger.findMany({
        where: { orderId: args.orderId, status: UpsellPointStatus.PENDING },
      })
      const ratio =
        args.toStatus === OrderStatus.PARTIALLY_DELIVERED
          ? Math.min(1, Math.max(0, args.partialRatio ?? 0.5))
          : 1
      for (const row of pending) {
        const pts =
          ratio < 1 ? scalePoints(Number(row.points), ratio) : Number(row.points)
        await this.prisma.upsellPointLedger.update({
          where: { id: row.id },
          data: {
            points: new Prisma.Decimal(pts),
            status: UpsellPointStatus.VALIDATED,
            validatedAt: new Date(),
            statusReason:
              ratio < 1 ? `partial:${ratio}` : `status:${args.toStatus}`,
          },
        })
      }
    }
  }

  async adjust(args: {
    tenantId: string
    orderId: string
    agentUserId: string
    actorUserId: string
    points: number
    reason: string
  }) {
    if (!args.reason.trim()) throw new BadRequestException('Motif requis')
    const rules = await this.getActiveRules(args.tenantId)
    const row = await this.prisma.upsellPointLedger.create({
      data: {
        tenantId: args.tenantId,
        orderId: args.orderId,
        agentUserId: args.agentUserId,
        ruleSetId: rules.id,
        kind: UpsellPointKind.MANUAL_ADJUST,
        addedValueTnd: new Prisma.Decimal(0),
        points: new Prisma.Decimal(args.points),
        status:
          args.points >= 0
            ? UpsellPointStatus.VALIDATED
            : UpsellPointStatus.CANCELLED,
        statusReason: args.reason.trim().slice(0, 500),
        validatedAt: args.points >= 0 ? new Date() : null,
        cancelledAt: args.points < 0 ? new Date() : null,
        meta: { actorUserId: args.actorUserId },
      },
    })
    await this.prisma.auditLog.create({
      data: {
        tenantId: args.tenantId,
        actorUserId: args.actorUserId,
        action: 'upsell.points.adjust',
        targetType: 'UpsellPointLedger',
        targetId: row.id,
        metadata: {
          orderId: args.orderId,
          agentUserId: args.agentUserId,
          points: args.points,
          reason: args.reason,
        },
      },
    })
    return row
  }

  async myHistory(tenantId: string, agentUserId: string) {
    const rules = await this.getActiveRules(tenantId)
    const [usage, rank, rows] = await Promise.all([
      this.agentUsage(tenantId, agentUserId),
      this.agentRank(tenantId, agentUserId),
      this.prisma.upsellPointLedger.findMany({
        where: { tenantId, agentUserId },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          order: { select: { id: true, externalNumber: true, status: true } },
        },
      }),
    ])
    const tnd = Number(rules.tndPerPoint)
    return {
      usage,
      rank,
      tndPerPoint: tnd,
      convertedValidatedTnd: usage.validatedPoints * tnd,
      rows: rows.map((r) => ({
        id: r.id,
        orderId: r.orderId,
        externalNumber: r.order.externalNumber,
        orderStatus: r.order.status,
        kind: r.kind,
        addedValueTnd: Number(r.addedValueTnd),
        points: Number(r.points),
        status: r.status,
        createdAt: r.createdAt.toISOString(),
        validatedAt: r.validatedAt?.toISOString() ?? null,
      })),
    }
  }

  async leaderboard(tenantId: string) {
    const monthStart = new Date()
    monthStart.setDate(1)
    monthStart.setHours(0, 0, 0, 0)
    const validated = await this.prisma.upsellPointLedger.groupBy({
      by: ['agentUserId'],
      where: {
        tenantId,
        status: UpsellPointStatus.VALIDATED,
        validatedAt: { gte: monthStart },
        kind: { not: UpsellPointKind.DOWN_SELL },
      },
      _sum: { points: true, addedValueTnd: true },
      orderBy: { _sum: { points: 'desc' } },
      take: 50,
    })
    const userIds = validated.map((v) => v.agentUserId)
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, fullName: true, email: true },
    })
    const byId = new Map(users.map((u) => [u.id, u]))

    // Taux d’acceptation offres ≈ commandes avec valeur ajoutée / confirmées du mois
    // Taux de retour des commandes upsellées
    const metrics = await Promise.all(
      userIds.map(async (agentUserId) => {
        const [confirmed, withAdd, upsoldReturned, upsoldTotal] = await Promise.all([
          this.prisma.order.count({
            where: {
              tenantId,
              sellChangeAgentId: agentUserId,
              confirmedAt: { gte: monthStart },
            },
          }),
          this.prisma.order.count({
            where: {
              tenantId,
              sellChangeAgentId: agentUserId,
              confirmedAt: { gte: monthStart },
              OR: [
                { upsellAmount: { gt: 0 } },
                { crossSellAmount: { gt: 0 } },
                { upgradeAmount: { gt: 0 } },
              ],
            },
          }),
          this.prisma.order.count({
            where: {
              tenantId,
              sellChangeAgentId: agentUserId,
              confirmedAt: { gte: monthStart },
              status: { in: [OrderStatus.RETURNED, OrderStatus.RETURN_REQUESTED] },
              OR: [
                { upsellAmount: { gt: 0 } },
                { crossSellAmount: { gt: 0 } },
                { upgradeAmount: { gt: 0 } },
              ],
            },
          }),
          this.prisma.order.count({
            where: {
              tenantId,
              sellChangeAgentId: agentUserId,
              confirmedAt: { gte: monthStart },
              OR: [
                { upsellAmount: { gt: 0 } },
                { crossSellAmount: { gt: 0 } },
                { upgradeAmount: { gt: 0 } },
              ],
            },
          }),
        ])
        return {
          agentUserId,
          offerAcceptRate: confirmed > 0 ? Math.round((withAdd / confirmed) * 1000) / 10 : null,
          upsoldReturnRate:
            upsoldTotal > 0 ? Math.round((upsoldReturned / upsoldTotal) * 1000) / 10 : null,
        }
      }),
    )
    const metricsById = new Map(metrics.map((m) => [m.agentUserId, m]))

    return validated.map((v, i) => {
      const m = metricsById.get(v.agentUserId)
      return {
        rank: i + 1,
        agentUserId: v.agentUserId,
        name:
          byId.get(v.agentUserId)?.fullName ||
          byId.get(v.agentUserId)?.email ||
          v.agentUserId,
        points: Number(v._sum.points ?? 0),
        addedValueTnd: Number(v._sum.addedValueTnd ?? 0),
        offerAcceptRate: m?.offerAcceptRate ?? null,
        upsoldReturnRate: m?.upsoldReturnRate ?? null,
      }
    })
  }

  async listOffers(tenantId: string, productIds: string[]) {
    if (!productIds.length) return []
    const offers = await this.prisma.productUpsellOffer.findMany({
      where: {
        tenantId,
        active: true,
        sourceProductId: { in: productIds },
      },
      orderBy: { sortOrder: 'asc' },
    })
    const variantIds = [...new Set(offers.map((o) => o.offerVariantId))]
    const variants = variantIds.length
      ? await this.prisma.variant.findMany({
          where: { id: { in: variantIds }, tenantId },
          select: {
            id: true,
            title: true,
            price: true,
            imageUrl: true,
            productId: true,
            product: { select: { id: true, title: true, imageUrl: true } },
          },
        })
      : []
    const byId = new Map(variants.map((v) => [v.id, v]))
    return offers.map((o) => {
      const v = byId.get(o.offerVariantId)
      return {
        id: o.id,
        sourceProductId: o.sourceProductId,
        offerVariantId: o.offerVariantId,
        label: o.label,
        sortOrder: o.sortOrder,
        variant: v
          ? {
              id: v.id,
              title: v.product.title + (v.title ? ` — ${v.title}` : ''),
              variantTitle: v.title,
              productId: v.productId,
              unitPrice: Number(v.price),
              imageUrl: v.imageUrl || v.product.imageUrl || null,
            }
          : null,
      }
    })
  }

  async upsertOffer(
    tenantId: string,
    body: {
      sourceProductId: string
      offerVariantId: string
      label?: string | null
      sortOrder?: number
      active?: boolean
    },
  ) {
    return this.prisma.productUpsellOffer.upsert({
      where: {
        tenantId_sourceProductId_offerVariantId: {
          tenantId,
          sourceProductId: body.sourceProductId,
          offerVariantId: body.offerVariantId,
        },
      },
      create: {
        tenantId,
        sourceProductId: body.sourceProductId,
        offerVariantId: body.offerVariantId,
        label: body.label ?? null,
        sortOrder: body.sortOrder ?? 0,
        active: body.active ?? true,
      },
      update: {
        label: body.label ?? null,
        sortOrder: body.sortOrder ?? 0,
        active: body.active ?? true,
      },
    })
  }

  /** Bonus TND pour la paie (points VALIDATED non encore PAYÉS du mois). */
  async payrollBonusMillimes(
    tenantId: string,
    userId: string,
    periodMonth: Date,
    periodEnd: Date,
  ): Promise<{ millimes: number; ledgerIds: string[]; points: number; tndPerPoint: number }> {
    const rules = await this.getActiveRules(tenantId)
    const tndPerPoint = Number(rules.tndPerPoint)
    const rows = await this.prisma.upsellPointLedger.findMany({
      where: {
        tenantId,
        agentUserId: userId,
        status: UpsellPointStatus.VALIDATED,
        paidAt: null,
        validatedAt: { gte: periodMonth, lt: periodEnd },
        kind: { not: UpsellPointKind.DOWN_SELL },
      },
      select: { id: true, points: true },
    })
    const points = rows.reduce((s, r) => s + Number(r.points), 0)
    const millimes = Math.round(points * tndPerPoint * 1000)
    return { millimes, ledgerIds: rows.map((r) => r.id), points, tndPerPoint }
  }

  async markLedgersPaid(ledgerIds: string[], payrollRunId: string) {
    if (!ledgerIds.length) return
    await this.prisma.upsellPointLedger.updateMany({
      where: { id: { in: ledgerIds }, status: UpsellPointStatus.VALIDATED },
      data: {
        status: UpsellPointStatus.PAID,
        paidAt: new Date(),
        payrollRunId,
      },
    })
  }
}
