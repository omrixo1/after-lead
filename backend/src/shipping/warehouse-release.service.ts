import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional, forwardRef } from '@nestjs/common'
import { OrderStatus, WarehouseReleaseMode } from '@prisma/client'

import { isWarehouseAutoReleaseEnabled } from '../common/feature-flags'
import { scopeJobTenants } from '../common/jobs-scope'
import { runScheduledJob } from '../common/run-job'
import { InventorySettingsService } from '../inventory/inventory-settings.service'
import { OrderChangeHooks } from '../orders/order-change-hooks.service'
import { NOT_SCHEDULE_HELD, isScheduleHeld } from '../orders/scheduled-delivery'
import { PrismaService } from '../prisma/prisma.service'
import {
  type EnqueuePrepareResult,
  ShipmentPrepareQueueService,
} from './shipment-prepare-queue.service'

const TUNIS_TZ = 'Africa/Tunis'

/**
 * Call-centre → warehouse handoff (auto / batch / manual retry).
 * Enqueues {@link ShipmentPrepareQueueService} jobs (async, any size).
 */
@Injectable()
export class WarehouseReleaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WarehouseReleaseService.name)
  /** Dedupe batch slots: tenantId|YYYY-MM-DD|HH:mm */
  private readonly firedSlots = new Map<string, number>()
  private batchTimer: ReturnType<typeof setInterval> | null = null

  constructor(
    private readonly prisma: PrismaService,
    private readonly inventorySettings: InventorySettingsService,
    @Inject(forwardRef(() => ShipmentPrepareQueueService))
    private readonly prepareQueue: ShipmentPrepareQueueService,
    @Optional() private readonly changeHooks?: OrderChangeHooks,
  ) {}

  onModuleInit() {
    this.changeHooks?.register('warehouse.autoRelease', async (change) => {
      if (change.toStatus !== OrderStatus.CONFIRMED) return
      if (change.source === 'shipping' || change.source === 'wms') return
      if (
        change.fromStatus !== OrderStatus.PENDING &&
        change.fromStatus !== OrderStatus.POSTPONED &&
        change.fromStatus !== OrderStatus.AWAITING_STOCK &&
        change.fromStatus !== OrderStatus.AWAITING_PARCEL
      ) {
        return
      }
      this.enqueueAfterConfirm(change.tenantId, change.orderId, change.actorUserId)
    })
    this.batchTimer = this.startBatchCron()
  }

  onModuleDestroy() {
    if (this.batchTimer) clearInterval(this.batchTimer)
  }

  /** Eligible for transmission: confirmed (or awaiting stock/parcel) and not yet released. */
  async listUnreleasedIds(tenantId: string, limit = 5_000): Promise<string[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        tenantId,
        releasedToWarehouseAt: null,
        status: {
          in: [OrderStatus.CONFIRMED, OrderStatus.AWAITING_STOCK, OrderStatus.AWAITING_PARCEL],
        },
        ...NOT_SCHEDULE_HELD,
      },
      orderBy: { confirmedAt: 'asc' },
      take: limit,
      select: { id: true },
    })
    return rows.map((r) => r.id)
  }

  async releaseOrders(
    tenantId: string,
    orderIds: string[],
    opts: {
      actorUserId: string
      source: 'auto' | 'batch' | 'manual' | 'retry'
      carrierAccountId?: string
      warehouseId?: string | null
    },
  ): Promise<EnqueuePrepareResult | { jobId: null; total: 0; status: 'COMPLETED' }> {
    const unique = [...new Set(orderIds)].filter(Boolean)
    // Scheduled for a later delivery: released by the scheduled-delivery job, never before (manual / batch / auto).
    const held = unique.length
      ? await this.prisma.order.findMany({
          where: { tenantId, id: { in: unique }, deliveryNotBefore: { not: null }, scheduleReleasedAt: null },
          select: { id: true },
        })
      : []
    const heldIds = new Set(held.map((r) => r.id))
    const ids = unique.filter((id) => !heldIds.has(id))
    if (!ids.length) {
      return { jobId: null, total: 0, status: 'COMPLETED' }
    }
    this.logger.log(
      `warehouse release [${opts.source}] tenant=${tenantId} n=${ids.length}`,
    )
    return this.prepareQueue.enqueue({
      tenantId,
      orderIds: ids,
      actorUserId: opts.actorUserId,
      source: opts.source,
      carrierAccountId: opts.carrierAccountId,
      warehouseId: opts.warehouseId,
    })
  }

  /**
   * After a successful confirm: if mode is AUTO_ON_CONFIRM, release without blocking the agent.
   */
  enqueueAfterConfirm(tenantId: string, orderId: string, actorUserId: string | null | undefined) {
    void this.maybeAutoRelease(tenantId, orderId, actorUserId).catch((err) =>
      this.logger.warn(
        `auto release ${orderId}: ${err instanceof Error ? err.message : String(err)}`,
      ),
    )
  }

  private async maybeAutoRelease(
    tenantId: string,
    orderId: string,
    actorUserId: string | null | undefined,
  ) {
    if (!isWarehouseAutoReleaseEnabled()) return
    const settings = await this.inventorySettings.getSettings(tenantId)
    if (settings.warehouseReleaseMode !== WarehouseReleaseMode.AUTO_ON_CONFIRM) return
    const row = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: { id: true, status: true, releasedToWarehouseAt: true, deliveryNotBefore: true, scheduleReleasedAt: true },
    })
    if (!row || row.releasedToWarehouseAt || isScheduleHeld(row)) return
    if (
      row.status !== OrderStatus.CONFIRMED &&
      row.status !== OrderStatus.AWAITING_STOCK &&
      row.status !== OrderStatus.AWAITING_PARCEL
    ) {
      return
    }
    await this.releaseOrders(tenantId, [orderId], {
      actorUserId: actorUserId || 'system',
      source: 'auto',
    })
  }

  /** Cron: every minute, fire batch slots for tenants in BATCH_SCHEDULE. */
  startBatchCron() {
    const tick = () => {
      void runScheduledJob('warehouse.release.batch', async () => {
        await this.runBatchPass()
      })
    }
    tick()
    return setInterval(tick, 60_000)
  }

  async runBatchPass() {
    if (!isWarehouseAutoReleaseEnabled()) return
    const now = this.tunisNow()
    const hhmm = `${pad2(now.hour)}:${pad2(now.minute)}`
    const dayKey = `${now.year}-${pad2(now.month)}-${pad2(now.day)}`

    const allTenants = await this.prisma.tenantInventorySettings.findMany({
      where: { warehouseReleaseMode: WarehouseReleaseMode.BATCH_SCHEDULE },
      select: { tenantId: true, warehouseReleaseTimes: true },
    })
    // Dev machines: only JOBS_TENANT_ALLOWLIST tenants (skips are logged).
    const tenants = await scopeJobTenants(
      this.prisma,
      'warehouse.release.batch',
      allTenants,
      (t) => t.tenantId,
    )
    for (const t of tenants) {
      const times = t.warehouseReleaseTimes ?? []
      if (!times.includes(hhmm)) continue
      const slotKey = `${t.tenantId}|${dayKey}|${hhmm}`
      const last = this.firedSlots.get(slotKey) ?? 0
      if (Date.now() - last < 50_000) continue
      this.firedSlots.set(slotKey, Date.now())
      this.pruneFiredSlots()
      const ids = await this.listUnreleasedIds(t.tenantId, 5_000)
      if (!ids.length) continue
      try {
        const res = await this.releaseOrders(t.tenantId, ids, {
          actorUserId: 'system',
          source: 'batch',
        })
        this.logger.log(
          `batch release ${t.tenantId} @${hhmm}: job=${res.jobId ?? 'none'} total=${res.total}`,
        )
      } catch (err) {
        this.logger.warn(
          `batch release ${t.tenantId}: ${err instanceof Error ? err.message : String(err)}`,
        )
      }
    }
  }

  private tunisNow() {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: TUNIS_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date())
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0)
    return {
      year: get('year'),
      month: get('month'),
      day: get('day'),
      hour: get('hour'),
      minute: get('minute'),
    }
  }

  private pruneFiredSlots() {
    if (this.firedSlots.size < 500) return
    const cutoff = Date.now() - 36 * 3600_000
    for (const [k, ts] of this.firedSlots) {
      if (ts < cutoff) this.firedSlots.delete(k)
    }
  }
}

function pad2(n: number) {
  return n < 10 ? `0${n}` : String(n)
}
