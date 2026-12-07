import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common'
import { ModuleRef } from '@nestjs/core'
import { AuditSource, OrderCancelReason, OrderStatus, Prisma } from '@prisma/client'

import { ActivityLogService } from '../activity/activity-log.service'
import { apiMessage } from '../common/api-text'
import { scopeJobTenants } from '../common/jobs-scope'
import { runScheduledJob } from '../common/run-job'
import { recallBeforeShipAt } from '../confirmation/confirmation-schedule'
import type { TenantConfirmationSettingsDto } from '../confirmation/confirmation.types'
import { OrderTransitionService } from '../orders/order-transition.service'
import {
  SCHEDULE_LEAD_DAYS_DEFAULT,
  clampLeadDays,
  dateColumn,
  dayOf,
  isReleaseDue,
  isScheduleHeld,
  recallDayFor,
  releaseDayFor,
  scheduleToday,
  validateScheduleDay,
} from '../orders/scheduled-delivery'
import { PrismaService } from '../prisma/prisma.service'
import { WarehouseReleaseService } from './warehouse-release.service'

const RELEASE_INTERVAL_MS = 10 * 60_000
const RELEASE_BATCH = 500

export type SchedulePlan = {
  patch: {
    deliveryNotBefore: Date
    recallBeforeShip: boolean
    scheduleReleasedAt: null
    callbackAt: Date | null
  }
  day: string
  releaseDay: string
  releaseDue: boolean
}

export type RecallOutcome = 'ship_ok' | 'reschedule' | 'cancel'

type Actor = { userId: string | null; name?: string | null }

/**
 * « Confirmer · livrer plus tard »: the order is Confirmée at once (stats, bonus) but stays out of Préparation /
 * Expédition, with no stock or ready bag reserved, until (delivery date − N days). The release job then reserves and
 * hands it to the normal flow (warehouse release mode of the workspace).
 */
