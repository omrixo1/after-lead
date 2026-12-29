import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  Optional,
  forwardRef,
} from '@nestjs/common'
import {
  AuditSource,
  MembershipRole,
  OrderStatus,
  PickTaskStatus,
  PickWaveKind,
  Prisma,
  ReservationMode,
  WmsPrepackAllocationStatus,
} from '@prisma/client'
import { randomBytes } from 'crypto'

import { ActivityLogService } from '../activity/activity-log.service'
import { apiMessage } from '../common/api-text'
import { TenantMetaCacheService } from '../common/tenant/tenant-meta-cache.service'
import { storedReason } from '../common/stored-reason'
import { seedOrderStages, syncModeStages } from '../orders/order-stages'
import { OrderTransitionService } from '../orders/order-transition.service'
import { PrismaService } from '../prisma/prisma.service'
import type { StoredOrderLine } from './inventory.types'
import { InventorySettingsService } from './inventory-settings.service'
import { StockService } from './stock.service'
import { WmsPrepackService } from './wms-prepack.service'

export type ReservationModeJobStatus = 'PENDING' | 'RUNNING' | 'DONE' | 'FAILED'

export type ReservationModeJob = {
  id: string
  to: ReservationMode
  status: ReservationModeJobStatus
  done: number
  total: number
  error: string | null
  startedAt: string
  finishedAt: string | null
  actorUserId: string
}

export type ReservationModePreview = {
  from: ReservationMode
  to: ReservationMode
  missingTemplates: Array<{ variantId: string; title: string; sku: string | null; isBundle: boolean }>
  shelfReservedOrders: number
  parcelReservedOrders: number
  openPickTasks: number
  canApply: boolean
  blockers: string[]
  /** Explains what the switch does to shelf-reserved open orders. */
  shelfOrdersFate: string
  /** Explains what happens to open pick tasks. */
  pickTasksFate: string
  /** Explains missing pack templates for the merchant. */
  missingTemplatesFate: string
}

const OPEN_FULFILL_STATUSES: OrderStatus[] = [
  OrderStatus.CONFIRMED,
  OrderStatus.PACKING,
  OrderStatus.READY_TO_SHIP,
  OrderStatus.AWAITING_STOCK,
  OrderStatus.AWAITING_PARCEL,
  OrderStatus.STORE_PICKUP,
]

function newJobId() {
  return `rmj_${randomBytes(10).toString('hex')}`
}

function parseJob(raw: unknown): ReservationModeJob | null {
  if (!raw || typeof raw !== 'object') return null
  const j = raw as Partial<ReservationModeJob>
  if (!j.id || (j.to !== 'SHELF' && j.to !== 'PARCEL_ONLY')) return null
  if (!j.status || !j.startedAt || typeof j.done !== 'number' || typeof j.total !== 'number') return null
  return {
    id: String(j.id),
    to: j.to,
    status: j.status,
    done: j.done,
    total: j.total,
    error: j.error ?? null,
    startedAt: String(j.startedAt),
    finishedAt: j.finishedAt ?? null,
    actorUserId: String(j.actorUserId ?? ''),
  }
}

@Injectable()
export class ReservationModeService {
  private readonly logger = new Logger(ReservationModeService.name)
  /** In-process workers — one per tenant. Survives client abort; cancelled on new job. */
  private readonly workers = new Map<string, { jobId: string; abort: AbortController }>()

  constructor(
    private readonly prisma: PrismaService,
    private readonly metaCache: TenantMetaCacheService,
    @Inject(forwardRef(() => InventorySettingsService))
    private readonly inventorySettings: InventorySettingsService,
    @Inject(forwardRef(() => StockService))
    private readonly stock: StockService,
    @Inject(forwardRef(() => WmsPrepackService))
    private readonly prepack: WmsPrepackService,
    @Inject(forwardRef(() => OrderTransitionService))
    private readonly transitions: OrderTransitionService,
    @Optional() private readonly activity?: ActivityLogService,
  ) {}

