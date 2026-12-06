import { Injectable, NotFoundException } from '@nestjs/common'
import { OrderStatus, Prisma, ShipmentLotStatus, WmsPrepackAllocationStatus } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import { ScanTokenService } from '../scan/scan-token.service'
import { orderCod, sumCod } from './cod-amount'

const FINAL_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.DELIVERED,
  OrderStatus.RETURNED,
  OrderStatus.CANCELLED,
  OrderStatus.LOST,
]

/** A lot that can still receive parcels / be handed over (CLOSED = lots of the old flow, treated like OPEN). */
const LIVE_LOT_STATUSES: ShipmentLotStatus[] = [ShipmentLotStatus.OPEN, ShipmentLotStatus.CLOSED]

export type LotListFilters = {
  status?: ShipmentLotStatus
  carrierAccountId?: string | null
  q?: string
}

type PrismaLike = PrismaService | Prisma.TransactionClient

/** Africa/Tunis calendar day (« 2026-11-30 »): the day a parcel is sent, whatever the server's time zone. */
export function tunisDay(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis' }).format(now)
}

/** UTC bounds of a Tunis day (UTC+1, no DST). */
export function tunisDayBounds(now = new Date()): { start: Date; end: Date } {
  const start = new Date(`${tunisDay(now)}T00:00:00+01:00`)
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) }
}

/**
 * Lots = the manifests. One lot per livreur and per day, created by itself when parcels are sent from
 * « Expédier »: each parcel goes into today's lot of its livreur (the lot is created by the first one). No closing,
 * no capacity, no manual creation. The lot is handed over to the courier as a whole (see LotHandoverService).
 */