@Injectable()
export class ScheduledDeliveryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ScheduledDeliveryService.name)
  private timer: ReturnType<typeof setInterval> | null = null

  constructor(
    private readonly prisma: PrismaService,
    private readonly transitions: OrderTransitionService,
    private readonly warehouseRelease: WarehouseReleaseService,
    private readonly moduleRef: ModuleRef,
    @Optional() private readonly activity?: ActivityLogService,
  ) {}

  onModuleInit() {
    const tick = () => {
      void runScheduledJob('scheduledDelivery.release', async () => {
        await this.releaseDue({ jobScope: true })
      })
    }
    tick()
    this.timer = setInterval(tick, RELEASE_INTERVAL_MS)
    this.timer.unref?.()
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer)
  }

  async leadDays(tenantId: string): Promise<number> {
    const row = await this.prisma.tenantShippingSettings.findUnique({
      where: { tenantId },
      select: { scheduledPrepLeadDays: true },
    })
    return clampLeadDays(row?.scheduledPrepLeadDays ?? SCHEDULE_LEAD_DAYS_DEFAULT)
  }

  private async confirmationSettings(tenantId: string): Promise<TenantConfirmationSettingsDto> {
    const { ConfirmationService } = await import('../confirmation/confirmation.service')
    return this.moduleRef.get(ConfirmationService, { strict: false }).getSettings(tenantId)
  }

  /** Validates the day and computes the order fields (recall task the day before release, when still ahead). */
  async plan(args: {
    tenantId: string
    day: string
    recallBeforeShip: boolean
    now?: Date
    settings?: TenantConfirmationSettingsDto
  }): Promise<SchedulePlan> {
    const now = args.now ?? new Date()
    const today = scheduleToday(now)
    const error = validateScheduleDay(args.day, today)
    if (error) throw new BadRequestException(apiMessage(`scheduledDelivery.${error}` as const))
    const lead = await this.leadDays(args.tenantId)
    const releaseDue = isReleaseDue(args.day, lead, today)
    const recallDay = args.recallBeforeShip && !releaseDue ? recallDayFor(args.day, lead, today) : null
    const callbackAt = recallDay
      ? recallBeforeShipAt(recallDay, args.settings ?? (await this.confirmationSettings(args.tenantId)), now)
      : null
    return {
      patch: {
        deliveryNotBefore: dateColumn(args.day),
        recallBeforeShip: args.recallBeforeShip,
        scheduleReleasedAt: null,
        callbackAt,
      },
      day: args.day,
      releaseDay: releaseDayFor(args.day, lead),
      releaseDue,
    }
  }

  /**
   * Ends the hold: reserves (or Attente stock / colis when short), then follows the workspace release mode.
   * Race-safe (a single caller flips scheduleReleasedAt).
   */
  async releaseOrder(
    tenantId: string,
    orderId: string,
    actor: Actor,
    trigger: 'job' | 'confirm' | 'date' | 'cleared',
  ): Promise<boolean> {
    const claimed = await this.prisma.order.updateMany({
      where: {
        id: orderId,
        tenantId,
        status: OrderStatus.CONFIRMED,
        deliveryNotBefore: trigger === 'cleared' ? undefined : { not: null },
        scheduleReleasedAt: null,
      },
      data: { scheduleReleasedAt: new Date(), callbackAt: null },
    })
    if (claimed.count === 0) return false
    let applied: OrderStatus
    try {
      const res = await this.transitions.reserveDeferredConfirm({ tenantId, orderId, actorUserId: actor.userId })
      applied = res.appliedStatus
    } catch (err) {
      await this.prisma.order.update({ where: { id: orderId }, data: { scheduleReleasedAt: null } })
      throw err
    }
    this.warehouseRelease.enqueueAfterConfirm(tenantId, orderId, actor.userId)
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { externalNumber: true, deliveryNotBefore: true },
    })
    await this.audit(tenantId, orderId, order?.externalNumber ?? null, actor, 'released', {
      day: dayOf(order?.deliveryNotBefore) ?? '',
      status: applied,
      trigger,
    })
    return true
  }

  /** Job: release every scheduled order whose release day has come, oldest delivery date first. */
  async releaseDue(opts: { now?: Date; tenantId?: string; jobScope?: boolean } = {}): Promise<{ released: number }> {
    const today = scheduleToday(opts.now ?? new Date())
    const tenantFilter = opts.tenantId ? Prisma.sql`AND o."tenantId" = ${opts.tenantId}` : Prisma.empty
    const due = await this.prisma.$queryRaw<Array<{ id: string; tenantId: string }>>`
      SELECT o.id, o."tenantId"
      FROM "Order" o
      LEFT JOIN "TenantShippingSettings" s ON s."tenantId" = o."tenantId"
      WHERE o.status = 'CONFIRMED'::"OrderStatus"
        AND o."deliveryNotBefore" IS NOT NULL
        AND o."scheduleReleasedAt" IS NULL
        AND o."deliveryNotBefore" - LEAST(GREATEST(COALESCE(s."scheduledPrepLeadDays", ${SCHEDULE_LEAD_DAYS_DEFAULT}::int), 0), 7)::int
            <= ${today}::date
        ${tenantFilter}
      ORDER BY o."deliveryNotBefore" ASC, o."createdAt" ASC
      LIMIT ${RELEASE_BATCH}
    `
    const rows = opts.jobScope
      ? await scopeJobTenants(this.prisma, 'scheduledDelivery.release', due, (r) => r.tenantId)
      : due
    let released = 0
    const perTenant = new Map<string, number>()
    for (const row of rows) {
      try {
        if (await this.releaseOrder(row.tenantId, row.id, { userId: null }, 'job')) {
          released++
          perTenant.set(row.tenantId, (perTenant.get(row.tenantId) ?? 0) + 1)
        }
      } catch (err) {
        this.logger.warn(`release ${row.id}: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    for (const [tenantId, n] of perTenant) {
      this.logger.log(`scheduled delivery release tenant=${tenantId} day=${today} released=${n}`)
    }
    return { released }
  }

  /** Drawer / recall « Décaler la date »: new day (logged); null = deliver as soon as possible (released now). */
  async changeDate(
    tenantId: string,
    orderId: string,
    input: { date: string | null; recallBeforeShip?: boolean },
    actor: Actor,
  ): Promise<{ deliveryNotBefore: string | null; released: boolean }> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: {
        status: true,
        externalNumber: true,
        deliveryNotBefore: true,
        scheduleReleasedAt: true,
        recallBeforeShip: true,
      },
    })
    if (!order) throw new NotFoundException(apiMessage('scheduledDelivery.notScheduled'))
    if (order.status !== OrderStatus.CONFIRMED) {
      throw new BadRequestException(apiMessage('scheduledDelivery.confirmedOnly'))
    }
    const wasHeld = isScheduleHeld(order)
    if (order.deliveryNotBefore && !wasHeld) {
      throw new BadRequestException(apiMessage('scheduledDelivery.alreadyReleased'))
    }
    if (!order.deliveryNotBefore && order.scheduleReleasedAt == null && input.date) {
      // A plain confirmed order already holds its stock: scheduling it now would hold a reservation for weeks.
      throw new BadRequestException(apiMessage('scheduledDelivery.notScheduled'))
    }
    const from = dayOf(order.deliveryNotBefore)
    if (!input.date) {
      if (!wasHeld) throw new BadRequestException(apiMessage('scheduledDelivery.notScheduled'))
      await this.releaseOrder(tenantId, orderId, actor, 'cleared')
      await this.prisma.order.update({ where: { id: orderId }, data: { deliveryNotBefore: null } })
      await this.audit(tenantId, orderId, order.externalNumber, actor, 'changed', { from: from ?? '', to: '' })
      return { deliveryNotBefore: null, released: true }
    }
    const plan = await this.plan({
      tenantId,
      day: input.date,
      recallBeforeShip: input.recallBeforeShip ?? order.recallBeforeShip,
    })
    await this.prisma.order.update({ where: { id: orderId }, data: plan.patch })
    await this.audit(tenantId, orderId, order.externalNumber, actor, 'changed', { from: from ?? '', to: plan.day })
    const released = plan.releaseDue ? await this.releaseOrder(tenantId, orderId, actor, 'date') : false
    return { deliveryNotBefore: plan.day, released }
  }

  /** « Rappel avant envoi » outcomes. The release itself stays on its scheduled day. */
  async recallOutcome(
    tenantId: string,
    orderId: string,
    input: { outcome: RecallOutcome; date?: string; reason?: string },
    actor: Actor,
  ): Promise<void> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: { status: true, externalNumber: true, deliveryNotBefore: true, scheduleReleasedAt: true },
    })
    if (!order || order.status !== OrderStatus.CONFIRMED || !isScheduleHeld(order)) {
      throw new BadRequestException(apiMessage('scheduledDelivery.notScheduled'))
    }
    const day = dayOf(order.deliveryNotBefore) ?? ''
    if (input.outcome === 'ship_ok') {
      await this.prisma.order.update({ where: { id: orderId }, data: { callbackAt: null } })
      await this.audit(tenantId, orderId, order.externalNumber, actor, 'recallOk', { day })
      return
    }
    if (input.outcome === 'reschedule') {
      if (!input.date) throw new BadRequestException(apiMessage('scheduledDelivery.invalid'))
      await this.changeDate(tenantId, orderId, { date: input.date }, actor)
      return
    }
    // Nothing is reserved while held: cancelling has no stock effect to undo.
    await this.transitions.transition(orderId, OrderStatus.CANCELLED, {
      tenantId,
      actorUserId: actor.userId,
      source: 'queue',
      reason: input.reason?.trim() || 'scheduled_recall_cancel',
      cancelReason: OrderCancelReason.CUSTOMER,
      skipStockEffects: true,
      orderPatch: { callbackAt: null },
    })
    await this.audit(tenantId, orderId, order.externalNumber, actor, 'recallCancelled', { day })
  }

  private async audit(
    tenantId: string,
    orderId: string,
    ref: string | null,
    actor: Actor,
    kind: 'released' | 'changed' | 'recallOk' | 'recallCancelled',
    params: Record<string, string>,
  ) {
    if (!this.activity) return
    const label = ref ?? orderId
    await this.activity
      .record({
        tenantId,
        actorUserId: actor.userId,
        action: `order.schedule.${kind}`,
        entityType: 'Order',
        entityId: orderId,
        entityRef: label,
        summaryKey: `activity.action.order.schedule.${kind}`,
        summaryParams: { ref: label, ...params },
        description: `scheduled delivery ${kind} ${label}`,
        source: actor.userId ? AuditSource.WEB : AuditSource.SCHEDULER,
        metadata: { module: 'orders', kind: `schedule.${kind}`, ...params },
      })
      .catch((err) => this.logger.warn(`schedule audit: ${err instanceof Error ? err.message : String(err)}`))
  }
}
