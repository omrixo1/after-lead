import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common'
import { ModuleRef } from '@nestjs/core'
import {
  OrderStatus,
  Prisma,
  WmsPrepackAllocationStatus,
} from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { reasonWithCode, storedReason } from '../common/stored-reason'
import { appendOrderEvents, eventsForTransition } from '../orders/order-domain-events'
import { OrderChangeHooks } from '../orders/order-change-hooks.service'
import { OrderOutboxService } from '../orders/order-outbox.service'
import { firstEnabledStageId } from '../orders/order-stages'
import { PrismaService } from '../prisma/prisma.service'
import { parseLabelBarcode } from '../shipping/label-barcode'
import { intigoNidScan } from '../shipping/intigo-label-scan'
import { isSenderAddressComplete, normalizeScanInput } from '@afterlead/shared'
import { qrOrderIdOf } from '../scan/qr-order-id'
import { InventorySettingsService } from './inventory-settings.service'
import { isShelfReleaseJson } from './shelf-release'
import { StockService } from './stock.service'
import { WmsPrepackService } from './wms-prepack.service'

type ScanLookupRow = {
  id: string
  status: OrderStatus
  warehouseId: string | null
  externalNumber: string | null
  trackingNumber: string | null
  stageId: string | null
  hasReserved: boolean
}

type ClaimedBag = { id: string; warehouseId: string; templateId: string }

type ScanCommitRow = {
  bagsUsed: number
  claimed: ClaimedBag[] | string | null
  statusFlipped: boolean
}

/**
 * Team 2 — Étiquetage (PARCEL_ONLY): queue of reserved ready parcels by carrier,
 * batch label print ids, scan label → consume allocations → READY_TO_SHIP.
 * No pick waves.
 */
@Injectable()
export class WmsEtiquetageService {
  private readonly logger = new Logger(WmsEtiquetageService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly inventorySettings: InventorySettingsService,
    private readonly prepack: WmsPrepackService,
    private readonly stock: StockService,
    @Optional() private readonly changeHooks?: OrderChangeHooks,
    @Optional() private readonly outbox?: OrderOutboxService,
    @Optional() private readonly moduleRef?: ModuleRef,
  ) {}

  /**
   * Station scan sends parcels to « Prêt à expédier » without the scan → send flow: create the carrier shipment right
   * after, off the scan's critical path (a failure is kept on the order, never blocks the station).
   */
  private ensureCarrierShipment(tenantId: string, orderId: string, actorUserId: string) {
    if (!this.moduleRef) return
    void (async () => {
      try {
        const { ShipmentService } = await import('../shipping/shipment.service')
        const shipments = this.moduleRef!.get(ShipmentService, { strict: false })
        await shipments.ensureCarrierForOrder(tenantId, orderId, actorUserId)
      } catch (err) {
        this.logger.warn(`ensureCarrierShipment ${orderId}: ${err instanceof Error ? err.message : String(err)}`)
      }
    })()
  }

  private async assertParcelOnly(tenantId: string) {
    const settings = await this.inventorySettings.getSettings(tenantId)
    if (settings.reservationMode !== 'PARCEL_ONLY') {
      throw new BadRequestException(apiMessage('inventory.reservationModeInvalid'))
    }
    return settings
  }

