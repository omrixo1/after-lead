import { apiMessage, apiReasonFromError, type ApiReasonFields } from '../common/api-text'
import { addressDetailsPatch, type AddressDetails, type AddressDetailsBody } from './address-details'
import { assertDelegationInGovernorate, assertZoneComplete, zoneRequiredFor } from './delegation-guard'
import { mapLimit, REQUEST_DB_CONCURRENCY } from '../common/map-limit'
import { perfStep } from '../common/perf-trace'
import { tunisDay } from '../shipping/shipment-lots.service'
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common'
import {
  clampDiscountPct,
  computeOffer,
  effectiveLineDiscountPcts,
  lineDiscountAmount,
  lineGross,
  orderDiscountLabel,
  resolveOrderDiscount,
  sanitizeStageNameI18n,
  INTIGO_COURIER_NOTE_MAX,
} from '@afterlead/shared'
import { ModuleRef } from '@nestjs/core'
import { MembershipRole, OrderCancelReason, OrderStatus, Prisma } from '@prisma/client'

import {
  cleanCustomerName,
  cleanShippingCity,
  formatTnPhoneDisplay,
  normalizeTnPhone,
  phoneSearchDigits,
} from '../apps/core/normalized-order'
import { phoneNormalizedOf } from './phone-normalized'
import { allowedNextStatusesForOrder } from '../apps/core/lifecycle'
import { effectiveStatusSlaHours, parseStatusSlaHours } from '../confirmation/status-sla'
import { ORDER_STATUS_LABEL_FR } from '../apps/core/order-status'
import { storedReason, reasonWithCode } from '../common/stored-reason'
import { SHIPPING_EDITED_TAG } from './shipping-tag'
import {
  attachShippingFeeWaiveReason,
  isShippingFeeLowered,
  parseCustomerShippingFee,
  parseShippingFeeWaiveReason,
  shippingFeeHistoryFields,
} from './customer-shipping-fee'
import { syncCourierNoteToCarrier, type CourierNoteSync } from './courier-note-sync'
import { TenantMetaCacheService } from '../common/tenant/tenant-meta-cache.service'
import { computeEffectiveAccess, sanitizePermissionKeys } from '../team/permissions'
import { displayProductTitle } from '../confirmation/confirmation.types'
import { listLinesSummaryTitle } from './order-list-lines-summary'
import type { StoredOrderLine } from '../inventory/inventory.types'
import { ingressStatusForStock, readBlockOrdersWithoutStockBeforeConfirm } from '../inventory/ingress-stock-block'
import { StockService } from '../inventory/stock.service'
import { orderPrepackSignature } from '../inventory/wms-prepack-match'
import { PrismaService } from '../prisma/prisma.service'
import { SalesChannelsService } from '../sales-channels/sales-channels.service'
import { appendOrderEvents, productIdsFromLines } from './order-domain-events'
import { firstEnabledStageId } from './order-stages'
import { dayOf, NOT_SCHEDULE_HELD } from './scheduled-delivery'
import { ActivityLogService } from '../activity/activity-log.service'
import { afterLeadLabelPrintedOnIntigo } from '../shipping/carrier-tracking'
import { orderBlockReasons, missingTemplateVariantId } from './order-block-reasons'
import { OrderTransitionService } from './order-transition.service'
import type { ReturnLineDecision, TransitionSource } from './order-transition.types'
import {
  buildOrderTimelineItems,
  countTimelineFilters,
  filterTimelineItems,
  paginateTimeline,
  type TimelineFilter,
} from './order-timeline'
import { TN_GOVERNORATES } from './tn-governorates'
import { liveOrderPredSql, liveOrderSql, liveOrderWhere } from './order-live'
import { originFromLoaded, originsForOrders } from './order-origin'
import { classifyHistoryActor, historyReasonText } from './history-actor'

const PAGE_SIZES = new Set([25, 50, 100])

const BULK_STATUS_MAX = 200

/**
 * End-of-life statuses. The tab counts only look at the last COUNTS_TERMINAL_WINDOW_DAYS of them (by creation date,
 * index (tenantId, status, createdAt)); the exact figure of a terminal tab is requested lazily with `exact=`.
 */
export const COUNTS_TERMINAL_STATUSES: readonly OrderStatus[] = [
  OrderStatus.DELIVERED,
  OrderStatus.PAID,
  OrderStatus.CANCELLED,
  OrderStatus.RETURNED,
  OrderStatus.LOST,
  OrderStatus.REFUNDED,
  OrderStatus.PARTIALLY_DELIVERED,
]
export const COUNTS_TERMINAL_WINDOW_DAYS = 30
/** Counts slower than this are logged (target: < 100 ms). */
const COUNTS_SLOW_MS = 100

/** `'A','B'` from enum values only (never user input) — enum columns reject text parameters. */
function statusLiterals(list: readonly OrderStatus[]): Prisma.Sql {
  return Prisma.raw(list.length ? list.map((st) => `'${st}'`).join(',') : 'NULL')
}

export type BulkStatusResult =
  | { id: string; ok: true; fromStatus: OrderStatus; appliedStatus: OrderStatus; shortages: number }
  | ({ id: string; ok: false; transient?: boolean } & ApiReasonFields)

/** Lock wait / deadlock / pool exhaustion: worth one sequential retry. */
function isTransientTxError(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    return err.code === 'P2034' || err.code === 'P2028' || err.code === 'P2024'
  }
  const msg = err instanceof Error ? err.message : ''
  return /deadlock detected|could not serialize|Unable to start a transaction|Timed out fetching a new connection/i.test(msg)
}
/** Lignes renvoyées dans linesSummary.items (survol « +N »). */
const LIST_LINE_ITEMS_MAX = 12

const LIST_SELECT = {
  id: true,
  tenantId: true,
  connectionId: true,
  source: true,
  externalId: true,
  externalNumber: true,
  status: true,
  currency: true,
  total: true,
  shippingFee: true,
  tags: true,
  isCod: true,
  paymentMethod: true,
  attemptCount: true,
  customerName: true,
  customerPhone: true,
  customerPhone2: true,
  customerEmail: true,
  shippingCity: true,
  shippingAddress: true,
  shippingGov: true,
  shippingLocality: true,
  shippingLandmark: true,
  shippingZip: true,
  customerAddressRaw: true,
  shippingNotes: true,
  deliveryNote: true,
  internalNote: true,
  packageOpen: true,
  lines: true,
  warehouseId: true,
  externalStatus: true,
  cancelled: true,
  cancelFlagged: true,
  cancelReason: true,
  externalChangedAt: true,
  externalChangeSummary: true,
  createdAtExternal: true,
  confirmedAt: true,
  isFree: true,
  freeReason: true,
  customerShippingWaived: true,
  confirmedAtCreation: true,
  isLead: true,
  leadImportBatchId: true,
  leadImportBatch: { select: { id: true, label: true, createdBy: true, createdAt: true } },
  releasedToWarehouseAt: true,
  carrier: true,
  trackingNumber: true,
  carrierStatusRaw: true,
  carrierUpdatedAt: true,
  deliveryAttempts: true,
  deliveryFee: true,
  returnFee: true,
  relanceFees: true,
  otherFees: true,
  shippingTotalCost: true,
  // Fee *Source / tariff / discrepancy blobs: detail endpoint only (see getById).
  shipmentSyncedAt: true,
  shipmentLastError: true,
  fulfillmentExternalId: true,
  fulfillmentError: true,
  fulfillmentPartial: true,
  fulfillmentAccount: { select: { provider: true } },
  shipmentEvents: {
    where: { source: 'shipper' },
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: { rawStatus: true },
  },
  /** When the order entered its current status (« il y a 22 h » in the Âge column). */
  statusHistory: {
    where: { exitedAt: null },
    orderBy: { enteredAt: 'desc' },
    take: 1,
    select: { enteredAt: true },
  },
  labelPrintedAt: true,
  labelVersion: true,
  labelPrintedVersion: true,
  assignedCarrierAccountId: true,
  printCount: true,
  pickupDate: true,
  stageId: true,
  holdResumeStatus: true,
  stage: { select: { id: true, name: true, nameI18n: true, color: true, globalStatus: true } },
  createdAt: true,
  updatedAt: true,
  connection: {
    select: { id: true, name: true, provider: true },
  },
  boutique: {
    select: { id: true, name: true },
  },
  salesChannel: {
    select: { id: true, name: true, integration: true },
  },
  warehouse: {
    select: { id: true, name: true, code: true },
  },
  carrierAccountId: true,
  carrierAccount: { select: { id: true, name: true, carrierKey: true } },
  lotId: true,
  lot: { select: { id: true, ref: true, status: true, carrierAccountId: true, manifestId: true, createdAt: true } },
  parcelWaitJson: true,
  deliveryNotBefore: true,
  scheduleReleasedAt: true,
  recallBeforeShip: true,
} satisfies Prisma.OrderSelect

import { buildShipmentTimeline, type ShipmentTimelineEvent } from './shipment-timeline'

export type { ShipmentTimelineEvent }

export type OrdersListQuery = {
  tenantId: string
  /** Acteur pour l’enforcement des accès équipes (étapes vues, assignées). */
  actor?: { userId: string; role: string | null | undefined }
  /** Filtre statut, liste, ou onglet agrégé « returns ». */
  status?: OrderStatus | OrderStatus[] | 'returns' | (string & {})
  /** Sous-filtre Attente stock : confirmée (confirmedAt) vs non appelée. */
  stockKind?: 'confirmed' | 'uncalled' | 'all'
  /**
   * Warehouse handoff: `0` = not yet released (`releasedToWarehouseAt` null),
   * `1` = released. Omit for no filter.
   */
  released?: '0' | '1'
  /** Release failures: shipmentLastError set and not yet released. */
  releaseBlocked?: boolean
  /** « Livrer plus tard »: `1` = confirmed orders held until their release day, `0` = every other order. */
  scheduled?: '0' | '1'
  /** `1` = commandes gratuites seulement. */
  free?: '0' | '1'
  connectionId?: string
  boutiqueId?: string
  /** Store scope resolved by StoreAccessService (undefined = every store). Takes precedence over boutiqueId. */
  boutiqueIds?: string[]
  salesChannelId?: string
  source?: string
  /** Exact order tag (e.g. confirmation:shipper). */
  tag?: string
  q?: string
  governorate?: string
  city?: string
  product?: string
  productId?: string
  variantId?: string
  /** Filtre lot (id ou réf). */
  lotId?: string
  lotRef?: string
  leadImportBatchId?: string
  createdFrom?: string
  createdTo?: string
  page?: number
  pageSize?: number
  sort?: 'createdAt' | 'updatedAt' | 'total'
  sortDir?: 'asc' | 'desc'
  stageId?: string
}

/** Statuses where the livreur is still changeable: shown even when nothing is persisted yet (rules / default). */
const LIVREUR_LIVE_STATUSES = new Set<string>(['CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL', 'PACKING', 'READY_TO_SHIP'])
/** Never shown a livreur: not confirmed yet, or dropped. */
const LIVREUR_NEVER_STATUSES = new Set<string>(['PENDING', 'CANCELLED', 'UNREACHABLE'])

export type UnreleasedReason = 'address' | 'carrier' | 'stock'

