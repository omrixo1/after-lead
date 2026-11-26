import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common'
import { AuditSource, OrderStatus, Prisma, WmsPrepackAllocationStatus } from '@prisma/client'

import { ActivityLogService } from '../activity/activity-log.service'
import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import type { StoredOrderLine } from './inventory.types'
import { InventorySettingsService } from './inventory-settings.service'
import { WmsEtiquetageService } from './wms-etiquetage.service'

/** Why a scanned label is refused (the screen translates it; nothing changes on the order). */
export type LabelRejectReason =
  | 'cancelled'
  | 'stage'
  | 'not_in_batch'
  | 'not_printed'
  | 'other_store'
  | 'no_bags'

export type LabelScanBag = { packQty: number | null; qty: number; code: string; name: string }

export type LabelScanResult =
  | {
      result: 'ok'
      orderId: string
      ref: string
      /** What the packer must find in the bag: « Pack ×2 », « Unité »… */
      bags: LabelScanBag[]
      titles: string[]
    }
  | { result: 'duplicate'; orderId: string; ref: string; scannedAt: string }
  | {
      result: 'rejected'
      orderId: string
      ref: string
      reason: LabelRejectReason
      /** Current stage name (reason « stage »). */
      stage?: string
      /** Batches the order is in (reason « not_in_batch »). */
      batchNumbers?: number[]
    }
  | { result: 'unknown'; barcode: string }

const BATCH_LIST_LIMIT = 30
const MISSING_LIMIT = 300

/**
 * Label verification gate (PARCEL_ONLY): a print run is a numbered batch; scanning each printed label
 * moves the order from « À étiqueter » to « Prêt à expédier ». Every scan is written to the order's activity.
 */