  /**
   * Confirmed (or packing) orders with ≥1 RESERVED prepack allocation in scope.
   */
  async queue(
    tenantId: string,
    warehouseIds: string[] | null,
    opts?: { carrierAccountId?: string | null; boutiqueIds?: string[] },
  ) {
    await this.assertParcelOnly(tenantId)
    const carrierAccountId = opts?.carrierAccountId?.trim() || null

    const allocations = await this.prisma.wmsPrepackAllocation.findMany({
      where: {
        tenantId,
        status: WmsPrepackAllocationStatus.RESERVED,
        ...(warehouseIds ? { warehouseId: { in: warehouseIds } } : {}),
        ...(opts?.boutiqueIds ? { order: { boutiqueId: { in: opts.boutiqueIds } } } : {}),
      },
      include: {
        template: { select: { id: true, code: true, name: true, lines: { select: { qty: true } } } },
        order: {
          select: {
            id: true,
            externalNumber: true,
            trackingNumber: true,
            status: true,
            warehouseId: true,
            boutiqueId: true,
            boutique: { select: { id: true, name: true, color: true } },
            carrierAccountId: true,
            customerName: true,
            carrierAccount: { select: { id: true, name: true, carrierKey: true } },
          },
        },
      },
      orderBy: { reservedAt: 'asc' },
    })

    const byOrder = new Map<
      string,
      {
        orderId: string
        externalNumber: string | null
        trackingNumber: string | null
        status: OrderStatus
        warehouseId: string | null
        boutiqueId: string | null
        boutique: { id: string; name: string; color: string | null } | null
        customerName: string | null
        carrier: { id: string; name: string; carrierKey: string } | null
        bags: Array<{ templateId: string; code: string; name: string; qty: number; packQty: number | null }>
      }
    >()

    for (const a of allocations) {
      const o = a.order
      if (!o) continue
      if (o.status !== OrderStatus.CONFIRMED && o.status !== OrderStatus.PACKING) continue
      if (carrierAccountId && o.carrierAccountId !== carrierAccountId) continue
      let row = byOrder.get(o.id)
      if (!row) {
        row = {
          orderId: o.id,
          externalNumber: o.externalNumber,
          trackingNumber: o.trackingNumber,
          status: o.status,
          warehouseId: o.warehouseId,
          boutiqueId: o.boutiqueId,
          boutique: o.boutique
            ? { id: o.boutique.id, name: o.boutique.name, color: o.boutique.color }
            : null,
          customerName: o.customerName,
          carrier: o.carrierAccount
            ? {
                id: o.carrierAccount.id,
                name: o.carrierAccount.name,
                carrierKey: o.carrierAccount.carrierKey,
              }
            : null,
          bags: [],
        }
        byOrder.set(o.id, row)
      }
      const existing = row.bags.find((b) => b.templateId === a.templateId)
      if (existing) existing.qty += 1
      else {
        row.bags.push({
          templateId: a.templateId,
          code: a.template.code,
          name: a.template.name,
          qty: 1,
          // 1 = « Unité », N = « Pack ×N » (single-product bag); null for mixed bundles.
          packQty: a.template.lines.length === 1 ? a.template.lines[0]!.qty : null,
        })
      }
    }

    const items = [...byOrder.values()].map((it) => {
      it.bags.sort((a, b) => a.name.localeCompare(b.name) || a.code.localeCompare(b.code))
      return {
        ...it,
        bagsTotal: it.bags.reduce((s, b) => s + b.qty, 0),
        // One carrier label per order, regardless of how many packed bags go in the outer bag.
        labels: 1,
      }
    })
    const carriers = new Map<string, { id: string | null; name: string; count: number }>()
    for (const it of items) {
      const key = it.carrier?.id ?? '__none__'
      const cur = carriers.get(key) ?? {
        id: it.carrier?.id ?? null,
        name: it.carrier?.name ?? 'Sans livreur',
        count: 0,
      }
      cur.count += 1
      carriers.set(key, cur)
    }

    return {
      items,
      carriers: [...carriers.values()].sort((a, b) => a.name.localeCompare(b.name)),
      total: items.length,
    }
  }

  /** Validate orders are in the Étiquetage queue; client prints via /shipping/labels. */
  async batchPrintOrderIds(tenantId: string, orderIds: string[]) {
    await this.assertParcelOnly(tenantId)
    const ids = [...new Set(orderIds.map((id) => id.trim()).filter(Boolean))].slice(0, 500)
    if (!ids.length) throw new BadRequestException(apiMessage('common.required', { field: 'orderIds' }))

    const reserved = await this.prisma.wmsPrepackAllocation.groupBy({
      by: ['orderId'],
      where: {
        tenantId,
        orderId: { in: ids },
        status: WmsPrepackAllocationStatus.RESERVED,
      },
      _count: { _all: true },
    })
    const ok = new Set(reserved.map((r) => r.orderId))
    const missing = ids.filter((id) => !ok.has(id))
    if (missing.length) {
      throw new BadRequestException(apiMessage('etiquetage.noReservedBags', { ref: missing[0]! }))
    }
    return { orderIds: ids }
  }

