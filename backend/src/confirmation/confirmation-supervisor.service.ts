import { Inject, Injectable, NotFoundException, forwardRef } from '@nestjs/common'
import {
  AgentPresenceStatus,
  ConfirmationLockKind,
  MembershipRole,
  OrderStatus,
  Prisma,
} from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { formatOrderRef } from '../common/format-order-ref'
import { PrismaService } from '../prisma/prisma.service'
import { DEFAULT_DASHBOARD_TZ, resolvePeriod, resolveQueryPeriod } from '../dashboard/dashboard.service'
import { AgentScoreService } from './agent-score.service'
import { ConfirmationClaimService } from './confirmation-claim.service'
import { ConfirmationQueueEventsService } from './confirmation-queue-events.service'
import { ConfirmationService } from './confirmation.service'
import { LOCK_TTL_MS, slaMsFromHours } from './confirmation.types'
import { confirmationRateFromOutcomes } from '@afterlead/shared'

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

  async board(
    tenantId: string,
    boutiqueIds?: string[],
    range?: { from?: string; to?: string },
  ) {
    await this.claim.releaseExpired()
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000)
    const hourAhead = new Date(Date.now() + 60 * 60 * 1000)
    const now = new Date()
    const settings = await this.confirmation.getSettings(tenantId)
    const timeZone = settings.timezone?.trim() || DEFAULT_DASHBOARD_TZ
    const period =
      range?.from && range?.to
        ? resolveQueryPeriod('custom', range.from, range.to, now, timeZone)
        : resolvePeriod('today', null, null, now, timeZone)
    const dayStart = period.from
    const dayEnd = period.to
    const slaCut = new Date(Date.now() - slaMsFromHours(settings.slaHours))
    const boutiqueFilter: Prisma.OrderWhereInput = boutiqueIds ? { boutiqueId: { in: boutiqueIds } } : {}

    const members = await this.prisma.membership.findMany({
      where: {
        tenantId,
        disabledAt: null,
        role: { in: [MembershipRole.AGENT, MembershipRole.TENANT_ADMIN, MembershipRole.OWNER] },
      },
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true } },
      },
    })

    const presence = await this.prisma.agentPresence.findMany({ where: { tenantId } })
    const presenceByUser = new Map(presence.map((p) => [p.userId, p]))

    const locks = await this.prisma.confirmationLock.findMany({
      where: {
        tenantId,
        kind: ConfirmationLockKind.CURRENT,
        expiresAt: { gt: now },
        ...(boutiqueIds ? { order: { boutiqueId: { in: boutiqueIds } } } : {}),
      },
      include: {
        order: {
          select: { id: true, externalNumber: true, customerName: true },
        },
      },
    })
    const lockByAgent = new Map(locks.map((l) => [l.agentUserId, l]))

    const attemptsToday = await this.prisma.confirmationAttempt.groupBy({
      by: ['agentUserId'],
      where: { tenantId, undoneAt: null, createdAt: { gte: dayStart, lt: dayEnd } },
      _count: { _all: true },
      _avg: { handleTimeMs: true },
    })
    const confirmedToday = await this.prisma.confirmationAttempt.groupBy({
      by: ['agentUserId'],
      where: {
        tenantId,
        undoneAt: null,
        outcome: 'confirmed',
        createdAt: { gte: dayStart, lt: dayEnd },
      },
      _count: { _all: true },
    })
    const outcomesToday = await this.prisma.confirmationAttempt.groupBy({
      by: ['agentUserId', 'outcome'],
      where: { tenantId, undoneAt: null, createdAt: { gte: dayStart, lt: dayEnd } },
      _count: { _all: true },
    })
    const outcomesByAgent = new Map<string, string[]>()
    for (const row of outcomesToday) {
      const list = outcomesByAgent.get(row.agentUserId) ?? []
      for (let i = 0; i < row._count._all; i++) list.push(row.outcome)
      outcomesByAgent.set(row.agentUserId, list)
    }
    const attemptsHour = await this.prisma.confirmationAttempt.groupBy({
      by: ['agentUserId'],
      where: { tenantId, undoneAt: null, createdAt: { gte: hourAgo } },
      _count: { _all: true },
    })

    const statusLogs = await this.prisma.agentStatusLog.findMany({
      where: {
        tenantId,
        startedAt: { lt: dayEnd },
        OR: [{ endedAt: null }, { endedAt: { gt: dayStart } }],
      },
    })
    const pauseMsByUser = new Map<string, number>()
    const onlineMsByUser = new Map<string, number>()
    const offlineMsByUser = new Map<string, number>()
    const rangeEndMs = Math.min(Date.now(), dayEnd.getTime())
    for (const log of statusLogs) {
      const end = Math.min(log.endedAt?.getTime() ?? Date.now(), rangeEndMs)
      const ms = Math.max(0, end - Math.max(log.startedAt.getTime(), dayStart.getTime()))
      if (log.status === AgentPresenceStatus.PAUSE) {
        pauseMsByUser.set(log.userId, (pauseMsByUser.get(log.userId) ?? 0) + ms)
      } else if (log.status === AgentPresenceStatus.ONLINE) {
        onlineMsByUser.set(log.userId, (onlineMsByUser.get(log.userId) ?? 0) + ms)
      } else {
        offlineMsByUser.set(log.userId, (offlineMsByUser.get(log.userId) ?? 0) + ms)
      }
    }

    const processedMap = new Map(attemptsToday.map((a) => [a.agentUserId, a._count._all]))
    const confirmedMap = new Map(confirmedToday.map((a) => [a.agentUserId, a._count._all]))
    const avgHandleMap = new Map(
      attemptsToday.map((a) => [a.agentUserId, a._avg.handleTimeMs ?? null]),
    )
    const hourMap = new Map(attemptsHour.map((a) => [a.agentUserId, a._count._all]))

    const scoreRows = await this.agentScores.listScores(tenantId).catch(() => [])
    const scoreByUser = new Map(scoreRows.map((s) => [s.userId, s]))

    const agents = members.map((m) => {
      const p = presenceByUser.get(m.userId)
      const lock = lockByAgent.get(m.userId)
      const processed = processedMap.get(m.userId) ?? 0
      const confirmed = confirmedMap.get(m.userId) ?? 0
      const score = scoreByUser.get(m.userId)
      return {
        userId: m.userId,
        name: m.user.fullName?.trim() || m.user.email || m.user.phone || '',
        role: m.role,
        status: p?.status ?? AgentPresenceStatus.OFFLINE,
        pauseReason: p?.pauseReason ?? null,
        since: p?.since?.toISOString() ?? null,
        currentOrder: lock
          ? {
              id: lock.order.id,
              externalNumber: lock.order.externalNumber,
              customerName: lock.order.customerName,
              lockedAt: lock.createdAt.toISOString(),
              sinceMs: Date.now() - lock.createdAt.getTime(),
            }
          : null,
        processedToday: processed,
        confirmedToday: confirmed,
        confirmationRate: confirmationRateFromOutcomes(outcomesByAgent.get(m.userId) ?? []),
        avgHandleTimeMs: avgHandleMap.get(m.userId),
        callsPerHour: hourMap.get(m.userId) ?? 0,
        pauseMsToday: pauseMsByUser.get(m.userId) ?? 0,
        onlineMsToday: onlineMsByUser.get(m.userId) ?? 0,
        offlineMsToday: offlineMsByUser.get(m.userId) ?? 0,
        agentTier: score?.effectiveTier ?? 'N',
        tierPinned: score?.pinnedTier != null,
        agentScore: score?.score ?? null,
        deliveryRate: score?.deliveryRate ?? null,
        scoreTrend: score?.trend ?? null,
        scoreWindowDays: score?.windowDays ?? null,
      }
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

    const onlineCount = agents.filter((a) => a.status === AgentPresenceStatus.ONLINE).length
    const teamRatePerHour =
      agents
        .filter((a) => a.status === AgentPresenceStatus.ONLINE)
        .reduce((s, a) => s + Math.max(a.callsPerHour, 1), 0) || onlineCount || 1
    const etaMinutes = teamRatePerHour > 0 ? Math.ceil((pending / teamRatePerHour) * 60) : null

    const alerts: Array<{ type: string; message: string; messageCode?: string; messageParams?: Record<string, string | number> }> = []
    for (const a of agents) {
      if (a.currentOrder && a.currentOrder.sinceMs > LOCK_TTL_MS) {
        alerts.push({
          type: 'lock_stale',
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
        a.callsPerHour === 0
      ) {
        alerts.push({
          type: 'agent_idle',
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

    return {
      agents,
      queue: {
        pending,
        awaitingStock,
        callbacksDueNow,
        callbacksNextHour,
        slaBreaches,
        needsReview,
        oldestPendingAgeMs: oldest ? Date.now() - oldest.createdAt.getTime() : null,
        etaMinutes,
        onlineAgents: onlineCount,
      },
      alerts,
      at: new Date().toISOString(),
    }
  }

  async releaseLock(tenantId: string, orderId: string) {
    const lock = await this.prisma.confirmationLock.findUnique({ where: { orderId } })
    if (!lock || lock.tenantId !== tenantId) throw new NotFoundException(apiMessage('confirmation.lockNotFound'))
    await this.prisma.confirmationLock.deleteMany({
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
      await this.prisma.confirmationPhoneLock.deleteMany({
        where: {
          tenantId,
          phoneNormalized: lock.phoneNormalized,
          agentUserId: lock.agentUserId,
        },
      })
    }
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
