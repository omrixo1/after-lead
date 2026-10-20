import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { MembershipRole, OrderStatus, Prisma } from '@prisma/client'

import {
  canMoveToGlobalStatus,
  DEFAULT_ORDER_STAGES,
  globalStatusLabel,
  seedOrderStages,
  STAGE_PALETTE,
} from './order-stages'
import { LIFECYCLE_EDGES, lifecycleStatus } from '../apps/core/lifecycle'
import { OrderTransitionService } from './order-transition.service'
import { computeEffectiveAccess, sanitizePermissionKeys } from '../team/permissions'
import { PrismaService } from '../prisma/prisma.service'

const STAGE_INCLUDE = {
  teamAccess: {
    select: { teamId: true, canView: true, canManage: true, team: { select: { id: true, name: true } } },
  },
} satisfies Prisma.OrderStageInclude

type Actor = { userId: string; role: MembershipRole | null | undefined }

@Injectable()
export class OrderWorkflowService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transitions: OrderTransitionService,
  ) {}

  async list(tenantId: string, actor: Actor) {
    await seedOrderStages(this.prisma, tenantId)
    const [stages, counts, stageCounts] = await Promise.all([
      this.prisma.orderStage.findMany({
        where: { tenantId },
        orderBy: [{ position: 'asc' }, { name: 'asc' }],
        include: STAGE_INCLUDE,
      }),
      this.prisma.order.groupBy({ by: ['status'], where: { tenantId }, _count: { _all: true } }),
      this.prisma.order.groupBy({ by: ['stageId'], where: { tenantId, stageId: { not: null } }, _count: { _all: true } }),
    ])
    const stageOrderCounts = new Map(
      stageCounts.map((row) => [row.stageId, row._count._all]),
    )
    const orderCounts = new Map(counts.map((row) => [row.status, row._count._all]))
    const visible = await this.applyStageAccess(
      tenantId,
      actor,
      stages.filter((stage) => !stage.hidden),
    )
    return {
      stages: visible.map((stage) => this.present(stage, stageOrderCounts.get(stage.id) ?? 0)),
      palette: [...STAGE_PALETTE],
      globalStatuses: DEFAULT_ORDER_STAGES.map((row) => ({
        status: row.globalStatus,
        label: globalStatusLabel(row.globalStatus),
        color: row.color,
        phase: lifecycleStatus(row.globalStatus)?.phase ?? 'exception',
        meaning: lifecycleStatus(row.globalStatus)?.hint.fr ?? row.name,
        explanation: lifecycleStatus(row.globalStatus)?.explanation.fr ?? '',
        systemOnly: lifecycleStatus(row.globalStatus)?.fulfillmentOnlyTarget ?? false,
        orderCount: orderCounts.get(row.globalStatus) ?? 0,
        entries: LIFECYCLE_EDGES.filter((edge) => edge.to === row.globalStatus).map(
          (edge) => lifecycleStatus(edge.from)?.meaning.fr ?? edge.from,
        ),
        exits: LIFECYCLE_EDGES.filter((edge) => edge.from === row.globalStatus).map(
          (edge) => lifecycleStatus(edge.to)?.meaning.fr ?? edge.to,
        ),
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
      isDefault?: boolean
    },
  ) {
    const name = input.name.trim()
    if (!name) throw new BadRequestException('Nom requis')
    this.assertStatus(input.globalStatus)
    const position = await this.nextPosition(tenantId)
    return this.prisma.$transaction(async (tx) => {
      if (input.isDefault) {
        await tx.orderStage.updateMany({
          where: { tenantId, globalStatus: input.globalStatus, hidden: false, isDefault: true },
          data: { isDefault: false },
        })
      }
      const stage = await tx.orderStage.create({
        data: {
          tenantId,
          name,
          description: input.description?.trim() ?? '',
          color: this.color(input.color),
          globalStatus: input.globalStatus,
          position,
          enabled: true,
          isDefault: input.isDefault === true,
          hidden: false,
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
      isDefault?: boolean
      enabled?: boolean
      reassignToStageId?: string | null
    },
  ) {
    const current = await this.requireStage(tenantId, id)
    const statusChanging = Boolean(input.globalStatus && input.globalStatus !== current.globalStatus)
    if (statusChanging) {
      const orders = await this.prisma.order.count({ where: { stageId: id } })
      if (orders > 0 && !input.reassignToStageId) {
        throw new ConflictException({
          code: 'STAGE_HAS_ORDERS',
          count: orders,
          message: 'Choisissez une étape de l’ancien statut pour recevoir ces commandes.',
        })
      }
      if (input.reassignToStageId) {
        await this.assertSameStatusTarget(tenantId, current.globalStatus, input.reassignToStageId, id)
      }
    }
    return this.prisma.$transaction(async (tx) => {
      if (statusChanging && input.reassignToStageId) {
        await tx.order.updateMany({ where: { stageId: id }, data: { stageId: input.reassignToStageId } })
      }
      if (input.isDefault) {
        await tx.orderStage.updateMany({
          where: {
            tenantId,
            globalStatus: input.globalStatus ?? current.globalStatus,
            hidden: false,
            isDefault: true,
            id: { not: id },
          },
          data: { isDefault: false },
        })
      }
      const stage = await tx.orderStage.update({
        where: { id },
        data: {
          name: input.name?.trim() || undefined,
          description: input.description != null ? input.description.trim() : undefined,
          color: input.color ? this.color(input.color) : undefined,
          globalStatus: input.globalStatus,
          isDefault: input.isDefault,
          enabled: input.enabled,
        },
        include: STAGE_INCLUDE,
      })
      return this.present(stage)
    })
  }

  async duplicate(tenantId: string, id: string) {
    const current = await this.requireStage(tenantId, id)
    const created = await this.create(tenantId, {
      name: `${current.name} (copie)`,
      description: current.description,
      color: current.color,
      globalStatus: current.globalStatus,
    })
    // Recopier les accès par équipe de l’étape source.
    if (current.teamAccess.length) {
      await this.prisma.teamStageAccess.createMany({
        data: current.teamAccess.map((row) => ({
          teamId: row.teamId,
          stageId: created.id,
          canView: row.canView,
          canManage: row.canManage,
        })),
        skipDuplicates: true,
      })
    }
    return this.requireStage(tenantId, created.id).then((stage) => this.present(stage))
  }

  async remove(
    tenantId: string,
    id: string,
    reassignToStageId?: string | null,
    fallbackToSystem = false,
  ) {
    const current = await this.requireStage(tenantId, id)
    const orderCount = await this.prisma.order.count({ where: { stageId: id } })
    let targetId = reassignToStageId ?? null
    if (fallbackToSystem && orderCount > 0) {
      const fallback = await this.prisma.orderStage.findFirst({
        where: { tenantId, globalStatus: current.globalStatus, hidden: true },
        select: { id: true },
      })
      if (!fallback) throw new BadRequestException('Repli système introuvable pour ce statut.')
      targetId = fallback.id
    }
    if (orderCount > 0 && !targetId) {
      throw new ConflictException({
        code: 'STAGE_HAS_ORDERS',
        count: orderCount,
        message: 'Déplacez les commandes vers une autre étape du même statut.',
      })
    }
    if (targetId && !fallbackToSystem) {
      await this.assertSameStatusTarget(tenantId, current.globalStatus, targetId, id)
    }
    await this.prisma.$transaction(async (tx) => {
      if (targetId) {
        await tx.order.updateMany({ where: { stageId: id }, data: { stageId: targetId } })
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
    await this.assertCanManageStage(tenantId, actor, target.id)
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

  /** Accès étapes par équipe (Restreindre l’accès aux étapes) : filtre Voir. */
  private async applyStageAccess<T extends { id: string }>(
    tenantId: string,
    actor: Actor,
    stages: T[],
  ): Promise<T[]> {
    if (!actor.userId || actor.role === MembershipRole.OWNER || actor.role === MembershipRole.TENANT_ADMIN) {
      return stages
    }
    const teamRows = await this.prisma.workTeamMember.findMany({
      where: { userId: actor.userId, team: { tenantId } },
      select: {
        team: {
          select: {
            id: true,
            permissions: true,
            restrictStages: true,
            stageAccess: { select: { stageId: true, canView: true, canManage: true } },
          },
        },
      },
    })
    const access = computeEffectiveAccess(
      false,
      teamRows.map((row) => ({
        id: row.team.id,
        permissions: sanitizePermissionKeys(row.team.permissions),
        restrictStages: row.team.restrictStages,
        stageAccess: row.team.stageAccess,
      })),
    )
    if (access.stagesUnrestricted || !access.stageView) return stages
    const view = new Set(access.stageView)
    return stages.filter((stage) => view.has(stage.id))
  }

  /** Gérer : le déplacement vers une étape exige canManage quand l’accès est restreint. */
  private async assertCanManageStage(tenantId: string, actor: Actor, stageId: string) {
    if (!actor.userId || actor.role === MembershipRole.OWNER || actor.role === MembershipRole.TENANT_ADMIN) {
      return
    }
    const teamRows = await this.prisma.workTeamMember.findMany({
      where: { userId: actor.userId, team: { tenantId } },
      select: {
        team: {
          select: {
            id: true,
            permissions: true,
            restrictStages: true,
            stageAccess: { select: { stageId: true, canView: true, canManage: true } },
          },
        },
      },
    })
    const access = computeEffectiveAccess(
      false,
      teamRows.map((row) => ({
        id: row.team.id,
        permissions: sanitizePermissionKeys(row.team.permissions),
        restrictStages: row.team.restrictStages,
        stageAccess: row.team.stageAccess,
      })),
    )
    if (access.stagesUnrestricted || !access.stageManage) return
    if (!access.stageManage.includes(stageId)) {
      throw new ForbiddenException('Vous n’avez pas la permission de gérer cette étape.')
    }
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
    const ids = stageIds.filter((id): id is string => Boolean(id))
    if (!ids.length) return
    if (!actor.userId || actor.role === MembershipRole.OWNER || actor.role === MembershipRole.TENANT_ADMIN) return
    const teamRows = await this.prisma.workTeamMember.findMany({
      where: { userId: actor.userId, team: { tenantId } },
      select: {
        team: {
          select: {
            id: true,
            permissions: true,
            restrictStages: true,
            stageAccess: { select: { stageId: true, canView: true, canManage: true } },
          },
        },
      },
    })
    const access = computeEffectiveAccess(
      false,
      teamRows.map((row) => ({
        id: row.team.id,
        permissions: sanitizePermissionKeys(row.team.permissions),
        restrictStages: row.team.restrictStages,
        stageAccess: row.team.stageAccess,
      })),
    )
    if (access.stagesUnrestricted || !access.stageView) return
    const stages = await this.prisma.orderStage.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, name: true },
    })
    for (const stage of stages) {
      if (!access.stageView.includes(stage.id)) {
        throw new ForbiddenException(`Vous n’avez pas accès à l’étape « ${stage.name} ».`)
      }
    }
  }

  private async nextPosition(tenantId: string) {
    const last = await this.prisma.orderStage.findFirst({
      where: { tenantId, hidden: false },
      orderBy: { position: 'desc' },
      select: { position: true },
    })
    return (last?.position ?? 0) + 10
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
    hidden?: boolean
    teamAccess: Array<{ teamId: string; canView: boolean; team: { id: string; name: string } }>
  }, orderCount = 0) {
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
      orderCount,
      // Lecture seule, dérivé de TeamStageAccess : équipes pouvant voir l’étape.
      teams: stage.teamAccess
        .filter((row) => row.canView)
        .map((row) => ({ id: row.team.id, name: row.team.name })),
    }
  }
}
