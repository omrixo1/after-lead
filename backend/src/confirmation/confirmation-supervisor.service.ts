import { Inject, Injectable, NotFoundException, forwardRef } from '@nestjs/common'
import {
  AgentPresenceStatus,
  ConfirmationLockKind,
  MembershipRole,
  OrderStatus,
  Prisma,
  UpsellPointStatus,
} from '@prisma/client'
import {
  computeAgentPeriodMetrics,
  computeAht,
  countDeltaPct,
  deliveryRatePct,
  isCountedAgentConfirmation,
  LOCK_STALE_MS,
  ordersPerHour,
  rateDeltaPoints,
  sessionSpans,
  type AgentAttemptEvent,
  type SessionLogInput,
} from '@afterlead/shared'

import { apiMessage } from '../common/api-text'
import { formatOrderRef } from '../common/format-order-ref'
import { PrismaService } from '../prisma/prisma.service'
import { DEFAULT_DASHBOARD_TZ, resolvePeriod, resolveQueryPeriod } from '../dashboard/dashboard.service'
import { sanitizePermissionKeys } from '../team/permissions'
import { AgentScoreService } from './agent-score.service'
import { ConfirmationClaimService } from './confirmation-claim.service'
import { ConfirmationQueueEventsService } from './confirmation-queue-events.service'
import { ConfirmationService } from './confirmation.service'
import { slaMsFromHours } from './confirmation.types'
import { recordLockRelease } from './confirmation-lock'

const CONFIRMATION_PERMS = new Set(['confirmation.view', 'confirmation.view_assigned', 'confirmation.act'])
const DELIVERED_STATUSES = new Set<OrderStatus>([
  OrderStatus.DELIVERED,
  OrderStatus.PAID,
  OrderStatus.PARTIALLY_DELIVERED,
])

export type SupervisorBoardQuery = {
  from?: string
  to?: string
  agentIds?: string[]
  teamId?: string
  status?: string
}

type AttemptRow = {
  agentUserId: string
  orderId: string
  outcome: string
  nextStatus: OrderStatus | null
  createdAt: Date
  order: {
    id: string
    boutiqueId: string | null
    status: OrderStatus
    externalNumber: string | null
    customerName: string
  }
}

