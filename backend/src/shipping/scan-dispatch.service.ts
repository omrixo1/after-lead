import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common'
import {
  AuditSource,
  OrderStatus,
  Prisma,
  ShipmentScanItemStatus,
  WmsPrepackAllocationStatus,
} from '@prisma/client'

import { ActivityLogService } from '../activity/activity-log.service'
import { apiMessage } from '../common/api-text'
import { isInternalDeliveryEnabled } from '../common/feature-flags'
import type { StoredOrderLine } from '../inventory/inventory.types'
import { normalizeTnPhone } from '../apps/core/normalized-order'
import { StockService } from '../inventory/stock.service'
import { PrismaService } from '../prisma/prisma.service'
import { CarrierAccountsService } from './carrier-accounts.service'
import { orderCod } from './cod-amount'
import { ManifestShippingService } from './manifest-shipping.service'
import {
  ShipmentPrepareQueueService,
  isTransientError,
  type ClaimedPrepareItem,
  type PrepareItemOutcome,
  type PrepareJobRow,
} from './shipment-prepare-queue.service'
import { ShipmentService } from './shipment.service'
import { ShippingSettingsService } from './shipping-settings.service'

/** Why a scanned parcel is refused (the screen translates it; nothing is added to the batch). */
export type ScanRejectReason = 'cancelled' | 'stage' | 'sent' | 'not_printed' | 'other_store' | 'no_bags'

export type ScanBag = { packQty: number | null; qty: number; name: string }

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
}

export type ScanResult =
  | { result: 'ok'; item: ScanDispatchItem; titles: string[] }
  | { result: 'duplicate'; orderId: string; ref: string }
  | { result: 'rejected'; orderId: string; ref: string; reason: ScanRejectReason; stage?: string }
  | { result: 'unknown'; barcode: string }

const MISSING_LIMIT = 300
const ITEM_LIMIT = 1_000
/** Wall-clock budget for one claimed chunk (items stay RUNNING for 2 min before they are reclaimed). */
const CHUNK_BUDGET_MS = 90_000

/** Pause between two carrier calls (rate limits). Tests set `SCAN_SEND_DELAY_MS=0`. */
function sendDelayMs(): number {
  const raw = process.env.SCAN_SEND_DELAY_MS
  const n = raw === undefined ? NaN : Number(raw)
  return Number.isFinite(n) && n >= 0 ? n : 250
}

const sleep = (ms: number) => (ms > 0 ? new Promise<void>((r) => setTimeout(r, ms)) : Promise.resolve())

const ORDER_SELECT = {
  id: true,
  status: true,
  cancelled: true,
  boutiqueId: true,
  externalNumber: true,
  trackingNumber: true,
  labelPrintedAt: true,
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
  stage: { select: { name: true } },
} satisfies Prisma.OrderSelect

type ScanOrder = Prisma.OrderGetPayload<{ select: typeof ORDER_SELECT }>

function orderRef(o: { externalNumber: string | null; trackingNumber: string | null; id: string }) {
  return o.externalNumber?.trim() || o.trackingNumber?.trim() || o.id.slice(0, 10)
}

