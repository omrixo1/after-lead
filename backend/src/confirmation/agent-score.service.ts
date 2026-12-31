import { BadRequestException, Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { MembershipRole, OrderStatus, type PrismaClient } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { scopeJobTenants } from '../common/jobs-scope'
import { runScheduledJob } from '../common/run-job'
import { PrismaService } from '../prisma/prisma.service'
import { isCountedAgentConfirmation } from '@afterlead/shared'

import {
  assignAgentTiers,
  computeAgentScore,
  effectiveAgentTier,
  resolveAgentPrioritySettings,
  type AgentMetrics,
  type AgentPrioritySettings,
  type AgentTier,
} from './agent-priority'

/** Statuts prouvant que la commande confirmée a bien été expédiée. */
const SHIPPED_STATUSES: OrderStatus[] = [
  OrderStatus.SHIPPED,
  OrderStatus.OUT_FOR_DELIVERY,
  OrderStatus.DELIVERED,
  OrderStatus.PAID,
  OrderStatus.DELIVERY_FAILED,
  OrderStatus.RETURN_IN_TRANSIT,
  OrderStatus.RETURNED,
]
const DELIVERED_STATUSES: OrderStatus[] = [OrderStatus.DELIVERED, OrderStatus.PAID]

const CALLBACK_EARLY_MS = 15 * 60_000
const CALLBACK_LATE_MS = 45 * 60_000

export type AgentScoreDto = {
  userId: string
  tier: AgentTier
  pinnedTier: AgentTier | null
  effectiveTier: AgentTier
  score: number | null
  confirmRate: number | null
  deliveryRate: number | null
  handled: number
  ranked: boolean
  trend: number | null
  windowDays: number
  computedAt: string
}

type AttemptRow = {
  agentUserId: string
  orderId: string
  outcome: string
  nextStatus: OrderStatus | null
  createdAt: Date
  handleTimeMs: number | null
  callbackAt: Date | null
}

/** Lit les réglages de priorisation d'un tenant (JSON sanitisé). */
export async function readAgentPrioritySettings(
  prisma: Pick<PrismaClient, 'tenantConfirmationSettings'>,
  tenantId: string,
): Promise<AgentPrioritySettings> {
  const row = await prisma.tenantConfirmationSettings.findUnique({
    where: { tenantId },
    select: { agentPriority: true },
  })
  return resolveAgentPrioritySettings(row?.agentPriority)
}

function metricsForWindow(
  attempts: AttemptRow[],
  since: Date,
  confirmedOrders: Map<string, { agentUserId: string; status: OrderStatus }>,
): Map<string, AgentMetrics> {
  const byAgent = new Map<string, AgentMetrics & { handleSum: number; handleCount: number }>()
  const ensure = (userId: string) => {
    let m = byAgent.get(userId)
    if (!m) {
      m = {
        handled: 0,
        confirmed: 0,
        deliveredDenominator: 0,
        delivered: 0,
        avgHandleMs: null,
        callbacksDue: 0,
        callbacksOnTime: 0,
        handleSum: 0,
        handleCount: 0,
      }
      byAgent.set(userId, m)
    }
    return m
  }
  const inWindow = attempts.filter((a) => a.createdAt >= since)
  for (const a of inWindow) {
    const m = ensure(a.agentUserId)
    m.handled += 1
    if (isCountedAgentConfirmation({ outcome: a.outcome, nextStatus: a.nextStatus })) m.confirmed += 1
    if (a.handleTimeMs != null) {
      m.handleSum += a.handleTimeMs
      m.handleCount += 1
    }
  }
  // Livraison : la commande est attribuée au dernier agent qui l'a confirmée.
  for (const info of confirmedOrders.values()) {
    const m = byAgent.get(info.agentUserId)
    if (!m) continue
    if (SHIPPED_STATUSES.includes(info.status)) {
      m.deliveredDenominator += 1
      if (DELIVERED_STATUSES.includes(info.status)) m.delivered += 1
    }
  }
  // Rappels honorés : un nouvel appel du même agent autour de l'heure promise.
  const byAgentOrder = new Map<string, number[]>()
  for (const a of attempts) {
    const key = `${a.agentUserId}:${a.orderId}`
    const list = byAgentOrder.get(key) ?? []
    list.push(a.createdAt.getTime())
    byAgentOrder.set(key, list)
  }
  const now = Date.now()
  for (const a of attempts) {
    if (!a.callbackAt) continue
    const due = a.callbackAt.getTime()
    if (due < since.getTime() || due > now) continue
    const m = byAgent.get(a.agentUserId)
    if (!m) continue
    m.callbacksDue += 1
    const times = byAgentOrder.get(`${a.agentUserId}:${a.orderId}`) ?? []
    const honored = times.some(
      (t) => t >= due - CALLBACK_EARLY_MS && t <= due + CALLBACK_LATE_MS && t !== a.createdAt.getTime(),
    )
    if (honored) m.callbacksOnTime += 1
  }
  for (const m of byAgent.values()) {
    m.avgHandleMs = m.handleCount > 0 ? m.handleSum / m.handleCount : null
  }
  return byAgent
}

@Injectable()
export class AgentScoreService {
  private readonly logger = new Logger(AgentScoreService.name)

  constructor(private readonly prisma: PrismaService) {}

  /** Recalcul nocturne (03:15) pour tous les tenants. */
  @Cron('15 3 * * *')
  async nightlyRecompute(): Promise<void> {
    await runScheduledJob('agent.scoreNightly', async () => {
      try {
        const all = await this.prisma.tenant.findMany({ select: { id: true } })
        // Dev machines: only JOBS_TENANT_ALLOWLIST tenants (skips are logged).
        const tenants = await scopeJobTenants(this.prisma, 'agent.scoreNightly', all, (t) => t.id)
        for (const tenant of tenants) {
          try {
            await this.computeForTenant(tenant.id)
          } catch (err) {
            this.logger.warn(
              `score agents tenant ${tenant.id}: ${err instanceof Error ? err.message : String(err)}`,
            )
          }
        }
      } catch (err) {
        this.logger.warn(`score agents (cron): ${err instanceof Error ? err.message : String(err)}`)
      }
    })
  }

  /**
   * Recalcule scores + tiers de tous les membres actifs du tenant.
   * Les deux fenêtres (7 j et 30 j) sont calculées : celle des réglages donne
   * score + tier, l'écart entre les deux donne la tendance.
   */
  async computeForTenant(tenantId: string, now = new Date()): Promise<AgentScoreDto[]> {
    const settings = await readAgentPrioritySettings(this.prisma, tenantId)
    const members = await this.prisma.membership.findMany({
      where: {
        tenantId,
        disabledAt: null,
        role: { in: [MembershipRole.AGENT, MembershipRole.TENANT_ADMIN, MembershipRole.OWNER] },
      },
      select: { userId: true },
    })
    const userIds = members.map((m) => m.userId)
    if (userIds.length === 0) return []

    const since30 = new Date(now.getTime() - 30 * 86_400_000)
    const since7 = new Date(now.getTime() - 7 * 86_400_000)
    const attempts = (await this.prisma.confirmationAttempt.findMany({
      where: {
        tenantId,
        undoneAt: null,
        agentUserId: { in: userIds },
        createdAt: { gte: since30 },
      },
      select: {
        agentUserId: true,
        orderId: true,
        outcome: true,
        nextStatus: true,
        createdAt: true,
        handleTimeMs: true,
        callbackAt: true,
      },
      orderBy: { createdAt: 'asc' },
    })) as AttemptRow[]

    const confirmedByWindow = async (since: Date) => {
      const lastConfirmer = new Map<string, string>()
      for (const a of attempts) {
        if (
          isCountedAgentConfirmation({ outcome: a.outcome, nextStatus: a.nextStatus }) &&
          a.createdAt >= since
        ) {
          lastConfirmer.set(a.orderId, a.agentUserId)
        }
      }
      const orderIds = [...lastConfirmer.keys()]
      const orders = orderIds.length
        ? await this.prisma.order.findMany({
            where: { tenantId, id: { in: orderIds } },
            select: { id: true, status: true },
          })
        : []
      const statusById = new Map(orders.map((o) => [o.id, o.status]))
      const map = new Map<string, { agentUserId: string; status: OrderStatus }>()
      for (const [orderId, agentUserId] of lastConfirmer) {
        const status = statusById.get(orderId)
        if (status) map.set(orderId, { agentUserId, status })
      }
      return map
    }

    const [confirmed7, confirmed30] = await Promise.all([
      confirmedByWindow(since7),
      confirmedByWindow(since30),
    ])
    const metrics7 = metricsForWindow(attempts, since7, confirmed7)
    const metrics30 = metricsForWindow(attempts, since30, confirmed30)

    const empty = (): AgentMetrics => ({
      handled: 0,
      confirmed: 0,
      deliveredDenominator: 0,
      delivered: 0,
      avgHandleMs: null,
      callbacksDue: 0,
      callbacksOnTime: 0,
    })
    const score7 = new Map(
      userIds.map((id) => [id, computeAgentScore(metrics7.get(id) ?? empty(), settings.criteria)]),
    )
    const score30 = new Map(
      userIds.map((id) => [id, computeAgentScore(metrics30.get(id) ?? empty(), settings.criteria)]),
    )
    const activeScore = settings.windowDays === 7 ? score7 : score30
    const activeMetrics = settings.windowDays === 7 ? metrics7 : metrics30
    const tiers = assignAgentTiers(
      userIds.map((id) => ({
        userId: id,
        score: activeScore.get(id)?.score ?? null,
        handled: activeMetrics.get(id)?.handled ?? 0,
      })),
      settings.minHandled,
    )

    const computedAt = new Date()
    const dtos: AgentScoreDto[] = []
    for (const userId of userIds) {
      const m = activeMetrics.get(userId) ?? empty()
      const res = activeScore.get(userId)!
      const s7 = score7.get(userId)?.score ?? null
      const s30 = score30.get(userId)?.score ?? null
      const trend = s7 != null && s30 != null ? Math.round((s7 - s30) * 10) / 10 : null
      const tier = tiers.get(userId) ?? 'N'
      const row = await this.prisma.agentScore.upsert({
        where: { tenantId_userId: { tenantId, userId } },
        create: {
          tenantId,
          userId,
          windowDays: settings.windowDays,
          handled: m.handled,
          confirmed: m.confirmed,
          deliveredDenominator: m.deliveredDenominator,
          delivered: m.delivered,
          avgHandleMs: m.avgHandleMs,
          callbacksDue: m.callbacksDue,
          callbacksOnTime: m.callbacksOnTime,
          confirmRate: res.confirmRate,
          deliveryRate: res.deliveryRate,
          score: res.score,
          trend,
          tier,
          computedAt,
        },
        update: {
          windowDays: settings.windowDays,
          handled: m.handled,
          confirmed: m.confirmed,
          deliveredDenominator: m.deliveredDenominator,
          delivered: m.delivered,
          avgHandleMs: m.avgHandleMs,
          callbacksDue: m.callbacksDue,
          callbacksOnTime: m.callbacksOnTime,
          confirmRate: res.confirmRate,
          deliveryRate: res.deliveryRate,
          score: res.score,
          trend,
          tier,
          computedAt,
        },
      })
      dtos.push(this.toDto(row, settings))
    }
    await this.prisma.agentScore.deleteMany({
      where: { tenantId, userId: { notIn: userIds } },
    })
    return dtos
  }

  async listScores(tenantId: string): Promise<AgentScoreDto[]> {
    const settings = await readAgentPrioritySettings(this.prisma, tenantId)
    const rows = await this.prisma.agentScore.findMany({ where: { tenantId } })
    return rows
      .map((row) => this.toDto(row, settings))
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
  }

  /** Tier effectif par agent (épinglé sinon calculé) — moteur de priorisation. */
  async tierMap(tenantId: string): Promise<Map<string, AgentTier>> {
    const rows = await this.prisma.agentScore.findMany({
      where: { tenantId },
      select: { userId: true, tier: true, pinnedTier: true },
    })
    return new Map(
      rows.map((row) => [
        row.userId,
        effectiveAgentTier(row.tier as AgentTier, row.pinnedTier as AgentTier | null),
      ]),
    )
  }

  /** Tier effectif d'un seul agent (épinglé sinon calculé, N si inconnu). */
  async tierOf(tenantId: string, userId: string): Promise<AgentTier> {
    const row = await this.prisma.agentScore.findUnique({
      where: { tenantId_userId: { tenantId, userId } },
      select: { tier: true, pinnedTier: true },
    })
    if (!row) return 'N'
    return effectiveAgentTier(row.tier as AgentTier, row.pinnedTier as AgentTier | null)
  }

  /** Score (0..100) par agent — source unique du mode « par taux de confirmation ». */
  async scoreMap(tenantId: string): Promise<Map<string, number>> {
    const rows = await this.prisma.agentScore.findMany({
      where: { tenantId, score: { not: null } },
      select: { userId: true, score: true },
    })
    return new Map(rows.map((row) => [row.userId, row.score ?? 0]))
  }

  async setPinnedTier(
    tenantId: string,
    userId: string,
    tier: 'A' | 'B' | 'C' | null,
  ): Promise<AgentScoreDto> {
    const member = await this.prisma.membership.findFirst({
      where: { tenantId, userId, disabledAt: null },
      select: { userId: true },
    })
    if (!member) throw new BadRequestException(apiMessage('confirmation.agentNotFound'))
    const settings = await readAgentPrioritySettings(this.prisma, tenantId)
    const row = await this.prisma.agentScore.upsert({
      where: { tenantId_userId: { tenantId, userId } },
      create: { tenantId, userId, pinnedTier: tier, computedAt: new Date(0) },
      update: { pinnedTier: tier },
    })
    return this.toDto(row, settings)
  }

  private toDto(
    row: {
      userId: string
      tier: string
      pinnedTier: string | null
      score: number | null
      confirmRate: number | null
      deliveryRate: number | null
      handled: number
      trend: number | null
      windowDays: number
      computedAt: Date
    },
    settings: AgentPrioritySettings,
  ): AgentScoreDto {
    const tier = (['A', 'B', 'C'].includes(row.tier) ? row.tier : 'N') as AgentTier
    const pinned = (['A', 'B', 'C'].includes(row.pinnedTier ?? '')
      ? row.pinnedTier
      : null) as AgentTier | null
    return {
      userId: row.userId,
      tier,
      pinnedTier: pinned,
      effectiveTier: effectiveAgentTier(tier, pinned),
      score: row.score,
      confirmRate: row.confirmRate,
      deliveryRate: row.deliveryRate,
      handled: row.handled,
      ranked: tier !== 'N' && row.score != null && row.handled >= settings.minHandled,
      trend: row.trend,
      windowDays: row.windowDays,
      computedAt: row.computedAt.toISOString(),
    }
  }
}
