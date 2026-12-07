import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common'
import { AgentPresenceStatus, OrderStatus, Prisma } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { STORE_FORBIDDEN_MESSAGE, StoreAccessService } from '../common/tenant/store-access.service'
import { PrismaService } from '../prisma/prisma.service'
import {
  isPriorityOrder,
  pickWithAgentPriority,
  resolveAgentPrioritySettings,
  type AgentPrioritySettings,
  type AgentTier,
} from './agent-priority'
import { AgentScoreService } from './agent-score.service'
import { BackupRerouteService } from './backup-reroute.service'
import {
  isOfflineTooLong,
  matchRoutingTeam,
    preferredAgent,
  type MemberStat,
  type RoutingRule,
  type SplitMode,
} from './assignment'

type AssignmentSettings = {
  assignmentMode?: string
  assignmentSplit?: string
  assignmentWeights?: Record<string, number>
  assignmentRouting?: RoutingRule[]
  assignmentMaxOpen?: number
  assignmentOfflineMin?: number
  agentPriority?: AgentPrioritySettings
}

const OPEN_STATUSES: OrderStatus[] = [OrderStatus.PENDING, OrderStatus.POSTPONED, OrderStatus.CONFIRMED]

@Injectable()
export class AssignmentService {
  private cursors = new Map<string, number>()

  constructor(
    private readonly prisma: PrismaService,
    private readonly backups: BackupRerouteService,
    private readonly agentScores: AgentScoreService,
    @Optional() private readonly stores?: StoreAccessService,
  ) {}

  private async filterMembersByBoutique(
    tenantId: string,
    members: MemberStat[],
    boutiqueId: string | null | undefined,
  ): Promise<MemberStat[]> {
    if (!this.stores || !members.length) return members
    const allowed: MemberStat[] = []
    for (const member of members) {
      const scope = await this.stores.scopeFor({ tenantId, userId: member.userId })
      if (this.stores.allows(scope, boutiqueId)) {
        allowed.push(member)
      }
    }
    return allowed
  }

  settingsFromRow(row: {
    assignmentMode?: string | null
    assignmentSplit?: string | null
    assignmentWeights?: unknown
    assignmentRouting?: unknown
    assignmentMaxOpen?: number | null
    assignmentOfflineMin?: number | null
    agentPriority?: unknown
  } | null): AssignmentSettings {
    const weights =
      row?.assignmentWeights && typeof row.assignmentWeights === 'object' && !Array.isArray(row.assignmentWeights)
        ? (row.assignmentWeights as Record<string, number>)
        : {}
    const routing = Array.isArray(row?.assignmentRouting)
      ? (row.assignmentRouting as RoutingRule[])
      : []
    return {
      assignmentMode: row?.assignmentMode === 'PUSH' ? 'PUSH' : 'SHARED_POOL',
      assignmentSplit:
        row?.assignmentSplit === 'weighted' || row?.assignmentSplit === 'confirm_rate'
          ? row.assignmentSplit
          : 'round_robin',
      assignmentWeights: weights,
      assignmentRouting: routing,
      assignmentMaxOpen: row?.assignmentMaxOpen ?? 20,
      assignmentOfflineMin: row?.assignmentOfflineMin ?? 15,
      agentPriority: resolveAgentPrioritySettings(row?.agentPriority),
    }
  }

  /** Après un appel sans réponse : libère l’agent si le réglage le demande. */
  async releaseAfterNoContact(tenantId: string, orderId: string): Promise<void> {
    const row = await this.prisma.tenantConfirmationSettings.findUnique({ where: { tenantId } })
    if (row?.reassignAfterNoAnswer !== true || row.assignmentMode !== 'PUSH') return
    await this.prisma.order.updateMany({
      where: { id: orderId, tenantId, assignedUserId: { not: null } },
      data: { assignedUserId: null },
    })
    await this.assignOnStageEntry(tenantId, orderId)
  }