/** Why a confirmed order is not yet at the warehouse. */
export function unreleasedReasonOf(
  row: {
    status: OrderStatus
    releasedToWarehouseAt?: Date | string | null
    shippingGov?: string | null
    shippingCity?: string | null
    shipmentLastError?: string | null
  },
  carrier: { id: string } | null,
): UnreleasedReason | null {
  const confirmed =
    row.status === OrderStatus.CONFIRMED ||
    row.status === OrderStatus.AWAITING_STOCK ||
    row.status === OrderStatus.AWAITING_PARCEL
  if (!confirmed || row.releasedToWarehouseAt) return null
  if (!row.shippingGov?.trim() || !row.shippingCity?.trim()) return 'address'
  if (row.status === OrderStatus.AWAITING_STOCK || row.status === OrderStatus.AWAITING_PARCEL) return 'stock'
  if (!carrier) return 'carrier'
  if (row.shipmentLastError) return 'carrier'
  return null
}

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly transitions: OrderTransitionService,
    private readonly stock: StockService,
    private readonly metaCache: TenantMetaCacheService,
    @Optional() private readonly salesChannels?: SalesChannelsService,
    @Optional() private readonly moduleRef?: ModuleRef,
    @Optional() private readonly activity?: ActivityLogService,
  ) {}

  /**
   * List budget: ≤3 Prisma round-trips.
   * Wave 1: findMany + count (2). Wave 2: enrich+locks CTE (1). SLA + carriers from memory cache (0).
   */
  async list(args: OrdersListQuery) {
    const pageSize = PAGE_SIZES.has(args.pageSize ?? 0) ? (args.pageSize as number) : 25
    const page = Math.max(args.page ?? 1, 1)
    const skip = (page - 1) * pageSize
    const sortField = args.sort === 'updatedAt' || args.sort === 'total' ? args.sort : 'createdAt'
    const sortDir = args.sortDir === 'asc' ? 'asc' : 'desc'
    const where = await this.buildWhere(args)
    const liveWhere: Prisma.OrderWhereInput = { AND: [where, liveOrderWhere()] }

    const slaKey = `slaHours:${args.tenantId}`
    const cachedSla = this.metaCache.get<Record<string, number>>(slaKey)

    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({
        where: liveWhere,
        orderBy: { [sortField]: sortDir },
        take: pageSize,
        skip,
        select: LIST_SELECT,
      }),
      this.prisma.order.count({ where: liveWhere }),
    ])

    const pageVariantIds = [
      ...new Set(
        rows.flatMap((r) =>
          (Array.isArray(r.lines) ? (r.lines as StoredOrderLine[]) : [])
            .map((l) => l.variantId)
            .filter((v): v is string => Boolean(v)),
        ),
      ),
    ]
    const pagePhones = [...new Set(rows.map((r) => r.customerPhone).filter(Boolean))]
    const lockIds = rows.filter((r) => r.status === 'CONFIRMED' && r.labelPrintedAt).map((r) => r.id)
    const pageIds = rows.map((r) => r.id)
    const since = new Date(Date.now() - 48 * 60 * 60 * 1000)
    const vids = pageVariantIds.length ? pageVariantIds : ['__none__']
    const phones = pagePhones.length ? pagePhones : ['__none__']
    const locks = lockIds.length ? lockIds : ['__none__']
    const ids = pageIds.length ? pageIds : ['__none__']

    // Wave 2 — one CTE: enrich + locks + SLA + livreur (assigned or tenant default).
    const [extraRow] = await this.prisma.$queryRaw<
      Array<{
        nonPhysical: Array<{ id: string }>
        peers: Array<{ id: string; customerPhone: string }>
        undefinedKits: Array<{ id: string }>
        locks: Array<{ orderId: string; fullName: string | null; status: string }>
        carriers: Array<{ orderId: string; id: string; name: string; carrierKey: string }>
        sla: unknown
      }>
    >`
      SELECT
        COALESCE((
          SELECT json_agg(json_build_object('id', v.id)) FROM "Variant" v
          WHERE v."tenantId" = ${args.tenantId} AND v.id = ANY(${vids}::text[]) AND v."requiresShipping" = false
        ), '[]'::json) AS "nonPhysical",
        COALESCE((
          SELECT json_agg(json_build_object('id', p.id, 'customerPhone', p."customerPhone")) FROM (
            SELECT o.id, o."customerPhone" FROM "Order" o
            WHERE o."tenantId" = ${args.tenantId} AND o."customerPhone" = ANY(${phones}::text[])
              AND o."createdAt" >= ${since}
              ${liveOrderSql('o')}
            LIMIT 1000
          ) p
        ), '[]'::json) AS peers,
        COALESCE((
          SELECT json_agg(json_build_object('id', v.id)) FROM "Variant" v
          JOIN "Product" p ON p.id = v."productId"
          WHERE v."tenantId" = ${args.tenantId}
            AND v.id = ANY(${vids}::text[])
            AND v."isQuantityOffer" = false
            AND v."kitIgnoredAt" IS NULL
            AND NOT EXISTS (SELECT 1 FROM "BundleComponent" bc WHERE bc."bundleVariantId" = v.id)
            AND (
              v."isBundle" = true
              OR v."kitPendingShopify" = true
              OR (COALESCE(p.title, '') || ' ' || COALESCE(v.title, '')) ~* '(\\+|&|\\ycoffret\\y|\\ykit\\y|\\ybundle\\y|\\ypack\\s+mixte\\y)'
            )
        ), '[]'::json) AS "undefinedKits",
        COALESCE((
          SELECT json_agg(json_build_object('orderId', i."orderId", 'fullName', u."fullName", 'status', i."status"::text))
          FROM "ShipmentScanBatchItem" i
          JOIN "ShipmentScanBatch" b ON b.id = i."batchId"
          LEFT JOIN "User" u ON u.id = b."userId"
          WHERE b."tenantId" = ${args.tenantId} AND b."closedAt" IS NULL
            AND i."orderId" = ANY(${locks}::text[]) AND i."status"::text IN ('SCANNED', 'SENDING', 'FAILED')
        ), '[]'::json) AS locks,
        COALESCE((
          SELECT json_agg(json_build_object(
            'orderId', x.oid, 'id', x.id, 'name', x.name, 'carrierKey', x."carrierKey"
          ))
          FROM (
            SELECT o.id AS oid,
              ca.id AS id,
              ca.name AS name,
              ca."carrierKey" AS "carrierKey"
            FROM "Order" o
            LEFT JOIN "CarrierAccount" ca ON ca.id = o."assignedCarrierAccountId"
              AND (
                ca.active = true
                OR o."shipmentSyncedAt" IS NOT NULL
                OR o.status::text NOT IN ('CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL', 'PACKING', 'READY_TO_SHIP', 'POSTPONED', 'ON_HOLD')
              )
            WHERE o.id = ANY(${ids}::text[])
              AND (
                o.status::text = ANY(${Array.from(LIVREUR_LIVE_STATUSES)}::text[])
                OR (o."assignedCarrierAccountId" IS NOT NULL AND NOT (o.status::text = ANY(${Array.from(LIVREUR_NEVER_STATUSES)}::text[])))
              )
          ) x WHERE x.id IS NOT NULL
        ), '[]'::json) AS carriers,
        (SELECT s."statusSlaHours" FROM "TenantConfirmationSettings" s WHERE s."tenantId" = ${args.tenantId}) AS sla
    `

    const statusSlaHours =
      cachedSla ??
      (() => {
        const parsed = effectiveStatusSlaHours(parseStatusSlaHours(extraRow?.sla))
        this.metaCache.set(slaKey, parsed)
        return parsed
      })()

    const nonPhysicalRows = extraRow?.nonPhysical ?? []
    const phonePeers = extraRow?.peers ?? []
    const undefinedKitIds = new Set((extraRow?.undefinedKits ?? []).map((r) => r.id))
    const nonPhysicalVariantIds = new Set(nonPhysicalRows.map((v) => v.id))
    const peersByPhone = new Map<string, Set<string>>()
    for (const peer of phonePeers) {
      const idsForPhone = peersByPhone.get(peer.customerPhone) ?? new Set<string>()
      idsForPhone.add(peer.id)
      peersByPhone.set(peer.customerPhone, idsForPhone)
    }

    const scanLocks = new Map(
      (extraRow?.locks ?? []).map((l) => [l.orderId, { by: l.fullName ?? '', status: l.status }]),
    )
    const carriers = new Map(
      (extraRow?.carriers ?? []).map((c) => [
        c.orderId,
        { id: c.id, name: c.name, carrierKey: c.carrierKey },
      ]),
    )
    const origins = await originsForOrders(
      this.prisma,
      args.tenantId,
      rows.map((row) => ({
        id: row.id,
        source: row.source,
        isLead: row.isLead,
        leadImportBatchId: row.leadImportBatchId,
        createdAt: row.createdAt,
        boutique: row.boutique,
        connection: row.connection,
        leadImportBatch: row.leadImportBatch,
      })),
    )
    const cancelMeta = await this.cancelMetaForOrders(
      args.tenantId,
      rows.filter((row) => row.status === OrderStatus.CANCELLED).map((row) => row.id),
    )
    const items = rows.map((row) => {
      const peers = peersByPhone.get(row.customerPhone)
      const lines = Array.isArray(row.lines) ? (row.lines as StoredOrderLine[]) : []
      const hasUndefinedKit = lines.some(
        (l) =>
          l.variantId &&
          undefinedKitIds.has(l.variantId) &&
          !(l.isBundle && l.bundleComponents?.length) &&
          l.lineType !== 'CUSTOM',
      )
      const assigned = carriers.get(row.id) ?? null
      return {
        ...this.toListRow(row, nonPhysicalVariantIds),
        origin: origins.get(row.id) ?? null,
        probableDuplicate: Boolean(peers && [...peers].some((id) => id !== row.id)),
        hasUndefinedKit,
        scanLock: scanLocks.get(row.id) ?? null,
        assignedCarrier: assigned,
        labelStale: row.labelPrintedAt != null && (row.labelPrintedVersion ?? 1) !== row.labelVersion,
        cancelMeta: cancelMeta.get(row.id) ?? null,
        afterLeadLabelOnIntigo: afterLeadLabelPrintedOnIntigo({
          carrierKey: assigned?.carrierKey ?? row.carrier ?? row.carrierAccount?.carrierKey,
          trackingNumber: row.trackingNumber,
          labelPrintedAt: row.labelPrintedAt,
          shipmentSyncedAt: row.shipmentSyncedAt,
        }),
        unreleasedReason: unreleasedReasonOf(row, assigned),
        blockReasons: orderBlockReasons(row),
        blockVariantId: missingTemplateVariantId(row.parcelWaitJson),
      }
    })

    return {
      items,
      total,
      page,
      pageSize,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
      statusSlaHours,
    }
  }

  private async statusSlaHours(tenantId: string): Promise<Record<string, number>> {
    return this.metaCache.getOrSet(`slaHours:${tenantId}`, async () => {
      const row = await this.prisma.tenantConfirmationSettings.findUnique({
        where: { tenantId },
        select: { statusSlaHours: true },
      })
      return effectiveStatusSlaHours(parseStatusSlaHours(row?.statusSlaHours))
    })
  }

  /** Carrier of each « À étiqueter » row, through the shipping module (loaded lazily: orders do not depend on it). */
  private async carriersFor(
    tenantId: string,
    rows: Array<{
      id: string
      assignedCarrierAccountId: string | null
      warehouseId: string | null
      shippingGov: string | null
      shippingCity: string | null
      boutique: { id: string } | null
    }>,
  ): Promise<Map<string, { id: string; name: string; carrierKey: string } | null>> {
    if (!rows.length || !this.moduleRef) return new Map()
    try {
      const { OrderCarrierService } = await import('../shipping/order-carrier.service')
      const service = this.moduleRef.get(OrderCarrierService, { strict: false })
      const resolved = await service.resolveMany(
        tenantId,
        rows.map((r) => ({
          id: r.id,
          assignedCarrierAccountId: r.assignedCarrierAccountId,
          warehouseId: r.warehouseId,
          shippingGov: r.shippingGov,
          shippingCity: r.shippingCity,
          boutiqueId: r.boutique?.id ?? null,
        })),
      )
      return new Map([...resolved].map(([id, ref]) => [id, ref ? { id: ref.id, name: ref.name, carrierKey: ref.carrierKey } : null]))
    } catch {
      return new Map()
    }
  }

  /** IDs matching filters (select-all cross-page), capped. */
  async listIds(args: OrdersListQuery, cap = 2000) {
    const where = await this.buildWhere(args)
    const liveWhere: Prisma.OrderWhereInput = { AND: [where, liveOrderWhere()] }
    const sortField = args.sort === 'updatedAt' || args.sort === 'total' ? args.sort : 'createdAt'
    const sortDir = args.sortDir === 'asc' ? 'asc' : 'desc'
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({
        where: liveWhere,
        orderBy: { [sortField]: sortDir },
        take: Math.min(Math.max(1, cap), 5000),
      select: { id: true },
      }),
      this.prisma.order.count({ where: liveWhere }),
    ])
    return { ids: rows.map((r) => r.id), total, capped: total > rows.length }
  }

  /**
   * Exactly 1 SQL: status FILTER aggregates + stage map (team access from 60s cache).
   * Active statuses are counted live; terminal ones (Livrée, Annulée, Retournée…) only over the last 30 days, except
   * the statuses listed in `exactStatuses` (a terminal tab being opened) which are counted over the whole history.
   */
  async counts(
    args: Omit<OrdersListQuery, 'status' | 'page' | 'pageSize' | 'sort' | 'sortDir'> & {
      exactStatuses?: string[]
    },
  ) {
    const startedAt = Date.now()
    const result = await this.countsQuery(args)
    const ms = Date.now() - startedAt
    if (ms > COUNTS_SLOW_MS) {
      this.logger.warn(`slow orders counts: ${ms} ms (tenant ${args.tenantId}, > ${COUNTS_SLOW_MS} ms target)`)
    }
    return result
  }

  /**
   * One aggregate query for the order drawer Client card (orders · delivered · returns).
   */
  async phoneStats(args: {
    tenantId: string
    phone: string
    boutiqueIds?: string[] | null
  }): Promise<{ orders: number; delivered: number; returns: number }> {
    const digits = phoneSearchDigits(args.phone)
    if (!digits) return { orders: 0, delivered: 0, returns: 0 }
    const variants = new Set<string>()
    variants.add(digits)
    const normalized = normalizeTnPhone(args.phone)
    if (normalized) variants.add(normalized)
    if (digits.length === 8) variants.add(`+216${digits}`)
    if (digits.startsWith('216') && digits.length >= 11) {
      variants.add(`+${digits}`)
      variants.add(digits.slice(-8))
    }
    const phones = [...variants].filter(Boolean)
    const boutiqueFilter =
      args.boutiqueIds && args.boutiqueIds.length
        ? Prisma.sql`AND o."boutiqueId" = ANY(${args.boutiqueIds}::text[])`
        : Prisma.empty
    const [row] = await this.prisma.$queryRaw<
      Array<{ orders: number; delivered: number; returns: number }>
    >`
      SELECT
        COUNT(*)::int AS orders,
        COUNT(*) FILTER (
          WHERE o.status::text IN ('DELIVERED', 'PAID', 'PARTIALLY_DELIVERED')
        )::int AS delivered,
        COUNT(*) FILTER (
          WHERE o.status::text IN ('RETURNED', 'RETURN_IN_TRANSIT')
        )::int AS returns
      FROM "Order" o
      WHERE o."tenantId" = ${args.tenantId}
        AND o."customerPhone" = ANY(${phones}::text[])
        ${liveOrderSql('o')}
        ${boutiqueFilter}
    `
    return {
      orders: row?.orders ?? 0,
      delivered: row?.delivered ?? 0,
      returns: row?.returns ?? 0,
    }
  }

  private async countsQuery(
    args: Omit<OrdersListQuery, 'status' | 'page' | 'pageSize' | 'sort' | 'sortDir'> & {
      exactStatuses?: string[]
    },
  ) {
    const andSql: Prisma.Sql[] = [Prisma.sql`o."tenantId" = ${args.tenantId}`, liveOrderPredSql('o')]
    if (args.connectionId) andSql.push(Prisma.sql`o."connectionId" = ${args.connectionId}`)
    if (args.boutiqueIds) {
      andSql.push(
        args.boutiqueIds.length
          ? Prisma.sql`o."boutiqueId" IN (${Prisma.join(args.boutiqueIds)})`
          : Prisma.sql`FALSE`,
      )
    } else if (args.boutiqueId) andSql.push(Prisma.sql`o."boutiqueId" = ${args.boutiqueId}`)
    if (args.salesChannelId) andSql.push(Prisma.sql`o."salesChannelId" = ${args.salesChannelId}`)
    if (args.source) andSql.push(Prisma.sql`o."source" = ${args.source}`)
    if (args.stageId) andSql.push(Prisma.sql`o."stageId" = ${args.stageId}`)
    if (args.lotId?.trim()) andSql.push(Prisma.sql`o."lotId" = ${args.lotId.trim()}`)
    if (args.leadImportBatchId?.trim()) {
      andSql.push(Prisma.sql`o."leadImportBatchId" = ${args.leadImportBatchId.trim()}`)
    }
    if (args.governorate?.trim()) {
      andSql.push(Prisma.sql`LOWER(o."shippingGov") = ${args.governorate.trim().toLowerCase()}`)
    }
    if (args.city?.trim()) {
      andSql.push(Prisma.sql`o."shippingCity" ILIKE ${'%' + args.city.trim() + '%'}`)
    }
    const from = args.createdFrom ? new Date(args.createdFrom) : null
    const to = args.createdTo ? new Date(args.createdTo) : null
    if (from && !Number.isNaN(from.getTime())) andSql.push(Prisma.sql`o."createdAt" >= ${from}`)
    if (to && !Number.isNaN(to.getTime())) andSql.push(Prisma.sql`o."createdAt" <= ${to}`)

    const access = await this.cachedTeamAccess(args)
    if (access?.stageIds) {
      if (access.stageIds.length === 0) {
        const byStatus = Object.fromEntries(
          (Object.values(OrderStatus) as OrderStatus[]).map((s) => [s, 0]),
        ) as Record<OrderStatus, number>
        return {
          all: 0,
          returns: 0,
          releaseBlocked: 0,
          confirmedUnreleased: 0,
          confirmedReleased: 0,
          scheduled: 0,
          byStatus,
          byStage: {},
          terminalWindowDays: COUNTS_TERMINAL_WINDOW_DAYS,
          exactStatuses: [] as OrderStatus[],
        }
      }
      andSql.push(Prisma.sql`o."stageId" IN (${Prisma.join(access.stageIds)})`)
    }
    if (access?.assignedUserId) {
      andSql.push(Prisma.sql`o."assignedUserId" = ${access.assignedUserId}`)
    }
    if (args.free === '1') andSql.push(Prisma.sql`o."isFree" = true`)

    const whereSql = Prisma.join(andSql, ' AND ')
    const cutoff = new Date(Date.now() - COUNTS_TERMINAL_WINDOW_DAYS * 86_400_000)
    const exact = (args.exactStatuses ?? [])
      .map((x) => x.trim().toUpperCase() as OrderStatus)
      .filter((x) => COUNTS_TERMINAL_STATUSES.includes(x))
    const active = (Object.values(OrderStatus) as OrderStatus[]).filter((x) => !COUNTS_TERMINAL_STATUSES.includes(x))
    const agg = (
      await this.prisma.$queryRaw<
        Array<{
          all: number
          returns: number
          release_blocked: number
          confirmed_unreleased: number
          confirmed_released: number
          scheduled: number
          by_status: Record<string, number> | null
          by_stage: Record<string, number> | null
        }>
      >`
        WITH filtered AS (
          SELECT o.status, o."stageId", o."releasedToWarehouseAt", o."shipmentLastError", o."parcelWaitJson", o."deliveryNotBefore", o."scheduleReleasedAt"
          FROM "Order" o
          WHERE ${whereSql} AND o.status IN (${statusLiterals(active)})
          UNION ALL
          SELECT o.status, o."stageId", o."releasedToWarehouseAt", o."shipmentLastError", o."parcelWaitJson", o."deliveryNotBefore", o."scheduleReleasedAt"
          FROM "Order" o
          WHERE ${whereSql} AND o.status IN (${statusLiterals(COUNTS_TERMINAL_STATUSES)}) AND o."createdAt" >= ${cutoff}
        )
        SELECT
          (SELECT COUNT(*)::int FROM filtered) AS "all",
          (SELECT COUNT(*)::int FROM filtered WHERE status IN ('RETURN_IN_TRANSIT', 'RETURNED')) AS "returns",
          (SELECT COUNT(*)::int FROM filtered
             WHERE "releasedToWarehouseAt" IS NULL
               AND status IN ('CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL')
               AND (
                 "shipmentLastError" IS NOT NULL
                 OR (
                   jsonb_typeof("parcelWaitJson") = 'array'
                   AND EXISTS (
                     SELECT 1 FROM jsonb_array_elements("parcelWaitJson") w
                     WHERE w->>'reason' = 'NO_TEMPLATE'
                   )
                 )
               )
          ) AS "release_blocked",
          (SELECT COUNT(*)::int FROM filtered
             WHERE status = 'CONFIRMED' AND "releasedToWarehouseAt" IS NULL
               AND ("deliveryNotBefore" IS NULL OR "scheduleReleasedAt" IS NOT NULL)
          ) AS "confirmed_unreleased",
          (SELECT COUNT(*)::int FROM filtered
             WHERE status = 'CONFIRMED' AND "deliveryNotBefore" IS NOT NULL AND "scheduleReleasedAt" IS NULL
          ) AS "scheduled",
          (SELECT COUNT(*)::int FROM filtered
             WHERE status = 'CONFIRMED' AND "releasedToWarehouseAt" IS NOT NULL
          ) AS "confirmed_released",
          (SELECT COALESCE(jsonb_object_agg(status, c), '{}'::jsonb)
             FROM (SELECT status, COUNT(*)::int AS c FROM filtered GROUP BY status) x) AS by_status,
          (SELECT COALESCE(jsonb_object_agg("stageId", c), '{}'::jsonb)
             FROM (
               SELECT "stageId", COUNT(*)::int AS c
               FROM filtered
               WHERE "stageId" IS NOT NULL
               GROUP BY "stageId"
             ) y
          ) AS by_stage
      `
    )[0]

    const byStatus = Object.fromEntries(
      (Object.values(OrderStatus) as OrderStatus[]).map((s) => [s, 0]),
    ) as Record<OrderStatus, number>
    for (const [k, v] of Object.entries((agg?.by_status ?? {}) as Record<string, number>)) {
      if (k in byStatus) byStatus[k as OrderStatus] = Number(v) || 0
    }
    let returns = Number(agg?.returns ?? 0)
    if (exact.length) {
      // Whole-history figure of the terminal tab being opened: index-only count by status, nothing else.
      const rows = await this.prisma.$queryRaw<Array<{ status: OrderStatus; c: number }>>`
        SELECT o.status, COUNT(*)::int AS c
        FROM "Order" o
        WHERE ${whereSql} AND o.status IN (${statusLiterals(exact)})
        GROUP BY o.status
      `
      const exactByStatus = new Map(rows.map((r) => [r.status, Number(r.c) || 0]))
      for (const st of exact) {
        const whole = exactByStatus.get(st) ?? 0
        if (st === OrderStatus.RETURNED) returns += whole - byStatus[st]
        byStatus[st] = whole
      }
    }
    const byStage: Record<string, number> = {}
    for (const [k, v] of Object.entries((agg?.by_stage ?? {}) as Record<string, number>)) {
      byStage[k] = Number(v) || 0
    }
    return {
      all: Number(agg?.all ?? 0),
      returns,
      releaseBlocked: Number(agg?.release_blocked ?? 0),
      confirmedUnreleased: Number(agg?.confirmed_unreleased ?? 0),
      confirmedReleased: Number(agg?.confirmed_released ?? 0),
      /** Confirmed « livrer plus tard » orders not released yet (out of `confirmedUnreleased`). */
      scheduled: Number(agg?.scheduled ?? 0),
      byStatus,
      byStage,
      /** Terminal statuses are counted over this many days, except those in `exactStatuses` (whole history). */
      terminalWindowDays: COUNTS_TERMINAL_WINDOW_DAYS,
      exactStatuses: exact,
    }
  }

  /** Team stage/assigned restrictions — 60s cache per tenant+user. */
  private async cachedTeamAccess(
    args: Pick<OrdersListQuery, 'tenantId' | 'actor'>,
  ): Promise<{ stageIds: string[] | null; assignedUserId: string | null } | null> {
    if (!args.actor?.userId || args.actor.role === 'OWNER' || args.actor.role === 'TENANT_ADMIN') {
      return null
    }
    const key = TenantMetaCacheService.permissionsKey(args.tenantId, args.actor.userId)
    return this.metaCache.getOrSet(key, async () => {
      const teamRows = await this.prisma.workTeamMember.findMany({
        where: { userId: args.actor!.userId, team: { tenantId: args.tenantId } },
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
      return {
        stageIds: !access.stagesUnrestricted && access.stageView ? access.stageView : null,
        assignedUserId: access.viewAssignedOnly ? args.actor!.userId : null,
      }
    })
  }

  /**
   * Drawer / Résumé payload. Budget ≤3 Prisma round-trips for the order itself;
   * stock preview + phone stats + prepack + timeline counts run in the same parallel wave
   * so the client never waterfalls preview / phone-stats / prepack/orders.
   * Full Historique stays on GET /orders/:id/timeline (loaded only when that tab opens).
   */
  async getById(tenantId: string, id: string) {
    const row = await this.prisma.order.findFirst({
      where: { id, tenantId, ...liveOrderWhere() },
      select: {
        ...LIST_SELECT,
        deliveryFeeSource: true,
        returnFeeSource: true,
        relanceFeesSource: true,
        otherFeesSource: true,
        tariffVersionId: true,
        apiFetchedAt: true,
        costDiscrepancy: true,
        costDiscrepancyAmount: true,
        carrierDistrictFallback: true,
        attemptCount: true,
        callbackAt: true,
        unreachableAt: true,
        statusHistory: {
          where: { OR: [{ exitedAt: null }, { fromStatus: null }] },
          orderBy: { createdAt: 'asc' },
          select: {
            enteredAt: true,
            exitedAt: true,
            fromStatus: true,
            actorUserId: true,
            createdAt: true,
          },
        },
      },
    })
    if (!row) throw new NotFoundException('Commande introuvable')
    const { attemptCount, callbackAt, unreachableAt, ...rest } = row

    const rawDetailLines = (Array.isArray(rest.lines) ? rest.lines : []) as StoredOrderLine[]
    const packUnitVids = [
      ...new Set(rawDetailLines.map((l) => l.variantId).filter((vid): vid is string => Boolean(vid))),
    ]
    const phoneVariants = this.phoneVariants(rest.customerPhone)
    const since48h = new Date(Date.now() - 48 * 60 * 60 * 1000)
    const prepackSig = orderPrepackSignature(rawDetailLines)

    // Wave 2 — exactly 2 round-trips (extras CTE + drawer stock lite) → total ≤3 with order read.
    const [extras, stockPreview] = await Promise.all([
      this.drawerExtrasCte({
        tenantId,
        orderId: id,
        packUnitVids,
        phones: phoneVariants,
        since48h,
        prepackSig,
        warehouseId: rest.warehouseId ?? null,
      }),
      this.stock.previewOrderLinesDrawer(tenantId, rawDetailLines, {
        shippingGov: rest.shippingGov,
      }),
    ])

    const actorName = extras.actorName
    const packUnitsByVariant = extras.packUnitsByVariant
    const linesWithPackQty = rawDetailLines.map((l) => {
      if (Number(l.unitsPerItem) > 1) return l
      const fromQtyOffer = l.variantId ? packUnitsByVariant.get(l.variantId) : undefined
      if (fromQtyOffer && fromQtyOffer > 1) return { ...l, unitsPerItem: fromQtyOffer }
      return l
    })
    const detailBase = this.toDetailRow({ ...rest, lines: linesWithPackQty })

    const courierLabel =
      extras.manifest?.courierLabel?.trim() ||
      (extras.manifest?.courierUserId
        ? actorName.get(extras.manifest.courierUserId) ?? null
        : null)
    const manifest = extras.manifest
      ? {
          id: extras.manifest.id,
          code: extras.manifest.code,
          status: extras.manifest.status,
          createdAt: extras.manifest.createdAt,
          closedAt: extras.manifest.closedAt,
          validatedAt: extras.manifest.validatedAt,
          scannedAt: extras.manifest.scannedAt,
          courierLabel,
        }
      : null

    const currentStage = row.stageId ? row.stage : null
    const hasUndefinedKit = Boolean(extras.hasUndefinedKit)

    const confirmedHist = extras.confirmedHist
    const lastCallbackAttempt = extras.lastCallbackAttempt

    const statusHistoryOut = confirmedHist
      ? [
          {
            ...confirmedHist,
            actorName: confirmedHist.actorUserId
              ? actorName.get(confirmedHist.actorUserId) ?? null
              : null,
            fromStatusLabel: confirmedHist.fromStatus
              ? ORDER_STATUS_LABEL_FR[confirmedHist.fromStatus as OrderStatus] ??
                confirmedHist.fromStatus
              : null,
            toStatusLabel:
              ORDER_STATUS_LABEL_FR[confirmedHist.toStatus as OrderStatus] ?? confirmedHist.toStatus,
          },
        ]
      : []

    const confirmationAttemptsOut = lastCallbackAttempt
      ? [
          {
            ...lastCallbackAttempt,
            agentName: actorName.get(lastCallbackAttempt.agentUserId) || '',
          },
        ]
      : []

    return {
      ...detailBase,
      carrierStatus: {
        raw: extras.carrier?.rawStatus ?? null,
        status: extras.carrier?.status ?? null,
        stageId: currentStage?.id ?? null,
        stageName: currentStage?.name ?? null,
        stageNameI18n: currentStage ? sanitizeStageNameI18n(currentStage.nameI18n) : null,
        stageStatus: currentStage?.globalStatus ?? null,
        exchangeStatus: extras.exchangeReturn?.status ?? null,
        exchangeStatusLabel: extras.exchangeReturn?.label ?? null,
      },
      exchangeStatus: extras.exchangeReturn?.status ?? null,
      exchangeStatusLabel: extras.exchangeReturn?.label ?? null,
      attemptCount,
      callbackAt: callbackAt?.toISOString() ?? null,
      callbackScheduledByUserId: lastCallbackAttempt?.agentUserId ?? null,
      callbackScheduledByName: lastCallbackAttempt
        ? actorName.get(lastCallbackAttempt.agentUserId) ?? null
        : null,
      unreachableAt: unreachableAt?.toISOString() ?? null,
      allowedNextStatuses: allowedNextStatusesForOrder(row.status, row.holdResumeStatus),
      probableDuplicate: extras.probableDuplicate,
      hasUndefinedKit,
      /** Slim résumé only — full feed is GET /orders/:id/timeline. */
      statusHistory: statusHistoryOut,
      confirmationAttempts: confirmationAttemptsOut,
      manifest,
      stockMovements: [] as Array<unknown>,
      shipmentEvents: buildShipmentTimeline(
        { ...detailBase, statusHistory: statusHistoryOut },
        manifest,
      ),
      phoneStats: extras.phoneStats,
      stockPreview,
      prepack: extras.prepack,
      timelineCounts: extras.timelineCounts,
      origin: originFromLoaded(
        {
          id: row.id,
          source: row.source,
          isLead: row.isLead,
          leadImportBatchId: row.leadImportBatchId,
          createdAt: row.createdAt,
          boutique: row.boutique,
          connection: row.connection,
          leadImportBatch: row.leadImportBatch,
        },
        (row.statusHistory ?? []).find((h) => h.fromStatus == null) ?? null,
        new Map(
          [...actorName.entries()].map(([id, name]) => [id, name || null] as const),
        ),
      ),
        cancelMeta:
          row.status === OrderStatus.CANCELLED
            ? (await this.cancelMetaForOrders(tenantId, [row.id])).get(row.id) ?? null
            : null,
    }
  }

  private phoneVariants(phone: string | null | undefined): string[] {
    if (!phone) return []
    const digits = phoneSearchDigits(phone)
    if (!digits) return []
    const variants = new Set<string>()
    variants.add(digits)
    const normalized = normalizeTnPhone(phone)
    if (normalized) variants.add(normalized)
    if (digits.length === 8) variants.add(`+216${digits}`)
    if (digits.startsWith('216') && digits.length >= 11) {
      variants.add(`+${digits}`)
      variants.add(digits.slice(-8))
    }
    return [...variants].filter(Boolean)
  }

  /** Single CTE: phone stats, timeline counts, pack units, prepack, Intigo, résumé actors, duplicate, kits. */
  private async drawerExtrasCte(args: {
    tenantId: string
    orderId: string
    packUnitVids: string[]
    phones: string[]
    since48h: Date
    prepackSig: string | null
    warehouseId: string | null
  }) {
    const phones = args.phones.length ? args.phones : ['__none__']
    const vids = args.packUnitVids.length ? args.packUnitVids : ['__none__']
    const sig = args.prepackSig ?? '__none__'
    const [row] = await this.prisma.$queryRaw<
      Array<{
        phone_orders: number
        phone_delivered: number
        phone_returns: number
        tl_status: number
        tl_call: number
        tl_shipping: number
        tl_stock: number
        tl_note: number
        carrier_raw: string | null
        carrier_status: string | null
        exchange_raw: string | null
        exchange_label: string | null
        hist_id: string | null
        hist_from: string | null
        hist_to: string | null
        hist_actor: string | null
        hist_reason: string | null
        hist_reason_code: string | null
        hist_reason_params: unknown
        hist_at: Date | null
        att_id: string | null
        att_outcome: string | null
        att_reason: string | null
        att_callback: Date | null
        att_next: string | null
        att_agent: string | null
        att_handle: number | null
        att_at: Date | null
        man_id: string | null
        man_code: string | null
        man_status: string | null
        man_created: Date | null
        man_closed: Date | null
        man_validated: Date | null
        man_scanned: Date | null
        man_courier_label: string | null
        man_courier_user: string | null
        dup_id: string | null
        pack_units: Array<{ id: string; qty: number }> | null
        actors: Array<{ id: string; fullName: string | null; email: string | null }> | null
        undefined_kit: boolean
        pp_status: string | null
        pp_code: string | null
        pp_name: string | null
        pp_pack_qty: number | null
      }>
    >`
      WITH
      phone AS (
        SELECT
          COUNT(*)::int AS orders,
          COUNT(*) FILTER (
            WHERE o.status::text IN ('DELIVERED', 'PAID', 'PARTIALLY_DELIVERED')
          )::int AS delivered,
          COUNT(*) FILTER (
            WHERE o.status::text IN ('RETURNED', 'RETURN_IN_TRANSIT')
          )::int AS returns
        FROM "Order" o
        WHERE o."tenantId" = ${args.tenantId}
          AND o."customerPhone" = ANY(${phones}::text[])
      ),
      counts AS (
        SELECT
          (SELECT COUNT(*)::int FROM "OrderStatusHistory" WHERE "orderId" = ${args.orderId}) AS status,
          (SELECT COUNT(*)::int FROM "ConfirmationAttempt" WHERE "orderId" = ${args.orderId} AND "undoneAt" IS NULL) AS call,
          (SELECT COUNT(*)::int FROM "ShipmentEvent" WHERE "orderId" = ${args.orderId}) AS shipping,
          (SELECT COUNT(*)::int FROM "InventoryMovement" WHERE "orderId" = ${args.orderId}) AS stock,
          (SELECT COUNT(*)::int FROM "AuditLog"
            WHERE "entityType" = 'Order' AND "entityId" = ${args.orderId}
              AND "action" = 'order.timeline_note') AS note
      ),
      carrier AS (
        SELECT "rawStatus", status::text AS status
        FROM "ShipmentEvent"
        WHERE "orderId" = ${args.orderId} AND source IN ('shipper', 'intigo')
          AND "rawStatus" NOT LIKE 'exchange:%'
        ORDER BY "createdAt" DESC
        LIMIT 1
      ),
      exchange_ret AS (
        SELECT "rawStatus", message
        FROM "ShipmentEvent"
        WHERE "orderId" = ${args.orderId} AND source = 'intigo'
          AND "rawStatus" LIKE 'exchange:%'
        ORDER BY "createdAt" DESC
        LIMIT 1
      ),
      hist AS (
        SELECT id, "fromStatus"::text AS "fromStatus", "toStatus"::text AS "toStatus",
               "actorUserId", reason, "reasonCode", "reasonParams", "createdAt"
        FROM "OrderStatusHistory"
        WHERE "orderId" = ${args.orderId} AND "toStatus" = 'CONFIRMED'::"OrderStatus" AND "actorUserId" IS NOT NULL
        ORDER BY "createdAt" DESC
        LIMIT 1
      ),
      att AS (
        SELECT id, outcome::text AS outcome, reason, "callbackAt", "nextStatus"::text AS "nextStatus",
               "agentUserId", "handleTimeMs", "createdAt"
        FROM "ConfirmationAttempt"
        WHERE "orderId" = ${args.orderId} AND "undoneAt" IS NULL
        ORDER BY "createdAt" DESC
        LIMIT 1
      ),
      man AS (
        SELECT m.id, m.code, m.status::text AS status, m."createdAt", m."closedAt", m."validatedAt",
               i."scannedAt", m."courierLabel", m."courierUserId"
        FROM "ShippingManifestItem" i
        JOIN "ShippingManifest" m ON m.id = i."manifestId"
        WHERE i."orderId" = ${args.orderId} AND m."tenantId" = ${args.tenantId}
        ORDER BY i."scannedAt" DESC
        LIMIT 1
      ),
      dup AS (
        SELECT o.id FROM "Order" o
        WHERE o."tenantId" = ${args.tenantId}
          AND o.id <> ${args.orderId}
          AND o."customerPhone" = ANY(${phones}::text[])
          AND o."createdAt" >= ${args.since48h}
        LIMIT 1
      ),
      packs AS (
        SELECT COALESCE(json_agg(json_build_object('id', v.id, 'qty', bc.qty)), '[]'::json) AS rows
        FROM "Variant" v
        JOIN "BundleComponent" bc ON bc."bundleVariantId" = v.id
        WHERE v."tenantId" = ${args.tenantId}
          AND v.id = ANY(${vids}::text[])
          AND v."isQuantityOffer" = true
          AND bc.qty > 1
      ),
      actor_ids AS (
        SELECT DISTINCT uid FROM (
          SELECT "actorUserId" AS uid FROM hist WHERE "actorUserId" IS NOT NULL
          UNION ALL
          SELECT "agentUserId" FROM att WHERE "agentUserId" IS NOT NULL
          UNION ALL
          SELECT "courierUserId" FROM man WHERE "courierUserId" IS NOT NULL
          UNION ALL
          SELECT "actorUserId" FROM "OrderStatusHistory"
            WHERE "orderId" = ${args.orderId} AND "fromStatus" IS NULL AND "actorUserId" IS NOT NULL
          UNION ALL
          SELECT b."createdBy" FROM "Order" o
            JOIN "LeadImportBatch" b ON b.id = o."leadImportBatchId"
            WHERE o.id = ${args.orderId} AND o."tenantId" = ${args.tenantId}
        ) u
      ),
      actors AS (
        SELECT COALESCE(json_agg(json_build_object(
          'id', u.id, 'fullName', u."fullName", 'email', u.email
        )), '[]'::json) AS rows
        FROM "User" u
        WHERE u.id IN (SELECT uid FROM actor_ids)
      ),
      pp_alloc AS (
        SELECT a.status::text AS status, t.code, t.name,
          (SELECT CASE WHEN COUNT(*) = 1 THEN MAX(l.qty) ELSE NULL END
           FROM "WmsPackTemplateLine" l WHERE l."templateId" = t.id) AS pack_qty
        FROM "WmsPrepackAllocation" a
        JOIN "WmsPackTemplate" t ON t.id = a."templateId"
        WHERE a."tenantId" = ${args.tenantId} AND a."orderId" = ${args.orderId}
          AND a.status IN ('RESERVED'::"WmsPrepackAllocationStatus", 'USED'::"WmsPrepackAllocationStatus")
        ORDER BY a."reservedAt" DESC
        LIMIT 1
      ),
      pp_avail AS (
        SELECT t.code, t.name,
          (SELECT CASE WHEN COUNT(*) = 1 THEN MAX(l.qty) ELSE NULL END
           FROM "WmsPackTemplateLine" l WHERE l."templateId" = t.id) AS pack_qty
        FROM "WmsPackTemplate" t
        WHERE t."tenantId" = ${args.tenantId}
          AND t.signature = ${sig}
          AND (t.active = true OR EXISTS (
            SELECT 1 FROM "WmsPrepackStock" s WHERE s."templateId" = t.id AND s."qtyParcels" > 0
          ))
          AND EXISTS (
            SELECT 1 FROM "WmsPrepackStock" s
            WHERE s."templateId" = t.id
              AND (${args.warehouseId}::text IS NULL OR s."warehouseId" = ${args.warehouseId})
              AND (s."qtyParcels" - s."qtyReserved") > 0
          )
        LIMIT 1
      )
      SELECT
        COALESCE((SELECT orders FROM phone), 0) AS phone_orders,
        COALESCE((SELECT delivered FROM phone), 0) AS phone_delivered,
        COALESCE((SELECT returns FROM phone), 0) AS phone_returns,
        (SELECT status FROM counts) AS tl_status,
        (SELECT call FROM counts) AS tl_call,
        (SELECT shipping FROM counts) AS tl_shipping,
        (SELECT stock FROM counts) AS tl_stock,
        (SELECT note FROM counts) AS tl_note,
        (SELECT "rawStatus" FROM carrier) AS carrier_raw,
        (SELECT status FROM carrier) AS carrier_status,
        (SELECT "rawStatus" FROM exchange_ret) AS exchange_raw,
        (SELECT message FROM exchange_ret) AS exchange_label,
        (SELECT id FROM hist) AS hist_id,
        (SELECT "fromStatus" FROM hist) AS hist_from,
        (SELECT "toStatus" FROM hist) AS hist_to,
        (SELECT "actorUserId" FROM hist) AS hist_actor,
        (SELECT reason FROM hist) AS hist_reason,
        (SELECT "reasonCode" FROM hist) AS hist_reason_code,
        (SELECT "reasonParams" FROM hist) AS hist_reason_params,
        (SELECT "createdAt" FROM hist) AS hist_at,
        (SELECT id FROM att) AS att_id,
        (SELECT outcome FROM att) AS att_outcome,
        (SELECT reason FROM att) AS att_reason,
        (SELECT "callbackAt" FROM att) AS att_callback,
        (SELECT "nextStatus" FROM att) AS att_next,
        (SELECT "agentUserId" FROM att) AS att_agent,
        (SELECT "handleTimeMs" FROM att) AS att_handle,
        (SELECT "createdAt" FROM att) AS att_at,
        (SELECT id FROM man) AS man_id,
        (SELECT code FROM man) AS man_code,
        (SELECT status FROM man) AS man_status,
        (SELECT "createdAt" FROM man) AS man_created,
        (SELECT "closedAt" FROM man) AS man_closed,
        (SELECT "validatedAt" FROM man) AS man_validated,
        (SELECT "scannedAt" FROM man) AS man_scanned,
        (SELECT "courierLabel" FROM man) AS man_courier_label,
        (SELECT "courierUserId" FROM man) AS man_courier_user,
        (SELECT id FROM dup) AS dup_id,
        (SELECT rows FROM packs)::json AS pack_units,
        (SELECT rows FROM actors)::json AS actors,
        EXISTS (
          SELECT 1
          FROM "Order" o
          CROSS JOIN LATERAL jsonb_array_elements(COALESCE(o.lines, '[]'::jsonb)) l
          JOIN "Variant" v ON v.id = l->>'variantId' AND v."tenantId" = o."tenantId"
          JOIN "Product" p ON p.id = v."productId"
          WHERE o.id = ${args.orderId}
            AND o."tenantId" = ${args.tenantId}
            AND COALESCE(l->>'lineType', 'PRODUCT') <> 'CUSTOM'
            AND NOT (
              COALESCE((l->>'isBundle')::boolean, false)
              AND jsonb_typeof(l->'bundleComponents') = 'array'
              AND jsonb_array_length(l->'bundleComponents') > 0
            )
            AND v."isQuantityOffer" = false
            AND v."kitIgnoredAt" IS NULL
            AND NOT EXISTS (SELECT 1 FROM "BundleComponent" bc WHERE bc."bundleVariantId" = v.id)
            AND (
              v."isBundle" = true
              OR v."kitPendingShopify" = true
              OR (COALESCE(p.title, '') || ' ' || COALESCE(v.title, '')) ~* '(\\+|&|\\ycoffret\\y|\\ykit\\y|\\ybundle\\y|\\ypack\\s+mixte\\y)'
            )
        ) AS undefined_kit,
        COALESCE((SELECT status FROM pp_alloc), CASE WHEN EXISTS (SELECT 1 FROM pp_avail) THEN 'AVAILABLE' ELSE NULL END) AS pp_status,
        COALESCE((SELECT code FROM pp_alloc), (SELECT code FROM pp_avail)) AS pp_code,
        COALESCE((SELECT name FROM pp_alloc), (SELECT name FROM pp_avail)) AS pp_name,
        COALESCE((SELECT pack_qty FROM pp_alloc), (SELECT pack_qty FROM pp_avail)) AS pp_pack_qty
    `

    const packUnitsByVariant = new Map<string, number>()
    for (const p of row?.pack_units ?? []) {
      if (p.qty > 1) packUnitsByVariant.set(p.id, p.qty)
    }
    const actorName = new Map<string, string>()
    for (const a of row?.actors ?? []) {
      actorName.set(a.id, a.fullName?.trim() || a.email || '')
    }
    const tlStatus = row?.tl_status ?? 0
    const tlCall = row?.tl_call ?? 0
    const tlShipping = row?.tl_shipping ?? 0
    const tlStock = row?.tl_stock ?? 0
    const tlNote = row?.tl_note ?? 0

    return {
      phoneStats: {
        orders: row?.phone_orders ?? 0,
        delivered: row?.phone_delivered ?? 0,
        returns: row?.phone_returns ?? 0,
      },
      timelineCounts: {
        all: tlStatus + tlCall + tlShipping + tlStock + tlNote,
        status: tlStatus,
        call: tlCall,
        shipping: tlShipping,
        stock: tlStock,
        note: tlNote,
      },
      carrier: row?.carrier_raw
        ? { rawStatus: row.carrier_raw, status: row.carrier_status }
        : row?.carrier_status
          ? { rawStatus: null, status: row.carrier_status }
          : null,
      exchangeReturn: row?.exchange_raw
        ? {
            status: Number(String(row.exchange_raw).replace(/^exchange:/, '')) || null,
            label: row.exchange_label,
          }
        : null,
      confirmedHist: row?.hist_id
        ? {
            id: row.hist_id,
            fromStatus: row.hist_from as OrderStatus | null,
            toStatus: row.hist_to as OrderStatus,
            actorUserId: row.hist_actor,
            reason: row.hist_reason,
            reasonCode: row.hist_reason_code,
            reasonParams: row.hist_reason_params as Record<string, string | number> | null,
            createdAt: row.hist_at!.toISOString(),
          }
        : null,
      lastCallbackAttempt: row?.att_id && row.att_agent
        ? {
            id: row.att_id,
            outcome: row.att_outcome!,
            reason: row.att_reason,
            callbackAt: row.att_callback?.toISOString() ?? null,
            nextStatus: row.att_next as OrderStatus | null,
            agentUserId: row.att_agent,
            handleTimeMs: row.att_handle,
            createdAt: row.att_at!.toISOString(),
          }
        : null,
      manifest: row?.man_id
        ? {
            id: row.man_id,
            code: row.man_code!,
            status: row.man_status!,
            createdAt: row.man_created!.toISOString(),
            closedAt: row.man_closed?.toISOString() ?? null,
            validatedAt: row.man_validated?.toISOString() ?? null,
            scannedAt: row.man_scanned!.toISOString(),
            courierLabel: row.man_courier_label,
            courierUserId: row.man_courier_user,
          }
        : null,
      probableDuplicate: Boolean(row?.dup_id),
      packUnitsByVariant,
      actorName,
      hasUndefinedKit: Boolean(row?.undefined_kit),
      prepack:
        row?.pp_status && row.pp_name
          ? {
              status: row.pp_status as 'RESERVED' | 'USED' | 'AVAILABLE',
              code: row.pp_code ?? undefined,
              name: row.pp_name,
              packQty: row.pp_pack_qty,
            }
          : null,
    }
  }

  /** One round-trip for Historique tab badge counts (no full timeline build). */
  private async timelineCountsLite(orderId: string) {
    const [row] = await this.prisma.$queryRaw<
      Array<{ status: number; call: number; shipping: number; stock: number; note: number }>
    >`
      SELECT
        (SELECT COUNT(*)::int FROM "OrderStatusHistory" WHERE "orderId" = ${orderId}) AS status,
        (SELECT COUNT(*)::int FROM "ConfirmationAttempt" WHERE "orderId" = ${orderId} AND "undoneAt" IS NULL) AS call,
        (SELECT COUNT(*)::int FROM "ShipmentEvent" WHERE "orderId" = ${orderId}) AS shipping,
        (SELECT COUNT(*)::int FROM "InventoryMovement" WHERE "orderId" = ${orderId}) AS stock,
          (SELECT COUNT(*)::int FROM "AuditLog"
            WHERE "entityType" = 'Order' AND "entityId" = ${orderId}
              AND "action" = 'order.timeline_note') AS note
    `
    const status = row?.status ?? 0
    const call = row?.call ?? 0
    const shipping = row?.shipping ?? 0
    const stock = row?.stock ?? 0
    const note = row?.note ?? 0
    return {
      all: status + call + shipping + stock + note,
      status,
      call,
      shipping,
      stock,
      note,
    }
  }

  /**
   * Unified Historique feed (status + calls + shipping + stock + notes).
   * Budget ≤3 — single CTE for order header + all feeds + actors + notes.
   * Does NOT call getById (drawer résumé is separate).
   */
  async getTimeline(
    tenantId: string,
    orderId: string,
    opts: { cursor?: string | null; take?: number; filter?: TimelineFilter } = {},
  ) {
    type TlBundle = {
      ord_id: string | null
      ord_status: string | null
      ord_created: Date | null
      ord_label: Date | null
      ord_synced: Date | null
      ord_tracking: string | null
      hist: Array<{
        id: string
        fromStatus: string | null
        toStatus: string
        actorUserId: string | null
        reason: string | null
        reasonCode: string | null
        reasonParams: unknown
        createdAt: string
      }>
      attempts: Array<{
        id: string
        outcome: string
        reason: string | null
        callbackAt: string | null
        nextStatus: string | null
        agentUserId: string
        handleTimeMs: number | null
        createdAt: string
      }>
      movements: Array<{
        id: string
        type: string
        qty: number
        actorUserId: string | null
        createdAt: string
        warehouse: { id: string; name: string; code: string | null } | null
        variant: { id: string; sku: string | null; title: string } | null
      }>
      carrierEvents: Array<{
        createdAt: string
        message: string | null
        rawStatus: string | null
        status: string | null
      }>
      man: {
        id: string
        code: string
        status: string
        createdAt: string
        closedAt: string | null
        validatedAt: string | null
        scannedAt: string
        courierLabel: string | null
        courierUserId: string | null
      } | null
      actors: Array<{ id: string; fullName: string | null; email: string | null }>
      activity: Array<{
        id: string
        occurredAt: string
        action: string
        actorUserId: string | null
        actorName: string | null
        description: string
        summaryKey: string | null
        summaryParams: unknown
        metadata: unknown
      }>
    }

    const [bundle] = await this.prisma.$queryRaw<Array<TlBundle>>`
      WITH
      ord AS (
        SELECT id, status::text AS status, "createdAt", "labelPrintedAt", "shipmentSyncedAt", "trackingNumber"
        FROM "Order" WHERE id = ${orderId} AND "tenantId" = ${tenantId}
          AND NOT (COALESCE(tags, ARRAY[]::text[]) @> ARRAY['import_cancelled']::text[])
      ),
      hist AS (
        SELECT COALESCE(json_agg(json_build_object(
          'id', h.id, 'fromStatus', h."fromStatus"::text, 'toStatus', h."toStatus"::text,
          'actorUserId', h."actorUserId", 'reason', h.reason, 'reasonCode', h."reasonCode",
          'reasonParams', h."reasonParams", 'createdAt', h."createdAt"
        ) ORDER BY h."createdAt" DESC), '[]'::json) AS rows
        FROM (
          SELECT * FROM "OrderStatusHistory" WHERE "orderId" = ${orderId}
          ORDER BY "createdAt" DESC LIMIT 50
        ) h
      ),
      attempts AS (
        SELECT COALESCE(json_agg(json_build_object(
          'id', a.id, 'outcome', a.outcome::text, 'reason', a.reason,
          'callbackAt', a."callbackAt", 'nextStatus', a."nextStatus"::text,
          'agentUserId', a."agentUserId", 'handleTimeMs', a."handleTimeMs", 'createdAt', a."createdAt"
        ) ORDER BY a."createdAt" DESC), '[]'::json) AS rows
        FROM (
          SELECT * FROM "ConfirmationAttempt"
          WHERE "orderId" = ${orderId} AND "undoneAt" IS NULL
          ORDER BY "createdAt" DESC LIMIT 50
        ) a
      ),
      movements AS (
        SELECT COALESCE(json_agg(json_build_object(
          'id', m.id, 'type', m.type::text, 'qty', m.qty, 'actorUserId', m."actorUserId",
          'createdAt', m."createdAt",
          'warehouse', CASE WHEN w.id IS NULL THEN NULL ELSE json_build_object('id', w.id, 'name', w.name, 'code', w.code) END,
          'variant', CASE WHEN v.id IS NULL THEN NULL ELSE json_build_object('id', v.id, 'sku', v.sku, 'title', v.title) END
        ) ORDER BY m."createdAt" DESC), '[]'::json) AS rows
        FROM (
          SELECT * FROM "InventoryMovement"
          WHERE "tenantId" = ${tenantId} AND "orderId" = ${orderId}
          ORDER BY "createdAt" DESC LIMIT 50
        ) m
        LEFT JOIN "Warehouse" w ON w.id = m."warehouseId"
        LEFT JOIN "Variant" v ON v.id = m."variantId"
      ),
      carrier_ev AS (
        SELECT COALESCE(json_agg(json_build_object(
          'createdAt', e."createdAt", 'message', e.message, 'rawStatus', e."rawStatus", 'status', e.status::text
        ) ORDER BY e."createdAt" DESC), '[]'::json) AS rows
        FROM (
          SELECT * FROM "ShipmentEvent" WHERE "orderId" = ${orderId}
          ORDER BY "createdAt" DESC LIMIT 30
        ) e
      ),
      man AS (
        SELECT json_build_object(
          'id', m.id, 'code', m.code, 'status', m.status::text,
          'createdAt', m."createdAt", 'closedAt', m."closedAt", 'validatedAt', m."validatedAt",
          'scannedAt', i."scannedAt", 'courierLabel', m."courierLabel", 'courierUserId', m."courierUserId"
        ) AS row
        FROM "ShippingManifestItem" i
        JOIN "ShippingManifest" m ON m.id = i."manifestId"
        WHERE i."orderId" = ${orderId} AND m."tenantId" = ${tenantId}
        ORDER BY i."scannedAt" DESC
        LIMIT 1
      ),
      activity AS (
        SELECT COALESCE(json_agg(json_build_object(
          'id', al.id, 'occurredAt', al."occurredAt", 'action', al.action,
          'actorUserId', al."actorUserId", 'actorName', al."actorName",
          'description', al.description, 'summaryKey', al."summaryKey",
          'summaryParams', al."summaryParams", 'metadata', al.metadata
        ) ORDER BY al."occurredAt" DESC, al.id DESC), '[]'::json) AS rows
        FROM (
          SELECT * FROM "AuditLog"
          WHERE "tenantId" = ${tenantId}
            AND "entityType" = 'Order' AND "entityId" = ${orderId}
            AND action IN ('order.timeline_note', 'order.status_changed')
          ORDER BY "occurredAt" DESC, id DESC
          LIMIT 100
        ) al
      ),
      actor_ids AS (
        SELECT DISTINCT uid FROM (
          SELECT (h->>'actorUserId') AS uid FROM hist, LATERAL json_array_elements(hist.rows) h
          UNION ALL
          SELECT (a->>'agentUserId') FROM attempts, LATERAL json_array_elements(attempts.rows) a
          UNION ALL
          SELECT (m->>'actorUserId') FROM movements, LATERAL json_array_elements(movements.rows) m
          UNION ALL
          SELECT (man.row->>'courierUserId') FROM man WHERE man.row IS NOT NULL
          UNION ALL
          SELECT (al->>'actorUserId') FROM activity, LATERAL json_array_elements(activity.rows) al
        ) u WHERE uid IS NOT NULL AND uid <> ''
      ),
      actors AS (
        SELECT COALESCE(json_agg(json_build_object(
          'id', u.id, 'fullName', u."fullName", 'email', u.email
        )), '[]'::json) AS rows
        FROM "User" u WHERE u.id IN (SELECT uid FROM actor_ids)
      )
      SELECT
        (SELECT id FROM ord) AS ord_id,
        (SELECT status FROM ord) AS ord_status,
        (SELECT "createdAt" FROM ord) AS ord_created,
        (SELECT "labelPrintedAt" FROM ord) AS ord_label,
        (SELECT "shipmentSyncedAt" FROM ord) AS ord_synced,
        (SELECT "trackingNumber" FROM ord) AS ord_tracking,
        (SELECT rows FROM hist)::json AS hist,
        (SELECT rows FROM attempts)::json AS attempts,
        (SELECT rows FROM movements)::json AS movements,
        (SELECT rows FROM carrier_ev)::json AS "carrierEvents",
        (SELECT row FROM man)::json AS man,
        (SELECT rows FROM actors)::json AS actors,
        (SELECT rows FROM activity)::json AS activity
    `

    if (!bundle?.ord_id) throw new NotFoundException('Commande introuvable')

    const order = {
      id: bundle.ord_id,
      status: bundle.ord_status as OrderStatus,
      createdAt: bundle.ord_created!,
      labelPrintedAt: bundle.ord_label,
      shipmentSyncedAt: bundle.ord_synced,
      trackingNumber: bundle.ord_tracking,
    }

    const actorName = new Map(
      (bundle.actors ?? []).map((a) => [a.id, a.fullName?.trim() || a.email || '']),
    )
    const man = bundle.man
    const courierLabel =
      man?.courierLabel?.trim() ||
      (man?.courierUserId ? actorName.get(man.courierUserId) ?? null : null)
    const manifest = man
      ? {
          id: man.id,
          code: man.code,
          status: man.status,
          createdAt: typeof man.createdAt === 'string' ? man.createdAt : new Date(man.createdAt).toISOString(),
          closedAt: man.closedAt
            ? typeof man.closedAt === 'string'
              ? man.closedAt
              : new Date(man.closedAt).toISOString()
            : null,
          validatedAt: man.validatedAt
            ? typeof man.validatedAt === 'string'
              ? man.validatedAt
              : new Date(man.validatedAt).toISOString()
            : null,
          scannedAt:
            typeof man.scannedAt === 'string' ? man.scannedAt : new Date(man.scannedAt).toISOString(),
          courierLabel,
        }
      : null

    const toIso = (v: string | Date) => (typeof v === 'string' ? v : new Date(v).toISOString())

    const histRows = [...(bundle.hist ?? [])]
    if (!histRows.some((h) => !h.fromStatus)) {
      const created = await this.prisma.orderStatusHistory.findFirst({
        where: { orderId, fromStatus: null },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          fromStatus: true,
          toStatus: true,
          actorUserId: true,
          reason: true,
          reasonCode: true,
          reasonParams: true,
          createdAt: true,
        },
      })
      if (created) {
        histRows.push({
          id: created.id,
          fromStatus: created.fromStatus,
          toStatus: created.toStatus,
          actorUserId: created.actorUserId,
          reason: created.reason,
          reasonCode: created.reasonCode,
          reasonParams: created.reasonParams,
          createdAt: created.createdAt.toISOString(),
        } as (typeof histRows)[number])
        if (created.actorUserId && !actorName.has(created.actorUserId)) {
          const names = await this.actorNames(tenantId, [created.actorUserId])
          const name = names.get(created.actorUserId)
          if (name) actorName.set(created.actorUserId, name)
        }
      }
    }

    const statusHistoryOut = histRows.map((h) => ({
      id: h.id,
      fromStatus: h.fromStatus as OrderStatus | null,
      toStatus: h.toStatus as OrderStatus,
      actorUserId: h.actorUserId,
      actorName: h.actorUserId ? actorName.get(h.actorUserId) ?? null : null,
      reason: h.reason,
      reasonCode: h.reasonCode ?? null,
      reasonParams: h.reasonParams ?? null,
      createdAt: toIso(h.createdAt),
    }))

    const attempts = (bundle.attempts ?? []).map((a) => ({
      id: a.id,
      outcome: a.outcome,
      reason: a.reason,
      callbackAt: a.callbackAt ? toIso(a.callbackAt) : null,
      nextStatus: a.nextStatus as OrderStatus | null,
      agentUserId: a.agentUserId,
      agentName: actorName.get(a.agentUserId) || '',
      handleTimeMs: a.handleTimeMs ?? null,
      createdAt: toIso(a.createdAt),
    }))
    const chronological = [...attempts].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    )
    const indexById = new Map(chronological.map((a, i) => [a.id, i + 1]))

    const activityNotes: Array<{
      id: string
      occurredAt: string
      action: string
      actorUserId: string | null
      actorName: string | null
      description: string
      summaryKey: string | null
      summaryParams: Record<string, unknown> | null
      metadata?: unknown
    }> = []
    const activityStatus: typeof activityNotes = []
    for (const row of bundle.activity ?? []) {
      const mapped = {
        id: row.id,
        occurredAt: toIso(row.occurredAt),
        action: row.action,
        actorUserId: row.actorUserId,
        actorName: row.actorName?.trim() || (row.actorUserId ? actorName.get(row.actorUserId) ?? null : null),
        description: row.description,
        summaryKey: row.summaryKey,
        summaryParams: (row.summaryParams as Record<string, unknown> | null) ?? null,
        metadata: row.metadata,
      }
      if (row.action === 'order.timeline_note') activityNotes.push(mapped)
      else if (row.action === 'order.status_changed') activityStatus.push(mapped)
    }

    const carrierEvents = bundle.carrierEvents ?? []
    const movements = (bundle.movements ?? []).map((m) => ({
      ...m,
      createdAt: toIso(m.createdAt),
    }))

    const detailLite = {
      id: order.id,
      status: order.status,
      createdAt: order.createdAt.toISOString(),
      labelPrintedAt: order.labelPrintedAt?.toISOString() ?? null,
      shipmentSyncedAt: order.shipmentSyncedAt?.toISOString() ?? null,
      trackingNumber: order.trackingNumber,
      statusHistory: statusHistoryOut,
    }
    const shipmentEvents = [
      ...buildShipmentTimeline(detailLite, manifest),
      ...carrierEvents.map(
        (ev): ShipmentTimelineEvent => ({
          at: toIso(ev.createdAt),
          kind: 'carrier_event',
          label: ev.message || ev.rawStatus || '',
          detail: ev.rawStatus,
        }),
      ),
    ]

    const originOrder = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId, ...liveOrderWhere() },
      select: {
        id: true,
        source: true,
        isLead: true,
        leadImportBatchId: true,
        createdAt: true,
        boutique: { select: { name: true } },
        connection: { select: { name: true, provider: true } },
        leadImportBatch: { select: { id: true, label: true, createdBy: true, createdAt: true } },
      },
    })
    const origin = originOrder
      ? ((await originsForOrders(this.prisma, tenantId, [originOrder])).get(orderId) ?? null)
      : null

    const merged = buildOrderTimelineItems({
      statusHistory: statusHistoryOut,
      confirmationAttempts: attempts.map((a) => ({
        ...a,
        attemptIndex: indexById.get(a.id) ?? null,
      })),
      stockMovements: movements.map((m) => ({
        id: m.id,
        type: m.type,
        qty: m.qty,
        actorUserId: m.actorUserId,
        actorName: m.actorUserId ? actorName.get(m.actorUserId) ?? null : null,
        createdAt: m.createdAt,
        warehouse: m.warehouse,
        variant: m.variant,
      })),
      shipmentEvents: shipmentEvents.map((e) => ({
        at: e.at,
        kind: e.kind,
        label: e.label,
        detail: e.detail ?? null,
        status: e.status,
        code: e.code,
        count: e.count,
        tracking: e.tracking,
      })),
      activityNotes,
      activityStatus,
    })

    if (!merged.some((item) => item.kind === 'status_change' && !item.fromStatus)) {
      const at = origin?.at ?? (order.createdAt instanceof Date ? order.createdAt.toISOString() : String(order.createdAt))
      merged.push({
        id: `created:${order.id}`,
        at,
        filter: 'status',
        kind: 'status_change',
        icon: 'status',
        actorName: origin?.actorName ?? null,
        actorUserId: null,
        summaryKey: 'orderDrawer.timeline.originManual',
        summaryParams: { name: origin?.actorName ?? '', when: at },
        fallback: origin?.actorName ? `Créée par ${origin.actorName}` : 'Créée',
        fromStatus: null,
        toStatus: 'PENDING',
      })
    }

    if (origin) {
      const created = merged.find((item) => item.kind === 'status_change' && !item.fromStatus)
      if (created) {
        const name = origin.actorName ?? ''
        const shop = origin.shopName?.trim() || ''
        if (origin.kind === 'lead') {
          created.summaryKey = 'orderDrawer.timeline.originLead'
          created.summaryParams = {
            name,
            campaign: origin.campaignLabel ?? '',
            when: origin.at,
          }
          created.fallback = name
            ? `Lead importé par ${name} · campagne « ${origin.campaignLabel ?? ''} »`
            : `Lead importé · campagne « ${origin.campaignLabel ?? ''} »`
        } else if (origin.kind === 'shopify') {
          created.summaryKey = 'orderDrawer.timeline.originShopify'
          created.summaryParams = { shop, when: origin.at }
          created.fallback = shop ? `Shopify · ${shop}` : 'Shopify'
        } else if (origin.kind === 'channel') {
          created.summaryKey = 'orderDrawer.timeline.originChannel'
          created.summaryParams = { shop, when: origin.at }
          created.fallback = shop || 'Canal'
        } else {
          created.summaryKey = 'orderDrawer.timeline.originManual'
          created.summaryParams = { name, when: origin.at }
          created.fallback = name ? `Créée par ${name}` : 'Créée'
        }
        created.actorName = origin.actorName
        created.at = origin.at || created.at
      }
    }

    const counts = countTimelineFilters(merged)
    const filter = opts.filter ?? 'all'
    const filtered = filterTimelineItems(merged, filter)
    const page = paginateTimeline(filtered, { cursor: opts.cursor, take: opts.take ?? 30 })

    return {
      items: page.items,
      nextCursor: page.nextCursor,
      counts,
      filter,
      take: opts.take ?? 30,
    }
  }

  async addTimelineNote(args: {
    tenantId: string
    orderId: string
    body: string
    actorUserId: string
    actorName?: string | null
    actorRole?: string | null
    ip?: string | null
    userAgent?: string | null
  }) {
    const text = args.body.trim()
    if (!text) throw new BadRequestException(apiMessage('common.required', { field: 'body' }))
    if (text.length > 2000) {
      throw new BadRequestException(apiMessage('common.invalid', { field: 'body' }))
    }
    const order = await this.prisma.order.findFirst({
      where: { id: args.orderId, tenantId: args.tenantId },
      select: { id: true, externalNumber: true },
    })
    if (!order) throw new NotFoundException('Commande introuvable')
    if (!this.activity) {
      throw new BadRequestException('Journal d’activité indisponible')
    }
    let actorName = args.actorName ?? null
    if (!actorName) {
      const u = await this.prisma.user.findUnique({
        where: { id: args.actorUserId },
        select: { fullName: true, email: true },
      })
      actorName = u?.fullName?.trim() || u?.email || null
    }
    await this.activity.record({
      tenantId: args.tenantId,
      action: 'order.timeline_note',
      actorUserId: args.actorUserId,
      actorName,
      actorRole: args.actorRole ?? null,
      entityType: 'Order',
      entityId: order.id,
      entityRef: order.externalNumber,
      category: 'orders',
      summaryKey: 'activity.action.order.timeline_note',
      summaryParams: { body: text },
      description: text,
      metadata: { body: text },
      ip: args.ip,
      userAgent: args.userAgent,
      method: 'POST',
      path: `/orders/${order.id}/timeline/notes`,
    })
    return this.getTimeline(args.tenantId, args.orderId, { take: 30, filter: 'all' })
  }

  async updateStatus(args: {
    tenantId: string
    id: string
    toStatus: OrderStatus
    actorUserId: string
    actorRole?: MembershipRole | null
    codAmount?: number
    codReference?: string
    reason?: string
    source?: TransitionSource
    returnDecisions?: ReturnLineDecision[]
    /** ISO callback when postponing (Reporter sheet). */
    callbackAt?: string | null
    paymentMethod?: string
  }) {
    const result = await perfStep('status.transition', () => this.transitions.transition(args.id, args.toStatus, {
      tenantId: args.tenantId,
      actorUserId: args.actorUserId,
      actorRole: args.actorRole ?? null,
      codCollection:
        args.codAmount != null && args.codReference
          ? { amount: args.codAmount, reference: args.codReference }
          : undefined,
      reason: args.reason,
      source: args.source ?? 'table',
      returnDecisions: args.returnDecisions,
      callbackAt: args.callbackAt,
      cancelReason: parseCancelReason(args.reason),
    }))
    if (args.toStatus === OrderStatus.PAID && args.paymentMethod?.trim()) {
      await this.prisma.order.updateMany({
        where: { id: args.id, tenantId: args.tenantId },
        data: { paymentMethod: args.paymentMethod.trim() },
      })
    }
    const updated = await perfStep('status.reload', () => this.prisma.order.findFirstOrThrow({
      where: { id: result.orderId, tenantId: args.tenantId },
      select: LIST_SELECT,
    }))
    return {
      ...this.toListRow(updated),
      allowedNextStatuses: allowedNextStatusesForOrder(updated.status, updated.holdResumeStatus),
      shortages: result.shortages ?? null,
      appliedStatus: result.appliedStatus,
    }
  }

  /**
   * Same transition as `updateStatus` for many orders, without the per-order list reload.
   * Bounded concurrency keeps one request from draining the pool; lock/pool conflicts
   * are retried one at a time.
   */
  async bulkUpdateStatus(args: {
    tenantId: string
    ids: string[]
    toStatus: OrderStatus
    actorUserId: string
    actorRole?: MembershipRole | null
    reason?: string
    /** Shared callback for bulk POSTPONED (Reporter sheet once for the batch). */
    callbackAt?: string | null
  }): Promise<{ results: BulkStatusResult[]; ok: number; failed: number }> {
    const ids = [...new Set(args.ids.filter((id) => typeof id === 'string' && id))]
    if (!ids.length) throw new BadRequestException(apiMessage('shipping.noOrder'))
    if (ids.length > BULK_STATUS_MAX) {
      throw new BadRequestException(apiMessage('common.tooManyItems', { max: BULK_STATUS_MAX }))
    }
    const stockSettings = await this.stock.getSettings(args.tenantId)
    const runOne = async (id: string): Promise<BulkStatusResult> => {
      try {
        const res = await this.transitions.transition(id, args.toStatus, {
          tenantId: args.tenantId,
          actorUserId: args.actorUserId,
          actorRole: args.actorRole ?? null,
          reason: args.reason,
          source: 'bulk',
          stockSettings,
          callbackAt: args.callbackAt,
          cancelReason: parseCancelReason(args.reason),
        })
        return {
          id,
          ok: true,
          fromStatus: res.fromStatus,
          appliedStatus: res.appliedStatus,
          shortages: res.shortages?.length ? res.shortages.length : 0,
        }
      } catch (err) {
        return { id, ok: false, transient: isTransientTxError(err), ...apiReasonFromError(err) }
      }
    }
    const results = await perfStep('bulkStatus.transitions', () =>
      mapLimit(ids, REQUEST_DB_CONCURRENCY, runOne),
    )
    for (const [i, r] of results.entries()) {
      if (!r.ok && r.transient) results[i] = await perfStep('bulkStatus.retry', () => runOne(r.id))
    }
    const okCount = results.filter((r) => r.ok).length
    return {
      results: results.map((r) => (r.ok ? r : { ...r, transient: undefined })),
      ok: okCount,
      failed: results.length - okCount,
    }
  }

  async createManual(
    tenantId: string,
    actorUserId: string,
    body: {
      customerName: string
      customerPhone: string
      isFree?: boolean
      freeReason?: string
      freeReasonNote?: string
      customerShippingWaived?: boolean
      skipConfirmation?: boolean
      actorRole?: MembershipRole | null
      customerPhone2?: string
      customerEmail?: string
      shippingCity?: string
      shippingAddress?: string
      shippingGov?: string
      shippingLocality?: string
      shippingLandmark?: string
      shippingZip?: string
      shippingNotes?: string
      deliveryNote?: string
      currency?: string
      /** Ignored when `computeTotal`: lines (catalog price − offer %) + delivery fee. */
      total?: number
      computeTotal?: boolean
      shippingFee?: number
      isCod?: boolean
      paymentMethod?: string
      salesChannelId?: string
      /** Store to attach the order to when no channel is chosen. */
      boutiqueId?: string
      lines: Array<{
        title: string
        quantity: number
        unitPrice: number
        /** Offer discount of the line (% of its gross value); checked against the variant's offers. */
        discountPct?: number
        variantTitle?: string
        variantId?: string
        sku?: string
        imageUrl?: string
      }>
    },
  ) {
    const name = cleanCustomerName(body.customerName)
    const phone = normalizeTnPhone(body.customerPhone)
    if (!name) throw new BadRequestException('customerName requis')
    if (!phone) throw new BadRequestException('customerPhone requis')
    if (!Array.isArray(body.lines) || body.lines.length === 0) {
      throw new BadRequestException('Au moins une ligne produit est requise')
    }
    // « Créer une commande »: gouvernorat + délégation of that gouvernorat are mandatory (same rule as confirming).
    assertZoneComplete({ shippingGov: body.shippingGov, shippingCity: body.shippingCity }, 'orders.zoneRequired')
    const details = addressDetailsPatch(body)

    const manager = body.actorRole === MembershipRole.OWNER || body.actorRole === MembershipRole.TENANT_ADMIN
    const isFree = body.isFree === true
    const skipConfirmation = body.skipConfirmation === true
    if (isFree && !manager) throw new ForbiddenException(apiMessage('orders.freeOwnerOnly'))
    if (skipConfirmation && !manager) throw new ForbiddenException(apiMessage('orders.skipConfirmOwnerOnly'))
    const freeReason = isFree ? this.normalizeFreeReason(body.freeReason, body.freeReasonNote) : null
    const shippingWaived = isFree || body.customerShippingWaived === true

    const computeTotal = body.computeTotal === true
    const offerSpecs = computeTotal ? await this.offerSpecsFor(tenantId, body.lines) : null
    const lines: StoredOrderLine[] = []
    let linesNet = 0
    for (const l of body.lines) {
      const quantity = Math.max(1, Number(l.quantity) || 1)
      let unitPrice = Number(l.unitPrice) || 0
      let discountPct = computeTotal ? clampDiscountPct(l.discountPct) : 0
      const title = String(l.title || 'Article').trim()
      if (l.variantId) {
        const variant = await this.prisma.variant.findFirst({
          where: { id: l.variantId, tenantId },
          select: {
            id: true,
            sku: true,
            title: true,
            imageUrl: true,
            price: true,
            requiresShipping: true,
            product: { select: { title: true, imageUrl: true } },
          },
        })
        if (!variant) throw new BadRequestException(`Variante introuvable: ${l.variantId}`)
        if (computeTotal && offerSpecs) {
          // Catalog price and the variant's own offer for that many units: the client never sets the price.
          unitPrice = Number(variant.price ?? unitPrice) || 0
          const view = offerSpecs.get(variant.id)
          const spec = view?.offers.find((o) => o.units === quantity)
          discountPct = spec ? computeOffer(unitPrice, spec).discountPct : 0
        }
        linesNet += lineGross({ quantity, unitPrice }) - lineDiscountAmount({ quantity, unitPrice }, discountPct)
        const catalogTitle =
          variant.product.title + (variant.title ? ` — ${variant.title}` : '')
        lines.push({
          title: catalogTitle || title,
          variantTitle: l.variantTitle?.trim() || variant.title || undefined,
          quantity,
          unitPrice: isFree ? 0 : unitPrice,
          ...(isFree ? { originalUnitPrice: unitPrice } : {}),
          ...(computeTotal && !isFree ? { channelDiscountPct: discountPct } : {}),
          sku: variant.sku ?? l.sku,
          variantId: variant.id,
          mappingStatus: 'MAPPED',
          lineType: 'PRODUCT',
          requiresShipping: variant.requiresShipping,
          imageUrl: variant.imageUrl || variant.product.imageUrl || l.imageUrl,
          catalogTitle,
          catalogImageUrl: variant.imageUrl || variant.product.imageUrl || undefined,
        } as StoredOrderLine & { catalogTitle?: string; catalogImageUrl?: string })
        } else {
        linesNet += lineGross({ quantity, unitPrice }) - lineDiscountAmount({ quantity, unitPrice }, discountPct)
        lines.push({
          title,
          variantTitle: l.variantTitle?.trim() || undefined,
          quantity,
          unitPrice: isFree ? 0 : unitPrice,
          ...(isFree ? { originalUnitPrice: unitPrice } : {}),
          ...(computeTotal && !isFree ? { channelDiscountPct: discountPct } : {}),
          mappingStatus: 'UNMAPPED',
          lineType: 'PRODUCT',
        })
      }
    }

    const typedTotal = Number(body.total)
    if (!computeTotal && (!Number.isFinite(typedTotal) || typedTotal < 0)) throw new BadRequestException('total invalide')

    const created = await this.prisma.$transaction(async (tx) => {
      // Réglages « Création de commande » : étape initiale + frais par défaut.
      const creationSettings = await tx.tenantInventorySettings.upsert({
        where: { tenantId },
        create: { tenantId, manualOrderSeq: 1 },
        update: { manualOrderSeq: { increment: 1 } },
        select: {
          manualOrderStageId: true,
          manualOrderShippingFee: true,
          manualOrderSeq: true,
          stockRules: true,
        },
      })
      const blockBeforeConfirm = readBlockOrdersWithoutStockBeforeConfirm(creationSettings.stockRules)
      // Manual orders follow the same confirmation-first rule as Shopify.
      const stockOk = blockBeforeConfirm
        ? (
            await this.stock.evaluateIngressStock({
              tenantId,
              lines,
              shippingGov: body.shippingGov?.trim() || null,
              tx,
            })
          ).ok
        : true
      const ingressStatus = ingressStatusForStock({ stockOk, blockBeforeConfirm })
      const manualSeq = creationSettings.manualOrderSeq
      let stageId = await firstEnabledStageId(tx, tenantId, ingressStatus)
      if (creationSettings?.manualOrderStageId) {
        const wanted = await tx.orderStage.findFirst({
          where: {
            id: creationSettings.manualOrderStageId,
            tenantId,
            enabled: true,
            globalStatus: ingressStatus,
          },
          select: { id: true },
        })
        if (wanted) stageId = wanted.id
      }
      // Canal de vente : celui choisi dans le formulaire, sinon le canal
      // par défaut du tenant (carte « Canal par défaut »).
      const channelRef = this.salesChannels
        ? await this.salesChannels.resolveForManualOrder(tx, tenantId, body.salesChannelId, body.boutiqueId)
        : null
      // Store fee override (Settings › Boutiques) beats the workspace manual-order fee.
      const storeFee = channelRef?.boutiqueId
        ? (
            await tx.boutique.findFirst({
              where: { id: channelRef.boutiqueId, tenantId },
              select: { shippingFeeOverride: true },
            })
          )?.shippingFeeOverride
        : null
      const shippingFee = new Prisma.Decimal(
        shippingWaived
          ? 0
          : parseCustomerShippingFee(
              body.shippingFee ??
                (body.shippingGov?.trim()
                  ? Number(storeFee ?? creationSettings?.manualOrderShippingFee ?? 0)
                  : 0),
            ),
      )
      const total = isFree
        ? 0
        : computeTotal
          ? Math.round((linesNet + Number(shippingFee)) * 1000) / 1000
          : typedTotal
      const phone2 = body.customerPhone2?.trim() ? normalizeTnPhone(body.customerPhone2) : null
      const row = await tx.order.create({
        data: {
          tenantId,
          connectionId: null,
          salesChannelId: channelRef?.salesChannelId ?? null,
          boutiqueId: channelRef?.boutiqueId ?? null,
          source: 'manual',
          externalId: null,
          externalNumber: `#M${manualSeq}`,
          status: ingressStatus,
          stageId,
          currency: body.currency?.trim() || 'TND',
          total: new Prisma.Decimal(total),
          shippingFee,
          isCod: true,
          paymentMethod: body.paymentMethod ?? 'COD',
          isFree,
          freeReason,
          customerShippingWaived: shippingWaived,
          customerName: name,
          customerPhone: phone,
          phoneNormalized: phoneNormalizedOf(phone),
          ...(phone2 ? { customerPhone2: phone2 } : {}),
          customerEmail: body.customerEmail?.trim() || null,
          shippingCity: body.shippingCity?.trim() || '',
          shippingAddress: body.shippingAddress?.trim() || '',
          shippingGov: body.shippingGov?.trim() || null,
          ...details,
          shippingNotes: body.shippingNotes?.trim() || null,
          ...(body.deliveryNote?.trim() ? { deliveryNote: body.deliveryNote.trim().slice(0, 500) } : {}),
          lines: lines as unknown as Prisma.InputJsonValue,
          originalLines: lines as unknown as Prisma.InputJsonValue,
        },
        select: LIST_SELECT,
      })
      await tx.orderStatusHistory.create({
          data: {
          orderId: row.id,
          fromStatus: null,
          toStatus: ingressStatus,
          actorUserId,
          ...storedReason('manualCreation'),
          reasonParams: { changeSource: 'manual' },
        },
      })
      await appendOrderEvents(tx, [
        {
          type: 'order.created',
          tenantId,
          orderId: row.id,
          fromStatus: null,
          toStatus: ingressStatus,
          fromStageId: null,
          toStageId: stageId,
          actor: { kind: 'user', userId: actorUserId },
          source: 'manual',
          snapshot: {
            amount: total.toString(),
            governorate: body.shippingGov?.trim() || null,
            sourceStore: 'manual',
            productIds: productIdsFromLines(lines),
          },
        },
      ])
      return row
    })
    if (!skipConfirmation) return this.toListRow(created)
    try {
      const actor = await this.prisma.user.findUnique({
        where: { id: actorUserId },
        select: { fullName: true, email: true },
      })
      const who = actor?.fullName?.trim() || actor?.email || actorUserId
      await this.transitions.transition(created.id, OrderStatus.CONFIRMED, {
        tenantId,
        actorUserId,
        source: 'drawer',
        reason: `Confirmée à la création par ${who}`,
      })
      await this.prisma.order.update({
        where: { id: created.id },
        data: { confirmedAtCreation: true, confirmedByUserId: actorUserId },
      })
    } catch (err) {
      const lines = (Array.isArray(created.lines) ? created.lines : []) as StoredOrderLine[]
      await this.stock
        .releaseOrder({ tenantId, orderId: created.id, lines, actorUserId, reason: 'confirm_at_creation_failed' })
        .catch(() => undefined)
      await this.prisma.order.delete({ where: { id: created.id } }).catch(() => undefined)
      throw err
    }
    const fresh = await this.prisma.order.findFirstOrThrow({ where: { id: created.id, tenantId }, select: LIST_SELECT })
    return this.toListRow(fresh)
  }

  private normalizeFreeReason(reason: string | undefined, note: string | undefined): string {
    const code = String(reason ?? '').trim().toUpperCase()
    const allowed = new Set(['REPLACEMENT', 'GIFT', 'OTHER'])
    if (!allowed.has(code)) throw new BadRequestException(apiMessage('orders.freeReasonRequired'))
    if (code !== 'OTHER') return code
    const text = String(note ?? '').trim()
    if (!text) throw new BadRequestException(apiMessage('orders.freeReasonRequired'))
    return `OTHER: ${text.slice(0, 180)}`
  }

  async delete(tenantId: string, id: string, role: MembershipRole | null | undefined) {
    if (role !== MembershipRole.OWNER && role !== MembershipRole.TENANT_ADMIN) {
      throw new ForbiddenException('Seuls OWNER / TENANT_ADMIN peuvent supprimer une commande')
    }
    const order = await this.prisma.order.findFirst({
      where: { id, tenantId },
      select: { id: true, source: true, confirmedAt: true, shipmentSyncedAt: true, status: true },
    })
    if (!order) throw new NotFoundException('Commande introuvable')
    const source = (order.source ?? '').toLowerCase().trim()
    const manual = source === 'manual' || source === 'test' || source === 'manual_cod'
    const neverConfirmed =
      order.status === OrderStatus.PENDING ||
      order.status === OrderStatus.POSTPONED ||
      order.status === OrderStatus.UNREACHABLE ||
      order.status === OrderStatus.CANCELLED
    if (!manual || order.confirmedAt || order.shipmentSyncedAt || !neverConfirmed) {
      throw new BadRequestException('Seules les commandes manuelles jamais confirmées peuvent être supprimées')
    }
    await this.prisma.order.delete({ where: { id } })
    return { ok: true }
  }

  async listSources(tenantId: string) {
    const connections = await this.prisma.appConnection.findMany({
      where: { tenantId },
      select: { id: true, name: true, provider: true, status: true, externalAccountId: true },
      orderBy: { name: 'asc' },
    })
    return {
      connections,
      sources: ['manual', ...new Set(connections.map((c) => c.provider))],
      governorates: [...TN_GOVERNORATES],
    }
  }

  private async buildWhere(args: OrdersListQuery): Promise<Prisma.OrderWhereInput> {
    const and: Prisma.OrderWhereInput[] = [{ tenantId: args.tenantId }]

    // Enforcement accès équipes : étapes visibles + « uniquement assignées » (60s cache).
    const access = await this.cachedTeamAccess(args)
    if (access?.stageIds) {
      and.push({ stageId: { in: access.stageIds } })
    }
    if (access?.assignedUserId) {
      and.push({ assignedUserId: access.assignedUserId })
    }

    if (args.status === 'returns') {
      and.push({ status: { in: ['RETURN_IN_TRANSIT', 'RETURNED'] } })
    } else if (Array.isArray(args.status) && args.status.length) {
      and.push({ status: { in: args.status } })
    } else if (typeof args.status === 'string' && args.status && args.status !== 'returns') {
      and.push({ status: args.status as OrderStatus })
    }
    if (args.stageId) and.push({ stageId: args.stageId })

    if (args.stockKind === 'confirmed') {
      and.push({ status: OrderStatus.AWAITING_STOCK, confirmedAt: { not: null } })
    } else if (args.stockKind === 'uncalled') {
      and.push({ status: OrderStatus.AWAITING_STOCK, confirmedAt: null })
    }

    if (args.released === '0') {
      // Held « livrer plus tard » orders are listed under « Programmées », not « Non transmises ».
      and.push({ releasedToWarehouseAt: null }, NOT_SCHEDULE_HELD)
    } else if (args.released === '1') {
      and.push({ releasedToWarehouseAt: { not: null } })
    }
    if (args.releaseBlocked) {
      const blocked = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT o.id FROM "Order" o
        WHERE o."tenantId" = ${args.tenantId}
          AND o."releasedToWarehouseAt" IS NULL
          AND o.status IN ('CONFIRMED'::"OrderStatus", 'AWAITING_STOCK'::"OrderStatus", 'AWAITING_PARCEL'::"OrderStatus")
          AND (
            o."shipmentLastError" IS NOT NULL
            OR (
              jsonb_typeof(o."parcelWaitJson") = 'array'
              AND EXISTS (
                SELECT 1 FROM jsonb_array_elements(o."parcelWaitJson") w
                WHERE w->>'reason' = 'NO_TEMPLATE'
              )
            )
          )
      `
      and.push({
        id: { in: blocked.length ? blocked.map((r) => r.id) : ['__none__'] },
      })
    }
    if (args.scheduled === '1') {
      and.push({ status: OrderStatus.CONFIRMED, deliveryNotBefore: { not: null }, scheduleReleasedAt: null })
    } else if (args.scheduled === '0') {
      and.push(NOT_SCHEDULE_HELD)
    }
    if (args.free === '1') and.push({ isFree: true })

    if (args.connectionId) and.push({ connectionId: args.connectionId })
    if (args.boutiqueIds) and.push({ boutiqueId: { in: args.boutiqueIds } })
    else if (args.boutiqueId) and.push({ boutiqueId: args.boutiqueId })
    if (args.salesChannelId) and.push({ salesChannelId: args.salesChannelId })
    if (args.source) and.push({ source: args.source })
    if (args.tag?.trim()) and.push({ tags: { has: args.tag.trim() } })
    if (args.governorate?.trim()) {
      and.push({ shippingGov: { equals: args.governorate.trim(), mode: 'insensitive' } })
    }
    if (args.lotId?.trim()) {
      and.push({ lotId: args.lotId.trim() })
    } else if (args.lotRef?.trim()) {
      and.push({
        lot: { ref: { equals: args.lotRef.trim(), mode: 'insensitive' } },
      })
    }
    if (args.leadImportBatchId?.trim()) {
      and.push({ leadImportBatchId: args.leadImportBatchId.trim() })
    }
    if (args.city?.trim()) {
      and.push({ shippingCity: { contains: args.city.trim(), mode: 'insensitive' } })
    }
    if (args.variantId?.trim()) {
      const needle = args.variantId.trim()
      const ids = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Order"
        WHERE "tenantId" = ${args.tenantId}
          AND lines::text LIKE ${'%' + needle + '%'}
      `
      and.push({ id: { in: ids.map((r) => r.id) } })
    } else if (args.productId?.trim()) {
      const variants = await this.prisma.variant.findMany({
        where: { productId: args.productId.trim(), tenantId: args.tenantId },
        select: { id: true },
      })
      const vids = variants.map((v) => v.id)
      if (!vids.length) {
        and.push({ id: { in: [] } })
      } else {
        const patterns = vids.map((id) => `%${id}%`)
        const ids = await this.prisma.$queryRaw<{ id: string }[]>`
          SELECT DISTINCT o.id FROM "Order" o
          WHERE o."tenantId" = ${args.tenantId}
            AND (${Prisma.join(
              patterns.map((p) => Prisma.sql`o.lines::text LIKE ${p}`),
              ' OR ',
            )})
        `
        and.push({ id: { in: ids.map((r) => r.id) } })
      }
    } else if (args.product?.trim()) {
      const needle = `%${args.product.trim().replace(/[%_\\]/g, '')}%`
      const ids = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Order"
        WHERE "tenantId" = ${args.tenantId}
          AND lines::text ILIKE ${needle}
      `
      and.push({ id: { in: ids.map((r) => r.id) } })
    }

    const from = args.createdFrom ? new Date(args.createdFrom) : null
    const to = args.createdTo ? new Date(args.createdTo) : null
    if (from && !Number.isNaN(from.getTime())) {
      and.push({ createdAt: { gte: from } })
    }
    if (to && !Number.isNaN(to.getTime())) {
      and.push({ createdAt: { lte: to } })
    }

    const q = args.q?.trim()
    if (q) {
      const digits = phoneSearchDigits(q)
      const phoneVariants = new Set<string>()
      if (digits) {
        phoneVariants.add(digits)
        phoneVariants.add(normalizeTnPhone(q))
        if (digits.length === 8) phoneVariants.add(`+216${digits}`)
        if (digits.startsWith('216') && digits.length >= 11) {
          phoneVariants.add(`+${digits}`)
          phoneVariants.add(digits.slice(-8))
        }
      }
      and.push({
        OR: [
          { customerName: { contains: q, mode: 'insensitive' } },
          { externalNumber: { contains: q, mode: 'insensitive' } },
          { id: { contains: q } },
          ...[...phoneVariants].filter(Boolean).map((p) => ({
            customerPhone: { contains: p },
          })),
        ],
      })
    }

    return { AND: and }
  }

  private async cancelMetaForOrders(tenantId: string, orderIds: string[]) {
    const out = new Map<string, {
      at: string
      actorName: string | null
      whoKind: string
      rule: string | null
      reason: string | null
    }>()
    if (!orderIds.length) return out
    const rows = await this.prisma.orderStatusHistory.findMany({
      where: { orderId: { in: orderIds }, toStatus: OrderStatus.CANCELLED },
      orderBy: { createdAt: 'desc' },
      select: { orderId: true, actorUserId: true, reason: true, reasonCode: true, reasonParams: true, createdAt: true },
    })
    const latest = new Map<string, (typeof rows)[number]>()
    for (const row of rows) {
      if (!latest.has(row.orderId)) latest.set(row.orderId, row)
    }
    const actorIds = [...new Set([...latest.values()].map((row) => row.actorUserId).filter((id): id is string => !!id))]
    const names = await this.actorNames(tenantId, actorIds)
    for (const [orderId, row] of latest) {
      const who = classifyHistoryActor({
        actorUserId: row.actorUserId,
        actorName: row.actorUserId ? names.get(row.actorUserId) ?? null : null,
        reason: row.reason,
        reasonCode: row.reasonCode,
        reasonParams: row.reasonParams,
      })
      out.set(orderId, {
        at: row.createdAt.toISOString(),
        actorName: who.kind === 'member' ? (who.name ?? names.get(row.actorUserId!) ?? null) : who.carrier,
        whoKind: who.kind,
        rule: who.rule,
        reason: historyReasonText(row.reason, row.reasonCode, row.reasonParams),
      })
    }
    return out
  }

  private async actorNames(tenantId: string, userIds: string[]) {
    const names = new Map<string, string>()
    if (!userIds.length) return names
    const members = await this.prisma.membership.findMany({
      where: { tenantId, userId: { in: userIds } },
      select: { userId: true, user: { select: { fullName: true, email: true } } },
    })
    for (const member of members) {
      const name = member.user.fullName?.trim() || member.user.email?.trim()
      if (name) names.set(member.userId, name)
    }
    return names
  }

  private toListRow(row: {
    id: string
    source: string
    externalNumber: string | null
    status: OrderStatus
    currency: string
    total: Prisma.Decimal | number
    shippingFee: Prisma.Decimal | number
    isCod: boolean
    customerName: string
    customerPhone: string
    shippingCity: string
    shippingAddress: string
    shippingGov: string | null
    lines: unknown
    createdAt: Date
    updatedAt: Date
    externalChangedAt: Date | null
    connection: { id: string; name: string; provider: string } | null
    warehouseId?: string | null
    warehouse?: { id: string; name: string; code: string | null } | null
    [key: string]: unknown
  }, nonPhysicalVariantIds?: ReadonlySet<string>) {
    const lines = Array.isArray(row.lines) ? (row.lines as StoredOrderLine[]) : []
    // Non physique : drapeau stocké sur la ligne, ou variante catalogue
    // (commandes reçues avant l’ajout du drapeau sur les lignes).
    const isNonPhysical = (l: StoredOrderLine) =>
      l.requiresShipping === false ||
      Boolean(l.variantId && nonPhysicalVariantIds?.has(l.variantId))
    const first = lines[0]
    const qty = lines.reduce((s, l) => s + (Number(l.quantity) || 0), 0)
    const linesSubtotal =
      Math.round(lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0), 0) * 1000) / 1000
    const displayTitle = listLinesSummaryTitle(first)
    const displayImage =
      first?.catalogImageUrl || first?.imageUrl || null
        return {
      id: row.id,
      externalNumber: row.externalNumber,
      source: row.source,
      connection: row.connection,
      boutique:
        (row.boutique as { id: string; name: string } | null | undefined) ?? null,
      salesChannel:
        (row.salesChannel as { id: string; name: string; integration: string } | null | undefined) ??
        null,
      customerName: cleanCustomerName(row.customerName) || row.customerName,
      phone: formatTnPhoneDisplay(row.customerPhone),
      phoneE164: row.customerPhone,
      governorate: row.shippingGov,
      // Ville « - » envoyée par certains canaux : ne pas afficher « Ariana · - ».
      city: cleanShippingCity(row.shippingCity),
      address: row.shippingAddress,
      total: Number(row.total),
      currency: row.currency,
      shippingFee: Number(row.shippingFee),
      shippingFeeEdited: Array.isArray(row.tags) ? (row.tags as string[]).includes(SHIPPING_EDITED_TAG) : false,
      // Channel discount: lines are at the pre-discount price, the total is net → discount = lines + fee − total.
      linesSubtotal: linesSubtotal,
      discount: resolveOrderDiscount({
        linesSubtotal,
        fee: Number(row.shippingFee) || 0,
        codTotal: Number(row.total),
      }),
      discountLabel: orderDiscountLabel(lines),
      isCod: row.isCod,
      attemptCount: typeof row.attemptCount === 'number' ? row.attemptCount : 0,
      deliveryNotBefore: dayOf(row.deliveryNotBefore as Date | null | undefined),
      /** Confirmed « livrer plus tard » order not handed to preparation yet (date still editable). */
      scheduleHeld:
        row.status === OrderStatus.CONFIRMED && row.deliveryNotBefore != null && row.scheduleReleasedAt == null,
      recallBeforeShip: row.recallBeforeShip !== false,
      isFree: Boolean((row as { isFree?: boolean }).isFree),
      freeReason: (row as { freeReason?: string | null }).freeReason ?? null,
      customerShippingWaived: Boolean((row as { customerShippingWaived?: boolean }).customerShippingWaived),
      confirmedAtCreation: Boolean((row as { confirmedAtCreation?: boolean }).confirmedAtCreation),
      isLead: Boolean((row as { isLead?: boolean }).isLead),
      leadCampaign:
        ((row as { leadImportBatch?: { label?: string } | null }).leadImportBatch?.label ?? null),
      warehouseId: row.warehouseId ?? row.warehouse?.id ?? null,
      warehouse: row.warehouse
        ? { id: row.warehouse.id, name: row.warehouse.name, code: row.warehouse.code }
              : null,
      carrierAccountId:
        (row as { carrierAccountId?: string | null }).carrierAccountId ?? null,
      carrierAccount: (() => {
        const acc = (row as {
          carrierAccount?: { id: string; name: string; carrierKey?: string | null } | null
        }).carrierAccount
        return acc ? { id: acc.id, name: acc.name, carrierKey: acc.carrierKey ?? null } : null
      })(),
      lotId: (row as { lotId?: string | null }).lotId ?? null,
      lot: (() => {
        const lot = (row as {
          lot?: {
            id: string
            ref: string
            status: string
            carrierAccountId: string | null
            manifestId: string | null
            createdAt: Date
          } | null
        }).lot
        return lot
          ? {
              id: lot.id,
              ref: lot.ref,
              status: lot.status,
              carrierAccountId: lot.carrierAccountId,
              manifestId: lot.manifestId,
              day: tunisDay(lot.createdAt),
            }
          : null
      })(),
      linesSummary: {
        title: displayTitle,
        imageUrl: displayImage,
        count: lines.length,
        qty,
        variantId: first?.variantId ?? null,
        mappingStatus: first?.mappingStatus ?? null,
        // Produits non physiques (carte cadeau…) présents / seuls dans la commande.
        hasNonPhysical: lines.some(isNonPhysical),
        nonPhysicalOnly: lines.length > 0 && lines.every(isNonPhysical),
        items: (() => {
          const linePcts = effectiveLineDiscountPcts(lines, {
            total: Number(row.total),
            shippingFee: Number(row.shippingFee),
          })
          return lines.slice(0, LIST_LINE_ITEMS_MAX).map((l, i) => {
            const rawVariant = (l.variantTitle ?? '').trim()
            const variantTitle =
              !rawVariant || /^(Default( Title)?|D[ée]faut)$/i.test(rawVariant) ? null : rawVariant
            const unitsPerItem = Number(l.unitsPerItem) || 0
            const discountPct = linePcts[i] ?? 0
            return {
              title: displayProductTitle(l.catalogTitle || l.title),
              variantTitle,
              variantId: l.variantId ?? null,
              qty: Number(l.quantity) || 0,
              unitPrice: Number(l.unitPrice) || 0,
              imageUrl: l.catalogImageUrl || l.imageUrl || null,
              nonPhysical: isNonPhysical(l),
              ...(unitsPerItem > 1 ? { unitsPerItem } : {}),
              ...(discountPct > 0 ? { discountPct } : {}),
            }
          })
        })(),
      },
      status: row.status,
      cancelReason: (row as { cancelReason?: string | null }).cancelReason ?? null,
      stageId: (row.stageId as string | null | undefined) ?? null,
      stageName: (row.stage as { name?: string } | null | undefined)?.name ?? null,
      stageNameI18n: row.stage ? sanitizeStageNameI18n((row.stage as { nameI18n?: unknown }).nameI18n) : null,
      stageStatus: (row.stage as { globalStatus?: string } | null | undefined)?.globalStatus ?? null,
      stageColor: (row.stage as { color?: string } | null | undefined)?.color ?? null,
      confirmedAt:
        row.confirmedAt instanceof Date
          ? row.confirmedAt.toISOString()
          : (row.confirmedAt as string | null | undefined) ?? null,
      carrier: (row.carrier as string | null | undefined) ?? null,
      trackingNumber: (row.trackingNumber as string | null | undefined) ?? null,
      carrierStatusRaw: (row.carrierStatusRaw as string | null | undefined) ?? null,
      carrierUpdatedAt:
        row.carrierUpdatedAt instanceof Date
          ? row.carrierUpdatedAt.toISOString()
          : (row.carrierUpdatedAt as string | null | undefined) ?? null,
      deliveryAttempts: Number(row.deliveryAttempts ?? 0),
      deliveryFee:
        (row as { deliveryFee?: unknown }).deliveryFee != null
          ? Number((row as { deliveryFee?: unknown }).deliveryFee)
          : null,
      returnFee:
        (row as { returnFee?: unknown }).returnFee != null
          ? Number((row as { returnFee?: unknown }).returnFee)
          : null,
      relanceFees:
        (row as { relanceFees?: unknown }).relanceFees != null
          ? Number((row as { relanceFees?: unknown }).relanceFees)
          : null,
      otherFees:
        (row as { otherFees?: unknown }).otherFees != null
          ? Number((row as { otherFees?: unknown }).otherFees)
          : null,
      shippingTotalCost:
        (row as { shippingTotalCost?: unknown }).shippingTotalCost != null
          ? Number((row as { shippingTotalCost?: unknown }).shippingTotalCost)
          : null,
      deliveryFeeSource: (row as { deliveryFeeSource?: string | null }).deliveryFeeSource ?? null,
      returnFeeSource: (row as { returnFeeSource?: string | null }).returnFeeSource ?? null,
      relanceFeesSource: (row as { relanceFeesSource?: string | null }).relanceFeesSource ?? null,
      otherFeesSource: (row as { otherFeesSource?: string | null }).otherFeesSource ?? null,
      tariffVersionId: (row as { tariffVersionId?: string | null }).tariffVersionId ?? null,
      apiFetchedAt: (() => {
        const raw = (row as { apiFetchedAt?: Date | string | null }).apiFetchedAt
        if (raw instanceof Date) return raw.toISOString()
        return typeof raw === 'string' ? raw : null
      })(),
      costDiscrepancy: Boolean((row as { costDiscrepancy?: boolean }).costDiscrepancy),
      costDiscrepancyAmount:
        (row as { costDiscrepancyAmount?: unknown }).costDiscrepancyAmount != null
          ? Number((row as { costDiscrepancyAmount?: unknown }).costDiscrepancyAmount)
          : null,
      carrierDistrictFallback:
        (row as { carrierDistrictFallback?: string | null }).carrierDistrictFallback ?? null,
      shipmentSyncedAt:
        row.shipmentSyncedAt instanceof Date
          ? row.shipmentSyncedAt.toISOString()
          : (row.shipmentSyncedAt as string | null | undefined) ?? null,
      shipmentLastError: (row as { shipmentLastError?: string | null }).shipmentLastError ?? null,
      fulfillmentProvider:
        (row as { fulfillmentAccount?: { provider: string } | null }).fulfillmentAccount?.provider ??
        (row.warehouse?.code === 'SHIPPER' ? 'shipper' : null),
      fulfillmentExternalId: (row as { fulfillmentExternalId?: string | null }).fulfillmentExternalId ?? null,
      fulfillmentError: (row as { fulfillmentError?: string | null }).fulfillmentError ?? null,
      fulfillmentPartial: Boolean((row as { fulfillmentPartial?: boolean }).fulfillmentPartial),
      fulfillmentStatusRaw:
        (row as { shipmentEvents?: Array<{ rawStatus: string }> }).shipmentEvents?.[0]?.rawStatus ?? null,
      customerPhone2: (row as { customerPhone2?: string | null }).customerPhone2 ?? null,
      labelPrintedAt:
        row.labelPrintedAt instanceof Date
          ? row.labelPrintedAt.toISOString()
          : (row.labelPrintedAt as string | null | undefined) ?? null,
      afterLeadLabelOnIntigo: afterLeadLabelPrintedOnIntigo({
        carrierKey:
          (row as { carrierAccount?: { carrierKey?: string | null } | null }).carrierAccount?.carrierKey ??
          (row.carrier as string | null | undefined),
        trackingNumber: (row.trackingNumber as string | null | undefined) ?? null,
        labelPrintedAt:
          row.labelPrintedAt instanceof Date || typeof row.labelPrintedAt === 'string' ? row.labelPrintedAt : null,
        shipmentSyncedAt:
          row.shipmentSyncedAt instanceof Date || typeof row.shipmentSyncedAt === 'string' ? row.shipmentSyncedAt : null,
      }),
      printCount: Number(row.printCount ?? 0),
      statusEnteredAt:
        (
          (row as { statusHistory?: Array<{ enteredAt: Date; exitedAt?: Date | null }> }).statusHistory?.find(
            (h) => h.exitedAt == null,
          ) ?? (row as { statusHistory?: Array<{ enteredAt: Date }> }).statusHistory?.[0]
        )?.enteredAt?.toISOString() ?? null,
      pickupDate:
        row.pickupDate instanceof Date
          ? row.pickupDate.toISOString()
          : (row.pickupDate as string | null | undefined) ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      externalChangedAt: row.externalChangedAt?.toISOString() ?? null,
      deliveryNote:
        (row.deliveryNote as string | null | undefined)?.trim() ||
        (row.shippingNotes as string | null | undefined)?.trim() ||
        null,
      internalNote: (row.internalNote as string | null | undefined) ?? null,
      packageOpen: (row.packageOpen as boolean | null | undefined) ?? null,
      parcelWait: Array.isArray(row.parcelWaitJson)
        ? (row.parcelWaitJson as Array<{ templateId?: string | null; name: string; qty: number; reason?: string; variantId?: string | null }>).map(
            (w) => ({
              templateId: w.templateId ?? null,
              name: String(w.name ?? ''),
              qty: Number(w.qty) || 0,
              reason: w.reason ?? null,
              variantId: w.variantId ?? null,
            }),
          )
        : null,
      blockReasons: orderBlockReasons({
        releasedToWarehouseAt: (row as { releasedToWarehouseAt?: Date | string | null }).releasedToWarehouseAt,
        shipmentLastError: (row as { shipmentLastError?: string | null }).shipmentLastError,
        parcelWaitJson: row.parcelWaitJson,
      }),
      blockVariantId:
        missingTemplateVariantId(row.parcelWaitJson) ??
        (orderBlockReasons({
          releasedToWarehouseAt: (row as { releasedToWarehouseAt?: Date | string | null }).releasedToWarehouseAt,
          shipmentLastError: (row as { shipmentLastError?: string | null }).shipmentLastError,
          parcelWaitJson: row.parcelWaitJson,
        }).includes('no_template')
          ? (lines.find((l) => l.variantId)?.variantId ?? null)
          : null),
    }
  }

  async patchLabelFields(
    tenantId: string,
    orderId: string,
    body: {
      deliveryNote?: string | null
      internalNote?: string | null
      packageOpen?: boolean | null
      /** @deprecated use deliveryNote */
      shippingNotes?: string | null
    },
    actorUserId?: string,
  ) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: {
        id: true,
        status: true,
        deliveryNote: true,
        internalNote: true,
        shippingNotes: true,
        packageOpen: true,
        trackingNumber: true,
        carrier: true,
        deliveryNotBefore: true,
        externalNumber: true,
        labelPrintedAt: true,
      },
    })
    if (!order) throw new NotFoundException('Commande introuvable')
    const lockedStatuses: OrderStatus[] = [
      OrderStatus.SHIPPED,
      OrderStatus.OUT_FOR_DELIVERY,
      OrderStatus.DELIVERED,
      OrderStatus.RETURN_IN_TRANSIT,
      OrderStatus.RETURNED,
    ]
    if (lockedStatuses.includes(order.status)) {
      throw new BadRequestException(
        'Remarque / ouverture non modifiables après expédition',
      )
    }

    const data: Prisma.OrderUpdateInput = {}
    const historyReasons: string[] = []

    const nextDelivery =
      body.deliveryNote !== undefined
        ? body.deliveryNote?.trim() || null
        : body.shippingNotes !== undefined
          ? body.shippingNotes?.trim() || null
          : undefined
    if (nextDelivery !== undefined) {
      if (nextDelivery && nextDelivery.length > INTIGO_COURIER_NOTE_MAX) {
        throw new BadRequestException(apiMessage('common.invalid', { field: 'deliveryNote' }))
      }
      const prev = order.deliveryNote?.trim() || order.shippingNotes?.trim() || null
      if (prev !== nextDelivery) {
        data.deliveryNote = nextDelivery
        if (order.labelPrintedAt) data.labelVersion = { increment: 1 }
        historyReasons.push(
          nextDelivery
            ? `Remarque livreur : ${nextDelivery.slice(0, 120)}`
            : 'Remarque livreur effacée',
        )
      }
    }
    if (body.internalNote !== undefined) {
      const next = body.internalNote?.trim() || null
      const prev = order.internalNote?.trim() || null
      if (prev !== next) {
        data.internalNote = next
        historyReasons.push(
          next
            ? `Note interne : ${next.slice(0, 120)}`
            : 'Note interne effacée',
        )
      }
    }
    if (body.packageOpen !== undefined) {
      if (order.packageOpen !== body.packageOpen) {
        data.packageOpen = body.packageOpen
        historyReasons.push(
          `Ouverture du colis : ${body.packageOpen ? 'oui' : 'non'}`,
        )
      }
    }

    if (Object.keys(data).length === 0) {
      return this.getById(tenantId, orderId)
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.order.update({ where: { id: orderId }, data })
        for (const reason of historyReasons) {
          const at = new Date()
          await tx.orderStatusHistory.create({
            data: {
              orderId,
              fromStatus: order.status,
              toStatus: order.status,
              actorUserId: actorUserId ?? null,
              ...reasonWithCode(reason),
              reasonParams: {
                ...((reasonWithCode(reason).reasonParams as Record<string, unknown> | undefined) ?? {}),
                changeSource: 'drawer',
              },
              enteredAt: at,
              exitedAt: at,
            },
          })
        }
    })
    let courierNoteSync: CourierNoteSync = null
    if (nextDelivery !== undefined) {
      courierNoteSync = await syncCourierNoteToCarrier({
        moduleRef: this.moduleRef,
        tenantId,
        orderId,
        actorUserId,
        trackingNumber: order.trackingNumber,
        carrierKey: order.carrier,
        deliveryNote: nextDelivery,
        deliveryNotBefore: order.deliveryNotBefore,
        externalNumber: order.externalNumber,
      })
    }
    const detail = await this.getById(tenantId, orderId)
    return courierNoteSync ? { ...detail, courierNoteSync } : detail
  }

  /** Offers of the variants of a new manual order (none when the offers module is not loaded). */
  private async offerSpecsFor(tenantId: string, lines: Array<{ variantId?: string }>) {
    const ids = lines.map((l) => l.variantId).filter((id): id is string => Boolean(id))
    if (!ids.length || !this.moduleRef) return null
    try {
      const { OffersService } = await import('../inventory/offers.service')
      return await this.moduleRef.get(OffersService, { strict: false }).specsFor(tenantId, ids)
    } catch {
      return null
    }
  }

  /** Delivery address from the order drawer: locked once the parcel left; a printed label must be reprinted. */
  async patchAddress(
    tenantId: string,
    orderId: string,
    body: { shippingAddress?: string; shippingGov?: string; shippingCity?: string } & AddressDetailsBody,
    actorUserId?: string,
  ) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: {
        id: true,
        status: true,
        shippingAddress: true,
        shippingGov: true,
        shippingCity: true,
        shippingLocality: true,
        shippingLandmark: true,
        shippingZip: true,
        trackingNumber: true,
        labelPrintedAt: true,
      },
    })
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    const lockedStatuses: OrderStatus[] = [
      OrderStatus.SHIPPED,
      OrderStatus.OUT_FOR_DELIVERY,
      OrderStatus.DELIVERED,
      OrderStatus.RETURN_IN_TRANSIT,
      OrderStatus.RETURNED,
      OrderStatus.CANCELLED,
    ]
    if (lockedStatuses.includes(order.status) || order.trackingNumber) {
      throw new BadRequestException(apiMessage('orders.addressLocked'))
    }
    const next = {
      shippingAddress: body.shippingAddress?.trim() ?? order.shippingAddress,
      shippingGov: body.shippingGov !== undefined ? body.shippingGov.trim() || null : order.shippingGov,
      shippingCity: body.shippingCity?.trim() ?? order.shippingCity,
    }
    assertDelegationInGovernorate(next, order)
    const details = Object.fromEntries(
      Object.entries(addressDetailsPatch(body)).filter(([k, v]) => order[k as keyof typeof order] !== v),
    ) as Partial<AddressDetails>
    const changed =
      next.shippingAddress !== order.shippingAddress ||
      next.shippingGov !== order.shippingGov ||
      next.shippingCity !== order.shippingCity ||
      Object.keys(details).length > 0
    // A confirmed order never goes back to an incomplete zone.
    if (zoneRequiredFor(order.status)) assertZoneComplete(next, 'orders.zoneRequired')
    if (!changed) return this.getById(tenantId, orderId)
    const data: Prisma.OrderUpdateInput = {
      ...next,
      ...details,
      // An explicit carrier délégation chosen for the old address no longer applies.
      ...(next.shippingCity !== order.shippingCity ? { fulfillmentDivision2: null } : {}),
      ...(order.labelPrintedAt ? { labelVersion: { increment: 1 } } : {}),
    }
    const reason = `Adresse modifiée : ${[
      next.shippingAddress,
      details.shippingLandmark ?? order.shippingLandmark,
      details.shippingLocality ?? order.shippingLocality,
      next.shippingCity,
      next.shippingGov,
      details.shippingZip ?? order.shippingZip,
    ]
      .filter(Boolean)
      .join(', ')
      .slice(0, 160)}`
    await this.prisma.$transaction(async (tx) => {
      await tx.order.update({ where: { id: orderId }, data })
      const at = new Date()
      await tx.orderStatusHistory.create({
        data: {
          orderId,
          fromStatus: order.status,
          toStatus: order.status,
          actorUserId: actorUserId ?? null,
          ...reasonWithCode(reason),
          reasonParams: {
            ...((reasonWithCode(reason).reasonParams as Record<string, unknown> | undefined) ?? {}),
            changeSource: 'drawer',
          },
          enteredAt: at,
          exitedAt: at,
        },
      })
    })
    return this.getById(tenantId, orderId)
  }

  /** Customer delivery fee from the order page. Any member. Locked once the parcel left. */
  async patchShippingFee(
    tenantId: string,
    orderId: string,
    shippingFee: number | undefined,
    actorUserId: string | undefined,
    _actorRole: MembershipRole | string | null | undefined,
    waiveReasonRaw?: unknown,
  ) {
    const waiveReason = parseShippingFeeWaiveReason(waiveReasonRaw)
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: {
        id: true,
        status: true,
        shippingFee: true,
        total: true,
        currency: true,
        tags: true,
        trackingNumber: true,
        labelPrintedAt: true,
      },
    })
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    const lockedStatuses: OrderStatus[] = [
      OrderStatus.SHIPPED,
      OrderStatus.OUT_FOR_DELIVERY,
      OrderStatus.DELIVERED,
      OrderStatus.RETURN_IN_TRANSIT,
      OrderStatus.RETURNED,
      OrderStatus.CANCELLED,
    ]
    if (lockedStatuses.includes(order.status) || order.trackingNumber) {
      throw new BadRequestException(apiMessage('orders.addressLocked'))
    }
    if (shippingFee == null) {
      if (!waiveReason) throw new BadRequestException(apiMessage('common.invalid', { field: 'shippingFee' }))
      await attachShippingFeeWaiveReason(this.prisma, orderId, actorUserId, waiveReason, order.currency)
      return this.getById(tenantId, orderId)
    }
    const nextFee = parseCustomerShippingFee(shippingFee)
    const prevFee = Number(order.shippingFee)
    if (Math.abs(prevFee - nextFee) <= 0.0005) {
      if (waiveReason) await attachShippingFeeWaiveReason(this.prisma, orderId, actorUserId, waiveReason, order.currency)
      return this.getById(tenantId, orderId)
    }
    const nextTotal = Math.round((Number(order.total) - prevFee + nextFee) * 1000) / 1000
    const history = shippingFeeHistoryFields(
      prevFee,
      nextFee,
      order.currency,
      isShippingFeeLowered(prevFee, nextFee) ? waiveReason : null,
    )
    await this.prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: orderId },
        data: {
          shippingFee: new Prisma.Decimal(nextFee),
          total: new Prisma.Decimal(nextTotal),
          customerShippingWaived: nextFee <= 0.0005,
          ...(!order.tags.includes(SHIPPING_EDITED_TAG) ? { tags: { push: SHIPPING_EDITED_TAG } } : {}),
          ...(order.labelPrintedAt ? { labelVersion: { increment: 1 } } : {}),
        },
      })
      const at = new Date()
      await tx.orderStatusHistory.create({
        data: {
          orderId,
          fromStatus: order.status,
          toStatus: order.status,
          actorUserId: actorUserId ?? null,
          reason: history.reason,
          reasonCode: history.reasonCode,
          reasonParams: {
            ...((history.reasonParams as Record<string, unknown> | undefined) ?? {}),
            changeSource: 'drawer',
          },
          enteredAt: at,
          exitedAt: at,
        },
      })
    })
    return this.getById(tenantId, orderId)
  }

  async patchCarrier(
    tenantId: string,
    orderId: string,
    body: {
      carrier?: string | null
      trackingNumber?: string | null
      carrierStatusRaw?: string | null
      deliveryAttempts?: number
      /** Si true, applique le mapping carrier → transition de statut. */
      applyStatusFromRaw?: boolean
    },
    actorUserId?: string,
  ) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: { id: true, status: true, carrier: true },
    })
    if (!order) throw new NotFoundException('Commande introuvable')

    const carrier =
      body.carrier !== undefined ? (body.carrier?.trim() || null) : undefined
    const trackingNumber =
      body.trackingNumber !== undefined
        ? (body.trackingNumber?.trim() || null)
        : undefined
    const carrierStatusRaw =
      body.carrierStatusRaw !== undefined
        ? (body.carrierStatusRaw?.trim() || null)
        : undefined
    const deliveryAttempts =
      body.deliveryAttempts != null
        ? Math.max(0, Math.floor(body.deliveryAttempts))
        : undefined

    const data: Prisma.OrderUpdateInput = {
      ...(carrier !== undefined ? { carrier } : {}),
      ...(trackingNumber !== undefined ? { trackingNumber } : {}),
      ...(carrierStatusRaw !== undefined ? { carrierStatusRaw } : {}),
      ...(deliveryAttempts !== undefined ? { deliveryAttempts } : {}),
      carrierUpdatedAt: new Date(),
    }

    await this.prisma.order.update({ where: { id: orderId }, data })

    if (body.applyStatusFromRaw && carrierStatusRaw) {
      const { mapCarrierRawStatus } = await import('./carrier-status-mapping')
      const mapped = mapCarrierRawStatus(
        carrier ?? order.carrier,
        carrierStatusRaw,
      )
      if (mapped && mapped !== order.status) {
        await this.transitions.transition(orderId, mapped, {
          tenantId,
          actorUserId,
          reason: `carrier:${carrierStatusRaw}`,
          source: 'drawer',
        })
      }
    }

    return this.getById(tenantId, orderId)
  }

  private toDetailRow(row: Parameters<OrdersService['toListRow']>[0] & {
    customerEmail: string | null
    shippingLocality?: string | null
    shippingLandmark?: string | null
    shippingZip?: string | null
    customerAddressRaw?: string | null
    shippingNotes: string | null
    deliveryNote?: string | null
    internalNote?: string | null
    packageOpen?: boolean | null
    paymentMethod: string | null
    externalStatus: string | null
    cancelled: boolean
    cancelFlagged: boolean
    externalChangeSummary: unknown
    createdAtExternal: Date | null
  }) {
    const lines = Array.isArray(row.lines) ? (row.lines as StoredOrderLine[]) : []
    const linePcts = effectiveLineDiscountPcts(lines, {
      total: Number(row.total),
      shippingFee: Number(row.shippingFee),
    })
      return {
      ...this.toListRow(row),
      customerEmail: row.customerEmail,
      shippingLocality: row.shippingLocality ?? null,
      shippingLandmark: row.shippingLandmark ?? null,
      shippingZip: row.shippingZip ?? null,
      customerAddressRaw: row.customerAddressRaw ?? null,
      shippingNotes: row.shippingNotes,
      deliveryNote: row.deliveryNote?.trim() || row.shippingNotes?.trim() || null,
      internalNote: row.internalNote ?? null,
      packageOpen: row.packageOpen ?? null,
      paymentMethod: row.paymentMethod,
      externalStatus: row.externalStatus,
      cancelled: row.cancelled,
      cancelFlagged: row.cancelFlagged,
      externalChangeSummary: row.externalChangeSummary,
      createdAtExternal: row.createdAtExternal?.toISOString() ?? null,
      lines: lines.map((l, i) => ({
        title: displayProductTitle(l.catalogTitle || l.title, l.variantTitle),
        variantTitle: l.variantTitle && !/^(default(\s*title)?|d[ée]faut)$/i.test(l.variantTitle.trim())
          ? l.variantTitle
          : null,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        ...(linePcts[i] ? { discountPct: linePcts[i] } : {}),
        imageUrl: l.catalogImageUrl || l.imageUrl || null,
        sku: l.sku ?? null,
        variantId: l.variantId ?? null,
        mappingStatus: l.mappingStatus ?? (l.variantId ? 'MAPPED' : 'UNMAPPED'),
        lineType: l.lineType ?? 'PRODUCT',
        ...(Number(l.unitsPerItem) > 1 ? { unitsPerItem: Number(l.unitsPerItem), channelQuantity: Number(l.channelQuantity) || undefined } : {}),
        productId: undefined as string | undefined,
        ...(l.isBundle
          ? {
              isBundle: true as const,
              bundleComponents: l.bundleComponents ?? [],
            }
          : {}),
        })),
      }
  }
}

const CANCEL_REASON_CODES = new Set<string>(Object.values(OrderCancelReason))

function parseCancelReason(reason?: string): OrderCancelReason | undefined {
  const raw = reason?.trim()
  if (!raw) return undefined
  const code = raw.split(':')[0]!.trim().toUpperCase()
  if (CANCEL_REASON_CODES.has(code)) return code as OrderCancelReason
  return OrderCancelReason.OTHER
}
