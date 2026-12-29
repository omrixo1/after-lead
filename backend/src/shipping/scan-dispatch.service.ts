import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
  forwardRef,
} from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import {
  AuditSource,
  OrderStatus,
  Prisma,
  ShipmentLotStatus,
  ShipmentScanItemStatus,
  WmsPrepackAllocationStatus,
} from '@prisma/client'

import { ActivityLogService } from '../activity/activity-log.service'
import { apiMessage } from '../common/api-text'
import { allLimit, REQUEST_DB_CONCURRENCY } from '../common/map-limit'
import { runScheduledJob } from '../common/run-job'
import { assertDelegationInGovernorate } from '../orders/delegation-guard'
import { NOT_SCHEDULE_HELD } from '../orders/scheduled-delivery'
import { CARRIER_NONE } from '../common/feature-flags'
import type { StoredOrderLine } from '../inventory/inventory.types'
import { normalizeTnPhone } from '../apps/core/normalized-order'
import { phoneNormalizedOf } from '../orders/phone-normalized'
import { isShelfReleaseJson } from '../inventory/shelf-release'
import { StockService } from '../inventory/stock.service'
import { PrismaService } from '../prisma/prisma.service'
import { orderCod, sumCod } from './cod-amount'
import { LotHandoverService } from './lot-handover.service'
import { tunisDay, tunisDayBounds } from './shipment-lots.service'
import { ManifestShippingService } from './manifest-shipping.service'
import {
  ShipmentPrepareQueueService,
  isTransientError,
  type ClaimedPrepareItem,
  type PrepareItemOutcome,
  type PrepareJobRow,
} from './shipment-prepare-queue.service'
import { MOCK_CARRIER_KEY } from './carrier-guard'
import { hasIntigoNid, intigoBordereauIsCurrent } from './intigo-ready'
import { parseIntigoSettings, pickupIndexForWarehouse } from './intigo/intigo-settings'
import { ShipmentService } from './shipment.service'
import { ShippingSettingsService } from './shipping-settings.service'
import { normalizeScanInput, shortScanRaw } from '@afterlead/shared'
import { ScanCodeResolver } from '../scan/scan-code-resolver.service'
import { isLabelStale, isStaleLabelRead } from './label-barcode'
import { intigoNidScan } from './intigo-label-scan'
import { carrierRequiresDelegation } from './carrier-accounts.service'
import { dbTrafficMeter } from '../prisma/db-traffic-meter'
import {
  isApiCarrierKey,
  isAfterLeadTracking,
  readBalanceInsufficient,
  readCredentialsStatus,
  trackingValidForCarrier,
} from './carrier-tracking'
import { OrderCarrierService, type OrderCarrierRef } from './order-carrier.service'
import { ShipperProductLinkService } from '../fulfillment/shipper/shipper-product-links.service'
import {
  issueSentence,
  orderSnapshot,
  precheckOrder,
  type MissingShipperProduct,
  type ScanIssue,
} from './scan-precheck'
import { ordersVersion } from '../orders/orders-events.service'

/** Why a scanned parcel is refused (the screen translates it; nothing is added to the batch). */
export type ScanRejectReason =
  | 'cancelled'
  | 'stage'
  | 'sent'
  | 'sent_carrier'
  | 'not_printed'
  | 'other_store'
  | 'no_bags'
  | 'no_carrier'
  | 'label_stale'
  | 'other_carrier'
  | 'no_carrier_ref'
  | 'intigo_nid'
  | 'intigo_bordereau'

export type ScanBag = { packQty: number | null; qty: number; name: string }

export type ScanBoutiqueChip = { id: string; name: string; color: string | null }

export type ScanDispatchItem = {
  orderId: string
  ref: string
  customerName: string
  customerPhone: string
  governorate: string | null
  city: string | null
  address: string
  bags: ScanBag[]
  cod: number
  currency: string
  status: ShipmentScanItemStatus
  lastError: string | null
  trackingNumber: string | null
  scannedAt: string
  /** Carrier the parcel goes to (null = none assigned: the line is red). */
  carrier: { id: string; name: string; carrierKey: string } | null
  /** What blocks (error) or deserves a look (warn) before sending to the chosen carrier; null = ready. */
  issue: ScanIssue | null
  /** Brand chip (company-wide ops still show which boutique owns the order). */
  boutique: ScanBoutiqueChip | null
}

export type ScanResult =
  | { result: 'ok'; item: ScanDispatchItem; titles: string[] }
  | { result: 'duplicate'; orderId: string; ref: string }
  | {
      result: 'rejected'
      orderId: string
      ref: string
      reason: ScanRejectReason
      stage?: string
      carrierName?: string
      /** Expected Intigo NID when the bordereau already exists. */
      nid?: string
    }
  | { result: 'unknown'; barcode: string; reason?: 'other_workspace' }

const TO_PRINT_LIMIT = 1000
const MISSING_LIMIT = 300
const INDEX_LIMIT = 1_500
const ITEM_LIMIT = 1_000
/** Wall-clock budget for one claimed chunk (items stay RUNNING for 2 min before they are reclaimed). */
const CHUNK_BUDGET_MS = 90_000

/** Pause between two carrier calls (rate limits). Tests set `SCAN_SEND_DELAY_MS=0`. */
function sendDelayMs(): number {
  const raw = process.env.SCAN_SEND_DELAY_MS
  const n = raw === undefined ? NaN : Number(raw)
  return Number.isFinite(n) && n >= 0 ? n : 250
}

/** A refusal that retrying cannot fix (the order itself is wrong). */
class NonRetryable extends Error {}

const sleep = (ms: number) => (ms > 0 ? new Promise<void>((r) => setTimeout(r, ms)) : Promise.resolve())

/** Lean scan lookup: scalars only (no relation includes) so tenantId+tracking / label hits stay one indexed query. */
const ORDER_SELECT = {
  id: true,
  status: true,
  cancelled: true,
  boutiqueId: true,
  externalNumber: true,
  trackingNumber: true,
  labelPrintedAt: true,
  labelVersion: true,
  labelPrintedVersion: true,
  labelPrecreatedAt: true,
  assignedCarrierAccountId: true,
  carrierAccountId: true,
  carrier: true,
  shipmentSyncedAt: true,
  customerName: true,
  customerPhone: true,
  shippingGov: true,
  shippingCity: true,
  shippingAddress: true,
  warehouseId: true,
  total: true,
  shippingFee: true,
  isCod: true,
  currency: true,
  lines: true,
  parcelWaitJson: true,
  boutique: { select: { id: true, name: true, color: true } },
} satisfies Prisma.OrderSelect

type ScanOrder = Prisma.OrderGetPayload<{ select: typeof ORDER_SELECT }>

function orderRef(o: { externalNumber: string | null; trackingNumber: string | null; id: string }) {
  return o.externalNumber?.trim() || o.trackingNumber?.trim() || o.id.slice(0, 10)
}

function shelfReleased(order: { parcelWaitJson?: unknown }) {
  return isShelfReleaseJson(order.parcelWaitJson)
}

/**
 * « À étiqueter » → scan → send to the carrier → manifest. One draft batch per user (server side, so it survives a
 * refresh). Sending runs as a background job (one carrier call per order); a failed order never blocks the others.
 */