  async preview(tenantId: string, to: ReservationMode): Promise<ReservationModePreview> {
    const settings = await this.inventorySettings.getSettings(tenantId)
    const from = settings.reservationMode ?? ReservationMode.SHELF
    const blockers: string[] = []

    const missingTemplates =
      to === ReservationMode.PARCEL_ONLY ? await this.prepack.listVariantsMissingTemplate(tenantId) : []

    const [shelfReservedOrders, parcelReservedOrders, openPickTasks] = await Promise.all([
      this.countShelfReservedOrders(tenantId),
      this.prisma.wmsPrepackAllocation
        .groupBy({
          by: ['orderId'],
          where: {
            tenantId,
            status: { in: [WmsPrepackAllocationStatus.RESERVED, WmsPrepackAllocationStatus.USED] },
            order: { status: { in: OPEN_FULFILL_STATUSES } },
          },
        })
        .then((rows) => rows.length),
      this.prisma.$queryRaw<Array<{ c: bigint }>>`
        SELECT COUNT(*)::bigint AS c
        FROM "PickTask" t
        JOIN "Order" o ON o.id = t."orderId"
        WHERE t."tenantId" = ${tenantId}
          AND t.status::text IN ('OPEN', 'IN_PROGRESS')
          AND o.status::text = ANY(${OPEN_FULFILL_STATUSES.map(String)})
      `.then((rows) => Number(rows[0]?.c ?? 0)),
    ])

    const shelfOrdersFate =
      to === ReservationMode.PARCEL_ONLY
        ? apiMessage('inventory.reservationFate.shelfToParcel').message
        : apiMessage('inventory.reservationFate.parcelToShelf').message
    const pickTasksFate =
      to === ReservationMode.PARCEL_ONLY
        ? apiMessage('inventory.reservationFate.picksCancel').message
        : apiMessage('inventory.reservationFate.picksKeep').message
    const missingTemplatesFate =
      to === ReservationMode.PARCEL_ONLY
        ? apiMessage('inventory.reservationFate.missingTemplates').message
        : ''

    return {
      from,
      to,
      missingTemplates,
      shelfReservedOrders,
      parcelReservedOrders,
      openPickTasks,
      canApply: blockers.length === 0 && from !== to,
      blockers,
      shelfOrdersFate,
      pickTasksFate,
      missingTemplatesFate,
    }
  }

  /**
   * Fast path: flip the setting + enqueue background re-reserve.
   * Idempotent: retry / double-click while a job for the same target is active returns that job.
   */
  async apply(args: {
    tenantId: string
    to: ReservationMode
    role?: MembershipRole | null
    actorUserId: string
  }): Promise<{
    settings: Awaited<ReturnType<InventorySettingsService['getSettings']>>
    preview: ReservationModePreview
    job: ReservationModeJob
  }> {
    this.inventorySettings.assertManage(args.role)
    const preview = await this.preview(args.tenantId, args.to)

    const existing = await this.readJob(args.tenantId)
    if (existing && (existing.status === 'PENDING' || existing.status === 'RUNNING')) {
      if (existing.to === args.to) {
        return {
          settings: await this.inventorySettings.getSettings(args.tenantId),
          preview: { ...preview, from: args.to, canApply: false },
          job: existing,
        }
      }
      throw new BadRequestException(apiMessage('inventory.reservationModeJobBusy'))
    }

    if (!preview.canApply) {
      // Already on target: if a prior FAILED job left work unfinished, re-enqueue reconcile.
      const settingsNow = await this.inventorySettings.getSettings(args.tenantId)
      if (settingsNow.reservationMode === args.to) {
        const job = await this.enqueueJob({
          tenantId: args.tenantId,
          to: args.to,
          actorUserId: args.actorUserId,
          flipSetting: false,
        })
        return {
          settings: await this.inventorySettings.getSettings(args.tenantId),
          preview: { ...preview, canApply: false },
          job,
        }
      }
      throw new BadRequestException(
        preview.blockers[0] ?? apiMessage('inventory.reservationModeInvalid'),
      )
    }

    const job = await this.enqueueJob({
      tenantId: args.tenantId,
      to: args.to,
      actorUserId: args.actorUserId,
      flipSetting: true,
    })
    await this.logModeChange(args.tenantId, preview.from, args.to, args.actorUserId, args.role)

    return {
      settings: await this.inventorySettings.getSettings(args.tenantId),
      preview: { ...preview, from: args.to, canApply: false },
      job,
    }
  }