/**
 * « À étiqueter » → scan → send to the carrier → bordereau. One draft batch per user (server side, so it survives a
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
    private readonly accounts: CarrierAccountsService,
    private readonly shippingSettings: ShippingSettingsService,
    @Optional() private readonly activity?: ActivityLogService,
  ) {}

  onModuleInit() {
    this.queue.registerScanHandler({
      process: (job, items) => this.processJob(job, items),
      finalize: (job) => this.finalizeJob(job),
    })
  }

  /** Waits for the pending audit rows (tests, shutdown). */
  flushAudit() {
    return this.auditChain
  }

  private async assertParcelOnly(tenantId: string) {
    const settings = await this.stock.getSettings(tenantId)
    if (settings.reservationMode !== 'PARCEL_ONLY') {
      throw new BadRequestException(apiMessage('inventory.reservationModeInvalid'))
    }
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
      // Everything of the previous batch went out: a new scan starts a fresh list.
      const [open, total] = await Promise.all([
        this.prisma.shipmentScanBatchItem.count({
          where: { batchId: existing.id, status: { not: ShipmentScanItemStatus.SENT } },
        }),
        this.prisma.shipmentScanBatchItem.count({ where: { batchId: existing.id } }),
      ])
      if (total === 0 || open > 0) return existing
      await this.prisma.shipmentScanBatch.update({ where: { id: existing.id }, data: { closedAt: new Date() } })
    }
    return this.prisma.shipmentScanBatch.create({ data: { tenantId, userId } })
  }

  /** « Nouveau lot »: closes the user's current batch (sent items stay in the history). */
  async close(tenantId: string, userId: string) {
    const batch = await this.openBatch(tenantId, userId)
    if (!batch) return { closed: false }
    const sending = await this.prisma.shipmentScanBatchItem.count({
      where: { batchId: batch.id, status: ShipmentScanItemStatus.SENDING },
    })
    if (sending) throw new BadRequestException(apiMessage('scanDispatch.sendInProgress'))
    await this.prisma.shipmentScanBatch.update({ where: { id: batch.id }, data: { closedAt: new Date() } })
    return { closed: true }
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
      prepackAllocations: { some: { status: WmsPrepackAllocationStatus.RESERVED } },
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

  private toItem(
    order: ScanOrder,
    row: { status: ShipmentScanItemStatus; lastError: string | null; trackingNumber: string | null; scannedAt: Date },
    bags: ScanBag[],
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
    }
  }

  private async counts(tenantId: string, batchId: string | null, storeIds?: string[]) {
    const [printed, scanned] = await Promise.all([
      this.prisma.order.count({ where: this.printedWhere(tenantId, storeIds) }),
      batchId ? this.prisma.shipmentScanBatchItem.count({ where: { batchId } }) : 0,
    ])
    return { printedCount: printed, scannedCount: scanned }
  }

  /** Carriers the batch can be sent to (active, connected), with the one to preselect. */
  private async carrierChoices(tenantId: string, userId: string, firstOrder: ScanOrder | null) {
    const all = await this.accounts.list(tenantId)
    const carriers = all.filter(
      (a) =>
        a.active &&
        (isInternalDeliveryEnabled() || a.carrierKey !== 'internal') &&
        (a.hasCredentials || a.carrierKey === 'test' || a.carrierKey === 'internal'),
    )
    const ids = new Set(carriers.map((c) => c.id))
    let suggested: string | null = null
    const last = await this.prisma.shipmentScanBatch.findFirst({
      where: { tenantId, userId, carrierAccountId: { not: null } },
      orderBy: { updatedAt: 'desc' },
      select: { carrierAccountId: true },
    })
    if (last?.carrierAccountId && ids.has(last.carrierAccountId)) suggested = last.carrierAccountId
    if (!suggested && firstOrder) {
      const ruled = await this.accounts
        .resolveForOrder(tenantId, firstOrder.warehouseId, null, {
          warehouseId: firstOrder.warehouseId,
          shippingGov: firstOrder.shippingGov,
          shippingCity: firstOrder.shippingCity,
          boutiqueId: firstOrder.boutiqueId,
        })
        .catch(() => null)
      if (ruled && ids.has(ruled.id)) suggested = ruled.id
    }
    if (!suggested) suggested = carriers.find((c) => c.isDefault)?.id ?? carriers[0]?.id ?? null
    return {
      suggested,
      carriers: carriers.map((c) => ({
        id: c.id,
        name: c.name,
        carrierKey: c.carrierKey,
        isDefault: c.isDefault,
        labelRequired: c.labelRequired,
        testMode: c.testMode,
      })),
    }
  }

  /** Everything the modal shows: the user's batch, counters, carriers, the setting. */
  async state(tenantId: string, userId: string, storeIds?: string[]) {
    await this.assertParcelOnly(tenantId)
    const batch = await this.openBatch(tenantId, userId)
    const rows = batch
      ? await this.prisma.shipmentScanBatchItem.findMany({
          where: { batchId: batch.id },
          orderBy: { scannedAt: 'desc' },
          take: ITEM_LIMIT,
        })
      : []
    const orders = rows.length
      ? await this.prisma.order.findMany({
          where: { tenantId, id: { in: rows.map((r) => r.orderId) } },
          select: ORDER_SELECT,
        })
      : []
    const byId = new Map(orders.map((o) => [o.id, o]))
    const pendingIds = rows.filter((r) => r.status !== ShipmentScanItemStatus.SENT).map((r) => r.orderId)
    const sentIds = rows.filter((r) => r.status === ShipmentScanItemStatus.SENT).map((r) => r.orderId)
    const [pendingBags, sentBags] = await Promise.all([
      this.bagsByOrder(tenantId, pendingIds, WmsPrepackAllocationStatus.RESERVED),
      this.bagsByOrder(tenantId, sentIds, WmsPrepackAllocationStatus.USED),
    ])
    const items: ScanDispatchItem[] = []
    for (const r of rows) {
      const o = byId.get(r.orderId)
      if (!o) continue
      items.push(this.toItem(o, r, (r.status === 'SENT' ? sentBags : pendingBags).get(r.orderId) ?? []))
    }

    const [job, manifests, settings, counts, choices] = await Promise.all([
      batch?.prepareJobId
        ? this.prisma.shipmentPrepareJob.findUnique({ where: { id: batch.prepareJobId } })
        : null,
      batch
        ? this.prisma.shippingManifest.findMany({
            where: { tenantId, scanBatchId: batch.id },
            orderBy: { createdAt: 'asc' },
            select: { id: true, code: true, carrierAccountId: true, _count: { select: { items: true } } },
          })
        : [],
      this.shippingSettings.getSettings(tenantId),
      this.counts(tenantId, batch?.id ?? null, storeIds),
      this.carrierChoices(tenantId, userId, orders[0] ?? null),
    ])
    const carrierName = new Map(choices.carriers.map((c) => [c.id, c.name]))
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
        carrierName: (m.carrierAccountId ? carrierName.get(m.carrierAccountId) : null) ?? null,
      })),
      requireScan: settings.verifyLabelsByScan,
      carriers: choices.carriers,
      carrierAccountId: batch?.carrierAccountId && carrierName.has(batch.carrierAccountId)
        ? batch.carrierAccountId
        : choices.suggested,
    }
  }

  /** « Voir les manquants »: printed, still in « À étiqueter », not in the batch. */
  async missing(tenantId: string, userId: string, storeIds?: string[]) {
    await this.assertParcelOnly(tenantId)
    const batch = await this.openBatch(tenantId, userId)
    const inBatch = batch
      ? (
          await this.prisma.shipmentScanBatchItem.findMany({
            where: { batchId: batch.id },
            select: { orderId: true },
          })
        ).map((r) => r.orderId)
      : []
    const where = this.printedWhere(tenantId, storeIds)
    const [orders, total] = await Promise.all([
      this.prisma.order.findMany({
        where: { ...where, ...(inBatch.length ? { id: { notIn: inBatch } } : {}) },
        orderBy: { labelPrintedAt: 'asc' },
        take: MISSING_LIMIT,
        select: ORDER_SELECT,
      }),
      this.prisma.order.count({ where: { ...where, ...(inBatch.length ? { id: { notIn: inBatch } } : {}) } }),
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

  // ——— scan ———

  async scan(
    tenantId: string,
    userId: string,
    args: { barcode: string; storeIds?: string[] },
  ): Promise<ScanResult & { printedCount: number; scannedCount: number }> {
    await this.assertParcelOnly(tenantId)
    const barcode = args.barcode.trim()
    if (!barcode) throw new BadRequestException(apiMessage('common.required', { field: 'barcode' }))

    const withCounts = async (r: ScanResult, batchId: string | null) => ({
      ...r,
      ...(await this.counts(tenantId, batchId, args.storeIds)),
    })

    const order = await this.prisma.order.findFirst({
      where: { tenantId, OR: [{ trackingNumber: barcode }, { externalNumber: barcode }, { id: barcode }] },
      select: ORDER_SELECT,
    })
    const current = await this.openBatch(tenantId, userId)
    if (!order) {
      this.audit({ tenantId, userId, orderId: null, ref: barcode, kind: 'scan.unknown', params: { ref: barcode } })
      return withCounts({ result: 'unknown', barcode }, current?.id ?? null)
    }
    const ref = orderRef(order)
    const reject = (reason: ScanRejectReason, stage?: string) => {
      this.audit({
        tenantId,
        userId,
        orderId: order.id,
        ref,
        kind: `scan.rejected.${reason}`,
        params: { ref, stage: stage ?? '' },
      })
      return withCounts(
        { result: 'rejected', orderId: order.id, ref, reason, ...(stage ? { stage } : {}) },
        current?.id ?? null,
      )
    }

    if (args.storeIds && (!order.boutiqueId || !args.storeIds.includes(order.boutiqueId))) {
      return reject('other_store')
    }
    if (order.cancelled || order.status === OrderStatus.CANCELLED) return reject('cancelled')

    if (current) {
      const dup = await this.prisma.shipmentScanBatchItem.findUnique({
        where: { batchId_orderId: { batchId: current.id, orderId: order.id } },
      })
      if (dup && dup.status !== ShipmentScanItemStatus.SENT) {
        this.audit({ tenantId, userId, orderId: order.id, ref, kind: 'scan.duplicate', params: { ref } })
        return withCounts({ result: 'duplicate', orderId: order.id, ref }, current.id)
      }
    }

    if (order.status !== OrderStatus.CONFIRMED) {
      const sent = await this.prisma.shipmentScanBatchItem.findFirst({
        where: { orderId: order.id, status: ShipmentScanItemStatus.SENT },
        select: { orderId: true },
      })
      return sent ? reject('sent') : reject('stage', order.stage?.name ?? order.status)
    }
    if (!order.labelPrintedAt) return reject('not_printed')

    const allocations = await this.prisma.wmsPrepackAllocation.findMany({
      where: { tenantId, orderId: order.id, status: WmsPrepackAllocationStatus.RESERVED },
      select: { templateId: true, template: { select: { name: true, lines: { select: { qty: true } } } } },
    })
    if (!allocations.length) return reject('no_bags')

    const batch = await this.openOrCreateBatch(tenantId, userId)
    const row = await this.prisma.shipmentScanBatchItem.upsert({
      where: { batchId_orderId: { batchId: batch.id, orderId: order.id } },
      create: { batchId: batch.id, orderId: order.id, scannedByUserId: userId },
      update: {},
    })
    this.audit({ tenantId, userId, orderId: order.id, ref, kind: 'scan.ok', params: { ref } })
    const lines = (Array.isArray(order.lines) ? order.lines : []) as unknown as StoredOrderLine[]
    const titles = [...new Set(lines.map((l) => (l.title ?? '').trim()).filter(Boolean))]
    return withCounts({ result: 'ok', item: this.toItem(order, row, this.bagsOf(allocations)), titles }, batch.id)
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
    const data: Prisma.OrderUpdateInput = {}
    if (body.customerPhone?.trim()) data.customerPhone = normalizeTnPhone(body.customerPhone)
    if (body.shippingAddress !== undefined) data.shippingAddress = body.shippingAddress.trim()
    if (body.shippingGov !== undefined) data.shippingGov = body.shippingGov.trim() || null
    if (body.shippingCity !== undefined) data.shippingCity = body.shippingCity.trim()
    if (!Object.keys(data).length) throw new BadRequestException(apiMessage('scanDispatch.nothingToCorrect'))
    const updated = await this.prisma.order.updateMany({ where: { id: orderId, tenantId }, data: data as never })
    if (!updated.count) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    const order = await this.prisma.order.findFirstOrThrow({
      where: { id: orderId, tenantId },
      select: ORDER_SELECT,
    })
    const ref = orderRef(order)
    this.audit({ tenantId, userId, orderId, ref, kind: 'scan.corrected', params: { ref } })
    const bags = await this.bagsByOrder(tenantId, [orderId], WmsPrepackAllocationStatus.RESERVED)
    return { item: this.toItem(order, item, bags.get(orderId) ?? []) }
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

  private async assertCarrier(tenantId: string, carrierAccountId: string) {
    const account = await this.prisma.carrierAccount.findFirst({
      where: { id: carrierAccountId, tenantId, active: true },
      select: { id: true, name: true, carrierKey: true, credentialsEnc: true },
    })
    if (!account) throw new BadRequestException(apiMessage('scanDispatch.carrierInvalid'))
    if (!account.credentialsEnc && account.carrierKey !== 'test' && account.carrierKey !== 'internal') {
      throw new BadRequestException(apiMessage('scanDispatch.carrierInvalid'))
    }
    return account
  }

  /** « Envoyer à {Transporteur} (12) »: queues a job; the response only says how many orders went in. */
  async send(tenantId: string, userId: string, args: { carrierAccountId: string }) {
    await this.assertParcelOnly(tenantId)
    const account = await this.assertCarrier(tenantId, args.carrierAccountId)
    const batch = await this.openBatch(tenantId, userId)
    if (!batch) throw new BadRequestException(apiMessage('scanDispatch.nothingToSend'))
    const sending = await this.prisma.shipmentScanBatchItem.count({
      where: { batchId: batch.id, status: ShipmentScanItemStatus.SENDING },
    })
    if (sending) throw new BadRequestException(apiMessage('scanDispatch.sendInProgress'))
    const rows = await this.prisma.shipmentScanBatchItem.findMany({
      where: { batchId: batch.id, status: ShipmentScanItemStatus.SCANNED },
      select: { orderId: true },
    })
    if (!rows.length) throw new BadRequestException(apiMessage('scanDispatch.nothingToSend'))
    return this.enqueue(tenantId, userId, batch.id, account.id, rows.map((r) => r.orderId))
  }

  /** « Réessayer »: failed orders (one, or all) go through the carrier again; shipments already created are reused. */
  async retry(tenantId: string, userId: string, args: { carrierAccountId?: string; orderId?: string }) {
    await this.assertParcelOnly(tenantId)
    const batch = await this.openBatch(tenantId, userId)
    if (!batch) throw new BadRequestException(apiMessage('scanDispatch.nothingToSend'))
    const carrierAccountId = args.carrierAccountId || batch.carrierAccountId
    if (!carrierAccountId) throw new BadRequestException(apiMessage('scanDispatch.carrierInvalid'))
    const account = await this.assertCarrier(tenantId, carrierAccountId)
    const rows = await this.prisma.shipmentScanBatchItem.findMany({
      where: {
        batchId: batch.id,
        status: ShipmentScanItemStatus.FAILED,
        ...(args.orderId ? { orderId: args.orderId } : {}),
      },
      select: { orderId: true },
    })
    if (!rows.length) throw new BadRequestException(apiMessage('scanDispatch.nothingToSend'))
    return this.enqueue(tenantId, userId, batch.id, account.id, rows.map((r) => r.orderId))
  }

  private async enqueue(tenantId: string, userId: string, batchId: string, carrierAccountId: string, orderIds: string[]) {
    await this.prisma.shipmentScanBatchItem.updateMany({
      where: { batchId, orderId: { in: orderIds } },
      data: { status: ShipmentScanItemStatus.SENDING, lastError: null },
    })
    const job = await this.queue.enqueueScanSend({
      tenantId,
      orderIds,
      actorUserId: userId,
      carrierAccountId,
      scanBatchId: batchId,
    })
    await this.prisma.shipmentScanBatch.update({
      where: { id: batchId },
      data: { carrierAccountId, prepareJobId: job.jobId },
    })
    return { jobId: job.jobId, total: job.total }
  }

  // ——— job handler (called by the prepare queue) ———

  private async processJob(job: PrepareJobRow, items: ClaimedPrepareItem[]): Promise<PrepareItemOutcome[]> {
    const outcomes: PrepareItemOutcome[] = []
    const startedAt = Date.now()
    const carrierAccountId = job.carrierAccountId
    const batchId = job.scanBatchId
    const userId = job.createdByUserId || 'system'
    const carrier = carrierAccountId
      ? await this.prisma.carrierAccount.findUnique({ where: { id: carrierAccountId }, select: { name: true } })
      : null

    for (const item of items) {
      if (Date.now() - startedAt > CHUNK_BUDGET_MS) {
        // Out of time: the rest goes back to the queue untouched.
        outcomes.push({ itemId: item.id, outcome: 'retry', reason: 'Délai du lot dépassé' })
        continue
      }
      const order = await this.prisma.order.findFirst({
        where: { id: item.orderId, tenantId: job.tenantId },
        select: { id: true, externalNumber: true, trackingNumber: true },
      })
      const ref = order ? orderRef(order) : item.orderId.slice(0, 10)
      try {
        if (!carrierAccountId) throw new Error('Transporteur manquant')
        const sent = await this.shipments.sendScannedOrder(job.tenantId, item.orderId, {
          carrierAccountId,
          actorUserId: userId,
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
        }
        this.audit({
          tenantId: job.tenantId,
          userId,
          orderId: item.orderId,
          ref,
          kind: 'send.ok',
          params: { ref, carrier: sent.carrierName, tracking: sent.trackingNumber },
          metadata: { carrierAccountId, previousTracking: sent.previousTracking, created: sent.created },
        })
        outcomes.push({ itemId: item.id, outcome: 'ok', trackingNumber: sent.trackingNumber })
      } catch (err) {
        const reason = (err instanceof Error ? err.message : String(err)).slice(0, 500)
        const retry = isTransientError(reason) && item.attempts < item.maxAttempts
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
            metadata: { carrierAccountId, reason },
          })
        }
        outcomes.push({ itemId: item.id, outcome: retry ? 'retry' : 'fail', reason })
      }
      await sleep(sendDelayMs())
    }
    return outcomes
  }

  /** The job is over: one bordereau for the orders that reached the carrier (failures are not on it). */
  private async finalizeJob(job: PrepareJobRow) {
    if (!job.scanBatchId || !job.carrierAccountId) return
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
    const manifest = await this.manifests.createBordereau(job.tenantId, {
      carrierAccountId: job.carrierAccountId,
      scanBatchId: job.scanBatchId,
      createdById: userId,
      orderIds,
    })
    if (!manifest) return
    await this.prisma.shipmentScanBatch.update({
      where: { id: job.scanBatchId },
      data: { manifestId: manifest.id },
    })
    const orders = await this.prisma.order.findMany({
      where: { tenantId: job.tenantId, id: { in: orderIds } },
      select: { id: true, externalNumber: true, trackingNumber: true },
    })
    for (const o of orders) {
      const ref = orderRef(o)
      this.audit({
        tenantId: job.tenantId,
        userId,
        orderId: o.id,
        ref,
        kind: 'bordereau.created',
        params: { ref, code: manifest.code, manifestId: manifest.id },
        metadata: { manifestId: manifest.id, code: manifest.code },
      })
    }
  }

  // ——— bordereaux ———

  list(tenantId: string, storeIds?: string[]) {
    return this.manifests.listBordereaux(tenantId, storeIds ? { boutiqueIds: storeIds } : undefined)
  }

  /** Every print / PDF of a bordereau is written to the activity of each order on it (other manifests: nothing). */
  async logBordereauPrinted(tenantId: string, userId: string, manifestId: string) {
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