  /** Attribue une commande qui vient d’entrer dans une étape. Idempotent et atomique. */
  async assignOnStageEntry(tenantId: string, orderId: string): Promise<string | null> {
    const row = await this.prisma.tenantConfirmationSettings.findUnique({ where: { tenantId } })
    const settings = this.settingsFromRow(row)
    if (settings.assignmentMode !== 'PUSH') return null

    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: {
        id: true,
        boutiqueId: true,
        stageId: true,
        assignedUserId: true,
        customerPhone: true,
        shippingGov: true,
        shippingCity: true,
        source: true,
        connectionId: true,
        lines: true,
        total: true,
        createdAt: true,
      },
    })
    if (!order || order.assignedUserId || !order.stageId) return order?.assignedUserId ?? null

    const teamId = await this.teamForOrder(tenantId, { ...order, stageId: order.stageId }, settings)
    if (!teamId) return null
    let members = await this.memberStats(tenantId, order.stageId, teamId, settings)
    members = await this.filterMembersByBoutique(tenantId, members, order.boutiqueId)
    if (!members.length) return null

    // Priorisation des agents : le score calculé (source unique) alimente le
    // mode « par taux de confirmation » ; les tiers pilotent les commandes
    // prioritaires et la part d'équité. Sans snapshot, repli sur le taux 24 h.
    const ap = settings.agentPriority ?? resolveAgentPrioritySettings(null)
    const needScores = ap.enabled || settings.assignmentSplit === 'confirm_rate'
    const [tiers, scores] = needScores
      ? await Promise.all([
          this.agentScores.tierMap(tenantId),
          this.agentScores.scoreMap(tenantId),
        ])
      : [new Map<string, AgentTier>(), new Map<string, number>()]
    if (scores.size > 0) {
      members = members.map((member) =>
        scores.has(member.userId)
          ? { ...member, confirmRate: (scores.get(member.userId) ?? 0) / 100 }
          : member,
      )
    }
    const orderIsPriority = ap.enabled
      ? isPriorityOrder(
          ap,
          {
            total: Number(order.total ?? 0),
            createdAt: order.createdAt,
            connectionId: order.connectionId,
          },
          new Date(),
        )
      : false
    const pickOptions = {
      split: (settings.assignmentSplit ?? 'round_robin') as SplitMode,
      cursor: 0,
      maxOpen: settings.assignmentMaxOpen ?? 20,
      orderIsPriority,
      tiers,
      fairnessMinSharePct: ap.enabled ? ap.fairnessMinSharePct : 0,
      shareBasis: new Map(
        members.map((member) => [
          member.userId,
          (member.handledRecent ?? 0) + member.openCount,
        ]),
      ),
    }

    const previous = await this.previousAgent(tenantId, order.customerPhone)
    const preferred = preferredAgent(
      members.map((member) => member.userId),
      previous,
      members,
      settings.assignmentMaxOpen ?? 20,
    )
    const cursorKey = `${tenantId}:${order.stageId}`
    const pickedRow = preferred
      ? null
      : pickWithAgentPriority(members, {
          ...pickOptions,
          cursor: this.cursors.get(cursorKey) ?? 0,
        })
    const picked = preferred ?? pickedRow?.userId ?? null
    if (!picked) return null
    if (pickedRow) this.cursors.set(cursorKey, pickedRow.nextCursor)

    // Membre absent : ses NOUVELLES assignations partent chez ses remplaçants
    // (round-robin, journalisé). Sans remplaçant disponible, on retente la
    // règle normale sur les autres membres ; sinon la commande reste libre.
    const resolved = await this.backups.resolveAssignee(tenantId, orderId, picked, order.boutiqueId)
    let finalPicked = resolved.userId
    if (!finalPicked) {
      const fallback = pickWithAgentPriority(
        members.filter((member) => member.userId !== picked),
        { ...pickOptions, cursor: this.cursors.get(cursorKey) ?? 0 },
      )
      finalPicked = fallback?.userId ?? null
    }
    if (!finalPicked) return null

    // Un seul UPDATE conditionnel : deux appels concurrents ne peuvent pas attribuer deux fois.
    const updated = await this.prisma.order.updateMany({
      where: { id: orderId, tenantId, assignedUserId: null },
      data: { assignedUserId: finalPicked, assignedTeamId: teamId },
    })
    if (updated.count !== 1) return null
    const current = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: { assignedUserId: true },
    })
    return current?.assignedUserId === finalPicked ? finalPicked : null
  }

  async reassign(tenantId: string, orderId: string, toUserId: string) {
    const [member, order] = await Promise.all([
      this.prisma.membership.findFirst({
        where: { tenantId, userId: toUserId, disabledAt: null },
        select: { userId: true },
      }),
      this.prisma.order.findFirst({
        where: { id: orderId, tenantId },
        select: { id: true, boutiqueId: true },
      }),
    ])
    if (!member) throw new BadRequestException(apiMessage('confirmation.agentNotFound'))
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    if (this.stores) {
      const targetScope = await this.stores.scopeFor({ tenantId, userId: toUserId })
      if (!this.stores.allows(targetScope, order.boutiqueId)) {
        throw new ForbiddenException(STORE_FORBIDDEN_MESSAGE)
      }
    }
    await this.prisma.order.updateMany({
      where: { id: orderId, tenantId },
      data: { assignedUserId: toUserId },
    })
    return { ok: true as const, assignedUserId: toUserId }
  }

  /** Réattribue les commandes dont l’agent est hors ligne depuis trop longtemps. */
  async reassignOffline(tenantId: string, offlineMin: number): Promise<number> {
    const stale = (
      await this.prisma.agentPresence.findMany({
        where: { tenantId, status: { not: AgentPresenceStatus.ONLINE } },
        select: { userId: true, updatedAt: true },
      })
    ).filter((row) => isOfflineTooLong(row.updatedAt, new Date(), offlineMin))
    if (stale.length === 0) return 0
    const cleared = await this.prisma.order.updateMany({
      where: {
        tenantId,
        assignedUserId: { in: stale.map((row) => row.userId) },
        status: { in: OPEN_STATUSES },
      },
      data: { assignedUserId: null },
    })
    const orders = await this.prisma.order.findMany({
      where: { tenantId, assignedUserId: null, status: { in: OPEN_STATUSES }, stageId: { not: null } },
      select: { id: true },
      take: 200,
    })
    for (const order of orders) await this.assignOnStageEntry(tenantId, order.id)
    return cleared.count
  }

  async supervision(tenantId: string, boutiqueIds?: string[]) {
    const rows = await this.prisma.order.groupBy({
      by: ['assignedUserId'],
      where: {
        tenantId,
        assignedUserId: { not: null },
        status: { in: OPEN_STATUSES },
        ...(boutiqueIds ? { boutiqueId: { in: boutiqueIds } } : {}),
      },
      _count: { _all: true },
    })
    const users = await this.prisma.user.findMany({
      where: { id: { in: rows.map((row) => row.assignedUserId!).filter(Boolean) } },
      select: { id: true, fullName: true, email: true },
    })
    const byId = new Map(users.map((user) => [user.id, user.fullName || user.email]))
    return rows.map((row) => ({
      userId: row.assignedUserId,
      name: byId.get(row.assignedUserId!) ?? row.assignedUserId,
      openCount: row._count._all,
    }))
  }

  private async teamForOrder(
    tenantId: string,
    order: {
      stageId: string
      shippingGov: string | null
      shippingCity: string | null
      source: string
      connectionId: string | null
      lines: unknown
    },
    settings: AssignmentSettings,
  ): Promise<string | null> {
    const productIds = (Array.isArray(order.lines) ? order.lines : []).map((line) =>
      String((line as { variantId?: string; sku?: string }).variantId ?? (line as { sku?: string }).sku ?? ''),
    )
    const routed = matchRoutingTeam(settings.assignmentRouting ?? [], {
      productIds,
      store: order.connectionId ?? order.source,
      governorate: order.shippingGov,
      city: order.shippingCity,
    })
    if (routed) return routed
    // Source unique d’accès aux étapes : TeamStageAccess (canView).
    const stageTeams = await this.prisma.teamStageAccess.findMany({
      where: { stageId: order.stageId, canView: true, team: { tenantId } },
      select: { teamId: true },
    })
    return stageTeams[0]?.teamId ?? null
  }

  private async memberStats(
    tenantId: string,
    stageId: string,
    teamId: string,
    settings: AssignmentSettings,
  ): Promise<MemberStat[]> {
    const [teamMembers, presences, open, assigned, confirmed, attempts] = await Promise.all([
      this.prisma.workTeamMember.findMany({ where: { teamId }, select: { userId: true } }),
      this.prisma.agentPresence.findMany({ where: { tenantId }, select: { userId: true, status: true } }),
      this.prisma.order.groupBy({
        by: ['assignedUserId'],
        where: { tenantId, stageId, status: { in: OPEN_STATUSES }, assignedUserId: { not: null } },
        _count: { _all: true },
      }),
      this.prisma.order.groupBy({
        by: ['assignedUserId'],
        where: { tenantId, assignedUserId: { not: null } },
        _count: { _all: true },
      }),
      this.prisma.confirmationAttempt.groupBy({
        by: ['agentUserId'],
        where: { tenantId, outcome: 'confirmed', createdAt: { gte: new Date(Date.now() - 24 * 3_600_000) } },
        _count: { _all: true },
      }),
      this.prisma.confirmationAttempt.groupBy({
        by: ['agentUserId'],
        where: { tenantId, createdAt: { gte: new Date(Date.now() - 24 * 3_600_000) } },
        _count: { _all: true },
      }),
    ])
    const online = new Map(presences.map((row) => [row.userId, row.status === AgentPresenceStatus.ONLINE]))
    const openBy = new Map(open.map((row) => [row.assignedUserId, row._count._all]))
    const assignedBy = new Map(assigned.map((row) => [row.assignedUserId, row._count._all]))
    const confirmedBy = new Map(confirmed.map((row) => [row.agentUserId, row._count._all]))
    const attemptsBy = new Map(attempts.map((row) => [row.agentUserId, row._count._all]))
    return teamMembers.map((member) => {
      const total = attemptsBy.get(member.userId) ?? 0
      return {
        userId: member.userId,
        online: online.get(member.userId) === true,
        onLeave: false,
        openCount: openBy.get(member.userId) ?? 0,
        assignedCount: assignedBy.get(member.userId) ?? 0,
        weight: Number(settings.assignmentWeights?.[member.userId] ?? 1) || 1,
        confirmRate: total > 0 ? (confirmedBy.get(member.userId) ?? 0) / total : 0,
        handledRecent: total,
      }
    })
  }

  private async previousAgent(tenantId: string, phone: string): Promise<string | null> {
    const attempt = await this.prisma.confirmationAttempt.findFirst({
      where: { tenantId, order: { customerPhone: phone }, contactMade: true },
      orderBy: { createdAt: 'desc' },
      select: { agentUserId: true },
    })
    return attempt?.agentUserId ?? null
  }
}