  /**
   * « À étiqueter » station: counters, setup gaps, orders grouped by bag format, shortages by format.
   * One round of reads — no per-order follow-up.
   */
  async station(tenantId: string, warehouseIds: string[] | null) {
    await this.assertParcelOnly(tenantId)
    const [queue, waiting, stock, readyToShip, warehouses, shipping, carriers, missingTemplates] = await Promise.all([
      this.queue(tenantId, warehouseIds),
      this.prepack.waitingToPack(tenantId, warehouseIds),
      this.prepack.stockView(tenantId, warehouseIds),
      this.prisma.order.count({
        where: {
          tenantId,
          status: OrderStatus.READY_TO_SHIP,
          cancelled: false,
          ...(warehouseIds ? { warehouseId: { in: warehouseIds } } : {}),
        },
      }),
      this.prisma.warehouse.findMany({
        where: {
          tenantId,
          archivedAt: null,
          ...(warehouseIds ? { id: { in: warehouseIds } } : {}),
        },
        select: { id: true, address: true, city: true, governorate: true },
      }),
      this.prisma.tenantShippingSettings.findUnique({
        where: { tenantId },
        select: { senderAddress: true },
      }),
      this.prisma.carrierAccount.count({ where: { tenantId, active: true } }),
      this.prepack.listVariantsMissingTemplate(tenantId),
    ])

    const groups = new Map<
      string,
      { key: string; name: string; orders: typeof queue.items }
    >()
    for (const item of queue.items) {
      const key =
        item.bags.map((b) => `${b.qty}×${b.name}`).join(' + ') || item.orderId
      const cur = groups.get(key) ?? { key, name: key, orders: [] }
      cur.orders.push(item)
      groups.set(key, cur)
    }

    const soldIds = new Set<string>()
    const soldLines = await this.prisma.order.findMany({
      where: { tenantId, status: { not: OrderStatus.CANCELLED } },
      select: { lines: true },
      take: 500,
      orderBy: { createdAt: 'desc' },
    })
    for (const o of soldLines) {
      if (!Array.isArray(o.lines)) continue
      for (const raw of o.lines as Array<{ variantId?: string | null }>) {
        if (raw.variantId) soldIds.add(raw.variantId)
      }
    }
    const missingSold = missingTemplates.filter((m) => soldIds.size === 0 || soldIds.has(m.variantId))

    const senderOk =
      warehouses.some((w) => isSenderAddressComplete(w)) || Boolean(shipping?.senderAddress?.trim())
    const setupMissing: Array<{ id: 'sender' | 'templates' | 'carrier'; count?: number }> = []
    if (!senderOk) setupMissing.push({ id: 'sender' })
    if (missingSold.length) setupMissing.push({ id: 'templates', count: missingSold.length })
    if (carriers === 0) setupMissing.push({ id: 'carrier' })

    return {
      setup: {
        missing: setupMissing,
        missingTemplates: missingSold.slice(0, 12),
      },
      counters: {
        freeBags: stock.items.reduce((n, i) => n + i.free, 0),
        toLabel: queue.total,
        shortageOrders: waiting.orders.length,
        readyToShip,
      },
      groups: [...groups.values()].sort((a, b) => a.name.localeCompare(b.name)),
      shortages: waiting.formats,
      items: queue.items,
    }
  }