  /** Who switched the reservation mode, and when (Réglages › Journal d’activité). */
  private async logModeChange(
    tenantId: string,
    from: ReservationMode,
    to: ReservationMode,
    actorUserId: string,
    role?: MembershipRole | null,
  ) {
    if (!this.activity) return
    try {
      await this.activity.append(this.prisma, {
        tenantId,
        actorUserId,
        actorRole: role ?? null,
        action: 'settings.reservation_mode.changed',
        entityType: 'TenantInventorySettings',
        entityId: tenantId,
        summaryParams: { from, to },
        description: `Reservation mode ${from} → ${to}`,
        changes: { reservationMode: { before: from, after: to } },
        source: AuditSource.WEB,
        metadata: { module: 'inventory' },
      })
    } catch (err) {
      this.logger.error(`reservation mode audit failed: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  async getJob(tenantId: string): Promise<ReservationModeJob | null> {
    return this.readJob(tenantId)
  }

  private async enqueueJob(args: {
    tenantId: string
    to: ReservationMode
    actorUserId: string
    flipSetting: boolean
  }): Promise<ReservationModeJob> {
    const prev = this.workers.get(args.tenantId)
    if (prev) prev.abort.abort()

    const job: ReservationModeJob = {
      id: newJobId(),
      to: args.to,
      status: 'PENDING',
      done: 0,
      total: 0,
      error: null,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      actorUserId: args.actorUserId,
    }

    await this.prisma.tenantInventorySettings.upsert({
      where: { tenantId: args.tenantId },
      create: {
        tenantId: args.tenantId,
        reservationMode: args.to,
        reservationModeJob: job as never,
      },
      update: {
        ...(args.flipSetting ? { reservationMode: args.to } : {}),
        reservationModeJob: job as never,
      },
    })
    this.metaCache.invalidatePrefix(TenantMetaCacheService.settingsKey(args.tenantId))

    // Stages follow the reservation mode: « À étiqueter » (parcel) / « Confirmée » (shelf) swap as the
    // default stage of CONFIRMED and take its orders. WMS on/off never changes the stage flow.
    await seedOrderStages(this.prisma, args.tenantId)
    await syncModeStages(this.prisma, args.tenantId, args.to)

    const abort = new AbortController()
    this.workers.set(args.tenantId, { jobId: job.id, abort })
    // User-triggered — run even when DISABLE_BACKGROUND_JOBS (same pattern as prepare queue kick).
    setImmediate(() => {
      void this.runJob(args.tenantId, job.id, args.to, args.actorUserId, abort.signal)
    })
    return job
  }

  private static readonly JOB_CHUNK = 200

  private async runJob(
    tenantId: string,
    jobId: string,
    to: ReservationMode,
    actorUserId: string,
    signal: AbortSignal,
  ) {
    try {
      const orderRows = await this.prisma.order.findMany({
        where: {
          tenantId,
          OR: [
            {
              status: {
                in: [
                  OrderStatus.CONFIRMED,
                  OrderStatus.PACKING,
                  OrderStatus.READY_TO_SHIP,
                  OrderStatus.STORE_PICKUP,
                ],
              },
            },
            { status: OrderStatus.AWAITING_STOCK, confirmedAt: { not: null } },
            { status: OrderStatus.AWAITING_PARCEL },
          ],
        },
        select: { id: true },
        orderBy: [{ confirmedAt: 'asc' }, { createdAt: 'asc' }],
      })
      const allIds = orderRows.map((o) => o.id)

      if (signal.aborted) return
      await this.writeJob(tenantId, jobId, {
        status: 'RUNNING',
        total: allIds.length,
        done: 0,
      })

      if (to === ReservationMode.PARCEL_ONLY && allIds.length) {
        // Cancel picks once up-front (set-based), not per order.
        await this.prisma.pickTask.updateMany({
          where: {
            tenantId,
            orderId: { in: allIds },
            status: { in: [PickTaskStatus.OPEN, PickTaskStatus.IN_PROGRESS] },
          },
          data: { status: PickTaskStatus.CANCELLED, completedAt: new Date() },
        })
        await this.prisma.pickWave.updateMany({
          where: {
            tenantId,
            kind: { in: [PickWaveKind.MONO, PickWaveKind.MULTI] },
            status: { in: ['OPEN', 'PICKING'] },
          },
          data: { status: 'CANCELLED', completedAt: new Date() },
        })
      }

      let done = 0
      for (let i = 0; i < allIds.length; i += ReservationModeService.JOB_CHUNK) {
        if (signal.aborted) return
        const chunkIds = allIds.slice(i, i + ReservationModeService.JOB_CHUNK)
        const orders = await this.prisma.order.findMany({
          where: { id: { in: chunkIds } },
          select: { id: true, lines: true, warehouseId: true, status: true },
        })
        if (to === ReservationMode.PARCEL_ONLY) {
          await this.reReserveChunkParcel(tenantId, orders, actorUserId)
        } else {
          await this.reReserveChunkShelf(tenantId, orders, actorUserId)
        }
        done += chunkIds.length
        await this.writeJob(tenantId, jobId, { done })
      }

      if (signal.aborted) return

      await this.writeJob(tenantId, jobId, {
        status: 'DONE',
        done: allIds.length,
        total: allIds.length,
        finishedAt: new Date().toISOString(),
        error: null,
      })
      this.logger.log(`Tenant ${tenantId}: reservation mode job ${jobId} → ${to} (${allIds.length} orders)`)
    } catch (err) {
      if (signal.aborted) return
      const message = err instanceof Error ? err.message : String(err)
      this.logger.error(`Tenant ${tenantId}: reservation mode job ${jobId} failed: ${message}`)
      await this.writeJob(tenantId, jobId, {
        status: 'FAILED',
        error: message.slice(0, 500),
        finishedAt: new Date().toISOString(),
      })
    } finally {
      const cur = this.workers.get(tenantId)
      if (cur?.jobId === jobId) this.workers.delete(tenantId)
    }
  }

  /** Chunk: set-based shelf + prepack RELEASE, then bulk AWAITING_PARCEL (or tryReserve if free parcels). */
  private async reReserveChunkParcel(
    tenantId: string,
    orders: Array<{ id: string; lines: unknown; warehouseId: string | null; status: OrderStatus }>,
    actorUserId: string,
  ) {
    const ids = orders.map((o) => o.id)
    await this.stock.releaseOrdersBatch(tenantId, ids, actorUserId)
    await this.prepack.releaseForOrdersBatch(tenantId, ids)

    const variantIds = new Set<string>()
    for (const o of orders) {
      for (const l of o.lines as StoredOrderLine[]) {
        if (l.variantId && l.requiresShipping !== false && l.lineType !== 'CUSTOM') {
          variantIds.add(l.variantId)
        }
      }
    }
    for (const variantId of variantIds) {
      await this.prepack.ensureUnitTemplate(tenantId, variantId, actorUserId)
    }

    const freeRows = await this.prisma.$queryRaw<Array<{ c: bigint }>>`
      SELECT COUNT(*)::bigint AS c
      FROM "WmsPrepackStock" s
      JOIN "Warehouse" w ON w.id = s."warehouseId"
      WHERE w."tenantId" = ${tenantId} AND s."qtyParcels" > s."qtyReserved"
    `
    const hasFreeParcels = Number(freeRows[0]?.c ?? 0) > 0

    if (!hasFreeParcels) {
      // Fast path for mode switch: no packed stock yet → all wait for parcels (set-based).
      const reason = storedReason('reReserveAfterEdit').reason
      await this.prisma.$executeRaw`
        UPDATE "Order"
        SET
          status = 'AWAITING_PARCEL'::"OrderStatus",
          "parcelWaitJson" = '[]'::jsonb,
          "confirmedAt" = COALESCE("confirmedAt", NOW()),
          "updatedAt" = NOW()
        WHERE id IN (${Prisma.join(ids)})
          AND status <> 'AWAITING_PARCEL'::"OrderStatus"
      `
      const needHistory = orders.filter((o) => o.status !== OrderStatus.AWAITING_PARCEL)
      if (needHistory.length) {
        const histIds = needHistory.map((o) => o.id)
        await this.prisma.orderStatusHistory.updateMany({
          where: { orderId: { in: histIds }, exitedAt: null },
          data: { exitedAt: new Date() },
        })
        await this.prisma.orderStatusHistory.createMany({
          data: needHistory.map((o) => ({
            orderId: o.id,
            fromStatus: o.status,
            toStatus: OrderStatus.AWAITING_PARCEL,
            reason,
            reasonCode: 'reReserveAfterEdit',
            actorUserId,
            reasonParams: { changeSource: 'system', rule: 'reReserveAfterEdit' },
          })),
        })
      }
      return
    }

    for (const order of orders) {
      await this.reReserveOrderParcel(tenantId, order, actorUserId)
    }
  }

  private async reReserveChunkShelf(
    tenantId: string,
    orders: Array<{ id: string; lines: unknown; warehouseId: string | null; status: OrderStatus }>,
    actorUserId: string,
  ) {
    const ids = orders.map((o) => o.id)
    await this.prepack.releaseForOrdersBatch(tenantId, ids)
    for (const order of orders) {
      await this.reReserveOrderShelf(tenantId, order, actorUserId)
    }
  }

  private async reReserveOrderParcel(
    tenantId: string,
    order: { id: string; lines: unknown; warehouseId: string | null; status: OrderStatus },
    actorUserId: string,
  ) {
    const lines = order.lines as StoredOrderLine[]
    await this.stock.releaseOrder({
      tenantId,
      orderId: order.id,
      lines,
      actorUserId,
      reason: storedReason('releaseModeChange').reason,
    })
    await this.prepack.releaseForOrder(tenantId, order.id)

    const reserved = await this.prepack.tryReserveAtConfirm({
      tenantId,
      orderId: order.id,
      lines,
      preferredWarehouseId: order.warehouseId,
      actorUserId,
    })
    if (reserved.ok) {
      await this.prisma.order.update({
        where: { id: order.id },
        data: {
          warehouseId: reserved.warehouseId,
          parcelWaitJson: Prisma.DbNull,
          confirmedAt: new Date(),
        },
      })
      if (
        order.status !== OrderStatus.CONFIRMED &&
        order.status !== OrderStatus.PACKING &&
        order.status !== OrderStatus.READY_TO_SHIP &&
        order.status !== OrderStatus.STORE_PICKUP
      ) {
        await this.transitions.transition(order.id, OrderStatus.CONFIRMED, {
          tenantId,
          actorUserId,
          reason: storedReason('reReserveAfterEdit').reason,
          source: 'system',
        })
      }
    } else {
      await this.prisma.order.update({
        where: { id: order.id },
        data: {
          warehouseId: reserved.warehouseId ?? order.warehouseId,
          parcelWaitJson: reserved.missing as never,
          confirmedAt: new Date(),
        },
      })
      if (order.status !== OrderStatus.AWAITING_PARCEL) {
        await this.transitions.transition(order.id, OrderStatus.AWAITING_PARCEL, {
          tenantId,
          actorUserId,
          reason: storedReason('reReserveAfterEdit').reason,
          source: 'system',
        })
      }
    }
  }

  private async reReserveOrderShelf(
    tenantId: string,
    order: { id: string; lines: unknown; warehouseId: string | null; status: OrderStatus },
    actorUserId: string,
  ) {
    const lines = order.lines as StoredOrderLine[]
    await this.prepack.releaseForOrder(tenantId, order.id)
    const reserve = await this.stock.tryReserveOrder({
      tenantId,
      orderId: order.id,
      lines,
      actorUserId,
      preferredWarehouseId: order.warehouseId,
    })
    if (reserve.ok) {
      await this.prisma.order.update({
        where: { id: order.id },
        data: {
          warehouseId: reserve.warehouseId,
          parcelWaitJson: Prisma.DbNull,
        },
      })
      if (order.status === OrderStatus.AWAITING_PARCEL || order.status === OrderStatus.AWAITING_STOCK) {
        await this.transitions.transition(order.id, OrderStatus.CONFIRMED, {
          tenantId,
          actorUserId,
          reason: storedReason('reReserveAfterEdit').reason,
          source: 'system',
        })
      }
    } else {
      await this.prisma.order.update({
        where: { id: order.id },
        data: {
          parcelWaitJson: Prisma.DbNull,
          confirmedAt: new Date(),
        },
      })
      if (order.status !== OrderStatus.AWAITING_STOCK) {
        await this.transitions.transition(order.id, OrderStatus.AWAITING_STOCK, {
          tenantId,
          actorUserId,
          reason: storedReason('reReserveAfterEdit').reason,
          source: 'system',
        })
      }
    }
  }

  private async readJob(tenantId: string): Promise<ReservationModeJob | null> {
    const row = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId },
      select: { reservationModeJob: true },
    })
    return parseJob(row?.reservationModeJob)
  }

  private async writeJob(
    tenantId: string,
    jobId: string,
    patch: Partial<ReservationModeJob>,
  ) {
    const cur = (await this.readJob(tenantId)) ?? null
    if (!cur || cur.id !== jobId) return
    const next: ReservationModeJob = { ...cur, ...patch }
    await this.prisma.tenantInventorySettings.update({
      where: { tenantId },
      data: { reservationModeJob: next as never },
    })
    this.metaCache.invalidatePrefix(TenantMetaCacheService.settingsKey(tenantId))
  }

  private async countShelfReservedOrders(tenantId: string): Promise<number> {
    const rows = await this.prisma.$queryRaw<Array<{ c: bigint }>>`
      SELECT COUNT(DISTINCT m."orderId")::bigint AS c
      FROM "InventoryMovement" m
      JOIN "Order" o ON o.id = m."orderId"
      WHERE m."tenantId" = ${tenantId}
        AND m.type = 'RESERVE'::"InventoryMovementType"
        AND o.status::text = ANY(${OPEN_FULFILL_STATUSES.map(String)})
        AND (
          SELECT COUNT(*) FROM "InventoryMovement" r
          WHERE r."orderId" = m."orderId" AND r.type = 'RELEASE'::"InventoryMovementType"
            AND r."variantId" = m."variantId"
            AND COALESCE(r."reserveCycle", 0) = COALESCE(m."reserveCycle", 0)
        ) < (
          SELECT COUNT(*) FROM "InventoryMovement" r2
          WHERE r2."orderId" = m."orderId" AND r2.type = 'RESERVE'::"InventoryMovementType"
            AND r2."variantId" = m."variantId"
            AND COALESCE(r2."reserveCycle", 0) = COALESCE(m."reserveCycle", 0)
        )
    `
    return Number(rows[0]?.c ?? 0)
  }
}