export function assignmentSettingsPatch(patch: Record<string, unknown>): Prisma.TenantConfirmationSettingsUpdateInput {
  const data: Prisma.TenantConfirmationSettingsUpdateInput = {}
  if (patch.assignmentMode != null) {
    data.assignmentMode = patch.assignmentMode === 'PUSH' ? 'PUSH' : 'SHARED_POOL'
  }
  if (patch.assignmentSplit != null) {
    data.assignmentSplit =
      patch.assignmentSplit === 'weighted' || patch.assignmentSplit === 'confirm_rate'
        ? patch.assignmentSplit
        : 'round_robin'
  }
  if (patch.assignmentWeights != null) {
    data.assignmentWeights = patch.assignmentWeights as Prisma.InputJsonValue
  }
  if (patch.assignmentRouting != null) {
    data.assignmentRouting = patch.assignmentRouting as Prisma.InputJsonValue
  }
  if (patch.assignmentMaxOpen != null) {
    data.assignmentMaxOpen = Math.max(1, Math.floor(Number(patch.assignmentMaxOpen) || 20))
  }
  if (patch.assignmentShowPool != null) data.assignmentShowPool = Boolean(patch.assignmentShowPool)
  if (patch.assignmentOfflineMin != null) {
    data.assignmentOfflineMin = Math.max(1, Math.floor(Number(patch.assignmentOfflineMin) || 15))
  }
  return data
}