  /**
   * Scan bag + label → claim RESERVED bags + READY_TO_SHIP in ≤2 DB round-trips,
   * then finalize stock moves / history / SSE after the HTTP response.
   */
  async scan(
    tenantId: string,
    args: {
      labelBarcode: string
      parcelBarcode?: string | null
      warehouseId?: string | null
      actorUserId: string
    },
  ) {
    const t0 = performance.now()
    await this.assertParcelOnly(tenantId) // cached settings → 0 RTT when warm
    // The QR of the label (public link) is read like its barcode: token → order of this workspace.
    const label = (await qrOrderIdOf(this.prisma, tenantId, args.labelBarcode)) ?? normalizeScanInput(args.labelBarcode)
    if (!label) throw new BadRequestException(apiMessage('common.required', { field: 'labelBarcode' }))

    const warehouseId = args.warehouseId?.trim() || null
    const parsedLabel = parseLabelBarcode(label)

    // Q1 — indexed lookup (trackingNumber index today; externalNumber index via pending migration)
    const found = await this.prisma.$queryRaw<ScanLookupRow[]>`
      SELECT o.id, o.status, o."warehouseId", o."externalNumber", o."trackingNumber", o."stageId",
             (
               EXISTS (
                 SELECT 1 FROM "WmsPrepackAllocation" a
                 WHERE a."orderId" = o.id
                   AND a.status = 'RESERVED'::"WmsPrepackAllocationStatus"
               )
               OR (
                 jsonb_typeof(o."parcelWaitJson") = 'object'
                 AND o."parcelWaitJson"->>'kind' = 'shelf_release'
               )
             ) AS "hasReserved"
      FROM "Order" o
      WHERE o."tenantId" = ${tenantId}
        AND (
          o."trackingNumber" = ${parsedLabel.code}
          OR o."externalNumber" = ${label}
          OR o.id = ${label}
          ${
            parsedLabel.short?.kind === 'number'
              ? Prisma.sql`OR UPPER(o."externalNumber") IN (${`#${parsedLabel.short.base}`}, ${parsedLabel.short.base})`
              : parsedLabel.short?.kind === 'id'
                ? Prisma.sql`OR o.id LIKE ${`%${parsedLabel.short.tail}`}`
                : Prisma.empty
          }
        )
        ${warehouseId ? Prisma.sql`AND o."warehouseId" = ${warehouseId}` : Prisma.empty}
      LIMIT 1
    `
    const order = found[0]
    if (!order) {
      throw new NotFoundException(apiMessage('etiquetage.unknownLabel', { label }))
    }
    const ref = order.externalNumber?.trim() || order.trackingNumber?.trim() || order.id.slice(0, 10)

    const carrierRow = await this.prisma.order.findFirst({
      where: { id: order.id, tenantId },
      select: {
        carrier: true,
        trackingNumber: true,
        assignedCarrierAccountId: true,
        carrierAccount: { select: { carrierKey: true } },
      },
    })
    let scanCarrierKey = carrierRow?.carrierAccount?.carrierKey || carrierRow?.carrier || null
    if (scanCarrierKey !== 'intigo' && carrierRow?.assignedCarrierAccountId) {
      const assigned = await this.prisma.carrierAccount.findFirst({
        where: { id: carrierRow.assignedCarrierAccountId, tenantId },
        select: { carrierKey: true },
      })
      scanCarrierKey = assigned?.carrierKey ?? scanCarrierKey
    }
    if (intigoNidScan(scanCarrierKey, carrierRow?.trackingNumber ?? order.trackingNumber, label) === 'need_nid') {
      throw new BadRequestException(apiMessage('etiquetage.scanIntigoNid', { ref }))
    }

    if (!order.hasReserved) {
      if (
        order.status === OrderStatus.READY_TO_SHIP ||
        order.status === OrderStatus.OUT_FOR_DELIVERY ||
        order.status === OrderStatus.DELIVERED
      ) {
        throw new BadRequestException(apiMessage('etiquetage.alreadyReady', { ref }))
      }
      throw new BadRequestException(apiMessage('etiquetage.noReservedBags', { ref }))
    }

    const parcel = args.parcelBarcode?.trim()
    if (parcel) {
      const reserved = await this.prisma.wmsPrepackAllocation.findMany({
        where: { tenantId, orderId: order.id, status: WmsPrepackAllocationStatus.RESERVED },
        select: { template: { select: { code: true, name: true } } },
      })
      const codes = reserved.map((a) => a.template.code.toUpperCase())
      const scanned = parcel.toUpperCase()
      if (!codes.some((c) => scanned === c || scanned.endsWith(c))) {
        throw new BadRequestException(
          apiMessage('etiquetage.wrongBag', {
            ref,
            expected: [...new Set(reserved.map((a) => a.template.code))].join(', '),
          }),
        )
      }
    }

    // Await the COLIS-PRETS → STAGING-OUT move: a lost setImmediate left bags USED while units stayed in COLIS
    // (inBags inflated vs bag counters). The send path already awaited this.
    const committed = await this.commitReady(tenantId, order, args.actorUserId, { awaitFinalize: true })
    if (!committed) {
      if (
        order.status === OrderStatus.READY_TO_SHIP ||
        order.status === OrderStatus.OUT_FOR_DELIVERY ||
        order.status === OrderStatus.DELIVERED
      ) {
        throw new BadRequestException(apiMessage('etiquetage.alreadyReady', { ref }))
      }
      throw new BadRequestException(apiMessage('etiquetage.noReservedBags', { ref }))
    }
    const { bagsUsed, serverMs } = committed
    this.ensureCarrierShipment(tenantId, order.id, args.actorUserId)

    return {
      ok: true as const,
      orderId: order.id,
      externalNumber: order.externalNumber,
      trackingNumber: order.trackingNumber,
      bagsUsed,
      remainingReserved: 0,
      /** Critical-path timing (lookup + commit). Deferred work excluded. */
      serverMs,
      criticalQueries: 2 as const,
    }
  }