@Injectable()
export class ConfirmationSupervisorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly claim: ConfirmationClaimService,
    @Inject(forwardRef(() => ConfirmationService))
    private readonly confirmation: ConfirmationService,
    private readonly queueEvents: ConfirmationQueueEventsService,
    private readonly agentScores: AgentScoreService,
  ) {}

  async board(tenantId: string, boutiqueIds?: string[], query?: SupervisorBoardQuery) {
    await this.claim.releaseExpired()
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000)
    const hourAhead = new Date(Date.now() + 60 * 60 * 1000)
    const now = new Date()
    const nowMs = now.getTime()
    const settings = await this.confirmation.getSettings(tenantId)
    const timeZone = settings.timezone?.trim() || DEFAULT_DASHBOARD_TZ
    const implicitPauseMs = Math.max(5, settings.inactiveAfterMinutes ?? 20) * 60_000
    const period =
      query?.from && query?.to
        ? resolveQueryPeriod('custom', query.from, query.to, now, timeZone)
        : resolvePeriod('today', null, null, now, timeZone)
    const slaCut = new Date(nowMs - slaMsFromHours(settings.slaHours))
    const boutiqueFilter: Prisma.OrderWhereInput = boutiqueIds ? { boutiqueId: { in: boutiqueIds } } : {}

    const [members, workTeams, presence, locks, attempts, statusLogs, scoreRows, upsellRows] =
      await Promise.all([
        this.prisma.membership.findMany({
          where: { tenantId, disabledAt: null },
          include: { user: { select: { id: true, fullName: true, email: true, phone: true } } },
        }),
        this.prisma.workTeam.findMany({
          where: { tenantId },
          include: { members: { select: { userId: true } } },
        }),
        this.prisma.agentPresence.findMany({ where: { tenantId } }),
        this.prisma.confirmationLock.findMany({
          where: {
            tenantId,
            kind: ConfirmationLockKind.CURRENT,
            expiresAt: { gt: now },
            ...(boutiqueIds ? { order: { boutiqueId: { in: boutiqueIds } } } : {}),
          },
          include: { order: { select: { id: true, externalNumber: true, customerName: true } } },
        }),
        this.prisma.confirmationAttempt.findMany({
          where: {
            tenantId,
            undoneAt: null,
            createdAt: { gte: period.prevFrom, lt: period.to },
            ...(boutiqueIds ? { order: { boutiqueId: { in: boutiqueIds } } } : {}),
          },
          select: {
            agentUserId: true,
            orderId: true,
            outcome: true,
            nextStatus: true,
            createdAt: true,
            order: {
              select: {
                id: true,
                boutiqueId: true,
                status: true,
                externalNumber: true,
                customerName: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        }),
        this.prisma.agentStatusLog.findMany({
          where: {
            tenantId,
            startedAt: { lt: period.to },
            OR: [{ endedAt: null }, { endedAt: { gt: period.prevFrom } }],
          },
        }),
        this.agentScores.listScores(tenantId).catch(() => []),
        this.prisma.upsellPointLedger.groupBy({
          by: ['agentUserId'],
          where: {
            tenantId,
            status: { not: UpsellPointStatus.CANCELLED },
            createdAt: { gte: period.from, lt: period.to },
            ...(boutiqueIds ? { order: { boutiqueId: { in: boutiqueIds } } } : {}),
          },
          _sum: { points: true },
        }),
      ])

    const confirmUsers = new Set<string>()
    const teamByUser = new Map<string, string[]>()
    for (const team of workTeams) {
      const perms = sanitizePermissionKeys(team.permissions)
      const takesCalls = perms.some((key) => CONFIRMATION_PERMS.has(key))
      for (const member of team.members) {
        const list = teamByUser.get(member.userId) ?? []
        list.push(team.id)
        teamByUser.set(member.userId, list)
        if (takesCalls) confirmUsers.add(member.userId)
      }
    }

    const presenceByUser = new Map(presence.map((p) => [p.userId, p]))
    const lockByAgent = new Map(locks.map((l) => [l.agentUserId, l]))
    const scoreByUser = new Map(scoreRows.map((s) => [s.userId, s]))
    const upsellByUser = new Map(upsellRows.map((r) => [r.agentUserId, Number(r._sum.points ?? 0)]))
    const feeRows = await this.prisma.orderStatusHistory.findMany({
      where: {
        enteredAt: { gte: period.from, lt: period.to },
        reasonCode: { in: ['shippingFeeChanged', 'shippingFeeChangedNote'] },
        actorUserId: { not: null },
        order: { tenantId, ...boutiqueFilter },
      },
      select: { actorUserId: true, orderId: true, reasonParams: true },
    })
    const waivedByUser = new Map<string, { orders: Set<string>; amount: number }>()
    for (const row of feeRows) {
      if (!row.actorUserId) continue
      const params = (row.reasonParams ?? {}) as { from?: string; to?: string }
      const from = Number(String(params.from ?? '').replace(/\s/g, '').replace(',', '.'))
      const to = Number(String(params.to ?? '').replace(/\s/g, '').replace(',', '.'))
      if (!Number.isFinite(from) || !Number.isFinite(to) || to + 0.0005 >= from) continue
      let bucket = waivedByUser.get(row.actorUserId)
      if (!bucket) {
        bucket = { orders: new Set(), amount: 0 }
        waivedByUser.set(row.actorUserId, bucket)
      }
      bucket.orders.add(row.orderId)
      bucket.amount = Math.round((bucket.amount + (from - to)) * 1000) / 1000
    }

    const attemptsByAgent = groupAttempts(attempts)
    const logsByUser = groupLogs(statusLogs)
    const heartbeatByUser = new Map(presence.map((p) => [p.userId, p.updatedAt.getTime()]))

    const handledInPeriod = new Set<string>()
    for (const row of attempts) {
      if (row.createdAt >= period.from && row.createdAt < period.to) handledInPeriod.add(row.agentUserId)
    }

    const eligible = members.filter((m) => {
      const handled = handledInPeriod.has(m.userId)
      if (m.role === MembershipRole.OWNER) return handled
      if (m.role === MembershipRole.AGENT) return true
      return confirmUsers.has(m.userId) || handled
    })

    const hourAttempts = await this.prisma.confirmationAttempt.groupBy({
      by: ['agentUserId'],
      where: { tenantId, undoneAt: null, createdAt: { gte: hourAgo } },
      _count: { _all: true },
    })
    const hourMap = new Map(hourAttempts.map((a) => [a.agentUserId, a._count._all]))

    const built = eligible.map((m) => {
      const p = presenceByUser.get(m.userId)
      const lock = lockByAgent.get(m.userId)
      const currentAttempts = (attemptsByAgent.get(m.userId) ?? []).filter(
        (a) => a.createdAt >= period.from && a.createdAt < period.to,
      )
      const prevAttempts = (attemptsByAgent.get(m.userId) ?? []).filter(
        (a) => a.createdAt >= period.prevFrom && a.createdAt < period.prevTo,
      )
      const logs = logsByUser.get(m.userId) ?? []
      const heartbeat = heartbeatByUser.get(m.userId) ?? null
      const metrics = computeAgentPeriodMetrics(toEvents(currentAttempts), logs, {
        timeZone,
        implicitPauseMs,
        periodFromMs: period.from.getTime(),
        periodToMs: period.to.getTime(),
        nowMs,
        lastHeartbeatMs: heartbeat,
      })
      const prevMetrics = computeAgentPeriodMetrics(toEvents(prevAttempts), logs, {
        timeZone,
        implicitPauseMs,
        periodFromMs: period.prevFrom.getTime(),
        periodToMs: period.prevTo.getTime(),
        nowMs: Math.min(nowMs, period.prevTo.getTime()),
        lastHeartbeatMs: heartbeat,
      })
      const confirmedOrders = lastConfirmedOrders(currentAttempts)
      const delivered = confirmedOrders.filter((o) => DELIVERED_STATUSES.has(o.status)).length
      const score = scoreByUser.get(m.userId)
      return {
        userId: m.userId,
        name: m.user.fullName?.trim() || m.user.email || m.user.phone || '',
        role: m.role,
        teamIds: teamByUser.get(m.userId) ?? [],
        status: p?.status ?? AgentPresenceStatus.OFFLINE,
        pauseReason: p?.pauseReason ?? null,
        since: p?.since?.toISOString() ?? null,
        currentOrder: lock
          ? {
              id: lock.order.id,
              externalNumber: lock.order.externalNumber,
              customerName: lock.order.customerName,
              lockedAt: lock.createdAt.toISOString(),
              sinceMs: nowMs - lock.createdAt.getTime(),
            }
          : null,
        processedToday: metrics.treated,
        confirmedToday: metrics.confirmed,
        handled: metrics.handled,
        confirmationRate: metrics.confirmationRate,
        ahtMs: metrics.ahtMs,
        avgHandleTimeMs: metrics.ahtMs,
        callsPerHour: metrics.ordersPerHour,
        ordersPerHour: metrics.ordersPerHour,
        pauseMsToday: metrics.pauseMs,
        onlineMsToday: metrics.onlineMs,
        offlineMsToday: metrics.offlineMs,
        idleMsToday: metrics.idleMs,
        deliveryRate: deliveryRatePct(delivered, metrics.confirmed),
        deliveredCount: delivered,
        upsellPoints: upsellByUser.get(m.userId) ?? 0,
        waivedOrderCount: waivedByUser.get(m.userId)?.orders.size ?? 0,
        waivedAmount: waivedByUser.get(m.userId)?.amount ?? 0,
        agentTier: score?.effectiveTier ?? 'N',
        tierPinned: score?.pinnedTier != null,
        agentScore: metrics.handled >= 10 ? (score?.score ?? null) : null,
        scoreTrend: metrics.handled >= 10 ? (score?.trend ?? null) : null,
        scoreWindowDays: score?.windowDays ?? null,
        lastHourAttempts: hourMap.get(m.userId) ?? 0,
        prev: prevMetrics,
      }
    })

    const agentFilter = new Set((query?.agentIds ?? []).filter(Boolean))
    const statusFilter = query?.status?.trim().toUpperCase()
    const teamFilter = query?.teamId?.trim()
    const filtered = built.filter((a) => {
      if (agentFilter.size && !agentFilter.has(a.userId)) return false
      if (teamFilter && !a.teamIds.includes(teamFilter)) return false
      if (statusFilter && a.status !== statusFilter) return false
      return true
    })

    const teamNow = rollupTeam(filtered, attempts, period.from, period.to, {
      timeZone,
      implicitPauseMs,
      logsByUser,
      heartbeatByUser,
      nowMs,
    })
    const teamPrev = rollupTeam(filtered, attempts, period.prevFrom, period.prevTo, {
      timeZone,
      implicitPauseMs,
      logsByUser,
      heartbeatByUser,
      nowMs: Math.min(nowMs, period.prevTo.getTime()),
    })

    const lockedIds = locks.map((l) => l.orderId)
    const pendingWhere: Prisma.OrderWhereInput = {
      tenantId,
      isCod: true,
      unreachableAt: null,
      needsReviewAt: null,
      ...boutiqueFilter,
      OR: [
        { status: OrderStatus.PENDING },
        { status: OrderStatus.POSTPONED, callbackAt: { lte: now } },
      ],
      ...(lockedIds.length ? { id: { notIn: lockedIds } } : {}),
    }

    const [pending, awaitingStock, callbacksDueNow, callbacksNextHour, slaBreaches, oldest, needsReview] =
      await Promise.all([
        this.prisma.order.count({ where: pendingWhere }),
        this.prisma.order.count({
          where: {
            tenantId,
            isCod: true,
            unreachableAt: null,
            status: OrderStatus.AWAITING_STOCK,
            ...boutiqueFilter,
          },
        }),
        this.prisma.order.count({
          where: {
            tenantId,
            isCod: true,
            unreachableAt: null,
            needsReviewAt: null,
            status: OrderStatus.POSTPONED,
            callbackAt: { lte: now },
            ...boutiqueFilter,
          },
        }),
        this.prisma.order.count({
          where: {
            tenantId,
            isCod: true,
            unreachableAt: null,
            needsReviewAt: null,
            status: OrderStatus.POSTPONED,
            callbackAt: { gt: now, lte: hourAhead },
            ...boutiqueFilter,
          },
        }),
        this.prisma.order.count({
          where: {
            tenantId,
            isCod: true,
            unreachableAt: null,
            needsReviewAt: null,
            status: OrderStatus.PENDING,
            createdAt: { lte: slaCut },
            ...boutiqueFilter,
          },
        }),
        this.prisma.order.findFirst({
          where: pendingWhere,
          orderBy: { createdAt: 'asc' },
          select: { createdAt: true },
        }),
        this.prisma.order.count({
          where: {
            tenantId,
            isCod: true,
            needsReviewAt: { not: null },
            status: { not: OrderStatus.CANCELLED },
            ...boutiqueFilter,
          },
        }),
      ])

    const onlineCount = filtered.filter((a) => a.status === AgentPresenceStatus.ONLINE).length
    const teamRatePerHour = teamNow.ordersPerHour || onlineCount || 0
    const etaMinutes = teamRatePerHour > 0 ? Math.ceil((pending / teamRatePerHour) * 60) : null

    const alerts: Array<{
      type: string
      message: string
      messageCode?: string
      messageParams?: Record<string, string | number>
      agentUserId?: string
      orderId?: string
      lockedAt?: string
    }> = []
    for (const a of filtered) {
      if (a.currentOrder && a.currentOrder.sinceMs > LOCK_STALE_MS) {
        alerts.push({
          type: 'lock_stale',
          agentUserId: a.userId,
          orderId: a.currentOrder.id,
          lockedAt: a.currentOrder.lockedAt,
          ...apiMessage('confirmation.alertLockStale', {
            name: a.name,
            orderRef: formatOrderRef(a.currentOrder.externalNumber, a.currentOrder.id),
          }),
        })
      }
      if (
        a.status === AgentPresenceStatus.ONLINE &&
        !a.currentOrder &&
        pending > 0 &&
        a.lastHourAttempts === 0
      ) {
        alerts.push({
          type: 'agent_idle',
          agentUserId: a.userId,
          ...apiMessage('confirmation.alertAgentIdle', { name: a.name }),
        })
      }
    }
    if (slaBreaches > 5) {
      alerts.push({
        type: 'sla_growing',
        ...apiMessage('confirmation.alertSlaGrowing', { count: slaBreaches }),
      })
    }
    const dual = await this.dualHandledOrders(tenantId, 24)
    for (const row of dual.orders.slice(0, 8)) {
      alerts.push({
        type: 'dual_handled',
        orderId: row.orderId,
        ...apiMessage('confirmation.alertDualHandled', {
          orderRef: row.orderRef,
          agents: row.agents.map((a) => a.name).join(', '),
        }),
      })
    }

    return {
      agents: filtered.map(({ prev: _prev, lastHourAttempts: _h, teamIds: _t, ...row }) => row),
      kpis: {
        treated: teamNow.treated,
        confirmed: teamNow.confirmed,
        confirmationRate: teamNow.confirmationRate,
        ahtMs: teamNow.ahtMs,
        ordersPerHour: teamNow.ordersPerHour,
        pending,
        slaBreaches,
        onlineMs: teamNow.onlineMs,
        pauseMs: teamNow.pauseMs,
        idleMs: teamNow.idleMs,
        deltas: {
          treated: countDeltaPct(teamNow.treated, teamPrev.treated),
          confirmationRate: rateDeltaPoints(teamNow.confirmationRate, teamPrev.confirmationRate),
          ahtMs: countDeltaPct(teamNow.ahtMs ?? 0, teamPrev.ahtMs ?? 0),
          ordersPerHour: countDeltaPct(teamNow.ordersPerHour, teamPrev.ordersPerHour),
        },
      },
      queue: {
        pending,
        awaitingStock,
        callbacksDueNow,
        callbacksNextHour,
        slaBreaches,
        needsReview,
        oldestPendingAgeMs: oldest ? nowMs - oldest.createdAt.getTime() : null,
        etaMinutes,
        onlineAgents: onlineCount,
      },
      filters: {
        agents: eligible.map((m) => ({
          userId: m.userId,
          name: m.user.fullName?.trim() || m.user.email || m.user.phone || '',
        })),
        teams: workTeams.map((t) => ({ id: t.id, name: t.name })),
      },
      alerts,
      at: now.toISOString(),
    }
  }

  /** Read-only: orders touched by 2+ agents on the call screen less than 20 minutes apart. */
  async dualHandledOrders(tenantId: string, hours = 48) {
    const windowHours = Math.min(168, Math.max(1, Math.round(hours)))
    const rows = await this.prisma.$queryRawUnsafe<
      Array<{
        orderId: string
        externalNumber: string | null
        agentUserId: string
        agentName: string | null
        agentEmail: string | null
        outcome: string
        createdAt: Date
      }>
    >(
      `
      WITH events AS (
        SELECT a."orderId",
               a."tenantId",
               a."agentUserId",
               a.outcome,
               a."createdAt"
        FROM "ConfirmationAttempt" a
        WHERE a."tenantId" = $1
          AND a."undoneAt" IS NULL
          AND a."createdAt" >= NOW() - ($2::int * INTERVAL '1 hour')
        UNION ALL
        SELECT h."orderId",
               o."tenantId",
               h."actorUserId",
               COALESCE(h.reason, h."toStatus"::text),
               h."enteredAt"
        FROM "OrderStatusHistory" h
        JOIN "Order" o ON o.id = h."orderId"
        WHERE o."tenantId" = $1
          AND h."actorUserId" IS NOT NULL
          AND h."enteredAt" >= NOW() - ($2::int * INTERVAL '1 hour')
          AND (h."reasonParams"->>'changeSource') = 'queue'
      )
      SELECT e."orderId",
             o."externalNumber",
             e."agentUserId",
             u."fullName" AS "agentName",
             u.email AS "agentEmail",
             e.outcome,
             e."createdAt"
      FROM events e
      JOIN "Order" o ON o.id = e."orderId"
      JOIN "User" u ON u.id = e."agentUserId"
      WHERE EXISTS (
        SELECT 1
        FROM events b
        WHERE b."orderId" = e."orderId"
          AND b."agentUserId" <> e."agentUserId"
          AND ABS(EXTRACT(EPOCH FROM (b."createdAt" - e."createdAt"))) < 20 * 60
      )
      ORDER BY e."orderId", e."createdAt" ASC
      `,
      tenantId,
      windowHours,
    )
    const byOrder = new Map<
      string,
      {
        orderId: string
        orderRef: string
        agents: Array<{ userId: string; name: string; at: string; outcome: string }>
      }
    >()
    for (const row of rows) {
      const name = row.agentName?.trim() || row.agentEmail?.split('@')[0] || row.agentUserId
      const cur = byOrder.get(row.orderId) ?? {
        orderId: row.orderId,
        orderRef: formatOrderRef(row.externalNumber, row.orderId),
        agents: [],
      }
      cur.agents.push({
        userId: row.agentUserId,
        name,
        at: row.createdAt.toISOString(),
        outcome: row.outcome,
      })
      byOrder.set(row.orderId, cur)
    }
    return { hours: windowHours, windowMinutes: 20, orders: [...byOrder.values()] }
  }

  async agentDetail(
    tenantId: string,
    userId: string,
    boutiqueIds: string[] | undefined,
    query?: SupervisorBoardQuery,
  ) {
    const board = await this.board(tenantId, boutiqueIds, { ...query, agentIds: [userId] })
    const agent = board.agents.find((a) => a.userId === userId)
    if (!agent) throw new NotFoundException(apiMessage('confirmation.agentNotFound'))

    const now = new Date()
    const settings = await this.confirmation.getSettings(tenantId)
    const timeZone = settings.timezone?.trim() || DEFAULT_DASHBOARD_TZ
    const implicitPauseMs = Math.max(5, settings.inactiveAfterMinutes ?? 20) * 60_000
    const period =
      query?.from && query?.to
        ? resolveQueryPeriod('custom', query.from, query.to, now, timeZone)
        : resolvePeriod('today', null, null, now, timeZone)

    const [attempts, logs, presence] = await Promise.all([
      this.prisma.confirmationAttempt.findMany({
        where: {
          tenantId,
          agentUserId: userId,
          undoneAt: null,
          createdAt: { gte: period.from, lt: period.to },
          ...(boutiqueIds ? { order: { boutiqueId: { in: boutiqueIds } } } : {}),
        },
        select: {
          agentUserId: true,
          orderId: true,
          outcome: true,
          nextStatus: true,
          createdAt: true,
          order: {
            select: {
              id: true,
              boutiqueId: true,
              status: true,
              externalNumber: true,
              customerName: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.agentStatusLog.findMany({
        where: {
          tenantId,
          userId,
          startedAt: { lt: period.to },
          OR: [{ endedAt: null }, { endedAt: { gt: period.from } }],
        },
      }),
      this.prisma.agentPresence.findUnique({
        where: { tenantId_userId: { tenantId, userId } },
      }),
    ])

    const metrics = computeAgentPeriodMetrics(toEvents(attempts), groupLogs(logs).get(userId) ?? [], {
      timeZone,
      implicitPauseMs,
      periodFromMs: period.from.getTime(),
      periodToMs: period.to.getTime(),
      nowMs: now.getTime(),
      lastHeartbeatMs: presence?.updatedAt.getTime() ?? null,
    })
    const orderById = new Map(attempts.map((a) => [a.orderId, a.order]))
    const outcomes: Record<string, number> = {}
    for (const event of metrics.lastEvents) {
      outcomes[event.outcome] = (outcomes[event.outcome] ?? 0) + 1
    }
    const timeline: Array<{
      kind: 'event' | 'gap'
      at: string
      orderId?: string
      orderRef?: string
      outcome?: string
      durationMs?: number
      idle?: boolean
      reason?: string
    }> = []
    metrics.lastEvents.forEach((event, i) => {
      const order = orderById.get(event.orderId)
      timeline.push({
        kind: 'event',
        at: new Date(event.atMs).toISOString(),
        orderId: event.orderId,
        orderRef: formatOrderRef(order?.externalNumber ?? null, event.orderId),
        outcome: event.outcome,
      })
      const gap = metrics.gaps[i]
      if (gap) {
        timeline.push({
          kind: 'gap',
          at: new Date(gap.fromMs).toISOString(),
          durationMs: gap.durationMs,
          idle: gap.idle,
          reason: gap.reason,
        })
      }
    })

    return {
      agent,
      outcomes,
      timeline,
      orders: metrics.lastEvents.map((event) => {
        const order = orderById.get(event.orderId)
        return {
          id: event.orderId,
          externalNumber: order?.externalNumber ?? null,
          customerName: order?.customerName ?? '',
          status: order?.status ?? null,
          outcome: event.outcome,
          at: new Date(event.atMs).toISOString(),
        }
      }),
    }
  }

  async releaseLock(tenantId: string, orderId: string, releasedByUserId: string) {
    const lock = await this.prisma.confirmationLock.findUnique({ where: { orderId } })
    if (!lock || lock.tenantId !== tenantId) throw new NotFoundException(apiMessage('confirmation.lockNotFound'))
    const actor = await this.prisma.user.findUnique({
      where: { id: releasedByUserId },
      select: { fullName: true, email: true },
    })
    const releasedByName = actor?.fullName?.trim() || actor?.email?.split('@')[0] || 'un superviseur'
    const released = await this.prisma.confirmationLock.findMany({
      where: {
        OR: [
          { orderId },
          ...(lock.phoneNormalized
            ? [
                {
                  tenantId,
                  phoneNormalized: lock.phoneNormalized,
                  agentUserId: lock.agentUserId,
                },
              ]
            : []),
        ],
      },
      select: { orderId: true, agentUserId: true },
    })
    await this.prisma.$transaction(async (tx) => {
      for (const row of released) {
        await recordLockRelease(tx, {
          tenantId,
          orderId: row.orderId,
          previousAgentUserId: row.agentUserId,
          releasedByUserId,
          releasedByName,
          source: 'supervisor',
        })
      }
      await tx.confirmationLock.deleteMany({
        where: {
          OR: [
            { orderId },
            ...(lock.phoneNormalized
              ? [
                  {
                    tenantId,
                    phoneNormalized: lock.phoneNormalized,
                    agentUserId: lock.agentUserId,
                  },
                ]
              : []),
          ],
        },
      })
      if (lock.phoneNormalized) {
        await tx.confirmationPhoneLock.deleteMany({
          where: {
            tenantId,
            phoneNormalized: lock.phoneNormalized,
            agentUserId: lock.agentUserId,
          },
        })
      }
    })
    this.queueEvents.notifyOrderAvailable(tenantId, { orderId, reason: 'lock_released' })
    return { ok: true }
  }

  async forcePresence(
    tenantId: string,
    userId: string,
    status: 'PAUSE' | 'OFFLINE',
    pauseReason?: string,
  ) {
    if (status === 'PAUSE') {
      return this.confirmation.setPresenceStatus(
        tenantId,
        userId,
        AgentPresenceStatus.PAUSE,
        pauseReason,
      )
    }
    return this.confirmation.setPresenceStatus(tenantId, userId, AgentPresenceStatus.OFFLINE)
  }

  async listRules(tenantId: string) {
    return this.prisma.dispatchRule.findMany({
      where: { tenantId },
      orderBy: { sortOrder: 'asc' },
      include: { team: { select: { id: true, name: true } } },
    })
  }

  async upsertRule(
    tenantId: string,
    body: {
      id?: string
      name: string
      sortOrder?: number
      conditions?: Record<string, unknown>
      targetType: 'AGENT' | 'TEAM' | 'POOL'
      targetId?: string | null
      teamId?: string | null
      enabled?: boolean
    },
  ) {
    const conditions = (body.conditions ?? {}) as Prisma.InputJsonValue
    if (body.id) {
      return this.prisma.dispatchRule.update({
        where: { id: body.id },
        data: {
          name: body.name,
          sortOrder: body.sortOrder ?? 0,
          conditions,
          targetType: body.targetType,
          targetId: body.targetId ?? null,
          teamId: body.teamId ?? null,
          enabled: body.enabled !== false,
        },
      })
    }
    return this.prisma.dispatchRule.create({
      data: {
        tenantId,
        name: body.name,
        sortOrder: body.sortOrder ?? 0,
        conditions,
        targetType: body.targetType,
        targetId: body.targetId ?? null,
        teamId: body.teamId ?? null,
        enabled: body.enabled !== false,
      },
    })
  }

  async deleteRule(tenantId: string, id: string) {
    const row = await this.prisma.dispatchRule.findFirst({ where: { id, tenantId } })
    if (!row) throw new NotFoundException(apiMessage('inventory.ruleNotFound'))
    await this.prisma.dispatchRule.delete({ where: { id } })
    return { ok: true }
  }

  async listTeams(tenantId: string) {
    return this.prisma.agentTeam.findMany({
      where: { tenantId },
      include: { members: true },
      orderBy: { name: 'asc' },
    })
  }

  async upsertTeam(
    tenantId: string,
    body: { id?: string; name: string; memberUserIds?: string[] },
  ) {
    if (body.id) {
      const team = await this.prisma.agentTeam.update({
        where: { id: body.id },
        data: { name: body.name },
      })
      if (body.memberUserIds) {
        await this.prisma.agentTeamMember.deleteMany({ where: { teamId: team.id } })
        if (body.memberUserIds.length) {
          await this.prisma.agentTeamMember.createMany({
            data: body.memberUserIds.map((userId) => ({ teamId: team.id, userId })),
          })
        }
      }
      return this.prisma.agentTeam.findUnique({
        where: { id: team.id },
        include: { members: true },
      })
    }
    const team = await this.prisma.agentTeam.create({
      data: {
        tenantId,
        name: body.name,
        members: body.memberUserIds?.length
          ? { create: body.memberUserIds.map((userId) => ({ userId })) }
          : undefined,
      },
      include: { members: true },
    })
    return team
  }
}

function toEvents(rows: AttemptRow[]): AgentAttemptEvent[] {
  return rows.map((row) => ({
    orderId: row.orderId,
    outcome: row.outcome,
    nextStatus: row.nextStatus,
    atMs: row.createdAt.getTime(),
  }))
}

function groupAttempts(rows: AttemptRow[]) {
  const map = new Map<string, AttemptRow[]>()
  for (const row of rows) {
    const list = map.get(row.agentUserId) ?? []
    list.push(row)
    map.set(row.agentUserId, list)
  }
  return map
}

function groupLogs(
  rows: Array<{
    userId: string
    status: AgentPresenceStatus
    startedAt: Date
    endedAt: Date | null
  }>,
) {
  const map = new Map<string, SessionLogInput[]>()
  for (const row of rows) {
    const list = map.get(row.userId) ?? []
    list.push({
      userId: row.userId,
      status: row.status,
      startedAtMs: row.startedAt.getTime(),
      endedAtMs: row.endedAt?.getTime() ?? null,
    })
    map.set(row.userId, list)
  }
  return map
}

function lastConfirmedOrders(rows: AttemptRow[]) {
  const last = new Map<string, AttemptRow>()
  const sorted = [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
  for (const row of sorted) {
    const prev = last.get(row.orderId)
    if (!prev || prev.agentUserId === row.agentUserId) last.set(row.orderId, row)
    else last.set(row.orderId, row)
  }
  // Last change per order for this agent list is already per agent; keep last outcome.
  const byOrder = new Map<string, AttemptRow>()
  for (const row of sorted) byOrder.set(row.orderId, row)
  return [...byOrder.values()]
    .filter((row) => isCountedAgentConfirmation({ outcome: row.outcome, nextStatus: row.nextStatus }))
    .map((row) => row.order)
}

function rollupTeam(
  agents: Array<{ userId: string }>,
  attempts: AttemptRow[],
  from: Date,
  to: Date,
  opts: {
    timeZone: string
    implicitPauseMs: number
    logsByUser: Map<string, SessionLogInput[]>
    heartbeatByUser: Map<string, number>
    nowMs: number
  },
) {
  let treated = 0
  let confirmed = 0
  let onlineMs = 0
  let pauseMs = 0
  let idleMs = 0
  const gaps: number[] = []
  for (const agent of agents) {
    const rows = attempts.filter(
      (a) => a.agentUserId === agent.userId && a.createdAt >= from && a.createdAt < to,
    )
    const metrics = computeAgentPeriodMetrics(toEvents(rows), opts.logsByUser.get(agent.userId) ?? [], {
      timeZone: opts.timeZone,
      implicitPauseMs: opts.implicitPauseMs,
      periodFromMs: from.getTime(),
      periodToMs: to.getTime(),
      nowMs: opts.nowMs,
      lastHeartbeatMs: opts.heartbeatByUser.get(agent.userId) ?? null,
    })
    treated += metrics.treated
    confirmed += metrics.confirmed
    onlineMs += metrics.onlineMs
    pauseMs += metrics.pauseMs
    idleMs += metrics.idleMs
    const spans = sessionSpans(
      opts.logsByUser.get(agent.userId) ?? [],
      from.getTime(),
      to.getTime(),
      opts.nowMs,
      new Map([[agent.userId, opts.heartbeatByUser.get(agent.userId) ?? null]]),
    )
    const aht = computeAht(metrics.lastEvents, {
      timeZone: opts.timeZone,
      implicitPauseMs: opts.implicitPauseMs,
      spans,
    })
    for (const gap of aht.gaps) if (!gap.idle) gaps.push(gap.durationMs)
  }
  const ahtMs = gaps.length ? Math.round(gaps.reduce((s, n) => s + n, 0) / gaps.length) : null
  const confirmationRate = treated ? Math.round((confirmed / treated) * 1000) / 10 : null
  return {
    treated,
    confirmed,
    confirmationRate,
    ahtMs,
    ordersPerHour: ordersPerHour(treated, onlineMs),
    onlineMs,
    pauseMs,
    idleMs,
  }
}
