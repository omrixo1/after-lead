import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common'
import {
  MembershipRole,
  OrderStatus,
  Prisma,
  UpsellPointKind,
  UpsellPointStatus,
  UpsellValidateOn,
} from '@prisma/client'

import type { SellLine } from '../analytics/sell-delta'
import { apiMessage } from '../common/api-text'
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

  private earningRolesOf(row: { earningRoles: Prisma.JsonValue }): MembershipRole[] {
    const raw = Array.isArray(row.earningRoles) ? row.earningRoles : ['AGENT']
    const allowed = new Set<string>([
      MembershipRole.AGENT,
      MembershipRole.OWNER,
      MembershipRole.TENANT_ADMIN,
    ])
    const roles = raw
      .map((r) => String(r))
      .filter((r): r is MembershipRole => allowed.has(r))
    return roles.length ? roles : [MembershipRole.AGENT]
  }

  serializeRules(row: Awaited<ReturnType<typeof this.getActiveRules>>) {
    return {
      id: row.id,
      enabled: row.enabled,
      pointsPerTndAdded: row.pointsPerTndAdded,
      fixedPointsQuantityUpsell: row.fixedPointsQuantityUpsell,
      fixedPointsCrossSell: row.fixedPointsCrossSell,
      fixedPointsUpgrade: row.fixedPointsUpgrade,
      productBonuses: Array.isArray(row.productBonuses) ? row.productBonuses : [],
      dailyCap: row.dailyCap,
      monthlyCap: row.monthlyCap,
      tndPerPoint: Number(row.tndPerPoint),
      validateOn: row.validateOn,
      earningRoles: this.earningRolesOf(row),
      allowManagerAdjust: row.allowManagerAdjust,
      validFrom: row.validFrom.toISOString(),
      createdByUserId: row.createdByUserId,
      createdAt: row.createdAt.toISOString(),
    }
  }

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
        enabled: true,
        pointsPerTndAdded: 0.1,
        tndPerPoint: new Prisma.Decimal(0.1),
        validateOn: UpsellValidateOn.DELIVERED,
        earningRoles: [MembershipRole.AGENT],
        allowManagerAdjust: true,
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
      enabled?: boolean
      pointsPerTndAdded?: number
      fixedPointsQuantityUpsell?: number
      fixedPointsCrossSell?: number
      fixedPointsUpgrade?: number
      productBonuses?: ProductBonusRule[]
      dailyCap?: number | null
      monthlyCap?: number | null
      tndPerPoint?: number
      validateOn?: UpsellValidateOn
      earningRoles?: MembershipRole[]
      allowManagerAdjust?: boolean
      validFrom?: string
    },
  ) {
    const current = await this.getActiveRules(tenantId)
    if (
      body.validateOn != null &&
      body.validateOn !== UpsellValidateOn.DELIVERED &&
      body.validateOn !== UpsellValidateOn.COD_COLLECTED
    ) {
      throw new BadRequestException(
        apiMessage('confirmation.upsellValidateDeliveredOnly'),
      )
    }
    const earningRoles =
      body.earningRoles !== undefined
        ? this.earningRolesOf({ earningRoles: body.earningRoles })
        : this.earningRolesOf(current)

    const row = await this.prisma.upsellPointsRuleSet.create({
      data: {
        tenantId,
        validFrom: body.validFrom ? new Date(body.validFrom) : new Date(),
        enabled: body.enabled ?? current.enabled,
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
        earningRoles,
        allowManagerAdjust:
          body.allowManagerAdjust ?? current.allowManagerAdjust,
        createdByUserId: actorUserId,
      },
    })
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        actorUserId,
        action: 'upsell.points.rules.publish',
        targetType: 'UpsellPointsRuleSet',
        targetId: row.id,
        metadata: {
          previousId: current.id,
          enabled: row.enabled,
          validateOn: row.validateOn,
          earningRoles,
          allowManagerAdjust: row.allowManagerAdjust,
          pointsPerTndAdded: row.pointsPerTndAdded,
          tndPerPoint: Number(row.tndPerPoint),
          dailyCap: row.dailyCap,
          monthlyCap: row.monthlyCap,
          validFrom: row.validFrom.toISOString(),
        },
      },
    })
    return row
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

  /** Preview live pour la file (sans persister) — points toujours « en attente ». */
  async preview(tenantId: string, agentUserId: string, orderId: string, confirmedLines?: SellLine[]) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: { lines: true, originalLines: true },
    })
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    const rules = await this.getActiveRules(tenantId)
    if (!rules.enabled) {
      return {
        delta: {
          upsellAmount: 0,
          crossSellAmount: 0,
          upgradeAmount: 0,
          downSellAmount: 0,
          valueAdded: 0,
          netValueAdded: 0,
        },
        lines: [],
        totalPoints: 0,
        capped: false,
        ruleSetId: rules.id,
        tndPerPoint: Number(rules.tndPerPoint),
        pendingValueTnd: 0,
        enabled: false,
      }
    }
    const roleOk = await this.agentRoleEarns(tenantId, agentUserId, rules)
    if (!roleOk) {
      return {
        delta: {
          upsellAmount: 0,
          crossSellAmount: 0,
          upgradeAmount: 0,
          downSellAmount: 0,
          valueAdded: 0,
          netValueAdded: 0,
        },
        lines: [],
        totalPoints: 0,
        capped: false,
        ruleSetId: rules.id,
        tndPerPoint: Number(rules.tndPerPoint),
        pendingValueTnd: 0,
        enabled: true,
      }
    }
    const original = (Array.isArray(order.originalLines)
      ? order.originalLines
      : order.lines) as SellLine[]
    const confirmed = (confirmedLines ??
      (Array.isArray(order.lines) ? order.lines : [])) as SellLine[]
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
      enabled: true,
    }
  }

  private async agentRoleEarns(
    tenantId: string,
    agentUserId: string,
    rules: Awaited<ReturnType<typeof this.getActiveRules>>,
  ) {
    const membership = await this.prisma.membership.findFirst({
      where: { tenantId, userId: agentUserId },
      select: { role: true },
    })
    if (!membership) return false
    return this.earningRolesOf(rules).includes(membership.role)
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

  /**
   * À la confirmation : crée uniquement des ledgers PENDING.
   * Aucune validation ici — il faut Livrée ou Encaissement reçu ensuite.
   */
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
    if (!rules.enabled) return { created: 0, skipped: 'disabled' as const }

    const agentId = order.sellChangeAgentId || args.agentUserId
    if (!(await this.agentRoleEarns(args.tenantId, agentId, rules))) {
      return { created: 0, skipped: 'role' as const }
    }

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

    const pending = await this.prisma.upsellPointLedger.findMany({
      where: { orderId: args.orderId, status: UpsellPointStatus.PENDING },
      include: { ruleSet: { select: { validateOn: true } } },
    })
    if (!pending.length) return

    // Règles figées à la confirmation (ruleSet du ledger), pas les règles actuelles.
    const shouldValidate = (validateOn: UpsellValidateOn) => {
      if (validateOn === UpsellValidateOn.DELIVERED) {
        return (
          args.toStatus === OrderStatus.DELIVERED ||
          args.toStatus === OrderStatus.PARTIALLY_DELIVERED
        )
      }
      // Encaissement reçu
      return args.toStatus === OrderStatus.PAID
    }

    const ratio =
      args.toStatus === OrderStatus.PARTIALLY_DELIVERED
        ? Math.min(1, Math.max(0, args.partialRatio ?? 0.5))
        : 1

    for (const row of pending) {
      if (!shouldValidate(row.ruleSet.validateOn)) continue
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

  async adjust(args: {
    tenantId: string
    orderId: string
    agentUserId: string
    actorUserId: string
    points: number
    reason: string
  }) {
    if (!args.reason.trim()) throw new BadRequestException(apiMessage('inventory.reasonRequired'))
    const rules = await this.getActiveRules(args.tenantId)
    if (!rules.allowManagerAdjust) {
      throw new BadRequestException(
        apiMessage('confirmation.managerAdjustDisabled'),
      )
    }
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

  async listAllOffers(tenantId: string) {
    const offers = await this.prisma.productUpsellOffer.findMany({
      where: { tenantId },
      orderBy: [{ sourceProductId: 'asc' }, { sortOrder: 'asc' }],
    })
    return this.enrichOffers(tenantId, offers)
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
    return this.enrichOffers(tenantId, offers)
  }

  private async enrichOffers(
    tenantId: string,
    offers: Array<{
      id: string
      sourceProductId: string
      offerVariantId: string
      label: string | null
      sortOrder: number
      active: boolean
    }>,
  ) {
    const variantIds = [...new Set(offers.map((o) => o.offerVariantId))]
    const sourceIds = [...new Set(offers.map((o) => o.sourceProductId))]
    const [variants, sources] = await Promise.all([
      variantIds.length
        ? this.prisma.variant.findMany({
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
        : Promise.resolve([]),
      sourceIds.length
        ? this.prisma.product.findMany({
            where: { id: { in: sourceIds }, tenantId },
            select: { id: true, title: true },
          })
        : Promise.resolve([]),
    ])
    const byId = new Map(variants.map((v) => [v.id, v]))
    const sourceById = new Map(sources.map((p) => [p.id, p]))
    return offers.map((o) => {
      const v = byId.get(o.offerVariantId)
      return {
        id: o.id,
        sourceProductId: o.sourceProductId,
        sourceProductTitle: sourceById.get(o.sourceProductId)?.title ?? null,
        offerVariantId: o.offerVariantId,
        label: o.label,
        sortOrder: o.sortOrder,
        active: o.active,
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
