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
  UpsellPointsMethod,
  UpsellValidateOn,
} from '@prisma/client'

import type { SellLine } from '../analytics/sell-delta'
import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import {
  parseExtraUnitPoints,
  parseQuantityLevels,
  parseQuantityOverrides,
  scalePoints,
  scoreUpsellPoints,
  serializeQuantityLevelsJson,
  type ProductBonusRule,
  type QuantityLevelPoint,
  type QuantityProductOverride,
  type UpsellRuleSnapshot,
} from './upsell-points.scoring'
import {
  describeLedgerAjout,
  enrichEarnMeta,
  parseHistoryStatus,
  quantitySteps,
  resolveHistoryRange,
} from './upsell-points.history'
import { NOT_HELD_LEVEL } from '../inventory/stock-position'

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
      method: row.method ?? UpsellPointsMethod.AMOUNT,
      pointsPerTndAdded: row.pointsPerTndAdded,
      quantityLevelPoints: parseQuantityLevels(row.quantityLevelPoints),
      extraUnitPoints: parseExtraUnitPoints(row.quantityLevelPoints),
      quantityProductOverrides: parseQuantityOverrides(row.quantityProductOverrides),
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
      method?: UpsellPointsMethod
      pointsPerTndAdded?: number
      quantityLevelPoints?: QuantityLevelPoint[]
      extraUnitPoints?: number | null
      quantityProductOverrides?: QuantityProductOverride[]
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
    if (
      body.method != null &&
      body.method !== UpsellPointsMethod.AMOUNT &&
      body.method !== UpsellPointsMethod.QUANTITY
    ) {
      throw new BadRequestException(apiMessage('confirmation.upsellValidateDeliveredOnly'))
    }
    const earningRoles =
      body.earningRoles !== undefined
        ? this.earningRolesOf({ earningRoles: body.earningRoles })
        : this.earningRolesOf(current)

    const quantityLevelPoints = parseQuantityLevels(
      body.quantityLevelPoints ?? current.quantityLevelPoints,
    )
    const extraUnitPoints =
      body.extraUnitPoints !== undefined
        ? body.extraUnitPoints
        : parseExtraUnitPoints(current.quantityLevelPoints)
    const quantityLevelsJson = serializeQuantityLevelsJson(
      quantityLevelPoints,
      extraUnitPoints,
    )
    const quantityProductOverrides = parseQuantityOverrides(
      body.quantityProductOverrides ?? current.quantityProductOverrides,
    ).filter((o) => o.productId.trim().length > 0)

    const row = await this.prisma.upsellPointsRuleSet.create({
      data: {
        tenantId,
        validFrom: body.validFrom ? new Date(body.validFrom) : new Date(),
        enabled: body.enabled ?? current.enabled,
        method: body.method ?? current.method ?? UpsellPointsMethod.AMOUNT,
        pointsPerTndAdded: body.pointsPerTndAdded ?? current.pointsPerTndAdded,
        quantityLevelPoints: quantityLevelsJson as Prisma.InputJsonValue,
        quantityProductOverrides: quantityProductOverrides as Prisma.InputJsonValue,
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
          method: row.method,
          validateOn: row.validateOn,
          earningRoles,
          allowManagerAdjust: row.allowManagerAdjust,
          pointsPerTndAdded: row.pointsPerTndAdded,
          quantityLevelPoints: quantityLevelsJson,
          quantityProductOverrides,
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
      method: (row.method ?? UpsellPointsMethod.AMOUNT) as 'AMOUNT' | 'QUANTITY',
      pointsPerTndAdded: row.pointsPerTndAdded,
      quantityLevelPoints: parseQuantityLevels(row.quantityLevelPoints),
      extraUnitPoints: parseExtraUnitPoints(row.quantityLevelPoints),
      quantityProductOverrides: parseQuantityOverrides(row.quantityProductOverrides),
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
        method: rules.method ?? UpsellPointsMethod.AMOUNT,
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
        method: rules.method ?? UpsellPointsMethod.AMOUNT,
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
      method: scored.breakdown.method,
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
        isFree: true,
      },
    })
    if (!order) return
    if (order.isFree) return { created: 0, skipped: 'free' as const }
    if (!order.confirmedAt) return { created: 0, skipped: 'unconfirmed' as const }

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

    const breakdown = {
      ...scored.breakdown,
      ruleSetId: rules.id,
    }
    await this.prisma.order.update({
      where: { id: args.orderId },
      data: { upsellPointsBreakdown: breakdown as Prisma.InputJsonValue },
    })

    const earnLines = scored.lines.filter((l) => l.points > 0 || l.kind === 'DOWN_SELL')
    if (!earnLines.length) return { created: 0, totalPoints: scored.totalPoints }

    await this.prisma.upsellPointLedger.createMany({
      data: earnLines.map((l) => ({
        tenantId: args.tenantId,
        orderId: args.orderId,
        agentUserId: agentId,
        ruleSetId: rules.id,
        kind: l.kind as UpsellPointKind,
        addedValueTnd: new Prisma.Decimal(l.addedValueTnd),
        points: new Prisma.Decimal(l.points),
        status: UpsellPointStatus.PENDING,
        meta: enrichEarnMeta(
          (l.meta ?? undefined) as Record<string, unknown> | undefined,
          confirmed,
          scored.capped,
        ) as Prisma.InputJsonValue,
      })),
    })
    return { created: earnLines.length, totalPoints: scored.totalPoints }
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

  async myHistory(
    tenantId: string,
    agentUserId: string,
    query: { from?: string; to?: string; status?: string } = {},
  ) {
    const rules = await this.getActiveRules(tenantId)
    const range = resolveHistoryRange(query.from, query.to)
    const statusFilter = parseHistoryStatus(query.status)
    const periodWhere: Prisma.UpsellPointLedgerWhereInput = {
      tenantId,
      agentUserId,
      createdAt: { gte: range.start, lt: range.endExclusive },
      kind: { not: UpsellPointKind.DOWN_SELL },
    }
    const listWhere: Prisma.UpsellPointLedgerWhereInput = {
      ...periodWhere,
      ...(statusFilter === 'VALIDATED'
        ? { status: { in: [UpsellPointStatus.VALIDATED, UpsellPointStatus.PAID] } }
        : statusFilter === 'PENDING' || statusFilter === 'CANCELLED'
          ? { status: statusFilter }
          : {}),
    }

    const serialized = this.serializeRules(rules)
    const bonuses = (Array.isArray(serialized.productBonuses)
      ? serialized.productBonuses
      : []) as ProductBonusRule[]
    const bonusProductIds = bonuses
      .map((bonus) => bonus.productId)
      .filter((id): id is string => Boolean(id))

    const [validated, pending, cancelled, addOrders, confirmedOrders, rows, productRows] =
      await Promise.all([
        this.prisma.upsellPointLedger.aggregate({
          where: {
            ...periodWhere,
            status: { in: [UpsellPointStatus.VALIDATED, UpsellPointStatus.PAID] },
          },
          _sum: { points: true },
        }),
        this.prisma.upsellPointLedger.aggregate({
          where: { ...periodWhere, status: UpsellPointStatus.PENDING },
          _sum: { points: true },
        }),
        this.prisma.upsellPointLedger.aggregate({
          where: { ...periodWhere, status: UpsellPointStatus.CANCELLED },
          _sum: { points: true },
        }),
        this.prisma.upsellPointLedger.groupBy({
          by: ['orderId'],
          where: { ...periodWhere, points: { gt: 0 } },
        }),
        this.prisma.order.count({
          where: {
            tenantId,
            sellChangeAgentId: agentUserId,
            confirmedAt: { gte: range.start, lt: range.endExclusive },
          },
        }),
        this.prisma.upsellPointLedger.findMany({
          where: listWhere,
          orderBy: { createdAt: 'desc' },
          take: 500,
          include: {
            order: {
              select: { id: true, externalNumber: true, status: true, lines: true },
            },
          },
        }),
        bonusProductIds.length
          ? this.prisma.product.findMany({
              where: { tenantId, id: { in: bonusProductIds } },
              select: { id: true, title: true },
            })
          : Promise.resolve([] as Array<{ id: string; title: string }>),
      ])

    const titles = new Map(productRows.map((p) => [p.id, p.title]))
    const tnd = Number(rules.tndPerPoint)
    const validatedPoints = Number(validated._sum.points ?? 0)
    const pendingPoints = Number(pending._sum.points ?? 0)
    const cancelledPoints = Number(cancelled._sum.points ?? 0)
    const ordersWithAdd = addOrders.length
    const addRate =
      confirmedOrders > 0 ? Math.round((ordersWithAdd / confirmedOrders) * 1000) / 10 : 0
    const levels = parseQuantityLevels(rules.quantityLevelPoints)
    const extra = parseExtraUnitPoints(rules.quantityLevelPoints)

    return {
      from: range.from,
      to: range.to,
      tndPerPoint: tnd,
      convertedValidatedTnd: validatedPoints * tnd,
      kpis: {
        validatedPoints,
        pendingPoints,
        cancelledPoints,
        ordersWithAdd,
        confirmedOrders,
        addRate,
      },
      rules: {
        enabled: serialized.enabled,
        method: serialized.method,
        pointsPerTndAdded: serialized.pointsPerTndAdded,
        quantityLevelPoints: levels,
        extraUnitPoints: extra,
        quantitySteps: quantitySteps(levels, extra),
        hasProductOverrides: serialized.quantityProductOverrides.length > 0,
        fixedPointsQuantityUpsell: serialized.fixedPointsQuantityUpsell,
        fixedPointsCrossSell: serialized.fixedPointsCrossSell,
        fixedPointsUpgrade: serialized.fixedPointsUpgrade,
        productBonuses: bonuses.map((bonus) => ({
          ...bonus,
          title: bonus.productId ? (titles.get(bonus.productId) ?? null) : null,
        })),
        tndPerPoint: tnd,
        validateOn: serialized.validateOn,
      },
      rows: rows.map((r) => {
        const lines = (Array.isArray(r.order.lines) ? r.order.lines : []) as SellLine[]
        return {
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
          ajout: describeLedgerAjout({
            kind: r.kind,
            addedValueTnd: Number(r.addedValueTnd),
            meta: r.meta,
            lines,
          }),
        }
      }),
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
      orderBy: [{ priority: 'asc' }, { sortOrder: 'asc' }],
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
      kind?: string
      replaceLine?: boolean
      priority?: number
      sourceVariantId?: string | null
      boutiqueId?: string | null
      discountTnd?: unknown
      discountPct?: unknown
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
        kind: o.kind ?? 'COMPLEMENT',
        replaceLine: o.replaceLine ?? false,
        priority: o.priority ?? 100,
        sourceVariantId: o.sourceVariantId ?? null,
        boutiqueId: o.boutiqueId ?? null,
        discountTnd: o.discountTnd != null ? Number(o.discountTnd) : null,
        discountPct: o.discountPct != null ? Number(o.discountPct) : null,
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
      kind?: 'COMPLEMENT' | 'BUNDLE_UPGRADE' | 'BIGGER_PACK' | 'FBT'
      boutiqueId?: string | null
      discountTnd?: number | null
      discountPct?: number | null
      replaceLine?: boolean
      priority?: number
      sourceVariantId?: string | null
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
        kind: body.kind ?? 'COMPLEMENT',
        boutiqueId: body.boutiqueId ?? null,
        discountTnd: body.discountTnd ?? null,
        discountPct: body.discountPct ?? null,
        replaceLine: body.replaceLine ?? body.kind === 'BUNDLE_UPGRADE',
        priority: body.priority ?? 100,
        sourceVariantId: body.sourceVariantId ?? null,
      },
      update: {
        label: body.label ?? null,
        sortOrder: body.sortOrder ?? 0,
        active: body.active ?? true,
        ...(body.kind ? { kind: body.kind } : {}),
        ...(body.boutiqueId !== undefined ? { boutiqueId: body.boutiqueId } : {}),
        ...(body.discountTnd !== undefined ? { discountTnd: body.discountTnd } : {}),
        ...(body.discountPct !== undefined ? { discountPct: body.discountPct } : {}),
        ...(body.replaceLine !== undefined ? { replaceLine: body.replaceLine } : {}),
        ...(body.priority !== undefined ? { priority: body.priority } : {}),
        ...(body.sourceVariantId !== undefined ? { sourceVariantId: body.sourceVariantId } : {}),
      },
    })
  }

  async recordOfferEvent(
    tenantId: string,
    args: {
      orderId: string
      agentUserId: string
      outcome: 'PROPOSED' | 'ACCEPTED' | 'REFUSED'
      kind?: 'COMPLEMENT' | 'BUNDLE_UPGRADE' | 'BIGGER_PACK' | 'FBT'
      offerId?: string | null
      sourceVariantId?: string | null
      resultVariantId?: string | null
      priceBefore?: number | null
      priceAfter?: number | null
    },
  ) {
    let kind = args.kind
    if (!kind && args.offerId) {
      const o = await this.prisma.productUpsellOffer.findFirst({
        where: { id: args.offerId, tenantId },
        select: { kind: true },
      })
      kind = o?.kind
    }
    return this.prisma.upsellOfferEvent.create({
      data: {
        tenantId,
        orderId: args.orderId,
        offerId: args.offerId ?? null,
        kind: kind ?? 'COMPLEMENT',
        agentUserId: args.agentUserId,
        outcome: args.outcome,
        sourceVariantId: args.sourceVariantId ?? null,
        resultVariantId: args.resultVariantId ?? null,
        priceBefore: args.priceBefore ?? null,
        priceAfter: args.priceAfter ?? null,
      },
    })
  }

  /**
   * Suggestions for confirmation: curated rules + packs containing cart variants + FBT.
   */
  async suggestionsForOrder(tenantId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: { lines: true, boutiqueId: true },
    })
    if (!order) return { items: [] as const }

    const lines = (Array.isArray(order.lines) ? order.lines : []) as Array<{
      variantId?: string | null
      productId?: string | null
      unitPrice?: number
      quantity?: number
      title?: string
    }>
    const productIds = [...new Set(lines.map((l) => l.productId).filter(Boolean))] as string[]
    const variantIds = [...new Set(lines.map((l) => l.variantId).filter(Boolean))] as string[]
    const cartPrices = new Map(lines.map((l) => [l.variantId ?? '', Number(l.unitPrice ?? 0)]))

    const curated = productIds.length
      ? await this.prisma.productUpsellOffer.findMany({
          where: {
            tenantId,
            active: true,
            sourceProductId: { in: productIds },
            OR: [{ boutiqueId: null }, ...(order.boutiqueId ? [{ boutiqueId: order.boutiqueId }] : [])],
          },
          orderBy: [{ priority: 'asc' }, { sortOrder: 'asc' }],
        })
      : []

    const containing =
      variantIds.length > 0
        ? await this.prisma.bundleComponent.findMany({
            where: { componentVariantId: { in: variantIds } },
            include: {
              bundleVariant: {
                select: {
                  id: true,
                  title: true,
                  price: true,
                  isBundle: true,
                  productId: true,
                  product: { select: { title: true, status: true } },
                },
              },
            },
          })
        : []

    const upgradeItems = containing
      .filter((c) => c.bundleVariant.isBundle && c.bundleVariant.product.status === 'ACTIVE')
      .filter((c) => !variantIds.includes(c.bundleVariant.id))
      .map((c) => {
        const srcPrice = cartPrices.get(c.componentVariantId) ?? 0
        const packPrice = Number(c.bundleVariant.price)
        const delta = Math.max(0, Math.round((packPrice - srcPrice) * 1000) / 1000)
        return {
          id: `auto-upgrade:${c.bundleVariant.id}:${c.componentVariantId}`,
          kind: 'BUNDLE_UPGRADE' as const,
          offerId: null as string | null,
          replaceLine: true,
          sourceVariantId: c.componentVariantId,
          offerVariantId: c.bundleVariant.id,
          label: `+${c.qty} → ${c.bundleVariant.title || c.bundleVariant.product.title}`,
          deltaPrice: delta,
          unitPrice: packPrice,
          priority: 50,
        }
      })

    const enriched = await this.enrichOffers(tenantId, curated)
    const ruleItems = enriched.map((o, i) => {
      const full = curated[i]!
      return {
        id: o.id,
        kind: full.kind,
        offerId: o.id,
        replaceLine: full.replaceLine,
        sourceVariantId: full.sourceVariantId,
        offerVariantId: o.offerVariantId,
        label: o.label,
        deltaPrice: null as number | null,
        unitPrice: o.variant?.unitPrice ?? null,
        priority: full.priority,
        variant: o.variant,
        sourceProductTitle: o.sourceProductTitle,
      }
    })

    const fbt = await this.frequentlyBoughtTogether(tenantId, variantIds, 5)

    return {
      items: [...upgradeItems, ...ruleItems, ...fbt].sort((a, b) => a.priority - b.priority),
    }
  }

  /** Simple co-purchase: variants often on same confirmed order in last 90 days. */
  async frequentlyBoughtTogether(tenantId: string, variantIds: string[], limit = 5) {
    if (!variantIds.length) return []
    const since = new Date(Date.now() - 90 * 86_400_000)
    const orders = await this.prisma.order.findMany({
      where: {
        tenantId,
        status: {
          in: [
            OrderStatus.CONFIRMED,
            OrderStatus.PACKING,
            OrderStatus.READY_TO_SHIP,
            OrderStatus.SHIPPED,
            OrderStatus.DELIVERED,
            OrderStatus.PAID,
          ],
        },
        confirmedAt: { gte: since },
      },
      select: { lines: true },
      take: 2000,
      orderBy: { confirmedAt: 'desc' },
    })
    const counts = new Map<string, number>()
    const seed = new Set(variantIds)
    for (const o of orders) {
      const ids = new Set<string>()
      if (!Array.isArray(o.lines)) continue
      for (const raw of o.lines) {
        const l = raw as { variantId?: string | null }
        if (l.variantId) ids.add(l.variantId)
      }
      const hit = [...ids].some((id) => seed.has(id))
      if (!hit) continue
      for (const id of ids) {
        if (seed.has(id)) continue
        counts.set(id, (counts.get(id) ?? 0) + 1)
      }
    }
    const top = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([id]) => id)
    if (!top.length) return []
    const variants = await this.prisma.variant.findMany({
      where: { tenantId, id: { in: top } },
      select: {
        id: true,
        title: true,
        price: true,
        product: { select: { title: true, imageUrl: true } },
        imageUrl: true,
      },
    })
    return variants.map((v) => ({
      id: `fbt:${v.id}`,
      kind: 'FBT' as const,
      offerId: null as string | null,
      replaceLine: false,
      sourceVariantId: variantIds[0] ?? null,
      offerVariantId: v.id,
      label: v.product.title + (v.title ? ` — ${v.title}` : ''),
      deltaPrice: null as number | null,
      unitPrice: Number(v.price),
      priority: 200,
      variant: {
        id: v.id,
        title: v.product.title + (v.title ? ` — ${v.title}` : ''),
        unitPrice: Number(v.price),
        imageUrl: v.imageUrl || v.product.imageUrl || null,
      },
    }))
  }

  async offerAnalytics(tenantId: string, opts?: { from?: Date; to?: Date }) {
    const from = opts?.from ?? new Date(Date.now() - 30 * 86_400_000)
    const to = opts?.to ?? new Date()
    const events = await this.prisma.upsellOfferEvent.groupBy({
      by: ['agentUserId', 'kind', 'outcome'],
      where: { tenantId, createdAt: { gte: from, lte: to } },
      _count: { _all: true },
    })
    const packs = await this.prisma.variant.findMany({
      where: { tenantId, isBundle: true },
      select: {
        id: true,
        title: true,
        price: true,
        product: { select: { title: true } },
        bundleComponents: {
          select: {
            componentVariantId: true,
            qty: true,
            componentVariant: { select: { costPrice: true } },
          },
        },
        packTemplate: {
          select: {
            stocks: { select: { qtyParcels: true, qtyReserved: true } },
          },
        },
      },
      take: 200,
    })
    const componentIds = [
      ...new Set(packs.flatMap((p) => p.bundleComponents.map((c) => c.componentVariantId))),
    ]
    const levels =
      componentIds.length > 0
        ? await this.prisma.inventoryLevel.findMany({
            where: {
              variantId: { in: componentIds },
              warehouse: { tenantId, archivedAt: null },
              ...NOT_HELD_LEVEL,
            },
            select: { variantId: true, onHand: true, reserved: true },
          })
        : []
    const freeByVariant = new Map<string, number>()
    for (const l of levels) {
      freeByVariant.set(
        l.variantId,
        (freeByVariant.get(l.variantId) ?? 0) + Math.max(0, l.onHand - l.reserved),
      )
    }
    const soldByPack = new Map<string, { qty: number; tnd: number }>()
    const orders = await this.prisma.order.findMany({
      where: {
        tenantId,
        createdAt: { gte: from, lte: to },
        cancelled: false,
      },
      select: { lines: true },
      take: 4000,
    })
    for (const o of orders) {
      const lines = Array.isArray(o.lines) ? o.lines : []
      for (const raw of lines) {
        const l = raw as {
          variantId?: string | null
          quantity?: number
          unitPrice?: number
          isBundle?: boolean
        }
        if (!l.variantId || !l.isBundle || !l.quantity) continue
        const prev = soldByPack.get(l.variantId) ?? { qty: 0, tnd: 0 }
        prev.qty += l.quantity
        prev.tnd += l.quantity * Number(l.unitPrice ?? 0)
        soldByPack.set(l.variantId, prev)
      }
    }
    return {
      events,
      packs: packs.map((p) => {
        const cost = p.bundleComponents.reduce(
          (s, c) => s + Number(c.componentVariant.costPrice ?? 0) * c.qty,
          0,
        )
        const prepackFree = (p.packTemplate?.stocks ?? []).reduce(
          (s, x) => s + Math.max(0, x.qtyParcels - x.qtyReserved),
          0,
        )
        let buildable = Number.POSITIVE_INFINITY
        for (const c of p.bundleComponents) {
          const free = freeByVariant.get(c.componentVariantId) ?? 0
          buildable = Math.min(buildable, Math.floor(free / Math.max(1, c.qty)))
        }
        if (!Number.isFinite(buildable) || p.bundleComponents.length === 0) buildable = 0
        const sold = soldByPack.get(p.id) ?? { qty: 0, tnd: 0 }
        return {
          id: p.id,
          title: p.title || p.product.title,
          price: Number(p.price),
          margin: Math.round((Number(p.price) - cost) * 1000) / 1000,
          prepackFree,
          buildable,
          soldQty: sold.qty,
          soldTnd: Math.round(sold.tnd * 1000) / 1000,
        }
      }),
    }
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