@Injectable()
export class ScanDispatchService implements OnModuleInit {
  private readonly logger = new Logger(ScanDispatchService.name)
  /** Audit rows are hash-chained: written one at a time. */
  private auditChain: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
    private readonly queue: ShipmentPrepareQueueService,
    @Inject(ShipmentService) private readonly shipments: ShipmentService,
    private readonly manifests: ManifestShippingService,
    private readonly lotHandover: LotHandoverService,
    private readonly orderCarriers: OrderCarrierService,
    private readonly shippingSettings: ShippingSettingsService,
    private readonly codes: ScanCodeResolver,
    @Optional() private readonly activity?: ActivityLogService,
    @Optional()
    @Inject(forwardRef(() => ShipperProductLinkService))
    private readonly shipperLinks?: ShipperProductLinkService,
  ) {}

  onModuleInit() {
    this.queue.registerScanHandler({
      process: (job, items) => this.processJob(job, items),
      finalize: (job) => this.finalizeJob(job),
    })
    // Attach any READY_TO_SHIP orphans that lost their lot (older bug / crashed finalize).
    void this.repairOrphanLotAttachments().catch((err) =>
      this.logger.warn(`orphan lot repair on boot: ${err instanceof Error ? err.message : String(err)}`),
    )
  }

  /** Periodic safety net for READY_TO_SHIP orphans without a lot (also runs on boot and on `today`/`page`). */
  @Cron(CronExpression.EVERY_5_MINUTES)
  async repairOrphanLotsCron() {
    await runScheduledJob('shipping.orphan-lots', async () => {
      await this.repairOrphanLotAttachments()
    })
  }

  /**
   * READY_TO_SHIP with a carrier tracking but no lot: attach each to the livreur's manifest for the send day.
   * Scoped by JOBS_TENANT_ALLOWLIST on local; all tenants in production. Safe to re-run (idempotent).
   */
  async repairOrphanLotAttachments(tenantId?: string): Promise<{ attached: number }> {
    const { jobTenantIds, jobTenantIdFilter } = await import('../common/jobs-scope')
    const allow = tenantId ? null : await jobTenantIds(this.prisma)
    if (!tenantId && allow && !allow.length) return { attached: 0 }
    const orphans = await this.prisma.order.findMany({
      where: {
        status: OrderStatus.READY_TO_SHIP,
        cancelled: false,
        lotId: null,
        carrierAccountId: { not: null },
        trackingNumber: { not: null },
        shipmentSyncedAt: { not: null },
        ...(tenantId ? { tenantId } : jobTenantIdFilter(allow)),
      },
      select: {
        id: true,
        tenantId: true,
        carrierAccountId: true,
        warehouseId: true,
        shipmentSyncedAt: true,
      },
      take: 500,
    })
    if (!orphans.length) return { attached: 0 }
    // Group by tenant + carrier + Tunis send day.
    const groups = new Map<string, typeof orphans>()
    for (const o of orphans) {
      if (!o.carrierAccountId || !o.shipmentSyncedAt) continue
      const key = `${o.tenantId}|${o.carrierAccountId}|${tunisDay(o.shipmentSyncedAt)}`
      const list = groups.get(key) ?? []
      list.push(o)
      groups.set(key, list)
    }
    let attached = 0
    for (const [, list] of groups) {
      const first = list[0]!
      try {
        const manifest = await this.lotHandover.attachSent(first.tenantId, {
          carrierAccountId: first.carrierAccountId!,
          orderIds: list.map((o) => o.id),
          createdById: 'system',
          warehouseId: first.warehouseId,
          sentAt: first.shipmentSyncedAt,
        })
        if (manifest) attached += list.length
      } catch (err) {
        this.logger.warn(
          `orphan lot repair ${first.tenantId}/${first.carrierAccountId}: ${err instanceof Error ? err.message : String(err)}`,
        )
      }
    }
    if (attached) this.logger.log(`orphan lot repair: attached ${attached} parcel(s)`)
    return { attached }
  }

  /** Waits for the pending audit rows (tests, shutdown). */
  flushAudit() {
    return this.auditChain
  }

  private readonly parcelOnlyCache = new Map<string, { at: number; ok: boolean }>()
  private readonly verifyScanCache = new Map<string, { at: number; value: boolean }>()
  private static readonly PARCEL_ONLY_TTL_MS = 60_000

  /** One column — never the full inventory settings (warehouse + connection) on the hot path. */
  private async assertParcelOnly(tenantId: string) {
    const hit = this.parcelOnlyCache.get(tenantId)
    if (hit && Date.now() - hit.at < ScanDispatchService.PARCEL_ONLY_TTL_MS) {
      if (!hit.ok) throw new BadRequestException(apiMessage('inventory.reservationModeInvalid'))
      return
    }
    const row = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId },
      select: { reservationMode: true },
    })
    const ok = row?.reservationMode === 'PARCEL_ONLY'
    this.parcelOnlyCache.set(tenantId, { at: Date.now(), ok })
    if (!ok) throw new BadRequestException(apiMessage('inventory.reservationModeInvalid'))
  }

  private async verifyLabelsByScan(tenantId: string): Promise<boolean> {
    const hit = this.verifyScanCache.get(tenantId)
    if (hit && Date.now() - hit.at < ScanDispatchService.PARCEL_ONLY_TTL_MS) return hit.value
    const row = await this.prisma.tenantShippingSettings.findUnique({
      where: { tenantId },
      select: { verifyLabelsByScan: true },
    })
    const value = Boolean(row?.verifyLabelsByScan)
    this.verifyScanCache.set(tenantId, { at: Date.now(), value })
    return value
  }

  // ——— batch ———

  private async openBatch(tenantId: string, userId: string) {
    return this.prisma.shipmentScanBatch.findFirst({
      where: { tenantId, userId, closedAt: null },
      orderBy: { createdAt: 'desc' },
    })
  }

  private async openOrCreateBatch(tenantId: string, userId: string) {
    const existing = await this.openBatch(tenantId, userId)
    if (existing) {
      // The previous send is over (result shown, maybe with errors): a new scan starts a fresh batch that keeps only
      // the lines that did not go out.
      const sent = await this.prisma.shipmentScanBatchItem.count({
        where: { batchId: existing.id, status: ShipmentScanItemStatus.SENT },
      })
      if (sent === 0) return existing
      return (await this.rollover(existing)) ?? this.prisma.shipmentScanBatch.create({ data: { tenantId, userId } })
    }
    return this.prisma.shipmentScanBatch.create({ data: { tenantId, userId } })
  }

  /**
   * Closes a batch whose send is over and carries the lines that did not go out (errors, not yet sent) into a new,
   * small batch: nothing silently disappears. Returns null when nothing is left to carry.
   */
  private async rollover(old: { id: string; tenantId: string; userId: string; carrierAccountId: string | null }) {
    const sending = await this.prisma.shipmentScanBatchItem.count({
      where: { batchId: old.id, status: ShipmentScanItemStatus.SENDING },
    })
    if (sending) throw new BadRequestException(apiMessage('scanDispatch.sendInProgress'))
    const carry = await this.prisma.shipmentScanBatchItem.findMany({
      where: { batchId: old.id, status: { not: ShipmentScanItemStatus.SENT } },
    })
    return this.prisma.$transaction(async (tx) => {
      await tx.shipmentScanBatch.update({ where: { id: old.id }, data: { closedAt: new Date() } })
      if (!carry.length) return null
      const next = await tx.shipmentScanBatch.create({
        data: { tenantId: old.tenantId, userId: old.userId, carrierAccountId: old.carrierAccountId },
      })
      await tx.shipmentScanBatchItem.createMany({
        data: carry.map((c) => ({
          batchId: next.id,
          orderId: c.orderId,
          status: c.status,
          lastError: c.lastError,
          scannedAt: c.scannedAt,
          scannedByUserId: c.scannedByUserId,
          snapshot: c.snapshot,
        })),
      })
      return next
    })
  }

  /**
   * « Terminer » (after a send): the batch is closed, the lines in error move to a new batch.
   * `discard`: « Repartir de zéro » — the whole unsent list is dropped (history keeps the scans).
   */
  async close(tenantId: string, userId: string, opts?: { discard?: boolean }) {
    const batch = await this.openBatch(tenantId, userId)
    if (!batch) return { closed: false, carried: 0 }
    const sending = await this.prisma.shipmentScanBatchItem.count({
      where: { batchId: batch.id, status: ShipmentScanItemStatus.SENDING },
    })
    if (sending) throw new BadRequestException(apiMessage('scanDispatch.sendInProgress'))
    if (opts?.discard) {
      await this.prisma.shipmentScanBatch.update({ where: { id: batch.id }, data: { closedAt: new Date() } })
      return { closed: true, carried: 0 }
    }
    const next = await this.rollover(batch)
    const carried = next ? await this.prisma.shipmentScanBatchItem.count({ where: { batchId: next.id } }) : 0
    return { closed: true, carried }
  }

  // ——— reading ———

  private storeFilter(storeIds?: string[]) {
    return storeIds ? { boutiqueId: { in: storeIds } } : {}
  }

  /** Printed labels still waiting in « À étiqueter » (CONFIRMED, bags reserved). */
  private printedWhere(tenantId: string, storeIds?: string[]): Prisma.OrderWhereInput {
    return {
      tenantId,
      status: OrderStatus.CONFIRMED,
      cancelled: false,
      labelPrintedAt: { not: null },
      OR: [
        { prepackAllocations: { some: { status: WmsPrepackAllocationStatus.RESERVED } } },
        { parcelWaitJson: { path: ['kind'], equals: 'shelf_release' } },
      ],
      ...this.storeFilter(storeIds),
    }
  }

  private bagsOf(
    allocations: Array<{ templateId: string; template: { name: string; lines: Array<{ qty: number }> } }>,
  ): ScanBag[] {
    const map = new Map<string, ScanBag>()
    for (const a of allocations) {
      const cur = map.get(a.templateId)
      if (cur) cur.qty += 1
      else {
        map.set(a.templateId, {
          // 1 = « Unité », N = « Pack ×N » (single-product bag); null for mixed bundles.
          packQty: a.template.lines.length === 1 ? a.template.lines[0]!.qty : null,
          qty: 1,
          name: a.template.name,
        })
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name))
  }

  private async bagsByOrder(tenantId: string, orderIds: string[], status: WmsPrepackAllocationStatus) {
    if (!orderIds.length) return new Map<string, ScanBag[]>()
    const rows = await this.prisma.wmsPrepackAllocation.findMany({
      where: { tenantId, orderId: { in: orderIds }, status },
      select: {
        orderId: true,
        templateId: true,
        template: { select: { name: true, lines: { select: { qty: true } } } },
      },
    })
    const grouped = new Map<string, typeof rows>()
    for (const r of rows) grouped.set(r.orderId, [...(grouped.get(r.orderId) ?? []), r])
    return new Map([...grouped].map(([orderId, list]) => [orderId, this.bagsOf(list)]))
  }

  /** The carrier that already holds a parcel of this order and was not created by this flow (old flow): its name. */
  private sentAtCarrier(order: ScanOrder): string | null {
    const atCarrier = Boolean(
      order.shipmentSyncedAt && order.trackingNumber && order.carrier && order.carrier !== CARRIER_NONE,
    )
    if (!atCarrier || order.labelPrecreatedAt) return null
    return order.carrier ?? '—'
  }

  /**
   * Delivery only through Shipper: what each order still lacks on Shipper (a product not created / linked), read once
   * for the whole list. Nothing for the other carriers, nor when the generic parcel is on.
   */
  private async missingShipperProducts(
    tenantId: string,
    entries: Array<{ order: ScanOrder; carrier: OrderCarrierRef | null }>,
  ): Promise<Map<string, MissingShipperProduct[]>> {
    const shipperOrders = entries.filter((e) => e.carrier?.carrierKey === 'shipper').map((e) => e.order)
    if (!this.shipperLinks || !shipperOrders.length) return new Map()
    const found = await this.shipperLinks.problemsForOrders(
      tenantId,
      shipperOrders.map((o) => ({ id: o.id, lines: o.lines })),
    )
    return new Map(
      [...found].map(([orderId, list]) => [orderId, list.map((p) => ({ label: p.label, reason: p.reason }))]),
    )
  }

  private precheckInput(order: ScanOrder, carrier: OrderCarrierRef | null, missing?: readonly MissingShipperProduct[]) {
    return {
      missingProducts: missing,
      status: order.status,
      cancelled: order.cancelled,
      customerPhone: order.customerPhone,
      shippingAddress: order.shippingAddress,
      shippingGov: order.shippingGov,
      shippingCity: order.shippingCity,
      isCod: order.isCod,
      cod: orderCod(order).total,
      stageName: null,
      sentAtCarrier: this.sentAtCarrier(order),
      carrierMissing: !carrier,
      labelStale: isLabelStale(order),
    }
  }

  /** Fingerprint stored with the line: what the carrier would receive at scan time. */
  private snapshotOf(order: ScanOrder) {
    return orderSnapshot(this.precheckInput(order, null))
  }

  /** Shared Intigo region set — one query per process TTL, not per page load / carrier loop. */
  private intigoCoveredCache: { at: number; set: ReadonlySet<string> | null } | null = null
  private static readonly INTIGO_COVERED_TTL_MS = 60_000

  /** Governorates each carrier delivers (Intigo: its synchronised regions); null = no list known. */
  private async coveredByKey(carrierKeys: Iterable<string | null>): Promise<Map<string | null, ReadonlySet<string> | null>> {
    const out = new Map<string | null, ReadonlySet<string> | null>()
    const keys = new Set(carrierKeys)
    let needIntigo = false
    for (const key of keys) {
      if (key === 'intigo') needIntigo = true
      else out.set(key, null)
    }
    if (!needIntigo) return out
    const now = Date.now()
    if (!this.intigoCoveredCache || now - this.intigoCoveredCache.at > ScanDispatchService.INTIGO_COVERED_TTL_MS) {
      // tenant-scope-ignore: carrier regions are a shared catalogue of the carrier, not tenant data
      const rows = await this.prisma.carrierRegion.findMany({
        where: { carrierKey: 'intigo', matchedGov: { not: null }, matchKind: { not: 'unmatched' } },
        select: { matchedGov: true },
        distinct: ['matchedGov'],
      })
      this.intigoCoveredCache = {
        at: now,
        set: rows.length ? new Set(rows.map((r) => r.matchedGov as string)) : null,
      }
    }
    out.set('intigo', this.intigoCoveredCache.set)
    return out
  }

  private issueOf(
    order: ScanOrder,
    row: { status: ShipmentScanItemStatus; snapshot: string | null },
    bags: ScanBag[],
    carrier: OrderCarrierRef | null,
    coveredGovs: ReadonlySet<string> | null,
    missing?: readonly MissingShipperProduct[],
  ): ScanIssue | null {
    if (row.status === ShipmentScanItemStatus.SENT || row.status === ShipmentScanItemStatus.SENDING) return null
    const input = this.precheckInput(order, carrier, missing)
    const base = precheckOrder(input, { coveredGovs, requireDelegation: carrier?.requireDelegation !== false })
    if (base) return base
    if (!bags.length && !shelfReleased(order)) return { code: 'no_bags', severity: 'error' }
    if (row.snapshot && row.snapshot !== orderSnapshot(input)) return { code: 'changed', severity: 'warn' }
    return null
  }

  private toItem(
    order: ScanOrder,
    row: {
      status: ShipmentScanItemStatus
      lastError: string | null
      trackingNumber: string | null
      scannedAt: Date
      snapshot?: string | null
    },
    bags: ScanBag[],
    carrier: OrderCarrierRef | null,
    coveredGovs: ReadonlySet<string> | null = null,
    missing?: readonly MissingShipperProduct[],
  ): ScanDispatchItem {
    return {
      orderId: order.id,
      ref: orderRef(order),
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      governorate: order.shippingGov,
      city: order.shippingCity,
      address: order.shippingAddress ?? '',
      bags,
      cod: orderCod(order).total,
      currency: order.currency,
      status: row.status,
      lastError: row.lastError,
      trackingNumber: row.trackingNumber,
      scannedAt: row.scannedAt.toISOString(),
      carrier: carrier ? { id: carrier.id, name: carrier.name, carrierKey: carrier.carrierKey } : null,
      issue: this.issueOf(order, { status: row.status, snapshot: row.snapshot ?? null }, bags, carrier, coveredGovs, missing),
      boutique: order.boutique
        ? { id: order.boutique.id, name: order.boutique.name, color: order.boutique.color }
        : null,
    }
  }

  /**
   * Station counters for the scan response. One indexed COUNT (not a 1500-row fetch) + batch size —
   * the previous findMany made every scan pay ~1–4 s on the remote pooler.
   */
  private async counts(tenantId: string, batchId: string | null, storeIds?: string[]) {
    const [printedCount, scanned] = await Promise.all([
      this.printedCountOnly(tenantId, storeIds),
      batchId ? this.prisma.shipmentScanBatchItem.count({ where: { batchId } }) : Promise.resolve(0),
    ])
    return { printedCount, scannedCount: scanned }
  }

  /** Printed labels still waiting (CONFIRMED + bags) — single COUNT, no badge CTE. */
  private async printedCountOnly(tenantId: string, storeIds?: string[]) {
    const storeFilter =
      storeIds && storeIds.length > 0
        ? Prisma.sql`AND o."boutiqueId" IN (${Prisma.join(storeIds)})`
        : Prisma.empty
    const printedRow = await this.prisma.$queryRaw<Array<{ c: bigint }>>`
      SELECT COUNT(*)::bigint AS c
      FROM "Order" o
      WHERE o."tenantId" = ${tenantId}
        AND o.status = 'CONFIRMED'::"OrderStatus"
        AND o.cancelled = false
        AND o."labelPrintedAt" IS NOT NULL
        AND COALESCE(o."labelPrintedVersion", 1) = o."labelVersion"
        AND (
          EXISTS (
            SELECT 1 FROM "WmsPrepackAllocation" a
            WHERE a."orderId" = o.id
              AND a."tenantId" = ${tenantId}
              AND a.status = 'RESERVED'::"WmsPrepackAllocationStatus"
          )
          OR (
            jsonb_typeof(o."parcelWaitJson") = 'object'
            AND o."parcelWaitJson"->>'kind' = 'shelf_release'
          )
        )
        ${storeFilter}
    `
    return Number(printedRow[0]?.c ?? 0)
  }

  /** Everything the modal shows: the user's batch, counters, carriers, the setting. */
  async state(
    tenantId: string,
    userId: string,
    storeIds?: string[],
    opts?: { skipParcelCheck?: boolean },
  ) {
    // Parcel check + open batch (with lines+orders) + choices + verify-scan + printed COUNT in parallel.
    const parcelP = opts?.skipParcelCheck ? Promise.resolve() : this.assertParcelOnly(tenantId)
    const verifyP = this.verifyLabelsByScan(tenantId)
    const choicesP = this.orderCarriers.choices(tenantId)
    const printedP = this.printedCountOnly(tenantId, storeIds)
    const batchP = this.prisma.shipmentScanBatch.findFirst({
      where: { tenantId, userId, closedAt: null },
      orderBy: { createdAt: 'desc' },
      include: {
        items: {
          orderBy: { scannedAt: 'desc' },
          take: ITEM_LIMIT,
          include: { order: { select: ORDER_SELECT } },
        },
      },
    })
    const [, batch, requireScan, choices, printedCount] = await Promise.all([
      parcelP,
      batchP,
      verifyP,
      choicesP,
      printedP,
    ])
    const rows = batch?.items ?? []
    const orders = rows.map((r) => r.order).filter(Boolean)
    const byId = new Map(orders.map((o) => [o.id, o]))
    const pendingIds = rows.filter((r) => r.status !== ShipmentScanItemStatus.SENT).map((r) => r.orderId)
    const sentIds = rows.filter((r) => r.status === ShipmentScanItemStatus.SENT).map((r) => r.orderId)
    const counts = { printedCount, scannedCount: rows.length }
    // Bordereaux only while / after a send (prepareJobId). Skipping the items.orderId OR on cold
    // station loads cut ~400–500 ms when leftover SENT lines have no active job.
    const needManifests = Boolean(batch && sentIds.length && batch.prepareJobId)
    let [pendingBags, sentBags, job, manifests] = await allLimit(
      [
        () => this.bagsByOrder(tenantId, pendingIds, WmsPrepackAllocationStatus.RESERVED),
        () => this.bagsByOrder(tenantId, sentIds, WmsPrepackAllocationStatus.USED),
        () =>
          batch?.prepareJobId
            ? this.prisma.shipmentPrepareJob.findUnique({ where: { id: batch.prepareJobId } })
            : Promise.resolve(null),
        () =>
          needManifests && batch
            ? this.prisma.shippingManifest.findMany({
                where: {
                  tenantId,
                  OR: [
                    { scanBatchId: batch.id },
                    { items: { some: { orderId: { in: sentIds } } } },
                  ],
                },
                orderBy: { createdAt: 'asc' },
                select: {
                  id: true,
                  code: true,
                  carrierAccountId: true,
                  carrierAccount: { select: { name: true } },
                  _count: { select: { items: true } },
                },
              })
            : Promise.resolve([]),
      ] as const,
      REQUEST_DB_CONCURRENCY,
    )
    const settings = { verifyLabelsByScan: requireScan }
    // Self-heal: the send finished long ago, parcels reached the carrier, but the manifest was never written (the
    // process stopped between the job's end and its creation). The creation is idempotent per carrier.
    if (
      batch &&
      job?.status === 'COMPLETED' &&
      !manifests.length &&
      sentIds.length &&
      job.finishedAt &&
      Date.now() - job.finishedAt.getTime() > 10_000
    ) {
      await this.finalizeJob(job as PrepareJobRow).catch((err) =>
        this.logger.warn(`manifest self-heal: ${err instanceof Error ? err.message : String(err)}`),
      )
      manifests = await this.prisma.shippingManifest.findMany({
        where: {
          tenantId,
          OR: [{ scanBatchId: batch.id }, ...(sentIds.length ? [{ items: { some: { orderId: { in: sentIds } } } }] : [])],
        },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          code: true,
          carrierAccountId: true,
          carrierAccount: { select: { name: true } },
          _count: { select: { items: true } },
        },
      })
    }
    const carrierName = new Map(choices.map((c) => [c.id, c.name]))
    const choiceById = new Map(choices.map((c) => [c.id, c]))
    // Prefer choices already loaded — skip a second CarrierAccount findMany when every line is assigned.
    const orderKeys = orders.map((o) => ({
      id: o.id,
      assignedCarrierAccountId: o.assignedCarrierAccountId,
      warehouseId: o.warehouseId,
      shippingGov: o.shippingGov,
      shippingCity: o.shippingCity,
      boutiqueId: o.boutiqueId,
    }))
    const allAssignedKnown =
      !orderKeys.length ||
      orderKeys.every((o) => o.assignedCarrierAccountId && choiceById.has(o.assignedCarrierAccountId))
    const carriersByOrder = allAssignedKnown
      ? new Map(
          orderKeys.map((o) => {
            const c = o.assignedCarrierAccountId ? choiceById.get(o.assignedCarrierAccountId) : undefined
            return [
              o.id,
              c
                ? {
                    id: c.id,
                    name: c.name,
                    carrierKey: c.carrierKey,
                    labelFirst: c.labelFirst,
                    requireDelegation: c.requireDelegation,
                  }
                : null,
            ] as const
          }),
        )
      : await this.orderCarriers.resolveMany(tenantId, orderKeys)
    const pendingCarriers = rows
      .filter((r) => r.status !== ShipmentScanItemStatus.SENT)
      .map((r) => carriersByOrder.get(r.orderId)?.carrierKey ?? null)
    const needCovered = pendingCarriers.some((k) => k === 'intigo')
    const covered = needCovered
      ? await this.coveredByKey(pendingCarriers)
      : new Map<string | null, ReadonlySet<string> | null>(pendingCarriers.map((k) => [k, null]))
    const missing = await this.missingShipperProducts(
      tenantId,
      rows
        .filter((r) => r.status !== 'SENT')
        .flatMap((r) => {
          const o = byId.get(r.orderId)
          return o ? [{ order: o, carrier: carriersByOrder.get(o.id) ?? null }] : []
        }),
    )
    const items: ScanDispatchItem[] = []
    for (const r of rows) {
      const o = byId.get(r.orderId)
      if (!o) continue
      const carrier = carriersByOrder.get(o.id) ?? null
      items.push(
        this.toItem(
          o,
          r,
          (r.status === 'SENT' ? sentBags : pendingBags).get(r.orderId) ?? [],
          carrier,
          covered.get(carrier?.carrierKey ?? null) ?? null,
          missing.get(o.id),
        ),
      )
    }
    dbTrafficMeter.freezeRequest()
    return {
      batchId: batch?.id ?? null,
      items,
      ...counts,
      sending: items.some((i) => i.status === 'SENDING'),
      job: job
        ? {
            id: job.id,
            status: job.status,
            total: job.total,
            done: job.done,
            okCount: job.okCount,
            failCount: job.failCount,
          }
        : null,
      bordereaux: manifests.map((m) => ({
        id: m.id,
        code: m.code,
        orderCount: m._count.items,
        carrierName: m.carrierAccount?.name ?? null,
        carrierAccountId: m.carrierAccountId,
      })),
      requireScan: settings.verifyLabelsByScan,
      carriers: choices.map((c) => ({
        id: c.id,
        name: c.name,
        carrierKey: c.carrierKey,
        labelRequired: c.labelRequired,
        testMode: c.testMode,
      })),
      /** « Ne scanner que »: only this carrier's parcels are accepted (null = all carriers). */
      filterCarrierAccountId:
        batch?.carrierAccountId && carrierName.has(batch.carrierAccountId) ? batch.carrierAccountId : null,
    }
  }

  /**
   * Step 1 of « Expédier »: every order of « À étiqueter » whose label still has to come out of the printer — never
   * printed, or printed for an older version (carrier changed since). Already printed, up-to-date ones are excluded.
   */
  async toPrint(tenantId: string, storeIds?: string[], opts?: { skipParcelCheck?: boolean }) {
    if (!opts?.skipParcelCheck) await this.assertParcelOnly(tenantId)
    const rows = await this.prisma.order.findMany({
      // « Livrer plus tard » orders stay out until their release day (no bag reserved yet).
      where: { tenantId, status: OrderStatus.CONFIRMED, cancelled: false, ...NOT_SCHEDULE_HELD, ...this.storeFilter(storeIds) },
      orderBy: { createdAt: 'asc' },
      take: TO_PRINT_LIMIT,
      select: {
        id: true,
        externalNumber: true,
        labelPrintedAt: true,
        labelVersion: true,
        labelPrintedVersion: true,
        trackingNumber: true,
        shipmentSyncedAt: true,
        shipmentLastError: true,
        assignedCarrierAccountId: true,
        carrierAccountId: true,
        warehouseId: true,
        shippingGov: true,
        shippingCity: true,
        boutiqueId: true,
        boutique: { select: { id: true, name: true, color: true } },
        customerName: true,
        total: true,
        shippingFee: true,
        currency: true,
      },
    })
    const resolved = await this.orderCarriers.resolveMany(tenantId, rows)
    const [intigoAccounts, defaultWh] = await Promise.all([
      this.prisma.carrierAccount.findMany({
        where: { tenantId, carrierKey: 'intigo' },
        select: { id: true, settingsJson: true },
      }),
      this.prisma.warehouse.findFirst({
        where: { tenantId, isDefault: true, active: true },
        select: { id: true },
      }),
    ])
    const pickupByAccount = new Map(
      intigoAccounts.map((a) => [a.id, parseIntigoSettings(a.settingsJson).pickupByWarehouse]),
    )
    const fresh: string[] = []
    const stale: string[] = []
    for (const r of rows) {
      const carrierKey = resolved.get(r.id)?.carrierKey ?? null
      const intigoOpen =
        carrierKey === 'intigo' &&
        !intigoBordereauIsCurrent({
          carrierKey,
          trackingNumber: r.trackingNumber,
          labelPrintedAt: r.labelPrintedAt,
          shipmentSyncedAt: r.shipmentSyncedAt,
          labelVersion: r.labelVersion,
          labelPrintedVersion: r.labelPrintedVersion,
        })
      if (!r.labelPrintedAt) fresh.push(r.id)
      else if (r.labelPrintedVersion !== r.labelVersion || intigoOpen) stale.push(r.id)
    }
    // Orders no livreur resolves for (legacy, or nothing configured yet): the page asks which one before printing.
    const missingCarrier = rows
      .filter((r) => !resolved.get(r.id))
      .map((r) => ({ orderId: r.id, ref: r.externalNumber?.trim() || r.id.slice(0, 8) }))
    const byId = new Map(rows.map((r) => [r.id, r]))
    const items = [...fresh, ...stale].map((id) => {
      const r = byId.get(id)!
      const carrier = resolved.get(id)
      return {
        orderId: id,
        ref: r.externalNumber?.trim() || id.slice(0, 8),
        customerName: r.customerName,
        governorate: r.shippingGov,
        carrierName: carrier?.name ?? null,
        carrierKey: carrier?.carrierKey ?? null,
        trackingNumber: r.trackingNumber,
        shipmentLastError: r.shipmentLastError,
        shipmentSyncedAt: r.shipmentSyncedAt?.toISOString() ?? null,
        intigoPickupConfigured:
          carrier?.carrierKey === 'intigo'
            ? pickupIndexForWarehouse(
                { pickupByWarehouse: pickupByAccount.get(carrier.id) ?? {} },
                r.warehouseId ?? defaultWh?.id ?? null,
              ) != null
            : false,
        cod: orderCod(r).total,
        currency: r.currency,
        /** Printed before, for an older version of the label (carrier changed since). */
        reprint: Boolean(r.labelPrintedAt),
        boutique: r.boutique
          ? { id: r.boutique.id, name: r.boutique.name, color: r.boutique.color }
          : null,
      }
    })
    return { orderIds: [...fresh, ...stale], newCount: fresh.length, reprintCount: stale.length, missingCarrier, items }
  }

  /** « Réimprimer… »: labels already printed and still waiting in « À étiqueter » (to pick the ones to print again). */
  async printedList(tenantId: string, storeIds?: string[]) {
    await this.assertParcelOnly(tenantId)
    const where: Prisma.OrderWhereInput = {
      tenantId,
      status: OrderStatus.CONFIRMED,
      cancelled: false,
      labelPrintedAt: { not: null },
      ...this.storeFilter(storeIds),
    }
    const [orders, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: { labelPrintedAt: 'desc' },
        take: MISSING_LIMIT,
        select: ORDER_SELECT,
      }),
      this.prisma.order.count({ where }),
    ])
    return {
      total,
      items: orders.map((o) => ({
        orderId: o.id,
        ref: orderRef(o),
        customerName: o.customerName,
        governorate: o.shippingGov,
        cod: orderCod(o).total,
        currency: o.currency,
      })),
    }
  }

  /** « Voir les manquants »: printed, still in « À étiqueter », not in the batch. */
  async missing(
    tenantId: string,
    userId: string,
    storeIds?: string[],
    opts?: { skipParcelCheck?: boolean },
  ) {
    const parcelP = opts?.skipParcelCheck ? Promise.resolve() : this.assertParcelOnly(tenantId)
    const batchP = this.prisma.shipmentScanBatch.findFirst({
      where: { tenantId, userId, closedAt: null },
      orderBy: { createdAt: 'desc' },
      select: { id: true, items: { select: { orderId: true } } },
    })
    const [, batch] = await Promise.all([parcelP, batchP])
    const inBatch = batch?.items.map((r) => r.orderId) ?? []
    const where = this.printedWhere(tenantId, storeIds)
    const filter = { ...where, ...(inBatch.length ? { id: { notIn: inBatch } } : {}) }
    // Over-fetch then drop stale reprints — those belong only in « À imprimer », never « À scanner ».
    const candidates = await this.prisma.order.findMany({
      where: filter,
      orderBy: { labelPrintedAt: 'asc' },
      take: MISSING_LIMIT * 3,
      select: ORDER_SELECT,
    })
    const carriersForMissing = candidates.length
      ? await this.orderCarriers.resolveMany(
          tenantId,
          candidates.map((o) => ({
            id: o.id,
            assignedCarrierAccountId: o.assignedCarrierAccountId,
            warehouseId: o.warehouseId,
            shippingGov: o.shippingGov,
            shippingCity: o.shippingCity,
            boutiqueId: o.boutiqueId,
          })),
        )
      : new Map()
    const fresh = candidates.filter((o) => {
      if (isLabelStale(o)) return false
      const key = carriersForMissing.get(o.id)?.carrierKey ?? o.carrier
      if (key !== 'intigo') return true
      return intigoBordereauIsCurrent({
        carrierKey: 'intigo',
        trackingNumber: o.trackingNumber,
        labelPrintedAt: o.labelPrintedAt,
        shipmentSyncedAt: o.shipmentSyncedAt,
        labelVersion: o.labelVersion,
        labelPrintedVersion: o.labelPrintedVersion,
      })
    })
    const orders = fresh.slice(0, MISSING_LIMIT)
    // Under the window: exact from the fetch. Over: reuse Expédition badge toScan (often warm from /page).
    const total =
      candidates.length < MISSING_LIMIT * 3
        ? fresh.length
        : Math.max((await this.navBadge(tenantId, userId, storeIds)).toScan, orders.length)
    const carriers = orders.length
      ? await this.orderCarriers.resolveMany(
          tenantId,
          orders.map((o) => ({
            id: o.id,
            assignedCarrierAccountId: o.assignedCarrierAccountId,
            warehouseId: o.warehouseId,
            shippingGov: o.shippingGov,
            shippingCity: o.shippingCity,
            boutiqueId: o.boutiqueId,
          })),
        )
      : new Map()
    dbTrafficMeter.freezeRequest()
    return {
      total,
      items: orders.map((o) => {
        const carrier = carriers.get(o.id) ?? null
        return {
          orderId: o.id,
          ref: orderRef(o),
          customerName: o.customerName,
          governorate: o.shippingGov,
          cod: orderCod(o).total,
          currency: o.currency,
          labelPrintedAt: o.labelPrintedAt?.toISOString() ?? null,
          carrier: carrier
            ? { id: carrier.id, name: carrier.name, carrierKey: carrier.carrierKey }
            : null,
        }
      }),
    }
  }

  /**
   * « Expédition › Aujourd'hui »: summary cards only (COUNT/SUM per lot — never load parcel rows).
   * Late = previous-day OPEN/CLOSED lots still waiting. Parcels live on GET /shipping/lots/:id/parcels.
   */
  async today(tenantId: string, storeIds?: string[], opts?: { repair?: boolean }) {
    // Hot path (Expédition page): never block on orphan repair — cron + fire-and-forget cover it.
    if (opts?.repair !== false) {
      void this.repairOrphanLotAttachments(tenantId).catch((err) =>
        this.logger.warn(`orphan lot repair failed: ${err instanceof Error ? err.message : String(err)}`),
      )
    }
    const { start, end } = tunisDayBounds()
    const todayDay = tunisDay()
    const lots = await this.prisma.shipmentLot.findMany({
      where: {
        tenantId,
        carrierAccountId: { not: null },
        OR: [
          { createdAt: { gte: start, lt: end } },
          { handedOverAt: { gte: start, lt: end } },
          { status: { in: [ShipmentLotStatus.OPEN, ShipmentLotStatus.CLOSED] } },
        ],
      },
      orderBy: { createdAt: 'asc' },
      take: 200,
      select: {
        id: true,
        ref: true,
        status: true,
        manifestId: true,
        handedOverAt: true,
        createdAt: true,
        carrierAccount: { select: { id: true, name: true, carrierKey: true } },
      },
    })
    const lotIds = lots.map((l) => l.id)
    const store = this.storeFilter(storeIds)
    const [counts, mins] = lotIds.length
      ? await Promise.all([
          this.prisma.order.groupBy({
            by: ['lotId', 'currency'],
            where: { tenantId, lotId: { in: lotIds }, cancelled: false, ...store },
            _count: { _all: true },
            _sum: { total: true, shippingFee: true },
          }),
          this.prisma.order.groupBy({
            by: ['lotId'],
            where: { tenantId, lotId: { in: lotIds }, cancelled: false, shipmentSyncedAt: { not: null }, ...store },
            _min: { shipmentSyncedAt: true },
          }),
        ])
      : [[], []]
    type Agg = { orderCount: number; totalCod: number; currency: string }
    const byLot = new Map<string, Agg>()
    for (const row of counts) {
      if (!row.lotId) continue
      const prev = byLot.get(row.lotId) ?? { orderCount: 0, totalCod: 0, currency: row.currency || 'TND' }
      // À encaisser = order.total (shipping line already included) — same as orderCod().
      const codTotal = Math.round(Number(row._sum.total ?? 0) * 1000) / 1000
      byLot.set(row.lotId, {
        orderCount: prev.orderCount + row._count._all,
        totalCod: Math.round((prev.totalCod + codTotal) * 1000) / 1000,
        currency: prev.currency || row.currency || 'TND',
      })
    }
    const sentAtByLot = new Map(mins.map((m) => [m.lotId as string, m._min.shipmentSyncedAt]))
    const cards = lots
      .map((lot) => {
        const agg = byLot.get(lot.id)
        if (!agg || agg.orderCount <= 0) return null
        const handed = lot.status === ShipmentLotStatus.HANDED_OVER || lot.status === ShipmentLotStatus.DONE
        const sentAt = sentAtByLot.get(lot.id) ?? lot.createdAt
        return {
          lotId: lot.id,
          ref: lot.ref.startsWith('BRD-') ? `MAN-${lot.ref.slice(4)}` : lot.ref,
          manifestId: lot.manifestId,
          handed,
          handedOverAt: lot.handedOverAt?.toISOString() ?? null,
          sentAt: sentAt.toISOString(),
          day: tunisDay(lot.createdAt),
          carrier: lot.carrierAccount
            ? { id: lot.carrierAccount.id, name: lot.carrierAccount.name, carrierKey: lot.carrierAccount.carrierKey }
            : null,
          orderCount: agg.orderCount,
          totalCod: agg.totalCod,
          currency: agg.currency,
          /** Progress: on the lot = « scannés »; remis = full count once handed (handover-scan fills this later). */
          scannedCount: agg.orderCount,
          remisCount: handed ? agg.orderCount : 0,
        }
      })
      .filter((c): c is NonNullable<typeof c> => c != null)

    const late = cards.filter((c) => !c.handed && c.day !== todayDay)
    const todayCards = cards.filter((c) => c.handed || c.day === todayDay)

    let sent = 0
    let handedOver = 0
    let lateCount = 0
    for (const c of cards) {
      if (c.handed) {
        if (c.handedOverAt && tunisDay(new Date(c.handedOverAt)) === todayDay) handedOver += c.orderCount
      } else if (c.day === todayDay) {
        sent += c.orderCount
      } else {
        lateCount += c.orderCount
      }
    }
    return {
      cards: todayCards,
      late,
      counters: { sent, handedOver, late: lateCount },
    }
  }

  /**
   * Expédition first paint: KPIs + today's livreur cards + key-refusal alerts.
   * Station (« À imprimer » / scan batch / missing / carrier choices) loads via
   * GET /to-print, GET /, GET /missing — keep this under ~6 DB round-trips.
   */
  async page(tenantId: string, userId: string, storeIds?: string[]) {
    // 4 parallel DB paths: today cards (3 queries) + KPI aggregate (1) + alerts (1).
    const [today, kpis, carrierAlerts] = await Promise.all([
      this.today(tenantId, storeIds, { repair: false }),
      this.navBadgeFresh(tenantId, userId, storeIds),
      this.carrierCredentialAlerts(tenantId),
    ])
    const parcelOnly = kpis.reservationMode === 'PARCEL_ONLY'
    // Orphan-lot repair runs on cron / boot — never on the Expédition first-paint path.
    dbTrafficMeter.freezeRequest()
    return {
      parcelOnly,
      today,
      kpis: {
        toPrint: parcelOnly ? kpis.toPrint : 0,
        toScan: parcelOnly ? kpis.toScan : 0,
        ready: parcelOnly ? kpis.ready : 0,
        waiting: kpis.waiting,
        late: kpis.late,
      },
      // Station slices: fetched lazily by the client (own requests).
      state: null,
      toPrint: null,
      missing: null,
      index: null,
      carrierAlerts,
    }
  }

  /** API carriers whose key was refused or Intigo balance is empty — Expédition banner + block send. */
  private async carrierCredentialAlerts(tenantId: string) {
    const rows = await this.prisma.carrierAccount.findMany({
      where: { tenantId, active: true },
      select: { id: true, name: true, carrierKey: true, settingsJson: true },
    })
    return rows
      .filter((r) => isApiCarrierKey(r.carrierKey))
      .map((r) => {
        const cred = readCredentialsStatus(r.settingsJson)
        const bal = readBalanceInsufficient(r.settingsJson)
        return {
          id: r.id,
          name: r.name,
          carrierKey: r.carrierKey,
          credentialsStatus: cred.status,
          credentialsLastError: cred.lastError,
          balanceInsufficient: bal.insufficient,
          balanceLastError: bal.lastError,
        }
      })
      .filter((r) => r.credentialsStatus === 'refused' || r.balanceInsufficient)
  }

  /** Sidebar badge cache — called on every page; 30s per tenant/user/stores. */
  private readonly navBadgeCache = new Map<
    string,
    { at: number; version: number; value: { count: number; late: number; toPrint: number; toScan: number; ready: number; waiting: number } }
  >()
  private static readonly NAV_BADGE_TTL_MS = 30_000

  /**
   * Sidebar badge for « Expédition »: late parcels + today's to-dos (to print, to scan, scanned waiting to send,
   * sent waiting for the livreur). One aggregate SQL (≤2 queries) + 30s cache — never loads parcel rows / state().
   */
  async navBadge(tenantId: string, userId: string, storeIds?: string[]) {
    const key = `${tenantId}|${userId}|${(storeIds ?? []).slice().sort().join(',')}`
    const hit = this.navBadgeCache.get(key)
    const version = ordersVersion(tenantId)
    if (hit && hit.version === version && Date.now() - hit.at < ScanDispatchService.NAV_BADGE_TTL_MS) return hit.value

    const fresh = await this.navBadgeFresh(tenantId, userId, storeIds)
    this.parcelOnlyCache.set(tenantId, {
      at: Date.now(),
      ok: fresh.reservationMode === 'PARCEL_ONLY',
    })
    const value = {
      count: fresh.count,
      late: fresh.late,
      toPrint: fresh.toPrint,
      toScan: fresh.toScan,
      ready: fresh.ready,
      waiting: fresh.waiting,
    }
    this.navBadgeCache.set(key, { at: Date.now(), version, value })
    return value
  }

  /** Cold path: single SQL returning all badge counters (plus optional store filter). */
  private async navBadgeFresh(tenantId: string, userId: string, storeIds?: string[]) {
    const { start, end } = tunisDayBounds()
    const todayDay = tunisDay()
    const storeSql =
      storeIds && storeIds.length
        ? Prisma.sql`AND o."boutiqueId" IN (${Prisma.join(storeIds)})`
        : Prisma.empty

    type Row = {
      reservationMode: string | null
      toPrint: number
      toScan: number
      ready: number
      late: number
      waiting: number
    }
    const rows = await this.prisma.$queryRaw<Row[]>`
      WITH mode AS (
        SELECT COALESCE("reservationMode"::text, 'SHELF') AS "reservationMode"
        FROM "TenantInventorySettings"
        WHERE "tenantId" = ${tenantId}
        LIMIT 1
      ),
      batch AS (
        SELECT id
        FROM "ShipmentScanBatch"
        WHERE "tenantId" = ${tenantId} AND "userId" = ${userId} AND "closedAt" IS NULL
        ORDER BY "createdAt" DESC
        LIMIT 1
      ),
      lot_counts AS (
        SELECT
          l.id,
          l.status::text AS status,
          l."handedOverAt",
          to_char((l."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Tunis', 'YYYY-MM-DD') AS day,
          (
            SELECT COUNT(*)::int
            FROM "Order" o
            WHERE o."lotId" = l.id AND o.cancelled = false AND o."tenantId" = ${tenantId} ${storeSql}
          ) AS cnt
        FROM "ShipmentLot" l
        WHERE l."tenantId" = ${tenantId}
          AND l."carrierAccountId" IS NOT NULL
          AND (
            (l."createdAt" >= ${start} AND l."createdAt" < ${end})
            OR (l."handedOverAt" >= ${start} AND l."handedOverAt" < ${end})
            OR l.status IN ('OPEN'::"ShipmentLotStatus", 'CLOSED'::"ShipmentLotStatus")
          )
      )
      SELECT
        (SELECT "reservationMode" FROM mode) AS "reservationMode",
        CASE
          WHEN (SELECT "reservationMode" FROM mode) IS DISTINCT FROM 'PARCEL_ONLY' THEN 0
          ELSE (
            SELECT COUNT(*)::int
            FROM "Order" o
            WHERE o."tenantId" = ${tenantId}
              AND o.status = 'CONFIRMED'::"OrderStatus"
              AND o.cancelled = false
              AND (o."deliveryNotBefore" IS NULL OR o."scheduleReleasedAt" IS NOT NULL)
              AND (
                o."labelPrintedAt" IS NULL
                OR COALESCE(o."labelPrintedVersion", 1) IS DISTINCT FROM o."labelVersion"
                OR (
                  EXISTS (
                    SELECT 1 FROM "CarrierAccount" c
                    WHERE c.id = COALESCE(o."assignedCarrierAccountId", o."carrierAccountId")
                      AND c."carrierKey" = 'intigo'
                  )
                  AND (
                    o."trackingNumber" IS NULL
                    OR o."trackingNumber" ~* '^AL'
                    OR o."shipmentSyncedAt" IS NULL
                    OR o."labelPrintedAt" < o."shipmentSyncedAt"
                  )
                )
              )
              ${storeSql}
          )
        END AS "toPrint",
        CASE
          WHEN (SELECT "reservationMode" FROM mode) IS DISTINCT FROM 'PARCEL_ONLY' THEN 0
          ELSE (
            SELECT COUNT(*)::int
            FROM "Order" o
            WHERE o."tenantId" = ${tenantId}
              AND o.status = 'CONFIRMED'::"OrderStatus"
              AND o.cancelled = false
              AND o."labelPrintedAt" IS NOT NULL
              AND COALESCE(o."labelPrintedVersion", 1) = o."labelVersion"
              AND NOT (
                EXISTS (
                  SELECT 1 FROM "CarrierAccount" c
                  WHERE c.id = COALESCE(o."assignedCarrierAccountId", o."carrierAccountId")
                    AND c."carrierKey" = 'intigo'
                )
                AND (
                  o."trackingNumber" IS NULL
                  OR o."trackingNumber" ~* '^AL'
                  OR o."shipmentSyncedAt" IS NULL
                  OR o."labelPrintedAt" < o."shipmentSyncedAt"
                )
              )
              AND (
                EXISTS (
                  SELECT 1 FROM "WmsPrepackAllocation" a
                  WHERE a."orderId" = o.id AND a.status = 'RESERVED'::"WmsPrepackAllocationStatus"
                )
                OR (
                  jsonb_typeof(o."parcelWaitJson") = 'object'
                  AND o."parcelWaitJson"->>'kind' = 'shelf_release'
                )
              )
              AND NOT EXISTS (
                SELECT 1 FROM "ShipmentScanBatchItem" i
                WHERE i."orderId" = o.id AND i."batchId" = (SELECT id FROM batch)
              )
              ${storeSql}
          )
        END AS "toScan",
        CASE
          WHEN (SELECT "reservationMode" FROM mode) IS DISTINCT FROM 'PARCEL_ONLY' THEN 0
          ELSE (
            SELECT COUNT(*)::int
            FROM "ShipmentScanBatchItem" i
            WHERE i."batchId" = (SELECT id FROM batch)
              AND i.status IN ('SCANNED'::"ShipmentScanItemStatus", 'FAILED'::"ShipmentScanItemStatus")
          )
        END AS "ready",
        COALESCE((
          SELECT SUM(lc.cnt)::int
          FROM lot_counts lc
          WHERE lc.status NOT IN ('HANDED_OVER', 'DONE')
            AND lc.day IS DISTINCT FROM ${todayDay}
            AND lc.cnt > 0
        ), 0) AS late,
        COALESCE((
          SELECT SUM(lc.cnt)::int
          FROM lot_counts lc
          WHERE lc.status NOT IN ('HANDED_OVER', 'DONE')
            AND lc.day = ${todayDay}
            AND lc.cnt > 0
        ), 0) AS waiting
    `
    const r = rows[0] ?? { reservationMode: null, toPrint: 0, toScan: 0, ready: 0, late: 0, waiting: 0 }
    const late = Number(r.late) || 0
    const waiting = Number(r.waiting) || 0
    const toPrint = Number(r.toPrint) || 0
    const toScan = Number(r.toScan) || 0
    const ready = Number(r.ready) || 0
    return {
      count: late + toPrint + toScan + ready + waiting,
      late,
      toPrint,
      toScan,
      ready,
      waiting,
      reservationMode: r.reservationMode,
    }
  }

  /**
   * « Jours précédents »: manifests of earlier days, newest first, searchable by number or livreur.
   * Keyset paging on (createdAt, id); `before` kept for legacy ISO createdAt upper bound.
   * Empty manifests are never listed.
   */
  async history(
    tenantId: string,
    args: {
      q?: string
      before?: string
      /** Opaque `${iso}|${id}` composite cursor. */
      cursor?: string
      /** `next` = older page (default); `prev` = newer page. */
      dir?: 'next' | 'prev'
      take?: number
      manifestId?: string
      storeIds?: string[]
      carrierAccountId?: string
      /** Tunis calendar day YYYY-MM-DD (inclusive). */
      from?: string
      /** Tunis calendar day YYYY-MM-DD (inclusive). */
      to?: string
    },
  ) {
    const { start } = tunisDayBounds()
    const take = Math.min(Math.max(args.take ?? 20, 1), 50)
    const dir = args.dir === 'prev' ? 'prev' : 'next'
    const before = args.before ? new Date(args.before) : null
    const cursor = decodeHistoryCursor(args.cursor)
    const q = args.q?.trim()
    const fromDay = args.from?.trim() && /^\d{4}-\d{2}-\d{2}$/.test(args.from.trim()) ? args.from.trim() : null
    const toDay = args.to?.trim() && /^\d{4}-\d{2}-\d{2}$/.test(args.to.trim()) ? args.to.trim() : null
    const rangeStart = fromDay ? new Date(`${fromDay}T00:00:00+01:00`) : null
    const rangeEnd = toDay ? new Date(`${toDay}T00:00:00+01:00`) : null
    const rangeEndExclusive = rangeEnd ? new Date(rangeEnd.getTime() + 24 * 60 * 60 * 1000) : null
    const createdAt: Prisma.DateTimeFilter = {}
    if (args.manifestId) {
      // deep link: ignore day window
    } else if (rangeStart || rangeEndExclusive) {
      if (rangeStart) createdAt.gte = rangeStart
      const uppers: Date[] = []
      if (rangeEndExclusive) uppers.push(rangeEndExclusive)
      if (before && !Number.isNaN(before.getTime())) uppers.push(before)
      if (uppers.length) createdAt.lt = new Date(Math.min(...uppers.map((d) => d.getTime())))
    } else {
      createdAt.lt = before && !Number.isNaN(before.getTime()) && before < start ? before : start
    }

    const baseWhere: Prisma.ShippingManifestWhereInput = {
      tenantId,
      ...(args.manifestId ? { id: args.manifestId } : { createdAt }),
      items: { some: { order: { tenantId, ...this.storeFilter(args.storeIds) } } },
      ...(args.carrierAccountId ? { carrierAccountId: args.carrierAccountId } : {}),
      ...(q
        ? {
            OR: [
              { code: { contains: q, mode: 'insensitive' } },
              { carrierAccount: { is: { name: { contains: q, mode: 'insensitive' } } } },
              { courierLabel: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    }

    const pageWhere: Prisma.ShippingManifestWhereInput = cursor
      ? {
          AND: [
            baseWhere,
            dir === 'prev'
              ? {
                  OR: [
                    { createdAt: { gt: cursor.at } },
                    { createdAt: cursor.at, id: { gt: cursor.id } },
                  ],
                }
              : {
                  OR: [
                    { createdAt: { lt: cursor.at } },
                    { createdAt: cursor.at, id: { lt: cursor.id } },
                  ],
                },
          ],
        }
      : baseWhere

    const select = {
      id: true,
      code: true,
      createdAt: true,
      validatedAt: true,
      courierLabel: true,
      carrierAccount: { select: { id: true, name: true, carrierKey: true } },
      items: { select: { order: { select: { total: true, shippingFee: true, currency: true } } } },
    } as const

    const [total, rows] = await Promise.all([
      this.prisma.shippingManifest.count({ where: baseWhere }),
      this.prisma.shippingManifest.findMany({
        where: pageWhere,
        orderBy:
          dir === 'prev'
            ? [{ createdAt: 'asc' }, { id: 'asc' }]
            : [{ createdAt: 'desc' }, { id: 'desc' }],
        take: take + 1,
        select,
      }),
    ])

    const hasMore = rows.length > take
    const sliced = rows.slice(0, take)
    const page = dir === 'prev' ? [...sliced].reverse() : sliced

    const lots =
      page.length === 0
        ? []
        : await this.prisma.shipmentLot.findMany({
            where: { tenantId, manifestId: { in: page.map((m) => m.id) } },
            select: { id: true, manifestId: true },
          })
    const lotByManifest = new Map<string, string>()
    for (const lot of lots) {
      if (lot.manifestId && !lotByManifest.has(lot.manifestId)) lotByManifest.set(lot.manifestId, lot.id)
    }

    const items = page.map((m) => ({
      manifestId: m.id,
      lotId: lotByManifest.get(m.id) ?? null,
      // Display MAN- for legacy BRD- codes (vea data is renamed; other tenants mapped at read time only).
      code: m.code.startsWith('BRD-') ? `MAN-${m.code.slice(4)}` : m.code,
      day: tunisDay(m.createdAt),
      createdAt: m.createdAt.toISOString(),
      carrier: m.carrierAccount,
      carrierLabel: m.courierLabel,
      handedOverAt: m.validatedAt?.toISOString() ?? null,
      orderCount: m.items.length,
      totalCod: sumCod(m.items.map((i) => i.order)),
      currency: m.items[0]?.order.currency ?? 'TND',
    }))

    const first = page[0]
    const last = page[page.length - 1]
    // Legacy `next` = ISO createdAt for `?before=` clients (e2e).
    const nextLegacy = hasMore && last && dir === 'next' ? last.createdAt.toISOString() : null
    const nextCursor =
      dir === 'next'
        ? hasMore && last
          ? encodeHistoryCursor(last.createdAt, last.id)
          : null
        : last
          ? encodeHistoryCursor(last.createdAt, last.id)
          : null
    const prevCursor =
      dir === 'prev'
        ? hasMore && first
          ? encodeHistoryCursor(first.createdAt, first.id)
          : null
        : first && (cursor != null || Boolean(args.before))
          ? encodeHistoryCursor(first.createdAt, first.id)
          : null

    return {
      items,
      total,
      nextCursor,
      prevCursor,
      next: nextLegacy ?? (dir === 'prev' && last ? last.createdAt.toISOString() : null),
    }
  }

  /**
   * Everything the scan screen needs to answer a scan instantly, without waiting for the server: the printed labels
   * that are not in the batch yet, each with the line that would be added (carrier, bags, check result). The server
   * still confirms every scan; this only lets the screen react at once.
   */
  async index(tenantId: string, userId: string, storeIds?: string[]) {
    await this.assertParcelOnly(tenantId)
    const batch = await this.openBatch(tenantId, userId)
    const inBatch = batch
      ? (
          await this.prisma.shipmentScanBatchItem.findMany({ where: { batchId: batch.id }, select: { orderId: true } })
        ).map((r) => r.orderId)
      : []
    const candidates = await this.prisma.order.findMany({
      where: { ...this.printedWhere(tenantId, storeIds), ...(inBatch.length ? { id: { notIn: inBatch } } : {}) },
      orderBy: { labelPrintedAt: 'asc' },
      take: INDEX_LIMIT,
      select: ORDER_SELECT,
    })
    // Stale reprints stay in « À imprimer » only — exclude from the scan index.
    const printable = candidates.filter((o) => !isLabelStale(o))
    const carriersAll = await this.orderCarriers.resolveMany(
      tenantId,
      printable.map((o) => ({
        id: o.id,
        assignedCarrierAccountId: o.assignedCarrierAccountId,
        warehouseId: o.warehouseId,
        shippingGov: o.shippingGov,
        shippingCity: o.shippingCity,
        boutiqueId: o.boutiqueId,
      })),
    )
    const orders = printable.filter((o) => {
      const key = carriersAll.get(o.id)?.carrierKey ?? o.carrier
      if (key !== 'intigo') return true
      return intigoBordereauIsCurrent({
        carrierKey: 'intigo',
        trackingNumber: o.trackingNumber,
        labelPrintedAt: o.labelPrintedAt,
        shipmentSyncedAt: o.shipmentSyncedAt,
        labelVersion: o.labelVersion,
        labelPrintedVersion: o.labelPrintedVersion,
      })
    })
    const carriers = new Map(orders.map((o) => [o.id, carriersAll.get(o.id) ?? null]))
    const bags = await this.bagsByOrder(
      tenantId,
      orders.map((o) => o.id),
      WmsPrepackAllocationStatus.RESERVED,
    )
    const covered = await this.coveredByKey([...carriers.values()].map((c) => c?.carrierKey ?? null))
    const missing = await this.missingShipperProducts(
      tenantId,
      orders.map((o) => ({ order: o, carrier: carriers.get(o.id) ?? null })),
    )
    const now = new Date()
    return {
      truncated: candidates.length >= INDEX_LIMIT,
      entries: orders.map((o) => {
        const carrier = carriers.get(o.id) ?? null
        const lines = (Array.isArray(o.lines) ? o.lines : []) as unknown as StoredOrderLine[]
        return {
          orderId: o.id,
          trackingNumber: o.trackingNumber,
          ref: orderRef(o),
          externalNumber: o.externalNumber,
          labelVersion: o.labelVersion,
          precreated: Boolean(o.labelPrecreatedAt),
          titles: [...new Set(lines.map((l) => (l.title ?? '').trim()).filter(Boolean))],
          item: this.toItem(
            o,
            { status: ShipmentScanItemStatus.SCANNED, lastError: null, trackingNumber: null, scannedAt: now, snapshot: null },
            bags.get(o.id) ?? [],
            carrier,
            covered.get(carrier?.carrierKey ?? null) ?? null,
            missing.get(o.id),
          ),
        }
      }),
    }
  }

  // ——— scan ———

  async scan(
    tenantId: string,
    userId: string,
    args: { barcode: string; storeIds?: string[] },
  ): Promise<ScanResult & { printedCount: number; scannedCount: number }> {
    const typed = args.barcode.trim()
    if (!typed) throw new BadRequestException(apiMessage('common.required', { field: 'barcode' }))

    const withCounts = async (r: ScanResult, batchId: string | null) => ({
      ...r,
      ...(await this.counts(tenantId, batchId, args.storeIds)),
    })

    // Every round trip to the database costs ~100-250 ms on a pooled remote DB: independent reads run together
    // (a scan used to chain a dozen of them: 3-5 s).
    // The code is one of the three things a label carries — the short barcode (AL1058B, « TRACKING~2 » on legacy
    // labels: the version tells which label is in hand), the carrier tracking number, or the QR link — all read by the
    // shared resolver (AZERTY clean-up included).
    // Scan stays available during a background send: new parcels join the open batch as SCANNED while
    // SENDING lines keep progressing. Only a second send / close is blocked elsewhere.
    const [, resolved, current] = await Promise.all([
      this.assertParcelOnly(tenantId),
      this.codes.findOrder(tenantId, typed, ORDER_SELECT),
      this.openBatch(tenantId, userId),
    ])
    if (resolved.state !== 'found') {
      // What is shown back is the scan as received (a link stays a link): the screen cuts it short, never as the title.
      const shown = resolved.state === 'unknown' && !resolved.isLink ? normalizeScanInput(typed) : typed
      this.audit({ tenantId, userId, orderId: null, ref: shortScanRaw(shown), kind: 'scan.unknown', params: { ref: shortScanRaw(shown) } })
      return withCounts(
        {
          result: 'unknown',
          barcode: shown,
          ...(resolved.state === 'other_workspace' ? { reason: 'other_workspace' as const } : {}),
        },
        current?.id ?? null,
      )
    }
    const order = resolved.order as ScanOrder
    const ref = orderRef(order)
    const reject = (reason: ScanRejectReason, stage?: string, carrierName?: string, nid?: string) => {
      this.audit({
        tenantId,
        userId,
        orderId: order.id,
        ref,
        kind: `scan.rejected.${reason}`,
        params: { ref, stage: stage ?? '', carrier: carrierName ?? '' },
      })
      return withCounts(
        {
          result: 'rejected',
          orderId: order.id,
          ref,
          reason,
          ...(stage ? { stage } : {}),
          ...(carrierName ? { carrierName } : {}),
          ...(nid ? { nid } : {}),
        },
        current?.id ?? null,
      )
    }

    if (args.storeIds && (!order.boutiqueId || !args.storeIds.includes(order.boutiqueId))) {
      return reject('other_store')
    }
    if (order.cancelled || order.status === OrderStatus.CANCELLED) return reject('cancelled')
    // Already at a carrier (old flow): red « Déjà envoyé à … », never sent again.
    const atCarrierKey = this.sentAtCarrier(order)
    if (atCarrierKey) {
      const accountName = order.carrierAccountId
        ? (
            await this.prisma.carrierAccount.findFirst({
              where: { id: order.carrierAccountId, tenantId },
              select: { name: true },
            })
          )?.name
        : null
      return reject('sent_carrier', undefined, accountName ?? atCarrierKey)
    }
    let scanCarrierKey = order.carrier
    if (scanCarrierKey !== 'intigo' && order.assignedCarrierAccountId) {
      const assigned = await this.prisma.carrierAccount.findFirst({
        where: { id: order.assignedCarrierAccountId, tenantId },
        select: { carrierKey: true },
      })
      scanCarrierKey = assigned?.carrierKey ?? scanCarrierKey
    }
    const intigoScan = intigoNidScan(scanCarrierKey, order.trackingNumber, typed)
    // Intigo bordereau: the NID is the label. An After Lead AL code is not accepted, and a NID has no version letter.
    if (intigoScan === 'need_nid') {
      const nid = order.trackingNumber?.trim() ?? ''
      if (nid && trackingValidForCarrier('intigo', nid)) return reject('intigo_nid', undefined, undefined, nid)
      return reject('intigo_bordereau')
    }
    // The label in hand is an older version (livreur changed): put it back in « À imprimer » and refuse the scan.
    if (intigoScan !== 'accept' && isStaleLabelRead(order, resolved.read)) {
      const scannedVersion = resolved.read?.version
      if (
        scannedVersion != null &&
        order.labelPrintedAt &&
        (order.labelPrintedVersion ?? 1) === order.labelVersion
      ) {
        await this.prisma.order.updateMany({
          where: { id: order.id, tenantId },
          data: { labelPrintedVersion: scannedVersion },
        })
      }
      return reject('label_stale')
    }

    if (order.status !== OrderStatus.CONFIRMED) {
      const sentRow = await this.prisma.shipmentScanBatchItem.findFirst({
        where: { orderId: order.id, status: ShipmentScanItemStatus.SENT },
        select: { orderId: true },
      })
      return sentRow ? reject('sent') : reject('stage', order.status)
    }
    if (!order.labelPrintedAt) return reject('not_printed')
    if (
      scanCarrierKey === 'intigo' &&
      !intigoBordereauIsCurrent({
        carrierKey: 'intigo',
        trackingNumber: order.trackingNumber,
        labelPrintedAt: order.labelPrintedAt,
        shipmentSyncedAt: order.shipmentSyncedAt,
        labelVersion: order.labelVersion,
        labelPrintedVersion: order.labelPrintedVersion,
      })
    ) {
      return reject(hasIntigoNid(order.trackingNumber) ? 'not_printed' : 'intigo_bordereau')
    }

    // Hot path: 1 round-trip for bags + livreur + (optional) existing batch line. Avoid loading every carrier account.
    const assignedId = order.assignedCarrierAccountId
    const [allocations, carrierRow, dup] = await Promise.all([
      this.prisma.wmsPrepackAllocation.findMany({
        where: { tenantId, orderId: order.id, status: WmsPrepackAllocationStatus.RESERVED },
        select: { templateId: true, template: { select: { name: true, lines: { select: { qty: true } } } } },
      }),
      assignedId
        ? this.prisma.carrierAccount.findFirst({
            where: { id: assignedId, tenantId, active: true },
            select: { id: true, name: true, carrierKey: true, settingsJson: true },
          })
        : null,
      current
        ? this.prisma.shipmentScanBatchItem.findUnique({
            where: { batchId_orderId: { batchId: current.id, orderId: order.id } },
          })
        : null,
    ])
    if (dup && dup.status !== ShipmentScanItemStatus.SENT) {
      this.audit({ tenantId, userId, orderId: order.id, ref, kind: 'scan.duplicate', params: { ref } })
      return withCounts({ result: 'duplicate', orderId: order.id, ref }, current!.id)
    }
    if (!allocations.length && !shelfReleased(order)) return reject('no_bags')

    let carrier: OrderCarrierRef | null = carrierRow
      ? {
          id: carrierRow.id,
          name: carrierRow.name,
          carrierKey: carrierRow.carrierKey,
          labelFirst: this.orderCarriers.labelFirst(carrierRow),
          requireDelegation: carrierRequiresDelegation(carrierRow.settingsJson),
        }
      : null
    if (!carrier) {
      const resolvedMap = await this.orderCarriers.resolveMany(tenantId, [
        {
          id: order.id,
          assignedCarrierAccountId: order.assignedCarrierAccountId,
          warehouseId: order.warehouseId,
          shippingGov: order.shippingGov,
          shippingCity: order.shippingCity,
          boutiqueId: order.boutiqueId,
        },
      ])
      carrier = resolvedMap.get(order.id) ?? null
    }
    if (!carrier) return reject('no_carrier')
    // « Ne scanner que : X »: a parcel of another carrier is set aside, not added.
    if (current?.carrierAccountId && current.carrierAccountId !== carrier.id) {
      return reject('other_carrier', undefined, carrier.name)
    }
    // API carriers (Intigo, Shipper…) need a carrier-issued NID — never an After Lead AL… number.
    // Check before upserting into the batch so a refused scan leaves no phantom line.
    if (isApiCarrierKey(carrier.carrierKey) && !trackingValidForCarrier(carrier.carrierKey, order.trackingNumber)) {
      return reject('no_carrier_ref')
    }
    // Reuse the open batch; only rollover when a prior send left SENT rows (rare — one extra count).
    let batch = current
    if (!batch) {
      batch = await this.openOrCreateBatch(tenantId, userId)
    } else if (dup?.status === ShipmentScanItemStatus.SENT) {
      batch = await this.openOrCreateBatch(tenantId, userId)
    } else {
      // Cheap existence check only when we already have a batch and no prior line for this order.
      const sentInBatch = await this.prisma.shipmentScanBatchItem.findFirst({
        where: { batchId: batch.id, status: ShipmentScanItemStatus.SENT },
        select: { orderId: true },
      })
      if (sentInBatch) batch = await this.openOrCreateBatch(tenantId, userId)
    }

    const bags = this.bagsOf(allocations)
    const [row] = await Promise.all([
      this.prisma.shipmentScanBatchItem.upsert({
        where: { batchId_orderId: { batchId: batch.id, orderId: order.id } },
        create: { batchId: batch.id, orderId: order.id, scannedByUserId: userId, snapshot: this.snapshotOf(order) },
        update: {},
      }),
      order.assignedCarrierAccountId !== carrier.id
        ? this.prisma.order.updateMany({
            where: { id: order.id, tenantId },
            data: { assignedCarrierAccountId: carrier.id },
          })
        : null,
    ])
    this.audit({ tenantId, userId, orderId: order.id, ref, kind: 'scan.ok', params: { ref } })
    const lines = (Array.isArray(order.lines) ? order.lines : []) as unknown as StoredOrderLine[]
    const titles = [...new Set(lines.map((l) => (l.title ?? '').trim()).filter(Boolean))]
    // Shipper product gaps only — skip the round-trip for every other livreur.
    const missing =
      carrier.carrierKey === 'shipper'
        ? (await this.missingShipperProducts(tenantId, [{ order, carrier }])).get(order.id)
        : undefined
    // Intigo coverage is cached catalogue data; skip on the scan hot path (issue rechecked on send).
    const covered = null

    // Intigo + real NID (created at print): skip « À envoyer » — finalize into today's lot immediately.
    if (
      carrier.carrierKey === 'intigo' &&
      order.trackingNumber &&
      trackingValidForCarrier('intigo', order.trackingNumber)
    ) {
      try {
        const finalized = await this.finalizeIntigoScan(tenantId, userId, batch.id, order, carrier)
        return withCounts({ result: 'ok', item: finalized, titles }, batch.id)
      } catch (err) {
        const reason = (err instanceof Error ? err.message : String(err)).slice(0, 500)
        this.logger.warn(`Intigo scan auto-finalize ${order.id}: ${reason}`)
        await this.prisma.order.updateMany({
          where: { id: order.id, tenantId },
          data: { shipmentLastError: reason },
        })
        const failed = await this.prisma.shipmentScanBatchItem.update({
          where: { batchId_orderId: { batchId: batch.id, orderId: order.id } },
          data: { status: ShipmentScanItemStatus.FAILED, lastError: reason },
        })
        return withCounts(
          {
            result: 'ok',
            item: this.toItem(order, failed, bags, carrier, covered, missing),
            titles,
          },
          batch.id,
        )
      }
    }

    return withCounts(
      { result: 'ok', item: this.toItem(order, row, bags, carrier, covered, missing), titles },
      batch.id,
    )
  }

  /**
   * Intigo parcels already have a NID from print: same outcome as Envoyer (commit + attach today's lot)
   * without a separate « À envoyer » step.
   */
  private async finalizeIntigoScan(
    tenantId: string,
    userId: string,
    batchId: string,
    order: ScanOrder,
    carrier: OrderCarrierRef,
  ): Promise<ScanDispatchItem> {
    const sent = await this.shipments.sendScannedOrder(tenantId, order.id, {
      carrierAccountId: carrier.id,
      actorUserId: userId,
    })
    const attached = await this.lotHandover.attachSent(tenantId, {
      carrierAccountId: carrier.id,
      orderIds: [order.id],
      scanBatchId: batchId,
      createdById: userId,
      sentAt: new Date(),
    })
    const row = await this.prisma.shipmentScanBatchItem.update({
      where: { batchId_orderId: { batchId, orderId: order.id } },
      data: {
        status: ShipmentScanItemStatus.SENT,
        trackingNumber: sent.trackingNumber,
        lastError: null,
        sentAt: new Date(),
      },
    })
    if (attached) {
      await this.prisma.shipmentScanBatch.update({
        where: { id: batchId },
        data: { manifestId: attached.id },
      })
    }
    const ref = orderRef(order)
    this.audit({
      tenantId,
      userId,
      orderId: order.id,
      ref,
      kind: 'send.ok',
      params: { ref, carrier: sent.carrierName, tracking: sent.trackingNumber },
      metadata: {
        carrierAccountId: carrier.id,
        previousTracking: sent.previousTracking,
        created: sent.created,
        lotId: attached?.lotId ?? null,
        manifestId: attached?.id ?? null,
        auto: true,
      },
    })
    if (attached) {
      this.audit({
        tenantId,
        userId,
        orderId: order.id,
        ref,
        kind: 'bordereau.created',
        params: { ref, code: attached.code, manifestId: attached.id },
        metadata: { manifestId: attached.id, code: attached.code, lotId: attached.lotId },
      })
    }
    const fresh = await this.prisma.order.findFirstOrThrow({
      where: { id: order.id, tenantId },
      select: ORDER_SELECT,
    })
    const bags = await this.bagsByOrder(tenantId, [order.id], WmsPrepackAllocationStatus.USED)
    return this.toItem(fresh, row, bags.get(order.id) ?? [], carrier, null)
  }

  /**
   * « Ne scanner que : X » (optional): only the parcels of this carrier are accepted while it is set, the others are
   * refused as « Autre transporteur » and set aside. Null = every carrier (default). Saved with the batch.
   */
  async setFilter(tenantId: string, userId: string, carrierAccountId: string | null) {
    await this.assertParcelOnly(tenantId)
    if (carrierAccountId) {
      const choices = await this.orderCarriers.choices(tenantId)
      if (!choices.some((c) => c.id === carrierAccountId)) {
        throw new BadRequestException(apiMessage('scanDispatch.carrierInvalid'))
      }
    }
    const batch = await this.openOrCreateBatch(tenantId, userId)
    await this.prisma.shipmentScanBatch.update({ where: { id: batch.id }, data: { carrierAccountId } })
    return { filterCarrierAccountId: carrierAccountId }
  }

  /** ✕ on a line: the order leaves the batch (not while it is being sent / already sent). */
  async removeItem(tenantId: string, userId: string, orderId: string) {
    const batch = await this.openBatch(tenantId, userId)
    const item = batch
      ? await this.prisma.shipmentScanBatchItem.findUnique({
          where: { batchId_orderId: { batchId: batch.id, orderId } },
        })
      : null
    if (!batch || !item) throw new NotFoundException(apiMessage('scanDispatch.itemNotFound'))
    if (item.status === ShipmentScanItemStatus.SENDING || item.status === ShipmentScanItemStatus.SENT) {
      throw new BadRequestException(apiMessage('scanDispatch.itemLocked'))
    }
    await this.prisma.shipmentScanBatchItem.delete({
      where: { batchId_orderId: { batchId: batch.id, orderId } },
    })
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: { id: true, externalNumber: true, trackingNumber: true },
    })
    if (order) {
      const ref = orderRef(order)
      this.audit({ tenantId, userId, orderId, ref, kind: 'scan.removed', params: { ref } })
    }
    return { removed: true }
  }

  /**
   * « Corriger »: fix the phone / address of an order of the batch (typically after a carrier refusal), without
   * leaving the modal. Only while the order is in the batch and not sent; the line keeps its state until « Réessayer ».
   */
  async correctItem(
    tenantId: string,
    userId: string,
    orderId: string,
    body: { customerPhone?: string; shippingAddress?: string; shippingGov?: string; shippingCity?: string },
  ) {
    const batch = await this.openBatch(tenantId, userId)
    const item = batch
      ? await this.prisma.shipmentScanBatchItem.findUnique({
          where: { batchId_orderId: { batchId: batch.id, orderId } },
        })
      : null
    if (!batch || !item) throw new NotFoundException(apiMessage('scanDispatch.itemNotFound'))
    if (item.status === ShipmentScanItemStatus.SENDING || item.status === ShipmentScanItemStatus.SENT) {
      throw new BadRequestException(apiMessage('scanDispatch.itemLocked'))
    }
    if (body.shippingGov !== undefined || body.shippingCity !== undefined) {
      const before = await this.prisma.order.findFirst({
        where: { id: orderId, tenantId },
        select: { shippingGov: true, shippingCity: true },
      })
      if (before) {
        assertDelegationInGovernorate(
          {
            shippingGov: body.shippingGov !== undefined ? body.shippingGov : before.shippingGov,
            shippingCity: body.shippingCity !== undefined ? body.shippingCity : before.shippingCity,
          },
          before,
        )
      }
    }
    const data: Prisma.OrderUpdateInput = {}
    if (body.customerPhone?.trim()) {
      data.customerPhone = normalizeTnPhone(body.customerPhone)
      data.phoneNormalized = phoneNormalizedOf(data.customerPhone)
    }
    if (body.shippingAddress !== undefined) data.shippingAddress = body.shippingAddress.trim()
    if (body.shippingGov !== undefined) data.shippingGov = body.shippingGov.trim() || null
    if (body.shippingCity !== undefined) {
      data.shippingCity = body.shippingCity.trim()
      // The corrected délégation wins over a carrier délégation stored for the old address.
      data.fulfillmentDivision2 = null
    }
    if (!Object.keys(data).length) throw new BadRequestException(apiMessage('scanDispatch.nothingToCorrect'))
    const updated = await this.prisma.order.updateMany({ where: { id: orderId, tenantId }, data: data as never })
    if (!updated.count) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    const order = await this.prisma.order.findFirstOrThrow({
      where: { id: orderId, tenantId },
      select: ORDER_SELECT,
    })
    const ref = orderRef(order)
    this.audit({ tenantId, userId, orderId, ref, kind: 'scan.corrected', params: { ref } })
    // Fixed: a line the carrier refused is ready again, and the fingerprint follows the corrected order.
    const row = await this.prisma.shipmentScanBatchItem.update({
      where: { batchId_orderId: { batchId: batch.id, orderId } },
      data: { status: ShipmentScanItemStatus.SCANNED, lastError: null, snapshot: this.snapshotOf(order) },
    })
    const bags = await this.bagsByOrder(tenantId, [orderId], WmsPrepackAllocationStatus.RESERVED)
    const carrier =
      (
        await this.orderCarriers.resolveMany(tenantId, [
          {
            id: order.id,
            assignedCarrierAccountId: order.assignedCarrierAccountId,
            warehouseId: order.warehouseId,
            shippingGov: order.shippingGov,
            shippingCity: order.shippingCity,
            boutiqueId: order.boutiqueId,
          },
        ])
      ).get(order.id) ?? null
    const covered = (await this.coveredByKey([carrier?.carrierKey ?? null])).get(carrier?.carrierKey ?? null) ?? null
    const missing = (await this.missingShipperProducts(tenantId, [{ order, carrier }])).get(order.id)
    return { item: this.toItem(order, row, bags.get(orderId) ?? [], carrier, covered, missing) }
  }

  /** « Ajouter toutes les étiquettes imprimées » — only when « Scan obligatoire avant envoi » is OFF. */
  async addAllPrinted(tenantId: string, userId: string, storeIds?: string[]) {
    await this.assertParcelOnly(tenantId)
    const settings = await this.shippingSettings.getSettings(tenantId)
    if (settings.verifyLabelsByScan) throw new BadRequestException(apiMessage('scanDispatch.scanRequired'))
    const batch = await this.openOrCreateBatch(tenantId, userId)
    const orders = await this.prisma.order.findMany({
      where: this.printedWhere(tenantId, storeIds),
      orderBy: { labelPrintedAt: 'asc' },
      take: ITEM_LIMIT,
      select: { id: true, externalNumber: true, trackingNumber: true },
    })
    const created = await this.prisma.shipmentScanBatchItem.createMany({
      data: orders.map((o) => ({ batchId: batch.id, orderId: o.id, scannedByUserId: userId })),
      skipDuplicates: true,
    })
    for (const o of orders) {
      const ref = orderRef(o)
      this.audit({ tenantId, userId, orderId: o.id, ref, kind: 'scan.added', params: { ref } })
    }
    return { added: created.count }
  }

  // ——— send ———

  /** One send at a time per batch (double click, two tabs): the second caller waits and then sees the first one's job. */
  private readonly sendLocks = new Map<string, Promise<unknown>>()

  private async withSendLock<T>(batchId: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.sendLocks.get(batchId) ?? Promise.resolve()
    const run = previous.catch(() => undefined).then(fn)
    const tail = run.catch(() => undefined)
    this.sendLocks.set(batchId, tail)
    try {
      return await run
    } finally {
      if (this.sendLocks.get(batchId) === tail) this.sendLocks.delete(batchId)
    }
  }

  /**
   * « Confirmer l'envoi »: queues the valid lines. Every line is validated again right now (the order may have changed
   * since the scan); red lines are never sent and stay in the batch. The same `sendKey` (double click, refresh, retry
   * of the request) never sends twice: it answers with the job already created.
   */
  async send(tenantId: string, userId: string, args: { sendKey?: string; carrierAccountId?: string }) {
    await this.assertParcelOnly(tenantId)
    const first = await this.openBatch(tenantId, userId)
    if (!first) throw new BadRequestException(apiMessage('scanDispatch.nothingToSend'))
    return this.withSendLock(first.id, async () => {
      const batch = await this.prisma.shipmentScanBatch.findUnique({ where: { id: first.id } })
      if (!batch || batch.closedAt) throw new BadRequestException(apiMessage('scanDispatch.nothingToSend'))
      const sending = await this.prisma.shipmentScanBatchItem.count({
        where: { batchId: batch.id, status: ShipmentScanItemStatus.SENDING },
      })
      const sameKey = Boolean(args.sendKey && batch.sendKey === args.sendKey)
      if ((sending || sameKey) && batch.prepareJobId) {
        const job = await this.prisma.shipmentPrepareJob.findUnique({ where: { id: batch.prepareJobId } })
        return { jobId: batch.prepareJobId, total: job?.total ?? 0, skipped: 0, alreadyRunning: true }
      }
      if (sending) throw new BadRequestException(apiMessage('scanDispatch.sendInProgress'))

      const rows = await this.prisma.shipmentScanBatchItem.findMany({
        where: { batchId: batch.id, status: ShipmentScanItemStatus.SCANNED },
      })
      const orders = rows.length
        ? await this.prisma.order.findMany({
            where: { tenantId, id: { in: rows.map((r) => r.orderId) } },
            select: ORDER_SELECT,
          })
        : []
      const byId = new Map(orders.map((o) => [o.id, o]))
      const bags = await this.bagsByOrder(tenantId, [...byId.keys()], WmsPrepackAllocationStatus.RESERVED)
      // Every parcel goes to ITS carrier: the groups are formed by the carrier assigned to each order.
      const carriers = await this.orderCarriers.ensureAssigned(tenantId, [...byId.keys()])
      const covered = await this.coveredByKey([...carriers.values()].map((c) => c?.carrierKey ?? null))
      const missing = await this.missingShipperProducts(
        tenantId,
        [...byId.values()].map((o) => ({ order: o, carrier: carriers.get(o.id) ?? null })),
      )
      const eligible: string[] = []
      for (const r of rows) {
        const o = byId.get(r.orderId)
        if (!o) continue
        const carrier = carriers.get(o.id) ?? null
        const issue = this.issueOf(
          o,
          r,
          bags.get(o.id) ?? [],
          carrier,
          covered.get(carrier?.carrierKey ?? null) ?? null,
          missing.get(o.id),
        )
        // « Envoyer N → » of one livreur's group: only that livreur's parcels go; the others stay scanned.
        if (args.carrierAccountId && carrier?.id !== args.carrierAccountId) continue
        if (!issue || issue.severity === 'warn') eligible.push(o.id)
      }
      if (!eligible.length) throw new BadRequestException(apiMessage('scanDispatch.nothingToSend'))
      // Block send when an API carrier's key was refused (401/403).
      const accountIds = [
        ...new Set(
          eligible
            .map((id) => carriers.get(id)?.id)
            .filter((id): id is string => Boolean(id)),
        ),
      ]
      if (accountIds.length) {
        const accounts = await this.prisma.carrierAccount.findMany({
          where: { tenantId, id: { in: accountIds } },
          select: { id: true, name: true, carrierKey: true, settingsJson: true },
        })
        for (const a of accounts) {
          if (!isApiCarrierKey(a.carrierKey)) continue
          const cred = readCredentialsStatus(a.settingsJson)
          if (cred.status === 'refused') {
            throw new BadRequestException(
              apiMessage('shipping.carrierKeyRefused', { carrier: a.name }),
            )
          }
          if (readBalanceInsufficient(a.settingsJson).insufficient) {
            throw new BadRequestException(
              apiMessage('shipping.intigoBalanceBlock', { carrier: a.name }),
            )
          }
        }
      }
      const res = await this.enqueue(tenantId, userId, batch.id, eligible, args.sendKey)
      return { ...res, skipped: Math.max(0, rows.length - eligible.length), alreadyRunning: false }
    })
  }

  /**
   * « Réessayer »: a line refused by the carrier goes back to « ready » (one or all). It is sent with the next
   * confirmation; the carrier is asked first whether it already has the parcel, so nothing is created twice.
   */
  async retry(tenantId: string, userId: string, args: { orderId?: string }) {
    await this.assertParcelOnly(tenantId)
    const batch = await this.openBatch(tenantId, userId)
    if (!batch) throw new BadRequestException(apiMessage('scanDispatch.nothingToSend'))
    const res = await this.prisma.shipmentScanBatchItem.updateMany({
      where: {
        batchId: batch.id,
        status: ShipmentScanItemStatus.FAILED,
        ...(args.orderId ? { orderId: args.orderId } : {}),
      },
      data: { status: ShipmentScanItemStatus.SCANNED, lastError: null },
    })
    if (!res.count) throw new BadRequestException(apiMessage('scanDispatch.nothingToSend'))
    // The retried lines need a real new send: the key of the previous confirmation must not answer with its old job.
    await this.prisma.shipmentScanBatch.update({ where: { id: batch.id }, data: { sendKey: null } })
    return { reset: res.count }
  }

  private async enqueue(
    tenantId: string,
    userId: string,
    batchId: string,
    orderIds: string[],
    sendKey?: string,
  ) {
    // Atomic claim: only lines still « ready » go in; a concurrent call finds nothing left to claim.
    const claimed = await this.prisma.shipmentScanBatchItem.updateMany({
      where: { batchId, orderId: { in: orderIds }, status: ShipmentScanItemStatus.SCANNED },
      data: { status: ShipmentScanItemStatus.SENDING, lastError: null },
    })
    if (claimed.count !== orderIds.length) {
      throw new BadRequestException(apiMessage('scanDispatch.sendInProgress'))
    }
    const job = await this.queue.enqueueScanSend({
      tenantId,
      orderIds,
      actorUserId: userId,
      scanBatchId: batchId,
    })
    await this.prisma.shipmentScanBatch.update({
      where: { id: batchId },
      data: { prepareJobId: job.jobId, sendKey: sendKey ?? null },
    })
    return { jobId: job.jobId, total: job.total }
  }

  // ——— job handler (called by the prepare queue) ———

  private async processJob(job: PrepareJobRow, items: ClaimedPrepareItem[]): Promise<PrepareItemOutcome[]> {
    const outcomes: PrepareItemOutcome[] = []
    const startedAt = Date.now()
    const batchId = job.scanBatchId
    const userId = job.createdByUserId || 'system'
    const coverCache = new Map<string | null, ReadonlySet<string> | null>()

    for (const item of items) {
      if (Date.now() - startedAt > CHUNK_BUDGET_MS) {
        // Out of time: the rest goes back to the queue untouched.
        outcomes.push({ itemId: item.id, outcome: 'retry', reason: 'Délai du lot dépassé' })
        continue
      }
      const order = await this.prisma.order.findFirst({
        where: { id: item.orderId, tenantId: job.tenantId },
        select: ORDER_SELECT,
      })
      const ref = order ? orderRef(order) : item.orderId.slice(0, 10)
      // The parcel goes to the carrier assigned to its order (each group to its own carrier).
      const carrier = order
        ? ((
            await this.orderCarriers.resolveMany(job.tenantId, [
              {
                id: order.id,
                assignedCarrierAccountId: order.assignedCarrierAccountId,
                warehouseId: order.warehouseId,
                shippingGov: order.shippingGov,
                shippingCity: order.shippingCity,
                boutiqueId: order.boutiqueId,
              },
            ])
          ).get(order.id) ?? null)
        : null
      try {
        if (!order) throw new NonRetryable('Commande introuvable')
        if (!coverCache.has(carrier?.carrierKey ?? null)) {
          coverCache.set(
            carrier?.carrierKey ?? null,
            (await this.coveredByKey([carrier?.carrierKey ?? null])).get(carrier?.carrierKey ?? null) ?? null,
          )
        }
        // Last look: the order may have changed between « Confirmer » and this call. An orange line still goes out.
        const missing = (await this.missingShipperProducts(job.tenantId, [{ order, carrier }])).get(order.id)
        const blocked = precheckOrder(this.precheckInput(order, carrier, missing), {
          coveredGovs: coverCache.get(carrier?.carrierKey ?? null) ?? null,
          requireDelegation: carrier?.requireDelegation !== false,
        })
        if (blocked || !carrier) {
          throw new NonRetryable(
            issueSentence(blocked ?? { code: 'no_carrier', severity: 'error' }, carrier?.name ?? ''),
          )
        }
        const sent = await this.shipments.sendScannedOrder(job.tenantId, item.orderId, {
          carrierAccountId: carrier.id,
          actorUserId: userId,
        })
        // Attach the livreur's manifest in the same turn as the carrier create — lotId=null after a send is a bug.
        const attached = await this.lotHandover.attachSent(job.tenantId, {
          carrierAccountId: carrier.id,
          orderIds: [item.orderId],
          scanBatchId: batchId,
          createdById: userId,
          sentAt: new Date(),
        })
        if (batchId) {
          await this.prisma.shipmentScanBatchItem.updateMany({
            where: { batchId, orderId: item.orderId },
            data: {
              status: ShipmentScanItemStatus.SENT,
              trackingNumber: sent.trackingNumber,
              lastError: null,
              sentAt: new Date(),
            },
          })
          if (attached) {
            await this.prisma.shipmentScanBatch.update({
              where: { id: batchId },
              data: { manifestId: attached.id },
            })
          }
        }
        this.audit({
          tenantId: job.tenantId,
          userId,
          orderId: item.orderId,
          ref,
          kind: 'send.ok',
          params: { ref, carrier: sent.carrierName, tracking: sent.trackingNumber },
          metadata: {
            carrierAccountId: carrier.id,
            previousTracking: sent.previousTracking,
            created: sent.created,
            lotId: attached?.lotId ?? null,
            manifestId: attached?.id ?? null,
          },
        })
        if (attached) {
          this.audit({
            tenantId: job.tenantId,
            userId,
            orderId: item.orderId,
            ref,
            kind: 'bordereau.created',
            params: { ref, code: attached.code, manifestId: attached.id },
            metadata: { manifestId: attached.id, code: attached.code, lotId: attached.lotId },
          })
        }
        outcomes.push({ itemId: item.id, outcome: 'ok', trackingNumber: sent.trackingNumber })
      } catch (err) {
        const raw = (err instanceof Error ? err.message : String(err)).slice(0, 500)
        const retry = !(err instanceof NonRetryable) && isTransientError(raw) && item.attempts < item.maxAttempts
        // Out of attempts on a timeout: say what to do, not what failed technically.
        const reason =
          !retry && !(err instanceof NonRetryable) && isTransientError(raw)
            ? `Pas de réponse de ${carrier?.name ?? 'le livreur'} : réessayez dans un instant.`
            : raw
        if (!retry) {
          if (batchId) {
            await this.prisma.shipmentScanBatchItem.updateMany({
              where: { batchId, orderId: item.orderId },
              data: { status: ShipmentScanItemStatus.FAILED, lastError: reason },
            })
          }
          await this.prisma.order
            .updateMany({ where: { id: item.orderId, tenantId: job.tenantId }, data: { shipmentLastError: reason } })
            .catch(() => undefined)
          this.audit({
            tenantId: job.tenantId,
            userId,
            orderId: item.orderId,
            ref,
            kind: 'send.failed',
            params: { ref, carrier: carrier?.name ?? '', reason },
            metadata: { carrierAccountId: carrier?.id ?? null, reason },
          })
        }
        outcomes.push({ itemId: item.id, outcome: retry ? 'retry' : 'fail', reason })
      }
      // Rate-limit pause between two real carrier calls only: never after the last parcel, never for the sandbox.
      if (item !== items[items.length - 1] && carrier?.carrierKey !== MOCK_CARRIER_KEY) await sleep(sendDelayMs())
    }
    return outcomes
  }

  /** The job is over: the orders that reached each carrier join today's lot (manifest) of that livreur (failures are not on it). */
  private async finalizeJob(job: PrepareJobRow) {
    if (!job.scanBatchId) return
    // Safety net: an item the queue gave up on (infrastructure error, retries exhausted) must not stay « sending ».
    const gaveUp = await this.prisma.shipmentPrepareJobItem.findMany({
      where: { jobId: job.id, tenantId: job.tenantId, status: 'FAILED' },
      select: { orderId: true, lastError: true },
    })
    for (const g of gaveUp) {
      await this.prisma.shipmentScanBatchItem.updateMany({
        where: { batchId: job.scanBatchId, orderId: g.orderId, status: ShipmentScanItemStatus.SENDING },
        data: { status: ShipmentScanItemStatus.FAILED, lastError: g.lastError ?? 'Échec' },
      })
    }
    const ok = await this.prisma.shipmentPrepareJobItem.findMany({
      where: { jobId: job.id, tenantId: job.tenantId, status: 'SUCCEEDED' },
      select: { orderId: true },
    })
    const orderIds = ok.map((r) => r.orderId)
    if (!orderIds.length) return
    const userId = job.createdByUserId || 'system'
    const orders = await this.prisma.order.findMany({
      where: { tenantId: job.tenantId, id: { in: orderIds } },
      select: { id: true, externalNumber: true, trackingNumber: true, carrierAccountId: true },
    })
    // Group by the carrier each parcel was really created at.
    const groups = new Map<string, string[]>()
    for (const o of orders) {
      if (!o.carrierAccountId) continue
      groups.set(o.carrierAccountId, [...(groups.get(o.carrierAccountId) ?? []), o.id])
    }
    const refOf = new Map(orders.map((o) => [o.id, orderRef(o)]))
    for (const [carrierAccountId, ids] of groups) {
      // Already done for this carrier (finalize re-run): the parcels are in their lot already.
      const already = await this.prisma.order.count({
        where: { tenantId: job.tenantId, id: { in: ids }, lotId: { not: null } },
      })
      if (already >= ids.length) continue
      // Each parcel goes into today's lot of its livreur (created by the first one): the lot IS the manifest.
      const manifest = await this.lotHandover.attachSent(job.tenantId, {
        carrierAccountId,
        scanBatchId: job.scanBatchId,
        createdById: userId,
        orderIds: ids,
      })
      if (!manifest) continue
      await this.prisma.shipmentScanBatch.update({
        where: { id: job.scanBatchId },
        data: { manifestId: manifest.id },
      })
      for (const orderId of ids) {
        const ref = refOf.get(orderId) ?? orderId.slice(0, 10)
        this.audit({
          tenantId: job.tenantId,
          userId,
          orderId,
          ref,
          kind: 'bordereau.created',
          params: { ref, code: manifest.code, manifestId: manifest.id },
          metadata: { manifestId: manifest.id, code: manifest.code },
        })
      }
    }
  }

  // ——— manifests ———

  list(tenantId: string, storeIds?: string[]) {
    return this.manifests.listScanManifests(tenantId, storeIds ? { boutiqueIds: storeIds } : undefined)
  }

  /** Every print / PDF of a manifest is written to the activity of each order on it (other manifests: nothing). */
  async logManifestPrinted(tenantId: string, userId: string, manifestId: string) {
    const manifest = await this.prisma.shippingManifest.findFirst({
      where: { id: manifestId, tenantId, scanBatchId: { not: null } },
      select: {
        code: true,
        items: { select: { order: { select: { id: true, externalNumber: true, trackingNumber: true } } } },
      },
    })
    if (!manifest) return { logged: 0 }
    for (const it of manifest.items) {
      const ref = orderRef(it.order)
      this.audit({
        tenantId,
        userId,
        orderId: it.order.id,
        ref,
        kind: 'bordereau.printed',
        params: { ref, code: manifest.code, manifestId },
        metadata: { manifestId, code: manifest.code },
      })
    }
    return { logged: manifest.items.length }
  }

  // ——— activity ———

  private audit(args: {
    tenantId: string
    userId: string
    orderId: string | null
    ref: string
    kind: string
    params: Record<string, string>
    metadata?: Record<string, unknown>
  }) {
    const activity = this.activity
    if (!activity) return
    const action = args.kind.startsWith('scan.')
      ? 'shipping.scan'
      : args.kind.startsWith('send.')
        ? 'shipping.send'
        : 'shipping.bordereau'
    this.auditChain = this.auditChain
      .then(() =>
        activity.record({
          tenantId: args.tenantId,
          actorUserId: args.userId === 'system' ? null : args.userId,
          action,
          entityType: args.orderId ? 'Order' : null,
          entityId: args.orderId,
          entityRef: args.ref,
          summaryKey: `activity.action.shipping.${args.kind}`,
          summaryParams: args.params,
          description: `${args.kind} ${args.ref}`,
          source: AuditSource.WEB,
          metadata: { module: 'shipping', kind: args.kind, ...(args.metadata ?? {}) } as Prisma.InputJsonValue,
        }),
      )
      .catch((err) => this.logger.warn(`scan dispatch audit: ${err instanceof Error ? err.message : String(err)}`))
  }
}

/** Composite keyset cursor for history: `${iso}|${id}`. */
function encodeHistoryCursor(at: Date, id: string): string {
  return `${at.toISOString()}|${id}`
}

function decodeHistoryCursor(raw?: string | null): { at: Date; id: string } | null {
  if (!raw?.trim()) return null
  const i = raw.lastIndexOf('|')
  if (i <= 0) return null
  const at = new Date(raw.slice(0, i))
  const id = raw.slice(i + 1)
  if (!id || Number.isNaN(at.getTime())) return null
  return { at, id }
}
