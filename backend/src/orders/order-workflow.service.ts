import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { MembershipRole, OrderStatus, Prisma } from '@prisma/client'

import {
  canMoveToGlobalStatus,
  DEFAULT_ORDER_STAGES,
  diffWorkflowProposal,
  disableStageBlock,
  globalStatusLabel,
  seedOrderStages,
  stageVisibleToTeams,
  suggestStagesFromPrompt,
  STAGE_PALETTE,
  type StageProposal,
} from './order-stages'
import { LIFECYCLE_STATUSES } from '../apps/core/lifecycle'
import { AI_MAX_OUTPUT_TOKENS, capPrompt, usageFromResponse } from './ai-usage'
import { OrderTransitionService } from './order-transition.service'
import { PrismaService } from '../prisma/prisma.service'

const STAGE_INCLUDE = {
  teams: { select: { teamId: true, team: { select: { id: true, name: true } } } },
} satisfies Prisma.OrderStageInclude

type Actor = { userId: string; role: MembershipRole | null | undefined }

@Injectable()
export class OrderWorkflowService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transitions: OrderTransitionService,
    private readonly config: ConfigService,
  ) {}

  async list(tenantId: string, actor: Actor) {
    await seedOrderStages(this.prisma, tenantId)
    const [stages, teamIds] = await Promise.all([
      this.prisma.orderStage.findMany({
        where: { tenantId },
        orderBy: [{ position: 'asc' }, { name: 'asc' }],
        include: STAGE_INCLUDE,
      }),
      this.teamIdsFor(tenantId, actor),
    ])
    const visible = stages.filter((stage) =>
      stageVisibleToTeams(
        { allTeams: stage.allTeams, teamIds: stage.teams.map((row) => row.teamId) },
        { role: actor.role, teamIds },
      ),
    )
    return {
      stages: visible.map((stage) => this.present(stage)),
      palette: [...STAGE_PALETTE],
      globalStatuses: DEFAULT_ORDER_STAGES.map((row) => ({
        status: row.globalStatus,
        label: globalStatusLabel(row.globalStatus),
        color: row.color,
        phase: LIFECYCLE_STATUSES[row.globalStatus].phase,
        meaning: LIFECYCLE_STATUSES[row.globalStatus].hint.fr,
        systemOnly: LIFECYCLE_STATUSES[row.globalStatus].fulfillmentOnlyTarget,
      })),
    }
  }

  async create(
    tenantId: string,
    input: {
      name: string
      description?: string
      color: string
      globalStatus: OrderStatus
      allTeams?: boolean
      teamIds?: string[]
      isDefault?: boolean
    },
  ) {
    const name = input.name.trim()
    if (!name) throw new BadRequestException('Nom requis')
    this.assertStatus(input.globalStatus)
    const position = await this.nextPosition(tenantId, input.globalStatus)
    return this.prisma.$transaction(async (tx) => {
      if (input.isDefault) await this.clearDefault(tx, tenantId, input.globalStatus)
      const stage = await tx.orderStage.create({
        data: {
          tenantId,
          name,
          description: input.description?.trim() ?? '',
          color: this.color(input.color),
          globalStatus: input.globalStatus,
          position,
          enabled: true,
          isDefault: Boolean(input.isDefault),
          allTeams: input.allTeams !== false,
          teams:
            input.allTeams === false && input.teamIds?.length
              ? { create: input.teamIds.map((teamId) => ({ teamId })) }
              : undefined,
        },
        include: STAGE_INCLUDE,
      })
      return this.present(stage)
    })
  }

  async update(
    tenantId: string,
    id: string,
    input: {
      name?: string
      description?: string
      color?: string
      globalStatus?: OrderStatus
      allTeams?: boolean
      teamIds?: string[]
      isDefault?: boolean
      enabled?: boolean
      reassignToStageId?: string | null
    },
  ) {
    const current = await this.requireStage(tenantId, id)
    if (input.globalStatus && input.globalStatus !== current.globalStatus) {
      const orders = await this.prisma.order.count({ where: { stageId: id } })
      if (orders > 0) {
        throw new BadRequestException('Cette étape a des commandes : le statut global ne peut pas changer.')
      }
    }
    if (input.enabled === false && current.enabled) {
      return this.disable(tenantId, id, input.reassignToStageId)
    }
    const nextStatus = input.globalStatus ?? current.globalStatus
    return this.prisma.$transaction(async (tx) => {
      if (input.isDefault) await this.clearDefault(tx, tenantId, nextStatus, id)
      if (input.allTeams === false || input.teamIds) {
        await tx.orderStageTeam.deleteMany({ where: { stageId: id } })
      }
      const stage = await tx.orderStage.update({
        where: { id },
        data: {
          name: input.name?.trim() || undefined,
          description: input.description != null ? input.description.trim() : undefined,
          color: input.color ? this.color(input.color) : undefined,
          globalStatus: input.globalStatus,
          isDefault: input.isDefault,
          allTeams: input.allTeams,
          teams:
            input.allTeams === false && input.teamIds
              ? { create: input.teamIds.map((teamId) => ({ teamId })) }
              : undefined,
        },
        include: STAGE_INCLUDE,
      })
      return this.present(stage)
    })
  }

  async duplicate(tenantId: string, id: string) {
    const current = await this.requireStage(tenantId, id)
    return this.create(tenantId, {
      name: `${current.name} (copie)`,
      description: current.description,
      color: current.color,
      globalStatus: current.globalStatus,
      allTeams: current.allTeams,
      teamIds: current.teams.map((row) => row.teamId),
      isDefault: false,
    })
  }

  async remove(tenantId: string, id: string, reassignToStageId?: string | null) {
    const current = await this.requireStage(tenantId, id)
    const enabledPeers = await this.prisma.orderStage.count({
      where: { tenantId, globalStatus: current.globalStatus, enabled: true, id: { not: id } },
    })
    const orderCount = await this.prisma.order.count({ where: { stageId: id } })
    const block = disableStageBlock({ enabledPeers, orderCount, reassignToStageId })
    if (block === 'last_enabled') {
      throw new BadRequestException('Chaque statut global doit garder au moins une étape activée.')
    }
    if (block === 'needs_reassign') {
      throw new ConflictException({
        code: 'STAGE_HAS_ORDERS',
        count: orderCount,
        message: 'Déplacez les commandes vers une autre étape du même statut.',
      })
    }
    if (reassignToStageId) await this.assertSameStatusTarget(tenantId, current.globalStatus, reassignToStageId, id)
    await this.prisma.$transaction(async (tx) => {
      if (reassignToStageId) {
        await tx.order.updateMany({ where: { stageId: id }, data: { stageId: reassignToStageId } })
      }
      if (current.isDefault && reassignToStageId) {
        await tx.orderStage.update({ where: { id: reassignToStageId }, data: { isDefault: true } })
      }
      await tx.orderStage.delete({ where: { id } })
    })
    return { ok: true }
  }

  async reorder(tenantId: string, ids: string[]) {
    const stages = await this.prisma.orderStage.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, globalStatus: true },
    })
    if (stages.length !== ids.length) throw new BadRequestException('Étapes inconnues')
    await this.prisma.$transaction(
      ids.map((id, index) =>
        this.prisma.orderStage.update({ where: { id }, data: { position: (index + 1) * 10 } }),
      ),
    )
    return { ok: true }
  }

  async move(tenantId: string, orderId: string, stageId: string, actor: Actor) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: { id: true, status: true, stageId: true },
    })
    if (!order) throw new NotFoundException('Commande introuvable')
    const target = await this.requireStage(tenantId, stageId)
    if (!target.enabled) throw new BadRequestException('Étape désactivée')
    await this.assertActorCanTouch(tenantId, actor, [order.stageId, target.id])
    if (target.globalStatus === order.status) {
      // Même statut global : seul l’étape change, jamais le statut.
      const stageOnly: Prisma.OrderUpdateInput = { stage: { connect: { id: target.id } } }
      await this.prisma.order.update({ where: { id: orderId }, data: stageOnly })
      return { orderId, stageId: target.id, status: order.status, stockEffect: 'NONE' as const }
    }
    if (!canMoveToGlobalStatus(order.status, target.globalStatus)) {
      throw new BadRequestException(
        'Ce changement de statut passe par une action dédiée (préparation, expédition, fulfillment).',
      )
    }
    const result = await this.transitions.transition(orderId, target.globalStatus, {
      tenantId,
      actorUserId: actor.userId,
      source: 'table',
      reason: `Étape : ${target.name}`,
      targetStageId: target.id,
    })
    return {
      orderId,
      stageId: target.id,
      status: result.appliedStatus,
      stockEffect: result.stockEffect,
    }
  }

  /** Après une issue d’appel : étape configurée si son statut global correspond, sinon l’étape par défaut déjà posée. */
  async applyOutcomeStage(tenantId: string, orderId: string, outcome: string, appliedStatus: OrderStatus) {
    const route = await this.prisma.confirmationOutcomeStage.findUnique({
      where: { tenantId_outcome: { tenantId, outcome } },
      include: { stage: true },
    })
    if (!route?.stage.enabled || route.stage.globalStatus !== appliedStatus) return
    await this.prisma.order.update({ where: { id: orderId }, data: { stageId: route.stage.id } })
  }

  async outcomeRoutes(tenantId: string) {
    const rows = await this.prisma.confirmationOutcomeStage.findMany({
      where: { tenantId },
      select: { outcome: true, stageId: true },
    })
    return { routes: Object.fromEntries(rows.map((row) => [row.outcome, row.stageId])) }
  }

  async setOutcomeRoute(tenantId: string, outcome: string, stageId: string | null) {
    if (!stageId) {
      await this.prisma.confirmationOutcomeStage.deleteMany({ where: { tenantId, outcome } })
      return { ok: true }
    }
    const stage = await this.requireStage(tenantId, stageId)
    if (!stage.enabled) throw new BadRequestException('Étape désactivée')
    await this.prisma.confirmationOutcomeStage.upsert({
      where: { tenantId_outcome: { tenantId, outcome } },
      create: { tenantId, outcome, stageId },
      update: { stageId },
    })
    return { ok: true }
  }

  /**
   * Proposition seulement. N’écrit aucune étape.
   * Claude si ANTHROPIC_API_KEY, sinon suggestions locales selon le texte.
   */
  async propose(tenantId: string, prompt: string): Promise<{
    proposal: StageProposal[]
    diff: ReturnType<typeof diffWorkflowProposal>
    saved: false
  }> {
    const text = capPrompt(prompt)
    if (text.length < 8) throw new BadRequestException('Décrivez le flux en une phrase.')
    const current = await this.prisma.orderStage.findMany({
      where: { tenantId },
      select: { id: true, name: true, globalStatus: true, enabled: true },
    })
    // La clé vit uniquement dans l’env du serveur. Elle n’est jamais renvoyée au navigateur.
    const key = this.config.get<string>('ANTHROPIC_API_KEY')?.trim()
    let proposal = suggestStagesFromPrompt(text, current)
    if (key) {
      const remote = await this.proposeWithClaude(key, text, current).catch(() => null)
      if (remote?.stages?.length) {
        proposal = remote.stages
        await this.prisma.aiUsageLog.create({
          data: {
            tenantId,
            feature: 'workflow.propose',
            model: remote.usage.model,
            inputTokens: remote.usage.inputTokens,
            outputTokens: remote.usage.outputTokens,
          },
        })
      }
    }
    return { proposal, diff: diffWorkflowProposal(proposal), saved: false }
  }

  async applyProposal(tenantId: string, proposal: StageProposal[]) {
    for (const row of proposal) {
      if (row.action === 'keep') continue
      if (row.action === 'add') {
        await this.create(tenantId, {
          name: row.name,
          description: row.description,
          color: row.color,
          globalStatus: row.globalStatus,
          isDefault: false,
        })
      } else if (row.action === 'rename' && row.matchId) {
        await this.update(tenantId, row.matchId, { name: row.name, description: row.description, color: row.color })
      } else if (row.action === 'disable' && row.matchId) {
        const peers = await this.prisma.orderStage.count({
          where: { tenantId, globalStatus: row.globalStatus, enabled: true, id: { not: row.matchId } },
        })
        if (peers < 1) continue
        const orders = await this.prisma.order.count({ where: { stageId: row.matchId } })
        if (orders > 0) continue
        await this.update(tenantId, row.matchId, { enabled: false })
      }
    }
    return this.list(tenantId, { userId: '', role: MembershipRole.OWNER })
  }

  async listTeams(tenantId: string) {
    const teams = await this.prisma.workTeam.findMany({
      where: { tenantId },
      orderBy: { name: 'asc' },
      include: {
        members: { select: { userId: true, user: { select: { id: true, fullName: true, email: true } } } },
      },
    })
    return {
      teams: teams.map((team) => ({
        id: team.id,
        name: team.name,
        members: team.members.map((member) => ({
          userId: member.userId,
          name: member.user.fullName || member.user.email,
          email: member.user.email,
        })),
      })),
    }
  }

  async createTeam(tenantId: string, name: string, userIds: string[]) {
    const label = name.trim()
    if (!label) throw new BadRequestException('Nom d’équipe requis')
    const team = await this.prisma.workTeam.create({
      data: {
        tenantId,
        name: label,
        members: { create: [...new Set(userIds)].map((userId) => ({ userId })) },
      },
    })
    return { id: team.id, name: team.name }
  }

  async updateTeam(tenantId: string, id: string, input: { name?: string; userIds?: string[] }) {
    const team = await this.prisma.workTeam.findFirst({ where: { id, tenantId } })
    if (!team) throw new NotFoundException('Équipe introuvable')
    await this.prisma.$transaction(async (tx) => {
      if (input.userIds) {
        await tx.workTeamMember.deleteMany({ where: { teamId: id } })
        await tx.workTeamMember.createMany({
          data: [...new Set(input.userIds)].map((userId) => ({ teamId: id, userId })),
        })
      }
      if (input.name?.trim()) {
        await tx.workTeam.update({ where: { id }, data: { name: input.name.trim() } })
      }
    })
    return { ok: true }
  }

  async deleteTeam(tenantId: string, id: string) {
    const team = await this.prisma.workTeam.findFirst({ where: { id, tenantId } })
    if (!team) throw new NotFoundException('Équipe introuvable')
    await this.prisma.workTeam.delete({ where: { id } })
    return { ok: true }
  }

  private async proposeWithClaude(
    apiKey: string,
    prompt: string,
    current: Array<{ id: string; name: string; globalStatus: OrderStatus; enabled: boolean }>,
  ): Promise<{ stages: StageProposal[]; usage: ReturnType<typeof usageFromResponse> } | null> {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.config.get<string>('ANTHROPIC_MODEL')?.trim() || 'claude-sonnet-4-5',
        max_tokens: AI_MAX_OUTPUT_TOKENS,
        system:
          'Tu proposes des étapes de commandes pour un ERP COD tunisien. Réponds uniquement en JSON { "stages": [{ "name", "description", "globalStatus", "action": "add"|"rename"|"disable"|"keep", "matchId" }] }. globalStatus est un OrderStatus existant. N’invente pas de statut. Ne demande aucune écriture.',
        messages: [
          {
            role: 'user',
            content: `Étapes actuelles: ${JSON.stringify(current)}\nDemande: ${prompt}`,
          },
        ],
      }),
    })
    if (!response.ok) return null
    const model = this.config.get<string>('ANTHROPIC_MODEL')?.trim() || 'claude-sonnet-4-5'
    const body = (await response.json()) as {
      content?: Array<{ text?: string }>
      usage?: { input_tokens?: number; output_tokens?: number }
      model?: string
    }
    const text = body.content?.map((part) => part.text ?? '').join('') ?? ''
    const match = text.match(/\{[\s\S]*\}/)
    if (!match) return null
    const parsed = JSON.parse(match[0]) as { stages?: StageProposal[] }
    if (!Array.isArray(parsed.stages)) return null
    return {
      stages: parsed.stages,
      usage: usageFromResponse(body, `Étapes actuelles: ${JSON.stringify(current)}\nDemande: ${prompt}`, model),
    }
  }

  private async disable(tenantId: string, id: string, reassignToStageId?: string | null) {
    const current = await this.requireStage(tenantId, id)
    const enabledPeers = await this.prisma.orderStage.count({
      where: { tenantId, globalStatus: current.globalStatus, enabled: true, id: { not: id } },
    })
    const orderCount = await this.prisma.order.count({ where: { stageId: id } })
    const block = disableStageBlock({ enabledPeers, orderCount, reassignToStageId })
    if (block === 'last_enabled') {
      throw new BadRequestException('Chaque statut global doit garder au moins une étape activée.')
    }
    if (block === 'needs_reassign') {
      throw new ConflictException({
        code: 'STAGE_HAS_ORDERS',
        count: orderCount,
        message: 'Choisissez une autre étape du même statut pour les commandes.',
      })
    }
    if (reassignToStageId) await this.assertSameStatusTarget(tenantId, current.globalStatus, reassignToStageId, id)
    return this.prisma.$transaction(async (tx) => {
      if (reassignToStageId) {
        await tx.order.updateMany({ where: { stageId: id }, data: { stageId: reassignToStageId } })
      }
      if (current.isDefault) {
        const nextDefault = reassignToStageId
          ? reassignToStageId
          : (
              await tx.orderStage.findFirst({
                where: { tenantId, globalStatus: current.globalStatus, enabled: true, id: { not: id } },
                orderBy: { position: 'asc' },
              })
            )?.id
        if (nextDefault) {
          await this.clearDefault(tx, tenantId, current.globalStatus)
          await tx.orderStage.update({ where: { id: nextDefault }, data: { isDefault: true, enabled: true } })
        }
      }
      const stage = await tx.orderStage.update({
        where: { id },
        data: { enabled: false, isDefault: false },
        include: STAGE_INCLUDE,
      })
      return this.present(stage)
    })
  }

  private async assertSameStatusTarget(
    tenantId: string,
    status: OrderStatus,
    targetId: string,
    sourceId: string,
  ) {
    if (targetId === sourceId) throw new BadRequestException('Choisissez une autre étape')
    const target = await this.requireStage(tenantId, targetId)
    if (target.globalStatus !== status || !target.enabled) {
      throw new BadRequestException('La destination doit être une étape activée du même statut global.')
    }
  }

  private async assertActorCanTouch(tenantId: string, actor: Actor, stageIds: Array<string | null>) {
    const teamIds = await this.teamIdsFor(tenantId, actor)
    const ids = stageIds.filter((id): id is string => Boolean(id))
    if (!ids.length) return
    const stages = await this.prisma.orderStage.findMany({
      where: { tenantId, id: { in: ids } },
      include: { teams: { select: { teamId: true } } },
    })
    for (const stage of stages) {
      const ok = stageVisibleToTeams(
        { allTeams: stage.allTeams, teamIds: stage.teams.map((row) => row.teamId) },
        { role: actor.role, teamIds },
      )
      if (!ok) throw new BadRequestException(`L’équipe n’a pas accès à « ${stage.name} ».`)
    }
  }

  private async teamIdsFor(tenantId: string, actor: Actor) {
    if (!actor.userId) return []
    const rows = await this.prisma.workTeamMember.findMany({
      where: { userId: actor.userId, team: { tenantId } },
      select: { teamId: true },
    })
    return rows.map((row) => row.teamId)
  }

  private async nextPosition(tenantId: string, status: OrderStatus) {
    const last = await this.prisma.orderStage.findFirst({
      where: { tenantId, globalStatus: status },
      orderBy: { position: 'desc' },
      select: { position: true },
    })
    return (last?.position ?? 0) + 10
  }

  private async clearDefault(
    tx: Prisma.TransactionClient,
    tenantId: string,
    status: OrderStatus,
    exceptId?: string,
  ) {
    await tx.orderStage.updateMany({
      where: { tenantId, globalStatus: status, isDefault: true, ...(exceptId ? { id: { not: exceptId } } : {}) },
      data: { isDefault: false },
    })
  }

  private async requireStage(tenantId: string, id: string) {
    const stage = await this.prisma.orderStage.findFirst({
      where: { id, tenantId },
      include: STAGE_INCLUDE,
    })
    if (!stage) throw new NotFoundException('Étape introuvable')
    return stage
  }

  private assertStatus(status: string): asserts status is OrderStatus {
    if (!(Object.values(OrderStatus) as string[]).includes(status)) {
      throw new BadRequestException('Statut global inconnu')
    }
  }

  private color(value: string) {
    const hex = value.trim().toLowerCase()
    if (!/^#[0-9a-f]{6}$/.test(hex)) throw new BadRequestException('Couleur invalide')
    return hex
  }

  private present(stage: {
    id: string
    name: string
    description: string
    color: string
    globalStatus: OrderStatus
    position: number
    enabled: boolean
    isDefault: boolean
    allTeams: boolean
    teams: Array<{ teamId: string; team: { id: string; name: string } }>
  }) {
    return {
      id: stage.id,
      name: stage.name,
      description: stage.description,
      color: stage.color,
      globalStatus: stage.globalStatus,
      globalLabel: globalStatusLabel(stage.globalStatus),
      position: stage.position,
      enabled: stage.enabled,
      isDefault: stage.isDefault,
      allTeams: stage.allTeams,
      teams: stage.teams.map((row) => ({ id: row.team.id, name: row.team.name })),
    }
  }
}