@Injectable()
export class ShipmentLotsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scanTokens: ScanTokenService,
  ) {}

  async audit(
    tenantId: string,
    actorUserId: string | null | undefined,
    action: string,
    entityId: string,
    metadata?: Record<string, unknown>,
  ) {
    const ref =
      typeof metadata?.ref === 'string'
        ? metadata.ref
        : ((await this.prisma.shipmentLot.findFirst({ where: { id: entityId, tenantId }, select: { ref: true } }))?.ref ??
          null)
    const ids = metadata?.orderIds
    const count = Array.isArray(ids) ? ids.length : typeof metadata?.parcels === 'number' ? metadata.parcels : null
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        actorUserId: actorUserId ?? null,
        action,
        category: 'lots',
        entityType: 'ShipmentLot',
        entityId,
        entityRef: ref,
        summaryKey: `activity.action.${action}`,
        summaryParams: { ref: ref ?? '', ...(count != null ? { count } : {}) },
        description: action,
        metadata: (metadata ?? {}) as Prisma.InputJsonValue,
      },
    })
  }

  /** MAN-YYYYMMDD-NNN (the manifest number of the lot), unique per workspace. */
  async nextRef(tenantId: string, now = new Date(), db: PrismaLike = this.prisma): Promise<string> {
    const prefix = `MAN-${tunisDay(now).replace(/-/g, '')}-`
    const last = await db.shipmentLot.findFirst({
      where: { tenantId, ref: { startsWith: prefix } },
      orderBy: { ref: 'desc' },
      select: { ref: true },
    })
    let n = 1
    if (last?.ref) {
      const parsed = Number.parseInt(last.ref.slice(prefix.length), 10)
      if (Number.isFinite(parsed)) n = parsed + 1
    }
    return `${prefix}${String(n).padStart(3, '0')}`
  }

  /**
   * Open lot of a livreur for a Tunis calendar day (newest still open that day), created when there is none yet.
   * `excludeLotIds`: never one of these (the lot a parcel is being taken out of).
   * Serialized per livreur so two parcels sent at the same time never create two lots.
   */
  async ensureLotForDay(
    tenantId: string,
    carrierAccountId: string,
    day: string,
    actorUserId?: string | null,
    opts?: { excludeLotIds?: string[]; warehouseId?: string | null },
  ): Promise<{ id: string; ref: string; manifestId: string | null; created: boolean }> {
    const start = new Date(`${day}T00:00:00+01:00`)
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000)
    const result = await this.prisma.$transaction(async (tx) => {
      // tenant-scope-ignore: advisory lock key only (no row is read)
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`lot:${tenantId}:${carrierAccountId}:${day}`}))`
      const open = await tx.shipmentLot.findFirst({
        where: {
          tenantId,
          carrierAccountId,
          status: { in: LIVE_LOT_STATUSES },
          createdAt: { gte: start, lt: end },
          ...(opts?.excludeLotIds?.length ? { id: { notIn: opts.excludeLotIds } } : {}),
        },
        orderBy: { createdAt: 'desc' },
        select: { id: true, ref: true, manifestId: true },
      })
      if (open) return { ...open, created: false }
      const ref = await this.nextRef(tenantId, start, tx)
      const lot = await tx.shipmentLot.create({
        data: {
          tenantId,
          ref,
          carrierAccountId,
          warehouseId: opts?.warehouseId ?? null,
          createdById: actorUserId && actorUserId !== 'system' ? actorUserId : null,
          // Stamp the send day so late banners / history day match the real send, not "now".
          createdAt: start,
        },
        select: { id: true, ref: true, manifestId: true },
      })
      return { ...lot, created: true }
    })
    if (result.created) {
      await this.scanTokens.issueForLot(tenantId, result.id)
      await this.audit(tenantId, actorUserId, 'lot.create', result.id, { ref: result.ref, auto: true, day })
    }
    return result
  }

  /** Today's lot of a livreur (see {@link ensureLotForDay}). */
  async ensureTodayLot(
    tenantId: string,
    carrierAccountId: string,
    actorUserId?: string | null,
    opts?: { excludeLotIds?: string[]; warehouseId?: string | null },
  ): Promise<{ id: string; ref: string; manifestId: string | null; created: boolean }> {
    return this.ensureLotForDay(tenantId, carrierAccountId, tunisDay(), actorUserId, opts)
  }

  /** Puts parcels in a lot (they are in no other one). */
  async attach(tenantId: string, actorUserId: string | null, lotId: string, orderIds: string[]) {
    const ids = [...new Set(orderIds)]
    if (!ids.length) return
    await this.prisma.order.updateMany({
      where: { tenantId, id: { in: ids } },
      data: { lotId, lotBoxIndex: 1 },
    })
    await this.audit(tenantId, actorUserId, 'lot.attach', lotId, { orderIds: ids, auto: true })
  }

  /**
   * A parcel left « Prêt à expédier » (sending cancelled, order cancelled): it leaves its lot by itself, and the
   * manifest of that lot no longer lists it. A lot already handed over keeps its history.
   */
  async detachOrder(tenantId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: { id: true, lotId: true, lot: { select: { id: true, status: true, manifestId: true } } },
    })
    if (!order?.lotId || !order.lot) return null
    if (!LIVE_LOT_STATUSES.includes(order.lot.status)) return null
    await this.prisma.order.update({ where: { id: order.id }, data: { lotId: null, lotBoxIndex: null } })
    if (order.lot.manifestId) {
      await this.prisma.shippingManifestItem.deleteMany({
        where: { manifestId: order.lot.manifestId, orderId: order.id, manifest: { tenantId, locked: false } },
      })
    }
    await this.audit(tenantId, null, 'lot.detach', order.lot.id, { orderId: order.id })
    return order.lot.id
  }

  /** Lot → DONE once every parcel reached a final status. */
  async maybeMarkDone(tenantId: string, lotId: string) {
    const lot = await this.prisma.shipmentLot.findFirst({
      where: { id: lotId, tenantId },
      include: { orders: { select: { status: true } } },
    })
    if (!lot || lot.status !== ShipmentLotStatus.HANDED_OVER || lot.orders.length === 0) return
    if (!lot.orders.every((o) => FINAL_ORDER_STATUSES.includes(o.status))) return
    await this.prisma.shipmentLot.update({
      where: { id: lot.id },
      data: { status: ShipmentLotStatus.DONE, doneAt: new Date() },
    })
    await this.audit(tenantId, null, 'lot.done', lot.id, {})
  }

  private lotInclude = {
    carrierAccount: { select: { id: true, name: true, carrierKey: true } },
    _count: { select: { orders: true } },
  } as const

  private toView(
    lot: {
      id: string
      ref: string
      status: ShipmentLotStatus
      carrierAccountId: string | null
      manifestId: string | null
      handedOverAt: Date | null
      doneAt: Date | null
      note: string | null
      createdAt: Date
      carrierAccount?: { id: string; name: string; carrierKey: string } | null
      _count?: { orders: number }
      orders?: Array<{
        id: string
        externalNumber: string | null
        customerName: string
        shippingGov: string | null
        total: Prisma.Decimal | number
        shippingFee?: Prisma.Decimal | number
        currency: string
        status: OrderStatus
      }>
    },
    totalCod?: number,
  ) {
    return {
      id: lot.id,
      ref: lot.ref,
      status: lot.status,
      carrierAccountId: lot.carrierAccountId,
      carrierName: lot.carrierAccount?.name ?? null,
      carrierKey: lot.carrierAccount?.carrierKey ?? null,
      /** Tunis calendar day of the lot (« 2026-11-30 »): « Shipper · 30/11 ». */
      day: tunisDay(lot.createdAt),
      orderCount: lot._count?.orders ?? lot.orders?.length ?? 0,
      totalCod: totalCod ?? (lot.orders ? sumCod(lot.orders) : null),
      manifestId: lot.manifestId,
      note: lot.note,
      handedOverAt: lot.handedOverAt?.toISOString() ?? null,
      doneAt: lot.doneAt?.toISOString() ?? null,
      createdAt: lot.createdAt.toISOString(),
      orders: lot.orders?.map((o) => ({
        id: o.id,
        ref: o.externalNumber,
        customerName: o.customerName,
        shippingGov: o.shippingGov,
        total: orderCod(o).total,
        currency: o.currency,
        status: o.status,
      })),
    }
  }

  async list(tenantId: string, filters: LotListFilters = {}) {
    const where: Prisma.ShipmentLotWhereInput = { tenantId }
    if (filters.status) where.status = filters.status
    if (filters.carrierAccountId !== undefined) where.carrierAccountId = filters.carrierAccountId
    if (filters.q?.trim()) where.ref = { contains: filters.q.trim(), mode: 'insensitive' }
    const rows = await this.prisma.shipmentLot.findMany({
      where,
      include: this.lotInclude,
      orderBy: { createdAt: 'desc' },
      take: 200,
    })
    return Promise.all(
      rows.map(async (lot) => {
        const codRows = await this.prisma.order.findMany({
          where: { tenantId, lotId: lot.id },
          select: { total: true, shippingFee: true },
        })
        return this.toView(lot, sumCod(codRows))
      }),
    )
  }

  async get(tenantId: string, idOrRef: string) {
    const lot = await this.prisma.shipmentLot.findFirst({
      where: { tenantId, OR: [{ id: idOrRef }, { ref: idOrRef }] },
      include: {
        ...this.lotInclude,
        orders: {
          select: {
            id: true,
            externalNumber: true,
            customerName: true,
            shippingGov: true,
            total: true,
            shippingFee: true,
            currency: true,
            status: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    })
    if (!lot) throw new NotFoundException(apiMessage('shipping.lotNotFound'))
    return this.toView(lot)
  }

  async orderIdsInLot(tenantId: string, lotId: string): Promise<string[]> {
    const rows = await this.prisma.order.findMany({ where: { tenantId, lotId }, select: { id: true } })
    return rows.map((r) => r.id)
  }

  /**
   * Paginated parcels of a lot (Expédition « Voir les colis »). Keyset on (createdAt, id).
   * Filters: toHand | handed | cancelled | carrierError | governorate; q = ref/phone/client/tracking.
   */
  async listParcels(
    tenantId: string,
    lotId: string,
    args: {
      take?: number
      cursor?: string | null
      q?: string
      filter?: string | null
      governorate?: string | null
    },
  ) {
    const take = Math.min(Math.max(args.take ?? 50, 1), 100)
    const q = args.q?.trim()
    const filter = args.filter?.trim() || null
    const gov = args.governorate?.trim() || null
    let cursorCreatedAt: Date | null = null
    let cursorId: string | null = null
    if (args.cursor) {
      const [ts, id] = args.cursor.split('|')
      if (ts && id) {
        cursorCreatedAt = new Date(ts)
        cursorId = id
      }
    }
    const and: Prisma.OrderWhereInput[] = []
    if (filter === 'toHand') and.push({ status: OrderStatus.READY_TO_SHIP })
    else if (filter === 'handed') and.push({ status: { in: [OrderStatus.SHIPPED, OrderStatus.OUT_FOR_DELIVERY] } })
    else if (filter === 'cancelled') and.push({ OR: [{ cancelled: true }, { status: OrderStatus.CANCELLED }] })
    else if (filter === 'carrierError') and.push({ shipmentLastError: { not: null } })
    else if (filter === 'missing') and.push({ shipmentLastError: { contains: 'Manquant' } })
    if (gov) and.push({ shippingGov: { equals: gov, mode: 'insensitive' } })
    if (q) {
      and.push({
        OR: [
          { externalNumber: { contains: q, mode: 'insensitive' } },
          { trackingNumber: { contains: q, mode: 'insensitive' } },
          { carrierRef: { contains: q, mode: 'insensitive' } },
          { customerName: { contains: q, mode: 'insensitive' } },
          { customerPhone: { contains: q, mode: 'insensitive' } },
        ],
      })
    }
    const filterWhere: Prisma.OrderWhereInput = { tenantId, lotId, ...(and.length ? { AND: and } : {}) }
    const pageWhere: Prisma.OrderWhereInput = {
      ...filterWhere,
      ...(cursorCreatedAt && cursorId
        ? {
            AND: [
              ...(Array.isArray(filterWhere.AND) ? filterWhere.AND : filterWhere.AND ? [filterWhere.AND] : []),
              {
                OR: [
                  { createdAt: { gt: cursorCreatedAt } },
                  { AND: [{ createdAt: cursorCreatedAt }, { id: { gt: cursorId } }] },
                ],
              },
            ],
          }
        : {}),
    }
    const lotWhere = { id: lotId, tenantId }
    const lotSelect = {
      id: true,
      ref: true,
      status: true,
      handedOverAt: true,
      createdAt: true,
      carrierAccount: { select: { id: true, name: true, carrierKey: true } },
    } as const
    const orderSelect = {
      id: true,
      externalNumber: true,
      customerName: true,
      customerPhone: true,
      shippingGov: true,
      total: true,
      shippingFee: true,
      currency: true,
      status: true,
      cancelled: true,
      trackingNumber: true,
      carrierRef: true,
      labelVersion: true,
      shipmentLastError: true,
      shipmentSyncedAt: true,
      createdAt: true,
    } as const
    const baseLot = { tenantId, lotId }
    const qWhere: Prisma.OrderWhereInput = q
      ? {
          OR: [
            { externalNumber: { contains: q, mode: 'insensitive' } },
            { trackingNumber: { contains: q, mode: 'insensitive' } },
            { carrierRef: { contains: q, mode: 'insensitive' } },
            { customerName: { contains: q, mode: 'insensitive' } },
            { customerPhone: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}
    const govWhere: Prisma.OrderWhereInput = gov
      ? { shippingGov: { equals: gov, mode: 'insensitive' } }
      : {}
    const countWhere = (extra: Prisma.OrderWhereInput): Prisma.OrderWhereInput => ({
      ...baseLot,
      AND: [qWhere, govWhere, extra].filter((x) => Object.keys(x).length > 0),
    })
    // One round-trip: lot header + lot COD + filtered COD/count + filter chip counts + page.
    const [lot, lotAgg, filteredAgg, rows, countAll, countToHand, countHanded, countMissing, countCancelled, countCarrierError] =
      await Promise.all([
      this.prisma.shipmentLot.findFirst({ where: lotWhere, select: lotSelect }),
      this.prisma.order.aggregate({
        where: { tenantId, lotId, cancelled: false },
        _count: { _all: true },
        _sum: { total: true },
      }),
      this.prisma.order.aggregate({
        where: filterWhere,
        _count: { _all: true },
        _sum: { total: true },
      }),
      this.prisma.order.findMany({
        where: pageWhere,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: take + 1,
        select: orderSelect,
      }),
      this.prisma.order.count({ where: { tenantId, ...countWhere({}) } }),
      this.prisma.order.count({ where: { tenantId, ...countWhere({ status: OrderStatus.READY_TO_SHIP }) } }),
      this.prisma.order.count({
        where: { tenantId, ...countWhere({ status: { in: [OrderStatus.SHIPPED, OrderStatus.OUT_FOR_DELIVERY] } }) },
      }),
      this.prisma.order.count({
        where: { tenantId, ...countWhere({ shipmentLastError: { contains: 'Manquant' } }) },
      }),
      this.prisma.order.count({
        where: { tenantId, ...countWhere({ OR: [{ cancelled: true }, { status: OrderStatus.CANCELLED }] }) },
      }),
      this.prisma.order.count({
        where: { tenantId, ...countWhere({ shipmentLastError: { not: null } }) },
      }),
    ])
    if (!lot) throw new NotFoundException(apiMessage('shipping.lotNotFound'))
    const handed = lot.status === ShipmentLotStatus.HANDED_OVER || lot.status === ShipmentLotStatus.DONE
    const page = rows.slice(0, take)
    const last = page[page.length - 1]
    const pageIds = page.map((o) => o.id)
    const allocations = pageIds.length
      ? await this.prisma.wmsPrepackAllocation.findMany({
          where: {
            tenantId,
            orderId: { in: pageIds },
            status: { in: [WmsPrepackAllocationStatus.RESERVED, WmsPrepackAllocationStatus.USED] },
          },
          select: {
            orderId: true,
            templateId: true,
            template: { select: { name: true, lines: { select: { qty: true } } } },
          },
        })
      : []
    const bagsByOrder = new Map<string, Array<{ packQty: number | null; qty: number; name: string }>>()
    for (const a of allocations) {
      const list = bagsByOrder.get(a.orderId) ?? []
      const packQty = a.template.lines.length === 1 ? a.template.lines[0]!.qty : null
      const existing = list.find((b) => b.name === a.template.name && b.packQty === packQty)
      if (existing) existing.qty += 1
      else list.push({ packQty, qty: 1, name: a.template.name })
      bagsByOrder.set(a.orderId, list)
    }
    const orderCount = lotAgg._count._all
    const totalCod = Math.round(Number(lotAgg._sum.total ?? 0) * 1000) / 1000
    const total = filteredAgg._count._all
    const filteredTotalCod = Math.round(Number(filteredAgg._sum.total ?? 0) * 1000) / 1000
    return {
      lotId: lot.id,
      lotRef: lot.ref.startsWith('BRD-') ? `MAN-${lot.ref.slice(4)}` : lot.ref,
      day: tunisDay(lot.createdAt),
      handed,
      handedOverAt: lot.handedOverAt?.toISOString() ?? null,
      carrier: lot.carrierAccount
        ? { id: lot.carrierAccount.id, name: lot.carrierAccount.name, carrierKey: lot.carrierAccount.carrierKey }
        : null,
      orderCount,
      totalCod,
      currency: page[0]?.currency ?? 'TND',
      scannedCount: orderCount,
      remisCount: handed ? orderCount : 0,
      total,
      filteredTotalCod,
      filterCounts: {
        all: countAll,
        toHand: countToHand,
        handed: countHanded,
        missing: countMissing,
        cancelled: countCancelled,
        carrierError: countCarrierError,
      },
      items: page.map((o) => ({
        orderId: o.id,
        ref: o.externalNumber?.trim() || o.id.slice(0, 8),
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        governorate: o.shippingGov,
        cod: orderCod(o).total,
        currency: o.currency,
        status: o.status,
        cancelled: o.cancelled,
        trackingNumber: o.trackingNumber,
        carrierRef: o.carrierRef,
        labelVersion: o.labelVersion,
        lastError: o.shipmentLastError,
        syncedAt: o.shipmentSyncedAt?.toISOString() ?? null,
        bags: bagsByOrder.get(o.id) ?? [],
      })),
      next: rows.length > take && last ? `${last.createdAt.toISOString()}|${last.id}` : null,
    }
  }

  /**
   * Scan check of a lot's content (pickup scan). `detachMissing`: parcels not scanned leave the lot (they stay
   * « Prêt à expédier » and the manifest no longer lists them).
   */
  async verifyContents(
    tenantId: string,
    lotId: string,
    scannedOrderIds: string[],
    opts?: { detachMissing?: boolean; actorUserId?: string | null; manifestId?: string | null },
  ) {
    const lot = await this.prisma.shipmentLot.findFirst({
      where: { id: lotId, tenantId },
      include: { orders: { select: { id: true, externalNumber: true, customerName: true } } },
    })
    if (!lot) throw new NotFoundException(apiMessage('shipping.lotNotFound'))
    const expected = new Set(lot.orders.map((o) => o.id))
    const scanned = new Set(scannedOrderIds)
    const missing = lot.orders.filter((o) => !scanned.has(o.id))
    const extraIds = [...scanned].filter((id) => !expected.has(id))
    const extraOrders = extraIds.length
      ? await this.prisma.order.findMany({
          where: { tenantId, id: { in: extraIds } },
          select: { id: true, externalNumber: true, customerName: true },
        })
      : []
    const alert = `Manquant au contrôle lot ${lot.ref}`
    let detached: Array<{ id: string; ref: string | null; customerName: string }> = []
    if (opts?.detachMissing && missing.length > 0) {
      const missingIds = missing.map((o) => o.id)
      await this.prisma.$transaction(async (tx) => {
        await tx.order.updateMany({
          where: { tenantId, id: { in: missingIds }, lotId: lot.id },
          data: { lotId: null, lotBoxIndex: null, shipmentLastError: alert },
        })
        const manifestId = opts.manifestId ?? lot.manifestId
        if (manifestId) await tx.shippingManifestItem.deleteMany({ where: { manifestId, orderId: { in: missingIds } } })
      })
      detached = missing.map((o) => ({ id: o.id, ref: o.externalNumber, customerName: o.customerName }))
      await this.audit(tenantId, opts.actorUserId, 'lot.verify_detach', lot.id, { missingIds, alert })
    }
    await this.prisma.shipmentLot.update({ where: { id: lot.id }, data: { contentsVerifiedAt: new Date() } })
    await this.audit(tenantId, opts?.actorUserId, 'lot.verify', lot.id, {
      scannedCount: scanned.size,
      missingCount: missing.length,
      extraCount: extraOrders.length,
      detachedCount: detached.length,
    })
    return {
      lotId: lot.id,
      ref: lot.ref,
      expectedCount: lot.orders.length,
      scannedCount: scanned.size,
      complete: missing.length === 0 && extraOrders.length === 0,
      missing: missing.map((o) => ({ id: o.id, ref: o.externalNumber, customerName: o.customerName })),
      extra: extraOrders.map((o) => ({ id: o.id, ref: o.externalNumber, customerName: o.customerName })),
      detached,
      alert: detached.length ? alert : null,
    }
  }
}