  /**
   * Claims the order's RESERVED bags and flips CONFIRMED / PACKING → READY_TO_SHIP in one short transaction,
   * then finalizes stock moves / history / SSE after the caller has answered. null = nothing was claimed.
   */
  async commitReady(
    tenantId: string,
    order: { id: string; status: OrderStatus; stageId: string | null },
    actorUserId: string,
    opts: {
      /**
       * Wait for the stock moves (COLIS-PRETS → STAGING-OUT) before answering instead of deferring them: the send
       * flow is not latency-critical, and a crash can then never leave a USED bag with its units still on the shelf.
       */
      awaitFinalize?: boolean
    } = {},
  ): Promise<{ bagsUsed: number; serverMs: number } | null> {
    const t0 = performance.now()
    const args = { actorUserId }
    // Q2 — one short TX: claim bags + parcel stock counters + status flip
    const committed = await this.prisma.$queryRaw<ScanCommitRow[]>`
      WITH claimed AS (
        UPDATE "WmsPrepackAllocation"
        SET status = 'USED'::"WmsPrepackAllocationStatus",
            "usedAt" = CURRENT_TIMESTAMP,
            "usedByUserId" = ${args.actorUserId},
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE "orderId" = ${order.id}
          AND "tenantId" = ${tenantId}
          AND status = 'RESERVED'::"WmsPrepackAllocationStatus"
        RETURNING id, "warehouseId", "templateId"
      ),
      stock AS (
        UPDATE "WmsPrepackStock" s
        SET "qtyParcels" = "qtyParcels" - c.n,
            "qtyReserved" = GREATEST("qtyReserved" - c.n, 0),
            "updatedAt" = CURRENT_TIMESTAMP
        FROM (
          SELECT "warehouseId", "templateId", COUNT(*)::int AS n
          FROM claimed
          GROUP BY 1, 2
        ) c
        WHERE s."warehouseId" = c."warehouseId" AND s."templateId" = c."templateId"
        RETURNING s.id
      ),
      -- The order's printed labels (every batch it is in) count as verified: same round trip.
      lbl AS (
        UPDATE "LabelPrintBatchOrder"
        SET "scannedAt" = CURRENT_TIMESTAMP, "scannedByUserId" = ${args.actorUserId}
        WHERE "orderId" = ${order.id}
          AND "scannedAt" IS NULL
          AND EXISTS (SELECT 1 FROM claimed)
        RETURNING "batchId"
      ),
      ord AS (
        UPDATE "Order"
        SET status = 'READY_TO_SHIP'::"OrderStatus",
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE id = ${order.id}
          AND "tenantId" = ${tenantId}
          AND status IN ('CONFIRMED'::"OrderStatus", 'PACKING'::"OrderStatus")
          AND EXISTS (SELECT 1 FROM claimed)
        RETURNING id
      )
      SELECT
        (SELECT COUNT(*)::int FROM claimed) AS "bagsUsed",
        COALESCE(
          (SELECT json_agg(json_build_object(
             'id', id,
             'warehouseId', "warehouseId",
             'templateId', "templateId"
           )) FROM claimed),
          '[]'::json
        ) AS claimed,
        EXISTS (SELECT 1 FROM ord) AS "statusFlipped"
    `
    const row = committed[0]
    const bagsUsed = Number(row?.bagsUsed ?? 0)
    if (!bagsUsed) {
      const held = await this.prisma.order.findFirst({
        where: { id: order.id, tenantId },
        select: { parcelWaitJson: true, lines: true, status: true, stageId: true },
      })
      if (!isShelfReleaseJson(held?.parcelWaitJson)) return null
      await this.stock.shipOrder({
        tenantId,
        orderId: order.id,
        lines: (Array.isArray(held?.lines) ? held!.lines : []) as import('./inventory.types').StoredOrderLine[],
        actorUserId: args.actorUserId,
      })
      await this.prisma.order.updateMany({
        where: { id: order.id, tenantId, status: { in: [OrderStatus.CONFIRMED, OrderStatus.PACKING] } },
        data: { status: OrderStatus.READY_TO_SHIP },
      })
      return { bagsUsed: 0, serverMs: Math.round(performance.now() - t0) }
    }

    const claimed = parseClaimed(row?.claimed)
    const serverMs = Math.round(performance.now() - t0)
    this.logger.log(
      `etiquetage.scan ok order=${order.id} bags=${bagsUsed} criticalQueries=2 serverMs=${serverMs}`,
    )

    const finalize = () =>
      this.finalizeScan({
        tenantId,
        orderId: order.id,
        actorUserId: args.actorUserId,
        fromStatus: order.status,
        fromStageId: order.stageId,
        claimed,
      }).catch((err) =>
        // Never fails the send (the parcel exists at the carrier): the consistency check flags a missed move.
        this.logger.error(
          `etiquetage.scan finalize ${order.id}: ${err instanceof Error ? err.message : String(err)}`,
        ),
      )
    if (opts.awaitFinalize) {
      // Send flow: the bag's units reach STAGING-OUT before the send answers.
      await finalize()
    } else {
      // After response: location moves, history, stage, events, SSE.
      setImmediate(() => void finalize())
    }

    return { bagsUsed, serverMs }
  }