@Injectable()
export class LabelVerificationService {
  private readonly logger = new Logger(LabelVerificationService.name)
  /** Audit rows are chained (hash), so they are written one at a time, off the scan's critical path. */
  private auditChain: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly prisma: PrismaService,
    private readonly etiquetage: WmsEtiquetageService,
    private readonly inventorySettings: InventorySettingsService,
    @Optional() private readonly activity?: ActivityLogService,
  ) {}

  /** Waits for the pending audit rows (tests, shutdown). */
  flushAudit() {
    return this.auditChain
  }

  private async assertParcelOnly(tenantId: string) {
    const settings = await this.inventorySettings.getSettings(tenantId)
    if (settings.reservationMode !== 'PARCEL_ONLY') {
      throw new BadRequestException(apiMessage('inventory.reservationModeInvalid'))
    }
  }

  /** One print run = one batch (« Lot #12 »). Numbers are sequential per workspace. */
  async createBatch(tenantId: string, createdByUserId: string | null, orderIds: string[]) {
    const ids = [...new Set(orderIds.filter(Boolean))]
    if (!ids.length) return null
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          const last = await tx.labelPrintBatch.aggregate({ where: { tenantId }, _max: { number: true } })
          const batch = await tx.labelPrintBatch.create({
            data: {
              tenantId,
              number: (last._max.number ?? 0) + 1,
              orderCount: ids.length,
              createdByUserId,
            },
            select: { id: true, number: true, orderCount: true, createdAt: true },
          })
          await tx.labelPrintBatchOrder.createMany({
            data: ids.map((orderId) => ({ batchId: batch.id, orderId })),
            skipDuplicates: true,
          })
          return batch
        })
      } catch (err) {
        // Two prints at the same time picked the same number: take the next one.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue
        throw err
      }
    }
    throw new BadRequestException(apiMessage('etiquetage.batchBusy'))
  }

  /** Recent batches, newest first, with how many of their labels are verified. */
  async batches(tenantId: string) {
    await this.assertParcelOnly(tenantId)
    const rows = await this.prisma.labelPrintBatch.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: BATCH_LIST_LIMIT,
      select: { id: true, number: true, orderCount: true, createdAt: true },
    })
    const scanned = rows.length
      ? await this.prisma.labelPrintBatchOrder.groupBy({
          by: ['batchId'],
          where: { batchId: { in: rows.map((r) => r.id) }, scannedAt: { not: null } },
          _count: { _all: true },
        })
      : []
    const byBatch = new Map(scanned.map((s) => [s.batchId, s._count._all]))
    return {
      items: rows.map((r) => ({
        id: r.id,
        number: r.number,
        orderCount: r.orderCount,
        scannedCount: byBatch.get(r.id) ?? 0,
        createdAt: r.createdAt.toISOString(),
      })),
    }
  }

  /** Live counter. Batch: verified / labels still expected. All printed: verified today / + still to verify. */
  async progress(tenantId: string, batchId: string | null) {
    if (batchId) {
      const [total, scanned] = await Promise.all([
        this.prisma.labelPrintBatchOrder.count({
          where: { batchId, batch: { tenantId }, order: { cancelled: false, status: { not: OrderStatus.CANCELLED } } },
        }),
        this.prisma.labelPrintBatchOrder.count({ where: { batchId, batch: { tenantId }, scannedAt: { not: null } } }),
      ])
      return { scanned, total: Math.max(total, scanned) }
    }
    const since = new Date()
    since.setHours(0, 0, 0, 0)
    const [pending, scanned] = await Promise.all([
      this.pendingOrderIds(tenantId).then((ids) => ids.length),
      this.prisma.labelPrintBatchOrder
        .findMany({
          where: { batch: { tenantId }, scannedAt: { gte: since } },
          distinct: ['orderId'],
          select: { orderId: true },
        })
        .then((rows) => rows.length),
    ])
    return { scanned, total: scanned + pending }
  }

  /** Printed, never verified, still « À étiqueter ». */
  private async pendingOrderIds(tenantId: string, batchId?: string | null): Promise<string[]> {
    const rows = await this.prisma.labelPrintBatchOrder.findMany({
      where: {
        batch: { tenantId },
        ...(batchId ? { batchId } : {}),
        scannedAt: null,
        order: { status: OrderStatus.CONFIRMED, cancelled: false },
      },
      distinct: ['orderId'],
      select: { orderId: true },
      take: MISSING_LIMIT,
    })
    return rows.map((r) => r.orderId)
  }

  /** « Terminer »: printed but not scanned. */
  async missing(tenantId: string, batchId: string | null) {
    await this.assertParcelOnly(tenantId)
    const ids = await this.pendingOrderIds(tenantId, batchId)
    if (!ids.length) return { items: [] as Array<never>, total: 0 }
    const orders = await this.prisma.order.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, externalNumber: true, trackingNumber: true, customerName: true },
    })
    const links = await this.prisma.labelPrintBatchOrder.findMany({
      where: { orderId: { in: ids }, batch: { tenantId } },
      select: { orderId: true, batch: { select: { number: true } } },
    })
    const numbers = new Map<string, number[]>()
    for (const l of links) numbers.set(l.orderId, [...(numbers.get(l.orderId) ?? []), l.batch.number])
    const items = orders.map((o) => ({
      orderId: o.id,
      externalNumber: o.externalNumber,
      trackingNumber: o.trackingNumber,
      customerName: o.customerName,
      batchNumbers: (numbers.get(o.id) ?? []).sort((a, b) => a - b),
    }))
    return { items, total: items.length }
  }

  /** « Laisser en À étiqueter »: nothing moves; the decision is kept in the order's activity. */
  async leave(tenantId: string, userId: string, orderIds: string[]) {
    const ids = [...new Set(orderIds.filter(Boolean))].slice(0, MISSING_LIMIT)
    const orders = await this.prisma.order.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, externalNumber: true },
    })
    for (const o of orders) {
      this.audit({
        tenantId,
        userId,
        orderId: o.id,
        ref: o.externalNumber ?? o.id,
        outcome: 'left',
        barcode: o.externalNumber ?? o.id,
      })
    }
    return { left: orders.length }
  }

  /**
   * Scan one label. `batchId` null = any printed label. Nothing changes unless the answer is `ok`
   * (the order then moves to « Prêt à expédier » exactly like the Étiquetage scan).
   */
  async scan(
    tenantId: string,
    args: { barcode: string; batchId: string | null; userId: string; storeIds?: string[] | undefined },
  ): Promise<LabelScanResult & { progress: { scanned: number; total: number } }> {
    await this.assertParcelOnly(tenantId)
    const barcode = args.barcode.trim()
    if (!barcode) throw new BadRequestException(apiMessage('common.required', { field: 'barcode' }))

    const withProgress = async (r: LabelScanResult) => ({ ...r, progress: await this.progress(tenantId, args.batchId) })

    const order = await this.prisma.order.findFirst({
      where: {
        tenantId,
        OR: [{ trackingNumber: barcode }, { externalNumber: barcode }, { id: barcode }],
      },
      select: {
        id: true,
        status: true,
        cancelled: true,
        stageId: true,
        boutiqueId: true,
        externalNumber: true,
        trackingNumber: true,
        lines: true,
        stage: { select: { name: true } },
      },
    })
    if (!order) {
      this.audit({ tenantId, userId: args.userId, orderId: null, ref: barcode, outcome: 'unknown', barcode })
      return withProgress({ result: 'unknown', barcode })
    }
    const ref = order.externalNumber?.trim() || order.trackingNumber?.trim() || order.id.slice(0, 10)
    const reject = async (reason: LabelRejectReason, extra?: { stage?: string; batchNumbers?: number[] }) => {
      this.audit({
        tenantId,
        userId: args.userId,
        orderId: order.id,
        ref,
        outcome: 'rejected',
        barcode,
        reason,
        ...extra,
      })
      return withProgress({ result: 'rejected', orderId: order.id, ref, reason, ...extra })
    }

    if (args.storeIds && (!order.boutiqueId || !args.storeIds.includes(order.boutiqueId))) {
      return reject('other_store')
    }
    if (order.cancelled || order.status === OrderStatus.CANCELLED) return reject('cancelled')

    const links = await this.prisma.labelPrintBatchOrder.findMany({
      where: { orderId: order.id, batch: { tenantId } },
      select: { batchId: true, scannedAt: true, batch: { select: { number: true } } },
    })

    if (order.status !== OrderStatus.CONFIRMED) {
      const lastScan = links.reduce<Date | null>(
        (acc, l) => (l.scannedAt && (!acc || l.scannedAt > acc) ? l.scannedAt : acc),
        null,
      )
      if (lastScan) {
        this.audit({ tenantId, userId: args.userId, orderId: order.id, ref, outcome: 'duplicate', barcode, at: lastScan })
        return withProgress({ result: 'duplicate', orderId: order.id, ref, scannedAt: lastScan.toISOString() })
      }
      return reject('stage', { stage: order.stage?.name ?? order.status })
    }

    if (!links.length) return reject('not_printed')
    if (args.batchId && !links.some((l) => l.batchId === args.batchId)) {
      return reject('not_in_batch', { batchNumbers: links.map((l) => l.batch.number).sort((a, b) => a - b) })
    }

    // The format the packer must find in the bag, read before the bags are consumed.
    const allocations = await this.prisma.wmsPrepackAllocation.findMany({
      where: { tenantId, orderId: order.id, status: WmsPrepackAllocationStatus.RESERVED },
      select: { templateId: true, template: { select: { code: true, name: true, lines: { select: { qty: true } } } } },
    })
    if (!allocations.length) return reject('no_bags')

    const committed = await this.etiquetage.commitReady(tenantId, order, args.userId)
    if (!committed) return reject('no_bags')

    const now = new Date()
    const bagMap = new Map<string, LabelScanBag>()
    for (const a of allocations) {
      const cur = bagMap.get(a.templateId)
      if (cur) cur.qty += 1
      else {
        bagMap.set(a.templateId, {
          // 1 = « Unité », N = « Pack ×N » (single-product bag); null for mixed bundles.
          packQty: a.template.lines.length === 1 ? a.template.lines[0]!.qty : null,
          qty: 1,
          code: a.template.code,
          name: a.template.name,
        })
      }
    }
    const lines = (Array.isArray(order.lines) ? order.lines : []) as unknown as StoredOrderLine[]
    const titles = [...new Set(lines.map((l) => (l.title ?? '').trim()).filter(Boolean))]
    this.audit({ tenantId, userId: args.userId, orderId: order.id, ref, outcome: 'ok', barcode, at: now })
    return withProgress({ result: 'ok', orderId: order.id, ref, bags: [...bagMap.values()], titles })
  }

  private audit(args: {
    tenantId: string
    userId: string
    orderId: string | null
    ref: string
    outcome: 'ok' | 'duplicate' | 'rejected' | 'unknown' | 'left'
    barcode: string
    reason?: LabelRejectReason
    stage?: string
    batchNumbers?: number[]
    at?: Date
  }) {
    const activity = this.activity
    if (!activity) return
    this.auditChain = this.auditChain
      .then(() =>
        activity.record({
          tenantId: args.tenantId,
          actorUserId: args.userId,
          action: 'shipping.label_scan',
          entityType: args.orderId ? 'Order' : null,
          entityId: args.orderId,
          entityRef: args.ref,
          summaryKey:
            args.outcome === 'rejected' && args.reason
              ? `activity.action.shipping.label_scan.rejected.${args.reason}`
              : `activity.action.shipping.label_scan.${args.outcome}`,
          summaryParams: {
            ref: args.ref,
            reason: args.reason ?? '',
            stage: args.stage ?? '',
            batches: (args.batchNumbers ?? []).join(', '),
            at: args.at?.toISOString() ?? '',
          },
          description: `Scan étiquette ${args.ref} : ${args.outcome}${args.reason ? ` (${args.reason})` : ''}`,
          source: AuditSource.WEB,
          metadata: { module: 'shipping', barcode: args.barcode, outcome: args.outcome, reason: args.reason ?? null },
        }),
      )
      .catch((err) => this.logger.warn(`label scan audit: ${err instanceof Error ? err.message : String(err)}`))
  }
}
