import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common'
import { OrderStatus, Prisma } from '@prisma/client'

import {
  formatTnPhoneDisplay,
  normalizeTnPhone,
  phoneSearchDigits,
  type NormalizedOrderLine,
} from '../apps/core/normalized-order'
import { canTransition } from '../apps/core/order-status'
import type { StoredOrderLine } from '../inventory/inventory.types'
import { StockService } from '../inventory/stock.service'
import { PrismaService } from '../prisma/prisma.service'
import { ConfirmationQueueEventsService } from './confirmation-queue-events.service'
import {
  addMinutesClampedToWorkday,
  resolveRecallAt,
} from './confirmation-schedule'
import {
  DEFAULT_CONFIRMATION_SETTINGS,
  HEARTBEAT_EXTEND_MS,
  LOCK_TTL_MS,
  SLA_MS,
  UNDO_WINDOW_MS,
  type CallOutcome,
  type ConfirmStatusTarget,
  type ConfirmationPrefs,
  type RecallPreset,
  type TenantConfirmationSettingsDto,
} from './confirmation.types'

@Injectable()
export class ConfirmationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queueEvents: ConfirmationQueueEventsService,
    @Optional() private readonly stock?: StockService,
  ) {}

  async getMembership(tenantId: string, userId: string) {
    const m = await this.prisma.membership.findUnique({
      where: { userId_tenantId: { userId, tenantId } },
    })
    if (!m || m.disabledAt) throw new BadRequestException('Membre inactif')
    return m
  }

  async sessionState(tenantId: string, agentUserId: string) {
    await this.releaseExpiredLocks()
    const session = await this.activeSession(tenantId, agentUserId)
    const prefs = await this.getPrefs(tenantId, agentUserId)
    const stats = await this.stats(tenantId, agentUserId, prefs)
    const agent = await this.prisma.user.findUnique({
      where: { id: agentUserId },
      select: { id: true, fullName: true, email: true },
    })
    const membership = await this.getMembership(tenantId, agentUserId)

    let state: 'NO_SESSION' | 'ACTIVE' | 'PAUSED' | 'ENDED' = 'NO_SESSION'
    if (session) {
      state = session.pausedAt ? 'PAUSED' : 'ACTIVE'
    }

    const currentLock = session
      ? await this.prisma.confirmationLock.findFirst({
          where: {
            agentUserId,
            sessionId: session.id,
            expiresAt: { gt: new Date() },
          },
        })
      : null

    return {
      state,
      session: session
        ? {
            id: session.id,
            startedAt: session.startedAt.toISOString(),
            pausedAt: session.pausedAt?.toISOString() ?? null,
            pausedMs: session.pausedMs,
            processedCount: session.processedCount,
            confirmedCount: session.confirmedCount,
          }
        : null,
      agent: {
        id: agentUserId,
        name: agent?.fullName?.trim() || agent?.email || 'Agent',
        dailyGoal: membership.dailyConfirmationGoal,
      },
      prefs,
      stats,
      currentOrderId: currentLock?.orderId ?? null,
    }
  }

  async startSession(tenantId: string, agentUserId: string) {
    const existing = await this.activeSession(tenantId, agentUserId)
    if (existing) {
      if (existing.pausedAt) return this.resumeSession(tenantId, agentUserId)
      return this.sessionState(tenantId, agentUserId)
    }
    await this.prisma.confirmationSession.create({
      data: { tenantId, agentUserId },
    })
    return this.sessionState(tenantId, agentUserId)
  }

  async pauseSession(tenantId: string, agentUserId: string) {
    const session = await this.requireActiveSession(tenantId, agentUserId)
    if (session.pausedAt) return this.sessionState(tenantId, agentUserId)
    await this.prisma.confirmationSession.update({
      where: { id: session.id },
      data: { pausedAt: new Date() },
    })
    return this.sessionState(tenantId, agentUserId)
  }

  async resumeSession(tenantId: string, agentUserId: string) {
    const session = await this.requireActiveSession(tenantId, agentUserId)
    if (!session.pausedAt) return this.sessionState(tenantId, agentUserId)
    const add = Date.now() - session.pausedAt.getTime()
    await this.prisma.confirmationSession.update({
      where: { id: session.id },
      data: {
        pausedAt: null,
        pausedMs: session.pausedMs + Math.max(0, add),
      },
    })
    return this.sessionState(tenantId, agentUserId)
  }

  async endSession(tenantId: string, agentUserId: string) {
    const session = await this.activeSession(tenantId, agentUserId)
    if (!session) return this.sessionState(tenantId, agentUserId)
    let pausedMs = session.pausedMs
    if (session.pausedAt) {
      pausedMs += Math.max(0, Date.now() - session.pausedAt.getTime())
    }
    await this.prisma.$transaction([
      this.prisma.confirmationLock.deleteMany({
        where: { sessionId: session.id },
      }),
      this.prisma.confirmationSession.update({
        where: { id: session.id },
        data: { endedAt: new Date(), pausedAt: null, pausedMs },
      }),
    ])
    return this.sessionState(tenantId, agentUserId)
  }

  async savePrefs(tenantId: string, agentUserId: string, prefs: ConfirmationPrefs) {
    await this.getMembership(tenantId, agentUserId)
    await this.prisma.membership.update({
      where: { userId_tenantId: { userId: agentUserId, tenantId } },
      data: { confirmationPrefs: prefs as Prisma.InputJsonValue },
    })
    return this.sessionState(tenantId, agentUserId)
  }

  /**
   * Compteurs file d’appels (agent-scoped pour today/session).
   * - traitées (processed*) = toute ConfirmationAttempt non annulée (confirmée, rappel, no_answer, annulée…).
   * - confirmées (confirmed*) ⊆ traitées = outcome === 'confirmed' uniquement.
   */
  async stats(tenantId: string, agentUserId: string, prefs?: ConfirmationPrefs) {
    const p = prefs ?? (await this.getPrefs(tenantId, agentUserId))
    const membership = await this.getMembership(tenantId, agentUserId)
    const waiting = await this.countEligible(tenantId, agentUserId, p)

    const dayStart = new Date()
    dayStart.setHours(0, 0, 0, 0)
    const now = new Date()

    const [processedToday, confirmedToday, connectedStores, nextCallback, session] =
      await Promise.all([
        this.prisma.confirmationAttempt.count({
          where: {
            tenantId,
            agentUserId,
            undoneAt: null,
            createdAt: { gte: dayStart },
          },
        }),
        this.prisma.confirmationAttempt.count({
          where: {
            tenantId,
            agentUserId,
            undoneAt: null,
            outcome: 'confirmed',
            createdAt: { gte: dayStart },
          },
        }),
        this.prisma.appConnection.count({
          where: { tenantId, status: 'CONNECTED' },
        }),
        this.prisma.order.findFirst({
          where: {
            tenantId,
            isCod: true,
            unreachableAt: null,
            status: OrderStatus.POSTPONED,
            callbackAt: { gt: now },
          },
          orderBy: { callbackAt: 'asc' },
          select: { callbackAt: true },
        }),
        this.activeSession(tenantId, agentUserId),
      ])

    return {
      waiting,
      /** Toutes les tentatives agent aujourd’hui (tous outcomes). */
      processedToday,
      /** Outcomes confirmed aujourd’hui (⊆ processedToday). */
      confirmedToday,
      /** Tentatives de la session active (compteur session). */
      processedInSession: session?.processedCount ?? 0,
      /** Confirmées de la session (⊆ processedInSession). */
      confirmedInSession: session?.confirmedCount ?? 0,
      dailyGoal: membership.dailyConfirmationGoal,
      hasConnectedStore: connectedStores > 0,
      nextCallbackAt: nextCallback?.callbackAt?.toISOString() ?? null,
    }
  }

  async next(tenantId: string, agentUserId: string) {
    await this.releaseExpiredLocks()
    const session = await this.requireActiveSession(tenantId, agentUserId)
    if (session.pausedAt) {
      throw new BadRequestException('Session en pause — reprenez avant d’appeler')
    }

    const existing = await this.prisma.confirmationLock.findFirst({
      where: {
        agentUserId,
        sessionId: session.id,
        expiresAt: { gt: new Date() },
      },
    })
    if (existing) {
      return this.orderCard(tenantId, existing.orderId, agentUserId)
    }

    const prefs = await this.getPrefs(tenantId, agentUserId)
    const orderId = await this.pickNextOrderId(tenantId, agentUserId, prefs)
    if (!orderId) {
      return { order: null, empty: true as const }
    }

    const expiresAt = new Date(Date.now() + LOCK_TTL_MS)
    try {
      await this.prisma.confirmationLock.create({
        data: {
          orderId,
          tenantId,
          agentUserId,
          sessionId: session.id,
          expiresAt,
        },
      })
    } catch {
      // Race: retry once
      const retry = await this.pickNextOrderId(tenantId, agentUserId, prefs)
      if (!retry) return { order: null, empty: true as const }
      await this.prisma.confirmationLock.create({
        data: {
          orderId: retry,
          tenantId,
          agentUserId,
          sessionId: session.id,
          expiresAt: new Date(Date.now() + LOCK_TTL_MS),
        },
      })
      return this.orderCard(tenantId, retry, agentUserId)
    }
    return this.orderCard(tenantId, orderId, agentUserId)
  }

  async heartbeat(tenantId: string, agentUserId: string) {
    const session = await this.requireActiveSession(tenantId, agentUserId)
    const updated = await this.prisma.confirmationLock.updateMany({
      where: {
        agentUserId,
        sessionId: session.id,
        expiresAt: { gt: new Date() },
      },
      data: { expiresAt: new Date(Date.now() + HEARTBEAT_EXTEND_MS) },
    })
    return { ok: true, renewed: updated.count }
  }

  async applyOutcome(args: {
    tenantId: string
    agentUserId: string
    outcome: CallOutcome
    reason?: string
    recallPreset?: RecallPreset
    callbackAt?: string
    confirmStatus?: ConfirmStatusTarget
  }) {
    const session = await this.requireActiveSession(args.tenantId, args.agentUserId)
    if (session.pausedAt) throw new BadRequestException('Session en pause')

    const lock = await this.prisma.confirmationLock.findFirst({
      where: {
        agentUserId: args.agentUserId,
        sessionId: session.id,
        expiresAt: { gt: new Date() },
      },
    })
    if (!lock) throw new BadRequestException('Aucune commande verrouillée')

    const order = await this.prisma.order.findFirst({
      where: { id: lock.orderId, tenantId: args.tenantId },
    })
    if (!order) throw new NotFoundException('Commande introuvable')

    const settings = await this.getSettings(args.tenantId)
    const now = new Date()
    let outcome = args.outcome
    if (outcome === 'postpone') outcome = 'recall'

    const planned = this.planOutcome({
      outcome,
      reason: args.reason,
      recallPreset: args.recallPreset,
      callbackAt: args.callbackAt,
      confirmStatus: args.confirmStatus,
      orderStatus: order.status,
      attemptCount: order.attemptCount,
      now,
      settings,
    })

    const lines = (Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[]
    let stockShortages: Array<{
      variantId: string
      title: string
      sku: string | null
      need: number
      available: number
    }> | null = null

    // Reserve stock when confirming (unless agent forced AWAITING_STOCK).
    if (
      this.stock &&
      outcome === 'confirmed' &&
      planned.nextStatus === OrderStatus.CONFIRMED
    ) {
      const reserve = await this.stock.tryReserveOrder({
        tenantId: args.tenantId,
        orderId: order.id,
        lines,
        actorUserId: args.agentUserId,
      })
      if (!reserve.ok) {
        planned.nextStatus = OrderStatus.AWAITING_STOCK
        planned.confirmed = false
        stockShortages = reserve.shortages
      }
    }

    // Release reservation on cancel of a reserved order.
    if (
      this.stock &&
      planned.nextStatus === OrderStatus.CANCELLED &&
      order.status === OrderStatus.CONFIRMED
    ) {
      await this.stock.releaseOrder({
        tenantId: args.tenantId,
        orderId: order.id,
        lines,
        actorUserId: args.agentUserId,
      })
    }

    const attempt = await this.prisma.$transaction(async (tx) => {
      const created = await tx.confirmationAttempt.create({
        data: {
          orderId: order.id,
          tenantId: args.tenantId,
          sessionId: session.id,
          agentUserId: args.agentUserId,
          outcome,
          reason: planned.reason,
          previousStatus: order.status,
          previousCallbackAt: order.callbackAt,
          previousAttemptCount: order.attemptCount,
          previousUnreachableAt: order.unreachableAt,
          nextStatus: planned.nextStatus,
          callbackAt: planned.callbackAt,
        },
      })
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: planned.nextStatus,
          callbackAt: planned.callbackAt,
          attemptCount: planned.nextAttemptCount,
          unreachableAt: planned.unreachableAt,
        },
      })
      if (planned.nextStatus !== order.status) {
        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            fromStatus: order.status,
            toStatus: planned.nextStatus,
            actorUserId: args.agentUserId,
            reason: planned.reason || `Appel: ${outcome}`,
          },
        })
      }
      await tx.confirmationLock.delete({ where: { orderId: order.id } })
      await tx.confirmationSession.update({
        where: { id: session.id },
        data: {
          processedCount: { increment: 1 },
          ...(planned.confirmed ? { confirmedCount: { increment: 1 } } : {}),
        },
      })
      return created
    })

    const next = await this.next(args.tenantId, args.agentUserId)
    const undoExpiresAt = new Date(Date.now() + UNDO_WINDOW_MS)
    await this.prisma.confirmationAttempt.update({
      where: { id: attempt.id },
      data: { undoExpiresAt },
    })
    // Autres agents en file vide / compteur restantes
    this.queueEvents.notifyOrderAvailable(args.tenantId, {
      reason: 'lock_released',
    })
    return {
      ...next,
      stockShortages,
      undo: {
        attemptId: attempt.id,
        expiresAt: undoExpiresAt.toISOString(),
      },
    }
  }

  /** Relâche le lock sans tentative — passe à la suivante. */
  async skip(tenantId: string, agentUserId: string) {
    const session = await this.requireActiveSession(tenantId, agentUserId)
    if (session.pausedAt) throw new BadRequestException('Session en pause')
    await this.prisma.confirmationLock.deleteMany({
      where: { agentUserId, sessionId: session.id },
    })
    this.queueEvents.notifyOrderAvailable(tenantId, { reason: 'lock_released' })
    return this.next(tenantId, agentUserId)
  }

  async undo(tenantId: string, agentUserId: string, attemptId: string) {
    const attempt = await this.prisma.confirmationAttempt.findFirst({
      where: { id: attemptId, tenantId, agentUserId },
    })
    if (!attempt) throw new NotFoundException('Tentative introuvable')
    if (attempt.undoneAt) throw new BadRequestException('Déjà annulée')
    const deadline =
      attempt.undoExpiresAt?.getTime() ?? attempt.createdAt.getTime() + UNDO_WINDOW_MS
    if (Date.now() > deadline) {
      throw new BadRequestException('Délai d’annulation dépassé (3 s)')
    }

    const session = await this.activeSession(tenantId, agentUserId)
    const order = await this.prisma.order.findUnique({ where: { id: attempt.orderId } })
    // Undo CONFIRMED → RELEASE reserved qty (idempotent).
    if (
      this.stock &&
      order &&
      attempt.nextStatus === OrderStatus.CONFIRMED &&
      attempt.outcome === 'confirmed'
    ) {
      const lines = (Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[]
      await this.stock.releaseOrder({
        tenantId,
        orderId: order.id,
        lines,
        actorUserId: agentUserId,
      })
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: attempt.orderId },
        data: {
          status: attempt.previousStatus,
          callbackAt: attempt.previousCallbackAt,
          attemptCount: attempt.previousAttemptCount,
          unreachableAt: attempt.previousUnreachableAt,
        },
      })
      await tx.confirmationAttempt.update({
        where: { id: attempt.id },
        data: { undoneAt: new Date() },
      })
      if (session) {
        await tx.confirmationSession.update({
          where: { id: session.id },
          data: {
            processedCount: { decrement: 1 },
            ...(attempt.outcome === 'confirmed' && attempt.nextStatus === OrderStatus.CONFIRMED
              ? { confirmedCount: { decrement: 1 } }
              : {}),
          },
        })
      }
      // Re-lock undone order for this agent (drop whatever /next took after outcome)
      if (session && !session.pausedAt) {
        await tx.confirmationLock.deleteMany({
          where: {
            OR: [{ orderId: attempt.orderId }, { agentUserId, sessionId: session.id }],
          },
        })
        await tx.confirmationLock.create({
          data: {
            orderId: attempt.orderId,
            tenantId,
            agentUserId,
            sessionId: session.id,
            expiresAt: new Date(Date.now() + LOCK_TTL_MS),
          },
        })
      }
    })

    return this.orderCard(tenantId, attempt.orderId, agentUserId)
  }

  async getSettings(tenantId: string): Promise<TenantConfirmationSettingsDto> {
    const row = await this.prisma.tenantConfirmationSettings.findUnique({
      where: { tenantId },
    })
    if (!row) return { ...DEFAULT_CONFIRMATION_SETTINGS }
    return {
      maxAttempts: row.maxAttempts,
      maxAttemptsAction: row.maxAttemptsAction === 'cancel' ? 'cancel' : 'unreachable',
      delayNoAnswerMin: row.delayNoAnswerMin,
      delayBusyMin: row.delayBusyMin,
      delayHesitantMin: row.delayHesitantMin,
      delayPhoneOffMin: row.delayPhoneOffMin,
      workdayStart: row.workdayStart,
      workdayEnd: row.workdayEnd,
      timezone: row.timezone,
    }
  }

  async updateSettings(tenantId: string, patch: Partial<TenantConfirmationSettingsDto>) {
    const current = await this.getSettings(tenantId)
    const next = { ...current, ...patch }
    await this.prisma.tenantConfirmationSettings.upsert({
      where: { tenantId },
      create: { tenantId, ...next, updatedAt: new Date() },
      update: { ...next, updatedAt: new Date() },
    })
    return this.getSettings(tenantId)
  }

  async listUnreachable(tenantId: string) {
    const rows = await this.prisma.order.findMany({
      where: { tenantId, unreachableAt: { not: null } },
      orderBy: { unreachableAt: 'desc' },
      take: 100,
      select: {
        id: true,
        externalNumber: true,
        customerName: true,
        customerPhone: true,
        attemptCount: true,
        unreachableAt: true,
        status: true,
        total: true,
        currency: true,
      },
    })
    return {
      items: rows.map((r) => ({
        ...r,
        phone: formatTnPhoneDisplay(r.customerPhone),
        total: Number(r.total),
        unreachableAt: r.unreachableAt?.toISOString() ?? null,
      })),
    }
  }

  async listAttempts(tenantId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: { id: true, callbackAt: true, attemptCount: true },
    })
    if (!order) throw new NotFoundException('Commande introuvable')
    const attempts = await this.prisma.confirmationAttempt.findMany({
      where: { orderId, tenantId, undoneAt: null },
      orderBy: { createdAt: 'desc' },
      take: 50,
    })
    const agents = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(attempts.map((a) => a.agentUserId))] } },
      select: { id: true, fullName: true, email: true },
    })
    const byId = new Map(agents.map((a) => [a.id, a.fullName?.trim() || a.email]))
    return {
      attemptCount: order.attemptCount,
      callbackAt: order.callbackAt?.toISOString() ?? null,
      attempts: attempts.map((a) => ({
        id: a.id,
        outcome: a.outcome,
        reason: a.reason,
        callbackAt: a.callbackAt?.toISOString() ?? null,
        nextStatus: a.nextStatus,
        createdAt: a.createdAt.toISOString(),
        agentName: byId.get(a.agentUserId) ?? a.agentUserId,
      })),
    }
  }

  private planOutcome(args: {
    outcome: CallOutcome
    reason?: string
    recallPreset?: RecallPreset
    callbackAt?: string
    confirmStatus?: ConfirmStatusTarget
    orderStatus: OrderStatus
    attemptCount: number
    now: Date
    settings: TenantConfirmationSettingsDto
  }) {
    const { outcome, settings, now } = args
    let nextStatus: OrderStatus = args.orderStatus
    let callbackAt: Date | null = null
    let attemptBump = 0
    let confirmed = false
    let reason = args.reason?.trim() || null
    let unreachableAt: Date | null = null

    const softCallback = (mins: number) => {
      nextStatus =
        args.orderStatus === OrderStatus.POSTPONED ? OrderStatus.POSTPONED : OrderStatus.PENDING
      callbackAt = addMinutesClampedToWorkday(now, mins, settings)
      attemptBump = 1
    }

    switch (outcome) {
      case 'confirmed': {
        const target = args.confirmStatus ?? 'CONFIRMED'
        if (target === 'AWAITING_STOCK') nextStatus = OrderStatus.AWAITING_STOCK
        else if (target === 'POSTPONED') nextStatus = OrderStatus.POSTPONED
        else nextStatus = OrderStatus.CONFIRMED
        callbackAt = null
        confirmed = nextStatus === OrderStatus.CONFIRMED
        break
      }
      case 'recall':
        nextStatus = OrderStatus.POSTPONED
        callbackAt = resolveRecallAt(args.recallPreset, args.callbackAt, now, settings)
        attemptBump = 1
        break
      case 'hesitant':
        softCallback(settings.delayHesitantMin)
        break
      case 'no_answer':
        softCallback(settings.delayNoAnswerMin)
        break
      case 'busy':
        softCallback(settings.delayBusyMin)
        break
      case 'phone_off':
        softCallback(settings.delayPhoneOffMin)
        break
      case 'cancelled':
        if (!reason) throw new BadRequestException('Motif d’annulation requis')
        nextStatus = OrderStatus.CANCELLED
        break
      case 'price_refuse':
        nextStatus = OrderStatus.CANCELLED
        reason = 'prix'
        break
      case 'delivery_refuse':
        nextStatus = OrderStatus.CANCELLED
        reason = reason || 'delivery_refuse'
        break
      case 'fake_number':
        nextStatus = OrderStatus.CANCELLED
        reason = reason || 'fake_number'
        break
      case 'wrong_number':
        nextStatus = OrderStatus.CANCELLED
        reason = reason || 'wrong_number'
        break
      case 'duplicate':
        nextStatus = OrderStatus.CANCELLED
        reason = reason || 'duplicate'
        break
      case 'product_unavailable':
        nextStatus = OrderStatus.CANCELLED
        reason = reason || 'product_unavailable'
        break
      case 'out_of_zone':
        nextStatus = OrderStatus.CANCELLED
        reason = reason || 'out_of_zone'
        break
      case 'test_order':
        nextStatus = OrderStatus.CANCELLED
        reason = reason || 'test_order'
        break
      default:
        throw new BadRequestException('Outcome inconnu')
    }

    let nextAttemptCount = args.attemptCount + attemptBump
    if (
      attemptBump > 0 &&
      nextStatus !== OrderStatus.CANCELLED &&
      nextStatus !== OrderStatus.CONFIRMED &&
      nextAttemptCount >= settings.maxAttempts
    ) {
      if (settings.maxAttemptsAction === 'cancel') {
        nextStatus = OrderStatus.CANCELLED
        reason = reason || 'injoignable_max_attempts'
        callbackAt = null
      } else {
        unreachableAt = now
        callbackAt = null
      }
    }

    if (
      nextStatus !== args.orderStatus &&
      !canTransition(args.orderStatus, nextStatus) &&
      !(
        (args.orderStatus === OrderStatus.PENDING || args.orderStatus === OrderStatus.POSTPONED) &&
        (nextStatus === OrderStatus.CONFIRMED ||
          nextStatus === OrderStatus.AWAITING_STOCK ||
          nextStatus === OrderStatus.CANCELLED ||
          nextStatus === OrderStatus.POSTPONED ||
          nextStatus === OrderStatus.PENDING)
      )
    ) {
      throw new BadRequestException(`Transition invalide ${args.orderStatus} → ${nextStatus}`)
    }

    return {
      nextStatus,
      callbackAt,
      nextAttemptCount,
      confirmed,
      reason,
      unreachableAt,
    }
  }

  async patchOrder(
    tenantId: string,
    agentUserId: string,
    orderId: string,
    body: {
      customerName?: string
      customerPhone?: string
      shippingAddress?: string
      shippingGov?: string
      shippingCity?: string
      shippingFee?: number
      lines?: NormalizedOrderLine[]
      shippingNotes?: string
    },
  ) {
    const lock = await this.prisma.confirmationLock.findFirst({
      where: {
        orderId,
        agentUserId,
        tenantId,
        expiresAt: { gt: new Date() },
      },
    })
    if (!lock) throw new BadRequestException('Commande non verrouillée par vous')

    const data: Prisma.OrderUpdateInput = {}
    if (body.customerName != null) data.customerName = body.customerName.trim()
    if (body.customerPhone != null) data.customerPhone = normalizeTnPhone(body.customerPhone)
    if (body.shippingAddress != null) data.shippingAddress = body.shippingAddress.trim()
    if (body.shippingGov != null) data.shippingGov = body.shippingGov.trim() || null
    if (body.shippingCity != null) data.shippingCity = body.shippingCity.trim()
    if (body.shippingNotes != null) data.shippingNotes = body.shippingNotes.trim() || null
    if (body.shippingFee != null) data.shippingFee = new Prisma.Decimal(body.shippingFee)
    if (body.lines) {
      data.lines = body.lines as unknown as Prisma.InputJsonValue
      const sub = body.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0)
      const fee = body.shippingFee != null ? body.shippingFee : undefined
      if (fee != null) data.total = new Prisma.Decimal(sub + fee)
      else {
        const current = await this.prisma.order.findUnique({ where: { id: orderId } })
        if (current) data.total = new Prisma.Decimal(sub + Number(current.shippingFee))
      }
    }

    await this.prisma.order.update({ where: { id: orderId }, data })
    return this.orderCard(tenantId, orderId, agentUserId)
  }

  async setDailyGoal(tenantId: string, membershipId: string, goal: number) {
    const n = Math.max(1, Math.min(500, Math.floor(goal)))
    const m = await this.prisma.membership.findFirst({
      where: { id: membershipId, tenantId },
    })
    if (!m) throw new NotFoundException('Membre introuvable')
    return this.prisma.membership.update({
      where: { id: membershipId },
      data: { dailyConfirmationGoal: n },
      select: {
        id: true,
        userId: true,
        role: true,
        dailyConfirmationGoal: true,
      },
    })
  }

  private async orderCard(tenantId: string, orderId: string, agentUserId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      include: {
        connection: { select: { id: true, name: true, provider: true, externalAccountId: true } },
      },
    })
    if (!order) throw new NotFoundException('Commande introuvable')

    const lines = Array.isArray(order.lines) ? (order.lines as NormalizedOrderLine[]) : []
    const subtotal = lines.reduce((s, l) => s + Number(l.quantity) * Number(l.unitPrice), 0)
    const shippingFee = Number(order.shippingFee)
    const ageMs = Date.now() - order.createdAt.getTime()
    const slaBreach = order.status === OrderStatus.PENDING && ageMs > SLA_MS

    const history = await this.prisma.order.findMany({
      where: {
        tenantId,
        customerPhone: order.customerPhone,
        id: { not: order.id },
      },
      orderBy: { createdAt: 'desc' },
      take: 12,
      select: {
        id: true,
        externalNumber: true,
        status: true,
        total: true,
        currency: true,
        createdAt: true,
      },
    })
    const bad = history.filter(
      (h) => h.status === OrderStatus.RETURNED || h.status === OrderStatus.CANCELLED,
    ).length
    const returnRate = history.length ? Math.round((bad / history.length) * 100) : 0
    const attempts = await this.prisma.confirmationAttempt.findMany({
      where: { orderId, tenantId, undoneAt: null },
      orderBy: { createdAt: 'desc' },
      take: 20,
    })

    return {
      empty: false as const,
      order: {
        id: order.id,
        externalNumber: order.externalNumber,
        status: order.status,
        source: order.source,
        connection: order.connection,
        createdAt: order.createdAt.toISOString(),
        attemptCount: order.attemptCount,
        callbackAt: order.callbackAt?.toISOString() ?? null,
        attempts: attempts.map((a) => ({
          id: a.id,
          outcome: a.outcome,
          reason: a.reason,
          callbackAt: a.callbackAt?.toISOString() ?? null,
          createdAt: a.createdAt.toISOString(),
        })),
        slaBreach,
        customerName: order.customerName,
        phone: formatTnPhoneDisplay(order.customerPhone),
        phoneE164: order.customerPhone,
        shippingAddress: order.shippingAddress,
        shippingGov: order.shippingGov,
        shippingCity: order.shippingCity,
        shippingNotes: order.shippingNotes,
        promoCode: order.promoCode,
        currency: order.currency,
        isCod: order.isCod,
        lines: lines.map((l) => ({
          title: l.title,
          variantTitle: l.variantTitle ?? null,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          imageUrl: l.imageUrl ?? null,
          lineTotal: Number(l.quantity) * Number(l.unitPrice),
        })),
        subtotal,
        shippingFee,
        total: Number(order.total),
        history: {
          count: history.length,
          returnRate,
          highRisk: returnRate >= 40 && history.length >= 2,
          items: history.map((h) => ({
            id: h.id,
            externalNumber: h.externalNumber,
            status: h.status,
            total: Number(h.total),
            currency: h.currency,
            createdAt: h.createdAt.toISOString(),
          })),
        },
        lockedByMe: true,
        agentUserId,
      },
    }
  }

  private async pickNextOrderId(
    tenantId: string,
    agentUserId: string,
    prefs: ConfirmationPrefs,
  ): Promise<string | null> {
    const now = new Date()
    const locked = await this.prisma.confirmationLock.findMany({
      where: { expiresAt: { gt: now } },
      select: { orderId: true },
    })
    const lockedIds = locked.map((l) => l.orderId)

    const where = this.eligibleWhere(tenantId, prefs, lockedIds)
    const candidates = await this.prisma.order.findMany({
      where,
      select: {
        id: true,
        status: true,
        createdAt: true,
        callbackAt: true,
        attemptCount: true,
      },
      take: 80,
    })
    if (!candidates.length) return null

    const prioritize = prefs.prioritize !== false
    const slaCut = new Date(Date.now() - SLA_MS)

    candidates.sort((a, b) => {
      if (!prioritize) {
        return a.createdAt.getTime() - b.createdAt.getTime()
      }
      const aCb = a.callbackAt && a.callbackAt <= now ? 0 : 1
      const bCb = b.callbackAt && b.callbackAt <= now ? 0 : 1
      if (aCb !== bCb) return aCb - bCb
      if (aCb === 0 && bCb === 0) {
        return (a.callbackAt!.getTime() - b.callbackAt!.getTime())
      }
      const aSla = a.status === OrderStatus.PENDING && a.createdAt < slaCut ? 0 : 1
      const bSla = b.status === OrderStatus.PENDING && b.createdAt < slaCut ? 0 : 1
      if (aSla !== bSla) return aSla - bSla
      if (a.attemptCount !== b.attemptCount) return a.attemptCount - b.attemptCount
      return b.createdAt.getTime() - a.createdAt.getTime()
    })

    return candidates[0]?.id ?? null
  }

  private eligibleWhere(
    tenantId: string,
    prefs: ConfirmationPrefs,
    lockedIds: string[],
  ): Prisma.OrderWhereInput {
    const now = new Date()
    const and: Prisma.OrderWhereInput[] = [
      { tenantId },
      { isCod: true },
      { unreachableAt: null },
      {
        OR: [
          { status: OrderStatus.PENDING },
          { status: OrderStatus.POSTPONED, callbackAt: { lte: now } },
        ],
      },
    ]
    if (lockedIds.length) and.push({ id: { notIn: lockedIds } })

    if (prefs.connectionId) and.push({ connectionId: prefs.connectionId })
    if (prefs.source) and.push({ source: prefs.source })
    if (prefs.governorate) {
      and.push({ shippingGov: { equals: prefs.governorate, mode: 'insensitive' } })
    }
    if (prefs.amountMin != null) and.push({ total: { gte: prefs.amountMin } })
    if (prefs.amountMax != null) and.push({ total: { lte: prefs.amountMax } })
    if (prefs.attemptsMax != null) and.push({ attemptCount: { lte: prefs.attemptsMax } })
    if (prefs.createdFrom) and.push({ createdAt: { gte: new Date(prefs.createdFrom) } })
    if (prefs.createdTo) and.push({ createdAt: { lte: new Date(prefs.createdTo) } })

    if (prefs.priority === 'callbacks') {
      and.push({ callbackAt: { lte: now } })
    } else if (prefs.priority === 'sla') {
      and.push({
        status: OrderStatus.PENDING,
        createdAt: { lte: new Date(Date.now() - SLA_MS) },
      })
    } else if (prefs.priority === 'new') {
      and.push({
        status: OrderStatus.PENDING,
        createdAt: { gte: new Date(Date.now() - 6 * 60 * 60 * 1000) },
      })
    }

    const q = prefs.q?.trim()
    if (q) {
      const digits = phoneSearchDigits(q)
      and.push({
        OR: [
          { customerName: { contains: q, mode: 'insensitive' } },
          { externalNumber: { contains: q, mode: 'insensitive' } },
          { id: { contains: q } },
          ...(digits
            ? [
                { customerPhone: { contains: digits } },
                { customerPhone: { contains: normalizeTnPhone(q) } },
              ]
            : []),
        ],
      })
    }

    return { AND: and }
  }

  private async countEligible(
    tenantId: string,
    _agentUserId: string,
    prefs: ConfirmationPrefs,
  ) {
    await this.releaseExpiredLocks()
    const locked = await this.prisma.confirmationLock.findMany({
      where: { expiresAt: { gt: new Date() } },
      select: { orderId: true },
    })
    return this.prisma.order.count({
      where: this.eligibleWhere(
        tenantId,
        prefs,
        locked.map((l) => l.orderId),
      ),
    })
  }

  private async getPrefs(tenantId: string, agentUserId: string): Promise<ConfirmationPrefs> {
    const m = await this.getMembership(tenantId, agentUserId)
    const raw = m.confirmationPrefs
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      return raw as ConfirmationPrefs
    }
    return { prioritize: true, priority: 'all' }
  }

  private activeSession(tenantId: string, agentUserId: string) {
    return this.prisma.confirmationSession.findFirst({
      where: { tenantId, agentUserId, endedAt: null },
      orderBy: { startedAt: 'desc' },
    })
  }

  private async requireActiveSession(tenantId: string, agentUserId: string) {
    const s = await this.activeSession(tenantId, agentUserId)
    if (!s) throw new BadRequestException('Aucune session active — démarrez une session')
    return s
  }

  private async releaseExpiredLocks() {
    const expired = await this.prisma.confirmationLock.findMany({
      where: { expiresAt: { lte: new Date() } },
      select: { tenantId: true },
    })
    if (!expired.length) return
    await this.prisma.confirmationLock.deleteMany({
      where: { expiresAt: { lte: new Date() } },
    })
    const tenants = new Set(expired.map((e) => e.tenantId))
    for (const tenantId of tenants) {
      this.queueEvents.notifyOrderAvailable(tenantId, { reason: 'lock_released' })
    }
  }
}