  /** Stock location moves + audit/SSE — never on the scan critical path. */
  private async finalizeScan(args: {
    tenantId: string
    orderId: string
    actorUserId: string
    fromStatus: OrderStatus
    fromStageId: string | null
    claimed: ClaimedBag[]
  }) {
    const whIds = [...new Set(args.claimed.map((c) => c.warehouseId))]
    await this.prepack.moveUnitsForClaimedAllocations(
      args.tenantId,
      args.orderId,
      args.claimed.map((c) => c.id),
      args.actorUserId,
    )

    const stageId = await firstEnabledStageId(this.prisma, args.tenantId, OrderStatus.READY_TO_SHIP)
    const reason = storedReason('packVerified').reason
    await this.prisma.$transaction(async (tx) => {
      if (stageId) {
        await tx.order.update({
          where: { id: args.orderId },
          data: { stage: { connect: { id: stageId } } },
        })
      }
      const enteredAt = new Date()
      await tx.orderStatusHistory.updateMany({
        where: { orderId: args.orderId, exitedAt: null },
        data: { exitedAt: enteredAt },
      })
      await tx.orderStatusHistory.create({
        data: {
          orderId: args.orderId,
          fromStatus: args.fromStatus,
          toStatus: OrderStatus.READY_TO_SHIP,
          actorUserId: args.actorUserId,
          enteredAt,
          ...reasonWithCode(reason),
          reasonParams: {
            ...((reasonWithCode(reason).reasonParams as Record<string, unknown> | undefined) ?? {}),
            changeSource: 'wms',
            rule: 'packVerified',
          },
        },
      })
      await appendOrderEvents(
        tx,
        eventsForTransition({
          tenantId: args.tenantId,
          orderId: args.orderId,
          fromStatus: args.fromStatus,
          toStatus: OrderStatus.READY_TO_SHIP,
          fromStageId: args.fromStageId,
          toStageId: stageId ?? args.fromStageId,
          source: 'scan',
          actorUserId: args.actorUserId,
          stockEffect: 'NONE',
          snapshot: {
            amount: null,
            governorate: null,
            sourceStore: null,
            productIds: [],
          },
        }),
      )
    })

    this.changeHooks?.emit({
      tenantId: args.tenantId,
      orderId: args.orderId,
      fromStatus: args.fromStatus,
      toStatus: OrderStatus.READY_TO_SHIP,
      fromStageId: args.fromStageId,
      toStageId: stageId ?? args.fromStageId,
      actorUserId: args.actorUserId,
      source: 'scan',
    })
    for (const whId of whIds) this.prepack.notify(args.tenantId, whId)
    void this.outbox?.dispatchBatch(25)
  }
}

function parseClaimed(raw: ScanCommitRow['claimed']): ClaimedBag[] {
  if (!raw) return []
  const value = typeof raw === 'string' ? (JSON.parse(raw) as unknown) : raw
  if (!Array.isArray(value)) return []
  return value.filter(
    (row): row is ClaimedBag =>
      !!row &&
      typeof row === 'object' &&
      typeof (row as ClaimedBag).id === 'string' &&
      typeof (row as ClaimedBag).warehouseId === 'string' &&
      typeof (row as ClaimedBag).templateId === 'string',
  )
}
