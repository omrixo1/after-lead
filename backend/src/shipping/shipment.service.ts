import { mapLimit, REQUEST_DB_CONCURRENCY } from '../common/map-limit'
import { perfStep } from '../common/perf-trace'
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common'
import { apiMessage, apiReasonFromError } from '../common/api-text'
import { formatGregorianDate } from '../common/gregorian-date'
import { carrierAddressLine, docText, isSenderAddressComplete, orderDiscountLabel, type DocLocale } from '@afterlead/shared'
import {
  InventoryMovementType,
  OrderStatus,
  Prisma,
  StockSourceMode,
  WmsPrepackAllocationStatus,
} from '@prisma/client'
import { courierRemark } from '../orders/scheduled-delivery'
import { createHash, randomBytes } from 'crypto'

import { CARRIER_NONE } from '../common/feature-flags'
import { isAfterLeadTracking, trackingValidForCarrier } from './carrier-tracking'
import { assertCarrierCallAllowed } from './carrier-guard'
import { storedReason } from '../common/stored-reason'
import { displayProductTitle } from '../confirmation/confirmation.types'
import type { StoredOrderLine } from '../inventory/inventory.types'
import { StockService } from '../inventory/stock.service'
import { WmsPackService } from '../inventory/wms-pack.service'
import { WmsPickService } from '../inventory/wms-pick.service'
import { LabelVerificationService } from '../inventory/label-verification.service'
import { WmsEtiquetageService } from '../inventory/wms-etiquetage.service'
import { orderEventRows, productIdsFromLines } from '../orders/order-domain-events'
import { OrderTransitionService } from '../orders/order-transition.service'
import { PrismaService } from '../prisma/prisma.service'
import { formatTnPhoneDisplay } from '../apps/core/normalized-order'
import { parseScanRaw } from '../scan/parse-scan-raw'
import { ScanTokenService } from '../scan/scan-token.service'
import { TenantCompanyService } from '../tenant/tenant-company.service'
import type { CarrierOrderInput } from './carrier/carrier.types'
import { CarrierRegistry } from './carrier/carrier-registry'
import { CarrierAccountsService } from './carrier-accounts.service'
import { orderCod } from './cod-amount'
import { IntigoActionsService } from './intigo/intigo-actions.service'
import { IntigoService } from './intigo/intigo.service'
import { IntigoApiError } from './intigo/intigo.types'
import { NO_SHIPMENT_LABEL_MESSAGE, NO_SHIPMENT_LABEL_PARCEL_MESSAGE } from './label-errors'
import { LabelPdfService } from './label-pdf.service'
import type {
  PrintLabelRow,
  PrintLabelsPayload,
  PrintPickingPayload,
} from './print-payload.types'
import { ShippingCostService } from './shipping-cost.service'
import { ShippingSettingsService } from './shipping-settings.service'
import { isLabelStale, isStaleLabelRead, labelBarcode } from './label-barcode'
import { ScanCodeResolver } from '../scan/scan-code-resolver.service'
import { labelOrderBase, labelQrUrl } from '@afterlead/shared'
import { code128LabelSvg } from './barcode-svg'
import { OrderCarrierService } from './order-carrier.service'

const LABEL_ORDER_INCLUDE = {
  carrierAccount: true,
  warehouse: {
    select: { name: true, phone: true, address: true, city: true, governorate: true },
  },
} satisfies Prisma.OrderInclude

type LabelOrder = Prisma.OrderGetPayload<{ include: typeof LABEL_ORDER_INCLUDE }>

const SYNC_WAREHOUSE_SELECT = {
  name: true,
  address: true,
  city: true,
  governorate: true,
  phone: true,
} as const satisfies Prisma.WarehouseSelect

type SyncOrder = Prisma.OrderGetPayload<{
  include: { warehouse: { select: typeof SYNC_WAREHOUSE_SELECT } }
}>

/** Shared across one bulk prepare: sender/carrier per warehouse, cost estimates run after transitions. */
type SyncShared = {
  senders: Map<string, ReturnType<TenantCompanyService['resolveSender']>>
  accounts: Map<string, ReturnType<CarrierAccountsService['resolveForOrder']>>
  deferredCosts: Array<{ orderId: string; carrierAccountId?: string }>
}

export type OrphanFulfillmentRepairAction = 'fixed' | 'awaiting_stock' | 'skipped' | 'failed'

export type OrphanFulfillmentRepairRow = {
  orderId: string
  externalNumber: string | null
  status: OrderStatus
  missingShipment: boolean
  missingReservation: boolean
  action: OrphanFulfillmentRepairAction
  detail: string
}

export type OrphanFulfillmentRepairReport = {
  scanned: number
  fixed: number
  awaitingStock: number
  skipped: number
  failed: number
  rows: OrphanFulfillmentRepairRow[]
}

export type SyncFailure = { orderId: string; reason: string; externalNumber?: string | null }
export type SyncOk = {
  orderId: string
  trackingNumber: string
  carrier: string
  pickupDate: string
  printedByCarrier: boolean
  externalNumber?: string | null
}
export type SyncResult = {
  ok: SyncOk[]
  failed: SyncFailure[]
  total: number
  done: number
}

export type PrepareResult = SyncResult & {
  targetStatus: 'CONFIRMED' | 'PACKING'
}

export type ScanVerification =
  | 'ok'
  | 'lot'
  | 'revoked'
  | 'cancelled'
  | 'already_ready'
  | 'wrong_status'
  | 'not_found'
  /** A well-formed QR of another workspace. */
  | 'other_workspace'
  /** The label scanned is an older version of the one the order needs now. */
  | 'label_stale'

export type ScanVerifyResult = {
  verification: ScanVerification
  message: string
  raw: string
  orderId?: string
  lotId?: string
  lotRef?: string
  orderCount?: number
  orderIds?: string[]
  /** Lot scan: refs to pull out of the box (first 5) and their total. */
  removeRefs?: string[]
  removeTotal?: number
  externalNumber?: string | null
  customerName?: string | null
  phone?: string | null
  governorate?: string | null
  productsSummary?: string
  total?: number
  currency?: string
  status?: OrderStatus
  statusLabel?: string
}

export type ScanBatchAction = 'mark_ready' | 'reprint' | 'add_to_manifest' | 'receive_return'

export type ScanBatchResult = {
  action: ScanBatchAction
  ok: Array<{ orderId: string; externalNumber?: string | null }>
  failed: Array<{ orderId: string; reason: string; externalNumber?: string | null }>
  total: number
  ignored: number
  /** Données HTML pour impression same-page (action reprint). */
  printLabels?: PrintLabelsPayload | null
  /** PDF carrier — télécharger / ouvrir viewer (base64). */
  pdfBase64?: string | null
  /** Intigo reprint: the client prints via labels-pdf (signed bordereau), never an After Lead label. */
  printCarrierBordereau?: string[] | null
  manifestId?: string | null
}

const STATUS_LABEL_FR: Partial<Record<OrderStatus, string>> = {
  [OrderStatus.PENDING]: 'En attente',
  [OrderStatus.CONFIRMED]: 'Confirmée',
  [OrderStatus.AWAITING_STOCK]: 'Attente stock',
  [OrderStatus.PACKING]: 'En préparation',
  [OrderStatus.READY_TO_SHIP]: 'Prêt à expédier',
  [OrderStatus.SHIPPED]: 'Expédiée',
  [OrderStatus.OUT_FOR_DELIVERY]: 'En livraison',
  [OrderStatus.DELIVERED]: 'Livrée',
  [OrderStatus.CANCELLED]: 'Annulée',
  [OrderStatus.RETURNED]: 'Retournée',
  [OrderStatus.RETURN_IN_TRANSIT]: 'Retour en cours',
}

/** Units of the quantity offer behind the order discount (« Remise (offre 2 unités) »); null when it is not per-line. */
function discountOfferUnits(lines: unknown): number | null {
  if (!Array.isArray(lines)) return null
  const units = (lines as Array<{ quantity?: number; channelDiscountPct?: number }>)
    .filter((l) => Number(l.channelDiscountPct) > 0)
    .reduce((sum, l) => sum + (Number(l.quantity) || 0), 0)
  return units > 1 ? units : null
}

@Injectable()
export class ShipmentService {
  private readonly logger = new Logger(ShipmentService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: CarrierAccountsService,
    private readonly settings: ShippingSettingsService,
    private readonly registry: CarrierRegistry,
    private readonly labels: LabelPdfService,
    private readonly scanTokens: ScanTokenService,
    private readonly transitions: OrderTransitionService,
    private readonly company: TenantCompanyService,
    private readonly stock: StockService,
    private readonly shippingCosts: ShippingCostService,
    @Optional() private readonly intigo?: IntigoService,
    @Optional() private readonly intigoActions?: IntigoActionsService,
    @Optional() private readonly wmsPack?: WmsPackService,
    @Optional() private readonly wmsPick?: WmsPickService,
    @Optional() private readonly labelVerification?: LabelVerificationService,
    @Optional() private readonly etiquetage?: WmsEtiquetageService,
    @Optional() private readonly orderCarriers?: OrderCarrierService,
  ) {}

  /**
   * Sync carrier — READY_TO_SHIP (legacy bulk « Envoyer au livreur »).
   */
  async syncBulk(
    tenantId: string,
    orderIds: string[],
    opts?: { carrierAccountId?: string },
  ): Promise<SyncResult> {
    const settings = await this.settings.getSettings(tenantId)
    const pickupDate = this.settings.computePickupDate(settings.dailyCutoffTime)
    const ok: SyncResult['ok'] = []
    const failed: SyncFailure[] = []

    for (const orderId of orderIds) {
      try {
        const result = await this.syncOne(tenantId, orderId, {
          carrierAccountId: opts?.carrierAccountId,
          pickupDate,
          settings,
          allowStatuses: [OrderStatus.READY_TO_SHIP],
        })
        ok.push(result)
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err)
        this.logger.warn(`sync ${orderId}: ${reason}`)
        failed.push({ orderId, reason })
      }
    }
    return { ok, failed, total: orderIds.length, done: ok.length + failed.length }
  }

  /**
   * Pré-création groupée Intigo (batch-by-name) pour un envoi en
   * préparation : résout le compte comme `syncOne`, groupe par compte,
   * crée par lots de 100 et persiste tracking / délégation déduite /
   * erreurs par commande. Ne lève jamais : la boucle unitaire qui suit
   * produit le rapport final.
   */
  private async preCreateIntigoBatch(
    tenantId: string,
    orderIds: string[],
    explicitAccountId?: string,
  ): Promise<void> {
    if (!this.intigo || !orderIds.length || explicitAccountId === CARRIER_NONE) return
    try {
      const orders = await this.prisma.order.findMany({
        where: { id: { in: orderIds }, tenantId },
      })
      const eligible = orders.filter((o) => {
        if (o.cancelled || o.status === OrderStatus.CANCELLED) return false
        // Real Intigo NID already present — skip. Provisional AL… must still be created at Intigo.
        if (
          o.shipmentSyncedAt &&
          o.trackingNumber &&
          !isAfterLeadTracking(o.trackingNumber) &&
          o.carrier === 'intigo'
        ) {
          return false
        }
        return (
          o.status === OrderStatus.CONFIRMED ||
          o.status === OrderStatus.AWAITING_STOCK ||
          o.status === OrderStatus.PACKING ||
          o.status === OrderStatus.READY_TO_SHIP
        )
      })
      const byAccount = new Map<string, { accountId: string; orders: typeof eligible }>()
      const accountByKey = new Map<string, ReturnType<CarrierAccountsService['resolveForOrder']>>()
      for (const order of eligible) {
        const key = [
          explicitAccountId ?? '',
          order.warehouseId ?? '',
          order.shippingGov ?? '',
          order.shippingCity ?? '',
          order.boutiqueId ?? '',
        ].join('|')
        let accountPromise = accountByKey.get(key)
        if (!accountPromise) {
          accountPromise = this.accounts.resolveForOrder(tenantId, order.warehouseId, explicitAccountId, {
            warehouseId: order.warehouseId,
            shippingGov: order.shippingGov,
            shippingCity: order.shippingCity,
            boutiqueId: order.boutiqueId,
          })
          accountByKey.set(key, accountPromise)
        }
        const account = await accountPromise
        if (!account || account.carrierKey !== 'intigo') continue
        const group = byAccount.get(account.id) ?? { accountId: account.id, orders: [] }
        group.orders.push(order)
        byAccount.set(account.id, group)
      }
      for (const group of byAccount.values()) {
        const account = await this.prisma.carrierAccount.findUnique({
          where: { id: group.accountId },
        })
        if (!account) continue
        const outcomes = await this.intigo.createParcelsForOrders({
          account,
          orders: group.orders,
        })
        for (const [orderId, outcome] of outcomes) {
          await this.intigo.persistCreateOutcome(orderId, account.id, outcome)
        }
      }
    } catch (err) {
      this.logger.warn(
        `Intigo pré-batch: ${err instanceof Error ? err.message : err} — repli unitaire`,
      )
    }
  }

  /**
   * Prérequis globaux avant un lot « Envoyer en préparation ».
   * Évite N échecs identiques (infos Entreprise, entrepôt, transporteur).
   */
  async checkPreparePrerequisites(
    tenantId: string,
    opts?: { warehouseId?: string | null; carrierAccountId?: string | null },
  ): Promise<{
    ok: boolean
    blockers: Array<{
      code: 'company' | 'warehouse' | 'carrier' | 'sender'
      message: string
      missingFields?: string[]
      href?: string
    }>
  }> {
    const blockers: Array<{
      code: 'company' | 'warehouse' | 'carrier' | 'sender'
      message: string
      missingFields?: string[]
      href?: string
    }> = []

    const carrierId = opts?.carrierAccountId?.trim()
    const checkCarrier = Boolean(carrierId && carrierId !== CARRIER_NONE && carrierId !== 'none')
    const [company, warehouseCount, wh, account, sender] = await Promise.all([
      this.company.get(tenantId),
      this.prisma.warehouse.count({
        where: { tenantId, active: true, archivedAt: null },
      }),
      opts?.warehouseId
        ? this.prisma.warehouse.findFirst({
            where: {
              id: opts.warehouseId,
              tenantId,
              active: true,
              archivedAt: null,
            },
            select: { id: true, governorate: true, city: true, address: true },
          })
        : this.prisma.warehouse.findFirst({
            where: { tenantId, isDefault: true, archivedAt: null },
            select: { id: true, governorate: true, city: true, address: true },
          }),
      checkCarrier
        ? this.prisma.carrierAccount.findFirst({
            where: { id: carrierId!, tenantId },
            select: { id: true, active: true, name: true },
          })
        : Promise.resolve(null),
      this.company.resolveSender(tenantId, opts?.warehouseId ?? null, null),
    ])
    const warehouseReady =
      typeof this.company.warehouseAddressReady === 'function'
        ? this.company.warehouseAddressReady(wh)
        : isSenderAddressComplete(wh)
    const companyAddressReady = Boolean(
      company.address?.trim() || company.city?.trim() || company.governorate?.trim(),
    )
    if (!warehouseReady && !companyAddressReady && !sender.address.trim()) {
      blockers.push({
        code: 'sender',
        ...apiMessage('shipping.blockerSenderAddress'),
        missingFields: ['address'],
        href: '/app/settings/inventaire/entrepots',
      })
    }
    if (!company.tradeName && !company.legalName) {
      blockers.push({
        code: 'company',
        ...apiMessage('shipping.blockerCompany', { missing: 'Nom commercial' }),
        missingFields: ['Nom commercial'],
        href: '/app/settings/entreprise',
      })
    } else if (!company.phone?.trim() && !sender.phone.trim()) {
      blockers.push({
        code: 'company',
        ...apiMessage('shipping.blockerCompany', { missing: 'Téléphone' }),
        missingFields: ['Téléphone'],
        href: '/app/settings/entreprise',
      })
    }

    if (warehouseCount === 0) {
      blockers.push({
        code: 'warehouse',
        ...apiMessage('shipping.blockerNoWarehouse'),
        href: '/app/products/locations',
      })
    } else if (opts?.warehouseId) {
      if (!wh) {
        blockers.push({
          code: 'warehouse',
          ...apiMessage('shipping.blockerWarehouseInactive'),
          href: '/app/products/locations',
        })
      }
    }

    if (checkCarrier) {
      if (!account) {
        blockers.push({
          code: 'carrier',
          ...apiMessage('shipping.blockerCarrierMissing'),
          href: '/app/settings/livraison',
        })
      } else if (account.active === false) {
        blockers.push({
          code: 'carrier',
          ...apiMessage('shipping.blockerCarrierDisabled', { name: account.name }),
          href: '/app/settings/livraison',
        })
      }
    }

    return { ok: blockers.length === 0, blockers }
  }

  /**
   * Moves the orders not yet in `warehouseId` (reserve follows), one at a time: moves of
   * orders sharing variants lock the same stock rows. Failures stay in their warehouse.
   */
  private async moveToWarehouse(
    tenantId: string,
    orderIds: string[],
    warehouseId: string,
    actorUserId: string,
  ): Promise<SyncFailure[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        id: { in: orderIds },
        tenantId,
        OR: [{ warehouseId: null }, { warehouseId: { not: warehouseId } }],
      },
      select: { id: true, externalNumber: true },
    })
    const failed: SyncFailure[] = []
    for (const row of rows) {
      try {
        await this.stock.changeOrderWarehouse({ tenantId, orderId: row.id, warehouseId, actorUserId })
      } catch (err) {
        const { reason } = apiReasonFromError(err)
        this.logger.warn(`prepare move ${row.id} → ${warehouseId}: ${reason}`)
        failed.push({ orderId: row.id, reason, externalNumber: row.externalNumber })
      }
    }
    return failed
  }

  /**
   * « Entrepôt assigné » with no warehouse on the order: stock already reserved for it
   * pins the order to that warehouse; otherwise it moves to the default warehouse (where
   * its pick task goes) with its reservation. Fulfillment-partner orders are left alone.
   */
  private async assignMissingWarehouse(
    tenantId: string,
    orderIds: string[],
    defaultWarehouseId: string,
    actorUserId: string,
  ): Promise<SyncFailure[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        id: { in: orderIds },
        tenantId,
        warehouseId: null,
        fulfillmentAccountId: null,
        status: { in: [OrderStatus.CONFIRMED, OrderStatus.AWAITING_STOCK] },
      },
      select: { id: true },
    })
    if (!rows.length) return []
    const movements = await this.prisma.inventoryMovement.findMany({
      where: {
        tenantId,
        orderId: { in: rows.map((r) => r.id) },
        type: { in: [InventoryMovementType.RESERVE, InventoryMovementType.RELEASE] },
      },
      orderBy: { createdAt: 'asc' },
      select: { orderId: true, type: true, warehouseId: true },
    })
    const held = new Map<string, { open: number; warehouseId: string }>()
    for (const m of movements) {
      if (!m.orderId) continue
      const h = held.get(m.orderId) ?? { open: 0, warehouseId: m.warehouseId }
      if (m.type === InventoryMovementType.RESERVE) {
        h.open += 1
        h.warehouseId = m.warehouseId
      } else {
        h.open -= 1
      }
      held.set(m.orderId, h)
    }
    const toMove: string[] = []
    for (const row of rows) {
      const h = held.get(row.id)
      if (h && h.open > 0) {
        await this.prisma.order.updateMany({
          where: { id: row.id, tenantId, warehouseId: null },
          data: { warehouseId: h.warehouseId },
        })
      } else {
        toMove.push(row.id)
      }
    }
    return toMove.length ? this.moveToWarehouse(tenantId, toMove, defaultWarehouseId, actorUserId) : []
  }

  /**
   * Confirmées / Attente stock|colis → sync carrier + handoff (releasedToWarehouseAt).
   * With WMS: stay CONFIRMED (À préparer / À étiqueter). Without WMS: PACKING (legacy).
   * Carrier failures: stay at source status + shipmentLastError (Bloquées).
   * Also accepts PACKING / READY_TO_SHIP without label (orphan repair).
   */
  async sendToPreparation(
    tenantId: string,
    requestedIds: string[],
    opts: { carrierAccountId?: string; actorUserId: string; warehouseId?: string | null },
  ): Promise<PrepareResult> {
    const [pre, settings, stockSettings] = await Promise.all([
      perfStep('prepare.prerequisites', () =>
        this.checkPreparePrerequisites(tenantId, {
          carrierAccountId: opts.carrierAccountId,
        }),
      ),
      perfStep('prepare.settings', () => this.settings.getSettings(tenantId)),
      perfStep('prepare.stockSettings', () => this.stock.getSettings(tenantId)),
    ])
    if (!pre.ok) {
      throw new BadRequestException(pre.blockers[0]?.message ?? 'Prérequis manquants')
    }

    const pickupDate = this.settings.computePickupDate(settings.dailyCutoffTime)
    const ok: SyncOk[] = []
    const failed: SyncFailure[] = []

    // Entrepôt choisi dans le dialogue : même service que POST /inventory/orders/:id/warehouse,
    // avant toute sync (expéditeur / compte transporteur dépendent de l’entrepôt).
    // An order never enters preparation without a warehouse.
    const defaultWarehouseId = stockSettings.defaultWarehouse?.id
    // Pick tasks / waves exist only with locations on, or with wave picking explicitly enabled.
    const pickFlow = stockSettings.wmsEnabled || stockSettings.wmsWavePicking
    const moveFailed = opts.warehouseId
      ? await perfStep('prepare.moveWarehouse', () =>
          this.moveToWarehouse(tenantId, requestedIds, opts.warehouseId!, opts.actorUserId),
        )
      : defaultWarehouseId
        ? await perfStep('prepare.assignWarehouse', () =>
            this.assignMissingWarehouse(tenantId, requestedIds, defaultWarehouseId, opts.actorUserId),
          )
        : []
    failed.push(...moveFailed)
    const skipped = new Set(moveFailed.map((f) => f.orderId))
    const orderIds = skipped.size ? requestedIds.filter((id) => !skipped.has(id)) : requestedIds

    // Intigo : création groupée batch-by-name (≤100 par appel) avant la
    // boucle unitaire — les succès y sont déjà synchronisés, les échecs
    // portent leur erreur et restent Confirmées / En préparation.
    await perfStep('prepare.intigoPreBatch', () =>
      this.preCreateIntigoBatch(tenantId, orderIds, opts.carrierAccountId),
    )

    const loaded = await perfStep('prepare.loadOrders', () =>
      this.prisma.order.findMany({
        where: { id: { in: orderIds }, tenantId },
        include: { warehouse: { select: SYNC_WAREHOUSE_SELECT } },
      }),
    )
    const byId = new Map(loaded.map((o) => [o.id, o]))
    const shared: SyncShared = { senders: new Map(), accounts: new Map(), deferredCosts: [] }
    // Colis prêts: the carrier is called when the scanned parcels are sent (« À étiqueter » → Envoyer), not here.
    // Until then the order carries an After Lead tracking number (provisional); an explicit choice is honoured.
    const deferCarrier = !opts.carrierAccountId && stockSettings.reservationMode === 'PARCEL_ONLY'
    const syncCtx = {
      carrierAccountId: deferCarrier ? CARRIER_NONE : opts.carrierAccountId,
      pickupDate,
      settings,
    }

    // One order at a time, sync then transition, in the order received: when the request dies
    // midway, every order before it is fully done and none is left synced but not transitioned.
    for (const orderId of orderIds) {
      const order = byId.get(orderId)
      const externalNumber = order?.externalNumber ?? null
      try {
        if (!order) throw new Error('Commande introuvable')
        if (order.cancelled || order.status === OrderStatus.CANCELLED) {
          throw new Error('Commande annulée')
        }

        // Idempotent: already handed off (e.g. double-click / second job).
        if (
          order.releasedToWarehouseAt &&
          order.shipmentSyncedAt &&
          order.trackingNumber &&
          (order.status === OrderStatus.CONFIRMED ||
            order.status === OrderStatus.PACKING ||
            order.status === OrderStatus.READY_TO_SHIP)
        ) {
          ok.push({
            orderId: order.id,
            trackingNumber: order.trackingNumber,
            carrier: order.carrier ?? 'unknown',
            pickupDate: (order.pickupDate ?? pickupDate).toISOString(),
            printedByCarrier: false,
            externalNumber,
          })
          continue
        }

        const orphanFulfillment =
          (order.status === OrderStatus.PACKING ||
            order.status === OrderStatus.READY_TO_SHIP) &&
          (!order.shipmentSyncedAt || !order.trackingNumber)

        if (
          order.status === OrderStatus.CONFIRMED ||
          order.status === OrderStatus.AWAITING_STOCK ||
          order.status === OrderStatus.AWAITING_PARCEL
        ) {
          const synced = await perfStep('prepare.syncOne', () =>
            this.syncOne(
              tenantId,
              orderId,
              {
                ...syncCtx,
                allowStatuses: [
                  OrderStatus.CONFIRMED,
                  OrderStatus.AWAITING_STOCK,
                  OrderStatus.AWAITING_PARCEL,
                ],
              },
              { preloaded: order, shared },
            ),
          )

          // Handoff: sync carrier, mark releasedToWarehouseAt.
          // Pick flow (locations on, or wave picking on) → stay CONFIRMED (warehouse backlog): picking then
          // moves the order to PACKING. Locations off and no waves → straight to PACKING, no pick tasks.
          const releasePatch = {
            shipmentLastError: null as string | null,
            releasedToWarehouseAt: new Date(),
          }
          const targetStatus = pickFlow ? OrderStatus.CONFIRMED : OrderStatus.PACKING
          if (order.status !== targetStatus) {
            const transitioned = await this.transitions.transition(orderId, targetStatus, {
              tenantId,
              actorUserId: opts.actorUserId,
              reason: storedReason('sendToPacking').reason,
              source: 'shipping',
              orderPatch: releasePatch,
              stockSettings,
            })
            if (transitioned.appliedStatus !== targetStatus) {
              throw new Error(
                transitioned.shortages?.length
                  ? stockSettings.reservationMode === 'PARCEL_ONLY'
                    ? `Colis insuffisants — reste en attente de colis`
                    : `Stock insuffisant — reste en attente de stock`
                  : `Transmission refusée (statut ${transitioned.appliedStatus})`,
              )
            }
          } else {
            await this.prisma.order.update({
              where: { id: orderId },
              data: releasePatch,
            })
          }
          ok.push({ ...synced, externalNumber })
        } else if (orphanFulfillment) {
          const reserved = await this.ensureReservationOrDemote(
            tenantId,
            order,
            opts.actorUserId,
          )
          if (reserved === 'awaiting_stock') {
            throw new Error(
              'Stock insuffisant — commande renvoyée en attente de stock',
            )
          }
          const synced = await this.syncOne(
            tenantId,
            orderId,
            { ...syncCtx, allowStatuses: [OrderStatus.PACKING, OrderStatus.READY_TO_SHIP] },
            { preloaded: order, shared },
          )
          await this.prisma.order.update({
            where: { id: orderId },
            data: { shipmentLastError: null },
          })
          ok.push({ ...synced, externalNumber })
        } else {
          throw new Error(`Statut ${order.status} — attendu CONFIRMED|AWAITING_STOCK`)
        }
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err)
        this.logger.warn(`prepare ${orderId}: ${reason}`)
        await this.prisma.order
          .updateMany({
            where: {
              id: orderId,
              tenantId,
              status: {
                in: [
                  OrderStatus.CONFIRMED,
                  OrderStatus.AWAITING_STOCK,
                  OrderStatus.AWAITING_PARCEL,
                  OrderStatus.PACKING,
                  OrderStatus.READY_TO_SHIP,
                ],
              },
            },
            data: { shipmentLastError: reason.slice(0, 500) },
          })
          .catch(() => undefined)
        failed.push({ orderId, reason, externalNumber })
      }
    }

    // Phase 3 — estimated costs + optional discrete pick (wave mode waits for wave start).
    const discretePick =
      stockSettings.wmsEnabled &&
      !stockSettings.wmsWavePicking &&
      ok.length > 0 &&
      this.wmsPick
    await Promise.all([
      perfStep('prepare.shippingCosts', () =>
        mapLimit(shared.deferredCosts, REQUEST_DB_CONCURRENCY, (c) =>
          this.shippingCosts
            .applyEstimateFromTariff(c.orderId, c.carrierAccountId ? { carrierAccountId: c.carrierAccountId } : undefined)
            .catch((err) =>
              this.logger.warn(
                `prepare cost estimate ${c.orderId}: ${err instanceof Error ? err.message : String(err)}`,
              ),
            ),
        ),
      ),
      discretePick
        ? perfStep('prepare.wmsPickTasks', () =>
            this.wmsPick!.createPickTasksForOrders(
              tenantId,
              ok.map((o) => o.orderId),
              { actorUserId: opts.actorUserId },
            ),
          ).catch((err) =>
            this.logger.warn(
              `prepare WMS pick tasks: ${err instanceof Error ? err.message : String(err)}`,
            ),
          )
        : Promise.resolve(),
    ])

    return {
      ok,
      failed,
      total: orderIds.length,
      done: ok.length + failed.length,
      targetStatus: pickFlow ? 'CONFIRMED' : 'PACKING',
    }
  }

  /**
   * Send one scanned parcel: create its shipment at the carrier (once — a retry finds the shipment and does not create
   * it again), then move the order « À étiqueter » → « Prêt à expédier ». Throws the carrier's own message on failure,
   * leaving the order untouched.
   */
  async sendScannedOrder(
    tenantId: string,
    orderId: string,
    opts: { carrierAccountId: string; actorUserId: string },
  ): Promise<{ trackingNumber: string; carrierKey: string; carrierName: string; previousTracking: string | null; created: boolean }> {
    // Independent reads go out together (each statement is a round trip to the database).
    const [account, order, settings] = await Promise.all([
      this.prisma.carrierAccount.findFirst({
        where: { id: opts.carrierAccountId, tenantId, active: true },
      }),
      this.prisma.order.findFirst({
        where: { id: orderId, tenantId },
        include: { warehouse: { select: SYNC_WAREHOUSE_SELECT } },
      }),
      this.settings.getSettings(tenantId),
    ])
    if (!account) throw new Error('Livreur introuvable ou désactivé')
    if (!order) throw new Error('Commande introuvable')
    if (order.cancelled || order.status === OrderStatus.CANCELLED) throw new Error('Commande annulée')

    const sameCarrier = order.carrierAccountId === account.id && order.carrier !== CARRIER_NONE
    const hasValidCarrierRef =
      Boolean(order.trackingNumber) && trackingValidForCarrier(account.carrierKey, order.trackingNumber)
    if (
      order.status === OrderStatus.READY_TO_SHIP &&
      sameCarrier &&
      hasValidCarrierRef
    ) {
      // Already sent (double click, second job): nothing to do — only with a real carrier NID.
      return {
        trackingNumber: order.trackingNumber!,
        carrierKey: account.carrierKey,
        carrierName: account.name,
        previousTracking: null,
        created: false,
      }
    }
    if (order.status !== OrderStatus.CONFIRMED) {
      throw new Error(`Statut ${order.status} — attendu CONFIRMED (À étiqueter)`)
    }
    if (
      order.shipmentSyncedAt &&
      order.trackingNumber &&
      order.carrier !== CARRIER_NONE &&
      !isAfterLeadTracking(order.trackingNumber) &&
      !sameCarrier
    ) {
      throw new Error(`Colis déjà créé chez un autre livreur (${order.carrier ?? '?'})`)
    }
    // Strip a stale AL… / wrong-carrier tracking so syncOne creates at this carrier.
    if (order.trackingNumber && !trackingValidForCarrier(account.carrierKey, order.trackingNumber)) {
      await this.prisma.order.update({
        where: { id: order.id },
        data: {
          trackingNumber: null,
          carrierRef: null,
          carrier: CARRIER_NONE,
          carrierAccountId: null,
          shipmentSyncedAt: null,
          labelPrecreatedAt: null,
          carrierStatusRaw: null,
        },
      })
      order.trackingNumber = null
      order.carrierRef = null
      order.carrier = CARRIER_NONE
      order.carrierAccountId = null
      order.shipmentSyncedAt = null
    }

    const pickupDate = this.settings.computePickupDate(settings.dailyCutoffTime)
    const previousTracking = order.carrier === CARRIER_NONE ? order.trackingNumber : null
    const alreadyAtCarrier = Boolean(sameCarrier && hasValidCarrierRef && order.shipmentSyncedAt)
    // Idempotent: an order already created at this carrier is reused, never created twice.
    const synced = await this.syncOne(
      tenantId,
      orderId,
      {
        carrierAccountId: account.id,
        pickupDate,
        settings,
        allowStatuses: [OrderStatus.CONFIRMED],
        replaceProvisional: true,
        viaScanSend: true,
      },
      { preloaded: order },
    )
    // The parcel now exists at this carrier because of this flow (not the old one): it stays sendable on a retry.
    if (!this.etiquetage) throw new Error('Étiquetage indisponible')
    const [, committed] = await Promise.all([
      this.prisma.order.updateMany({
        where: { id: order.id, tenantId, labelPrecreatedAt: null },
        data: { labelPrecreatedAt: new Date() },
      }),
      this.etiquetage.commitReady(
        tenantId,
        { id: order.id, status: order.status, stageId: order.stageId },
        opts.actorUserId,
        { awaitFinalize: true },
      ),
    ])
    if (!committed) throw new Error('Aucun sac réservé pour cette commande')
    await this.prisma.order.updateMany({
      where: { id: order.id, tenantId },
      data: { shipmentLastError: null, releasedToWarehouseAt: order.releasedToWarehouseAt ?? new Date() },
    })
    return {
      trackingNumber: synced.trackingNumber,
      carrierKey: account.carrierKey,
      carrierName: account.name,
      previousTracking,
      created: !alreadyAtCarrier,
    }
  }

  /**
   * Parcels that reach « Prêt à expédier » without going through the scan → send flow (Étiquetage station): create the
   * shipment at the carrier the assignment rules / defaults pick, replacing the provisional After Lead number.
   * No carrier resolved = « Sans transporteur »: the After Lead number stays.
   */
  async ensureCarrierForOrder(tenantId: string, orderId: string, _actorUserId?: string): Promise<void> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      include: { warehouse: { select: SYNC_WAREHOUSE_SELECT } },
    })
    if (!order || (order.status !== OrderStatus.CONFIRMED && order.status !== OrderStatus.READY_TO_SHIP)) return
    if (order.shipmentSyncedAt && order.trackingNumber && order.carrier !== CARRIER_NONE) return
    const account = await this.accounts.resolveForOrder(tenantId, order.warehouseId, null, {
      warehouseId: order.warehouseId,
      shippingGov: order.shippingGov,
      shippingCity: order.shippingCity,
      boutiqueId: order.boutiqueId,
    })
    if (!account) return
    await this.sendCreateOnly(tenantId, order, account.id)
  }

  private async sendCreateOnly(tenantId: string, order: SyncOrder, carrierAccountId: string) {
    const settings = await this.settings.getSettings(tenantId)
    await this.syncOne(
      tenantId,
      order.id,
      {
        carrierAccountId,
        pickupDate: this.settings.computePickupDate(settings.dailyCutoffTime),
        settings,
        allowStatuses: [OrderStatus.CONFIRMED, OrderStatus.READY_TO_SHIP],
        replaceProvisional: true,
      },
      { preloaded: order },
    )
  }

  /** Current status of a prepare batch, read after an interrupted warehouse handoff. */
  async prepareStatus(tenantId: string, orderIds: string[]) {
    const orders = await this.prisma.order.findMany({
      where: { tenantId, id: { in: [...new Set(orderIds)].slice(0, 500) } },
      select: { id: true, externalNumber: true, status: true, shipmentLastError: true },
    })
    return {
      orders: orders.map((o) => ({
        orderId: o.id,
        externalNumber: o.externalNumber,
        status: o.status,
        lastError: o.shipmentLastError,
      })),
    }
  }

  /**
   * Répare PACKING / READY_TO_SHIP sans shipment et/ou sans réservation.
   * Stock OK → réserve + crée l'étiquette ; sinon → AWAITING_STOCK + note.
   */
  async repairOrphanFulfillmentOrders(
    tenantId: string | null,
    opts?: { actorUserId?: string; dryRun?: boolean },
  ): Promise<OrphanFulfillmentRepairReport> {
    const dryRun = opts?.dryRun === true
    const actorUserId = opts?.actorUserId ?? 'repair-script'
    const where: Prisma.OrderWhereInput = {
      status: { in: [OrderStatus.PACKING, OrderStatus.READY_TO_SHIP] },
      cancelled: false,
      ...(tenantId ? { tenantId } : {}),
    }
    const orders = await this.prisma.order.findMany({
      where,
      select: {
        id: true,
        tenantId: true,
        status: true,
        externalNumber: true,
        shipmentSyncedAt: true,
        trackingNumber: true,
        lines: true,
        deliveryNote: true,
      },
      take: 5000,
    })

    const settingsByTenant = new Map<string, Awaited<ReturnType<ShippingSettingsService['getSettings']>>>()
    const stockModeByTenant = new Map<string, StockSourceMode>()
    const rows: OrphanFulfillmentRepairRow[] = []

    for (const order of orders) {
      const missingShipment = !order.shipmentSyncedAt || !order.trackingNumber
      let missingReservation = false
      let stockMode = stockModeByTenant.get(order.tenantId)
      if (!stockMode) {
        const inv = await this.stock.getSettings(order.tenantId)
        stockMode = inv.stockSourceMode
        stockModeByTenant.set(order.tenantId, stockMode)
      }
      if (stockMode !== StockSourceMode.CHANNEL) {
        missingReservation = !(await this.stock.hasActiveReservation(order.id))
      }
      if (!missingShipment && !missingReservation) {
        continue
      }

      const base: Omit<OrphanFulfillmentRepairRow, 'action' | 'detail'> = {
        orderId: order.id,
        externalNumber: order.externalNumber,
        status: order.status,
        missingShipment,
        missingReservation,
      }

      if (dryRun) {
        rows.push({
          ...base,
          action: 'skipped',
          detail: 'dry-run — aucune écriture',
        })
        continue
      }

      try {
        if (missingReservation) {
          const demoted = await this.ensureReservationOrDemote(
            order.tenantId,
            order,
            actorUserId,
          )
          if (demoted === 'awaiting_stock') {
            rows.push({
              ...base,
              action: 'awaiting_stock',
              detail: 'Stock insuffisant — renvoyée en attente de stock',
            })
            continue
          }
        }

        if (missingShipment) {
          let shipSettings = settingsByTenant.get(order.tenantId)
          if (!shipSettings) {
            shipSettings = await this.settings.getSettings(order.tenantId)
            settingsByTenant.set(order.tenantId, shipSettings)
          }
          const pickupDate = this.settings.computePickupDate(shipSettings.dailyCutoffTime)
          await this.syncOne(order.tenantId, order.id, {
            pickupDate,
            settings: shipSettings,
            allowStatuses: [OrderStatus.PACKING, OrderStatus.READY_TO_SHIP],
          })
        }

        rows.push({
          ...base,
          action: 'fixed',
          detail: [
            missingReservation ? 'réservation créée' : null,
            missingShipment ? 'étiquette créée' : null,
          ]
            .filter(Boolean)
            .join(' + '),
        })
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err)
        this.logger.warn(`repair orphan ${order.id}: ${detail}`)
        rows.push({ ...base, action: 'failed', detail })
      }
    }

    return {
      scanned: orders.length,
      fixed: rows.filter((r) => r.action === 'fixed').length,
      awaitingStock: rows.filter((r) => r.action === 'awaiting_stock').length,
      skipped: rows.filter((r) => r.action === 'skipped').length,
      failed: rows.filter((r) => r.action === 'failed').length,
      rows,
    }
  }

  /**
   * @returns `ok` si réservation déjà là ou créée ; `awaiting_stock` si démotée.
   */
  private async ensureReservationOrDemote(
    tenantId: string,
    order: {
      id: string
      status: OrderStatus
      lines: unknown
      deliveryNote?: string | null
      externalNumber?: string | null
    },
    actorUserId: string,
  ): Promise<'ok' | 'awaiting_stock'> {
    const inv = await this.stock.getSettings(tenantId)
    if (inv.stockSourceMode === StockSourceMode.CHANNEL) return 'ok'
    if (await this.stock.hasActiveReservation(order.id)) return 'ok'

    const lines = (Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[]
    const reserve = await this.stock.tryReserveOrder({
      tenantId,
      orderId: order.id,
      lines,
      actorUserId,
    })
    if (reserve.ok) return 'ok'

    const note = [
      order.deliveryNote?.trim() || null,
      `[réparation] Passage manuel vers ${order.status} sans réservation — stock insuffisant, renvoyée en attente de stock.`,
    ]
      .filter(Boolean)
      .join('\n')

    await this.transitions.transition(order.id, OrderStatus.AWAITING_STOCK, {
      tenantId,
      actorUserId,
      reason: storedReason('repairPackingNoReservation').reason,
      source: 'shipping',
      orderPatch: { deliveryNote: note.slice(0, 2000) },
    })
    return 'awaiting_stock'
  }

  private codes: ScanCodeResolver | null = null
  /** The shared reader of scanned codes (barcode, tracking number, QR link): same one as every other scan screen. */
  private codeResolver(): ScanCodeResolver {
    return (this.codes ??= new ScanCodeResolver(this.prisma, this.scanTokens))
  }

  /**
   * Vérifie un code scanné sans changer le statut.
   * Autre tenant → not_found (pas de fuite).
   */
  async scanVerify(
    tenantId: string,
    raw: string,
    context: 'pack' | 'manifest' | 'returns' = 'pack',
  ): Promise<ScanVerifyResult> {
    const t0 = Date.now()
    const q = raw.trim()
    if (!q) {
      return { verification: 'not_found', message: 'Code inconnu', raw: q }
    }

    const parsed = parseScanRaw(q)
    let phase = 'parse'

    try {
      if (parsed.lotToken) {
        phase = 'lot_token'
        const hit = await this.scanTokens.lookupLotToken(parsed.lotToken)
        if (hit.state === 'unknown') {
          return { verification: 'not_found', message: 'QR lot inconnu', raw: q }
        }
        if (hit.tenantId !== tenantId) {
          return { verification: 'not_found', message: 'Code inconnu', raw: q }
        }
        if (hit.state === 'revoked') {
          return {
            verification: 'revoked',
            message: 'Lot annulé / QR révoqué',
            raw: q,
            lotId: hit.lotId,
          }
        }
        const orders = await this.prisma.order.findMany({
          where: { tenantId, lotId: hit.lotId },
          select: { id: true, lotRemovalRequiredAt: true, externalNumber: true },
        })
        const flagged = orders.filter((o) => o.lotRemovalRequiredAt)
        const flaggedRefs = flagged
          .map((o) => o.externalNumber || o.id.slice(0, 8))
          .slice(0, 5)
          .join(', ')
        const base = `Lot ${hit.ref} · ${orders.length} colis`
        const warn = flagged.length
          ? ` — Retirer du carton : ${flaggedRefs}${flagged.length > 5 ? '…' : ''}`
          : ''
        return {
          verification: 'lot',
          message: `${base}${warn}`,
          raw: q,
          lotId: hit.lotId,
          lotRef: hit.ref,
          orderCount: orders.length,
          orderIds: orders.map((o) => o.id),
          removeRefs: flagged.slice(0, 5).map((o) => o.externalNumber || o.id.slice(0, 8)),
          removeTotal: flagged.length,
        }
      }

      // The label's three codes (short barcode, tracking number, QR link) are read by the shared resolver.
      phase = 'resolve'
      const resolved = await this.codeResolver().findOrder(
        tenantId,
        q,
        { status: true, labelPrintedAt: true, labelPrecreatedAt: true, labelVersion: true },
        // Carrier scan code (e.g. an Intigo number stored as carrierRef), reference with its #.
        { extraOr: (code) => [{ externalNumber: `#${code}` }, { carrierRef: code }] },
      )
      if (resolved.state === 'other_workspace') {
        return { verification: 'other_workspace', message: 'Étiquette d’un autre espace', raw: q }
      }
      if (resolved.state === 'unknown') {
        return { verification: 'not_found', message: 'Code non reconnu', raw: q }
      }
      const orderId = resolved.order.id
      if (resolved.revoked) {
        phase = 'load_row'
        const revokedRow = await this.loadScanRow(tenantId, orderId)
        return {
          ...(revokedRow ?? { orderId }),
          verification: 'revoked',
          message: 'Envoi annulé',
          raw: q,
        }
      }

      phase = 'load_row'
      const row = await this.loadScanRow(tenantId, orderId)
      if (!row) {
        return { verification: 'not_found', message: 'Code inconnu', raw: q }
      }

      if (row.cancelled || row.status === OrderStatus.CANCELLED) {
        return {
          ...row,
          verification: 'cancelled',
          message: 'Annulée — ne pas expédier',
          raw: q,
        }
      }

      // The sticker in hand is an older version (the livreur changed since it was printed): « Étiquette périmée ».
      if (isStaleLabelRead(resolved.order, resolved.read)) {
        return { ...row, verification: 'label_stale', message: 'Étiquette périmée — réimprimez-la', raw: q }
      }

      const okStatuses: OrderStatus[] =
        context === 'pack'
          ? [OrderStatus.PACKING]
          : context === 'manifest'
            ? [OrderStatus.READY_TO_SHIP]
            : [
                OrderStatus.SHIPPED,
                OrderStatus.OUT_FOR_DELIVERY,
                OrderStatus.DELIVERY_FAILED,
                OrderStatus.RETURN_IN_TRANSIT,
                OrderStatus.DELIVERED,
              ]

      if (context === 'pack' && row.status === OrderStatus.READY_TO_SHIP) {
        return {
          ...row,
          verification: 'already_ready',
          message: 'Déjà prête à expédier',
          raw: q,
        }
      }

      if (row.status && okStatuses.includes(row.status)) {
        return {
          ...row,
          verification: 'ok',
          message: 'OK',
          raw: q,
        }
      }

      const label = row.statusLabel ?? row.status ?? '—'
      return {
        ...row,
        verification: 'wrong_status',
        message: `Statut ${label} — non éligible`,
        raw: q,
      }
    } finally {
      const ms = Date.now() - t0
      if (ms > 300) {
        this.logger.warn(`scanVerify lent ${ms}ms phase=${phase} tenant=${tenantId}`)
      } else {
        this.logger.debug(`scanVerify ${ms}ms phase=${phase}`)
      }
    }
  }

  private async loadScanRow(
    tenantId: string,
    orderId: string,
  ): Promise<Omit<ScanVerifyResult, 'verification' | 'message' | 'raw'> & { cancelled?: boolean } | null> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: {
        id: true,
        status: true,
        cancelled: true,
        externalNumber: true,
        customerName: true,
        customerPhone: true,
        shippingGov: true,
        total: true,
        shippingFee: true,
        currency: true,
        lines: true,
      },
    })
    if (!order) return null
    const lines = Array.isArray(order.lines) ? order.lines : []
    const productsSummary = lines
      .slice(0, 3)
      .map((l) => {
        const line = l as {
          title?: string
          catalogTitle?: string
          variantTitle?: string
          quantity?: number
        }
        const title = displayProductTitle(
          line.catalogTitle || line.title,
          line.variantTitle,
        )
        const qty = Number(line.quantity) || 1
        return qty > 1 ? `${title} ×${qty}` : title
      })
      .join(', ')
    const extra = Math.max(0, lines.length - 3)
    return {
      orderId: order.id,
      externalNumber: order.externalNumber,
      customerName: order.customerName,
      phone: formatTnPhoneDisplay(order.customerPhone),
      governorate: order.shippingGov,
      productsSummary: productsSummary + (extra ? ` +${extra}` : ''),
      total: orderCod(order).total,
      currency: order.currency,
      status: order.status,
      statusLabel: STATUS_LABEL_FR[order.status] ?? order.status,
      cancelled: order.cancelled,
    }
  }

  /**
   * Actions batch sur lignes OK scannées (idempotent, échecs partiels).
   */
  async scanBatch(
    tenantId: string,
    args: {
      action: ScanBatchAction
      orderIds: string[]
      actorUserId: string
      manifestId?: string | null
      createManifest?: boolean
      returnMode?: 'RETURN_IN' | 'DAMAGED'
    },
  ): Promise<ScanBatchResult> {
    const ids = [...new Set(args.orderIds.filter(Boolean))]
    if (args.action === 'mark_ready') {
      const res = await this.markPacked(tenantId, ids, args.actorUserId)
      return {
        action: args.action,
        ok: res.ok.map((o) => ({ orderId: o.orderId, externalNumber: o.externalNumber })),
        failed: res.failed,
        total: ids.length,
        ignored: 0,
      }
    }

    if (args.action === 'reprint') {
      const result = await this.createLabelsPrintJob(tenantId, ids)
      if (result.kind === 'labels') {
        return {
          action: args.action,
          ok: ids.map((orderId) => ({ orderId })),
          failed: [],
          total: ids.length,
          ignored: 0,
          printLabels: result.data,
        }
      }
      if (result.kind === 'carrier_pdf') {
        return {
          action: args.action,
          ok: result.orderIds.map((orderId) => ({ orderId })),
          failed: [],
          total: ids.length,
          ignored: 0,
        }
      }
      if (result.kind === 'carrier_html' || result.kind === 'carrier_zpl') {
        // Bordereau already fetched by the Intigo print rule. The client reprints through labels-pdf.
        return {
          action: args.action,
          ok: ids.map((orderId) => ({ orderId })),
          failed: [],
          total: ids.length,
          ignored: 0,
          printCarrierBordereau: ids,
        }
      }
      return {
        action: args.action,
        ok: result.orderIds.map((orderId) => ({ orderId })),
        failed: [],
        total: ids.length,
        ignored: 0,
        pdfBase64: result.pdf.toString('base64'),
      }
    }

    if (args.action === 'receive_return') {
      const ok: ScanBatchResult['ok'] = []
      const failed: ScanBatchResult['failed'] = []
      for (const orderId of ids) {
        try {
          const order = await this.prisma.order.findFirst({
            where: { id: orderId, tenantId },
            select: { id: true, status: true, externalNumber: true, cancelled: true, lines: true },
          })
          if (!order) throw new Error('Introuvable')
          if (order.cancelled) throw new Error('Annulée')
          const lineCount = Array.isArray(order.lines) ? order.lines.length : 0
          await this.transitions.transition(orderId, OrderStatus.RETURNED, {
            tenantId,
            actorUserId: args.actorUserId,
            reason: storedReason('returnReceiptScan').reason,
            source: 'scan',
            returnDecisions:
              args.returnMode === 'DAMAGED'
                ? Array.from({ length: lineCount }, (_, lineIndex) => ({
                    lineIndex,
                    mode: 'DAMAGED' as const,
                  }))
                : undefined,
          })
          ok.push({ orderId, externalNumber: order.externalNumber })
        } catch (err) {
          failed.push({
            orderId,
            reason: err instanceof Error ? err.message : String(err),
          })
        }
      }
      return { action: args.action, ok, failed, total: ids.length, ignored: 0 }
    }

    throw new BadRequestException(apiMessage('shipping.unknownAction', { action: args.action }))
  }

  /** En préparation → Prêt à expédier. */
  async markPacked(
    tenantId: string,
    orderIds: string[],
    actorUserId: string,
  ): Promise<SyncResult> {
    const ok: SyncOk[] = []
    const failed: SyncFailure[] = []
    for (const orderId of orderIds) {
      try {
        const order = await this.prisma.order.findFirst({
          where: { id: orderId, tenantId },
          select: {
            id: true,
            status: true,
            trackingNumber: true,
            carrier: true,
            pickupDate: true,
            externalNumber: true,
          },
        })
        if (!order) throw new Error('Commande introuvable')
        // Idempotent : déjà READY_TO_SHIP = succès (re-scan / double batch).
        if (order.status === OrderStatus.READY_TO_SHIP) {
          ok.push({
            orderId,
            trackingNumber: order.trackingNumber ?? '',
            carrier: order.carrier ?? '',
            pickupDate: (order.pickupDate ?? new Date()).toISOString(),
            printedByCarrier: false,
            externalNumber: order.externalNumber,
          })
          continue
        }
        if (order.status !== OrderStatus.PACKING) {
          throw new Error(`Statut ${order.status} — attendu PACKING`)
        }
        if (this.wmsPack) {
          await this.wmsPack.assertPackAllowed(tenantId, orderId)
        }
        await this.transitions.transition(orderId, OrderStatus.READY_TO_SHIP, {
          tenantId,
          actorUserId,
          reason: storedReason('markPacked').reason,
          source: 'scan',
        })
        ok.push({
          orderId,
          trackingNumber: order.trackingNumber ?? '',
          carrier: order.carrier ?? '',
          pickupDate: (order.pickupDate ?? new Date()).toISOString(),
          printedByCarrier: false,
          externalNumber: order.externalNumber,
        })
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err)
        failed.push({ orderId, reason })
      }
    }
    return { ok, failed, total: orderIds.length, done: ok.length + failed.length }
  }

  /**
   * Annule l’envoi (PACKING | READY_TO_SHIP) → cancel carrier + retour Confirmées.
   */
  async cancelShipment(
    tenantId: string,
    orderId: string,
    opts?: { actorUserId?: string; returnToConfirmed?: boolean },
  ) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      include: { carrierAccount: true },
    })
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    if (
      order.status !== OrderStatus.READY_TO_SHIP &&
      order.status !== OrderStatus.PACKING
    ) {
      throw new BadRequestException(
        apiMessage('shipping.cancelOnlyPackingOrReady'),
      )
    }
    const onManifest = await this.prisma.shippingManifestItem.findFirst({
      where: {
        orderId,
        manifest: { tenantId, locked: true },
      },
    })
    if (onManifest) {
      throw new BadRequestException(apiMessage('shipping.alreadyOnValidatedManifest'))
    }
    await this.cancelAtCarrier(tenantId, orderId, order)

    const backToConfirmed = opts?.returnToConfirmed !== false
    if (backToConfirmed) {
      await this.transitions.transition(orderId, OrderStatus.CONFIRMED, {
        tenantId,
        actorUserId: opts?.actorUserId,
        reason: storedReason('cancelShipment').reason,
        source: 'shipping',
      })
    }
    return { ok: true as const }
  }

  /**
   * Cancels the parcel at the carrier (when it was created there) and clears the order's shipment fields and scan
   * tokens. No status change. Throws when the carrier refuses: the caller decides to block or go on.
   */
  async cancelAtCarrier(
    tenantId: string,
    orderId: string,
    loaded?: Prisma.OrderGetPayload<{ include: { carrierAccount: true } }>,
  ) {
    const order =
      loaded ??
      (await this.prisma.order.findFirst({ where: { id: orderId, tenantId }, include: { carrierAccount: true } }))
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    if (order.trackingNumber && order.carrierAccount) {
      const adapter = this.registry.require(order.carrierAccount.carrierKey)
      const creds = this.accounts.decryptCredentials(order.carrierAccount.credentialsEnc)
      await adapter.cancelShipment(order.trackingNumber, {
        account: {
          id: order.carrierAccount.id,
          carrierKey: order.carrierAccount.carrierKey,
          name: order.carrierAccount.name,
          credentials: creds,
        },
      })
    }

    await this.prisma.order.update({
      where: { id: order.id },
      data: {
        trackingNumber: null,
        carrierRef: null,
        carrier: null,
        carrierAccountId: null,
        shipmentSyncedAt: null,
        shipmentLastError: null,
        labelUrl: null,
        labelPdf: null,
        labelPrintedAt: null,
        printCount: 0,
        pickupDate: null,
      },
    })
    await this.scanTokens.revokeAllForOrder(tenantId, order.id)
  }

  async markPrinted(tenantId: string, orderIds: string[], actorUserId?: string | null) {
    const now = new Date()
    const rows = await this.prisma.order.findMany({
      where: { tenantId, id: { in: orderIds }, shipmentSyncedAt: { not: null } },
      select: {
        id: true,
        status: true,
        stageId: true,
        total: true,
        shippingGov: true,
        source: true,
        connectionId: true,
        lines: true,
      },
    })
    if (rows.length) {
      const ids = rows.map((row) => row.id)
      const events = orderEventRows(
        rows.map((row) => {
          const lines = (Array.isArray(row.lines) ? row.lines : []) as StoredOrderLine[]
          return {
            type: 'order.label_printed',
            tenantId,
            orderId: row.id,
            fromStatus: row.status,
            toStatus: row.status,
            fromStageId: row.stageId,
            toStageId: row.stageId,
            actor: { kind: 'user' as const, userId: actorUserId ?? null },
            source: 'shipping' as const,
            snapshot: {
              amount: row.total?.toString() ?? null,
              governorate: row.shippingGov,
              sourceStore: row.connectionId ?? row.source,
              productIds: productIdsFromLines(lines),
            },
          }
        }),
      )
      // One batched (non-interactive) transaction: 3 statements in a single round trip. An interactive
      // transaction with one INSERT per order outlived the pooler's 5 s limit and lost the print record.
      await this.prisma.$transaction([
        this.prisma.order.updateMany({
          where: { tenantId, id: { in: ids } },
          data: { labelPrintedAt: now, printCount: { increment: 1 } },
        }),
        // The label that just came out of the printer is the order's current version.
        this.prisma.$executeRaw`UPDATE "Order" SET "labelPrintedVersion" = "labelVersion" WHERE "tenantId" = ${tenantId} AND "id" IN (${Prisma.join(ids)})`,
        this.prisma.orderEvent.createMany({ data: events }),
      ])
    }

    // Colis prêts : une impression = un lot (« Lot #12 »). Les commandes restent « À étiqueter » : elles passent à
    // « Prêt à expédier » quand le lot scanné est envoyé au transporteur.
    let batch: { id: string; number: number; orderCount: number; createdAt: Date } | null = null
    if (rows.length && this.labelVerification && (await this.isParcelOnly(tenantId))) {
      batch = await this.labelVerification.createBatch(
        tenantId,
        actorUserId ?? null,
        rows.map((row) => row.id),
      )
    }
    return {
      updated: rows.length,
      batch: batch
        ? { id: batch.id, number: batch.number, orderCount: batch.orderCount, createdAt: batch.createdAt.toISOString() }
        : null,
    }
  }

  /**
   * Données HTML pour impression same-page.
   * Carrier qui imprime lui-même → carrier_pdf.
   * PDF carrier tiers (non interne) → download_pdf.
   * Livraison interne → toujours HTML (jamais PDF dans un nouvel onglet).
   */
  async createLabelsPrintJob(
    tenantId: string,
    orderIds: string[],
  ): Promise<
    | { kind: 'labels'; data: PrintLabelsPayload; count: number }
    | { kind: 'carrier_pdf'; orderIds: string[] }
    | { kind: 'download_pdf'; pdf: Buffer; orderIds: string[] }
    | { kind: 'carrier_html'; html: string; count: number }
    | { kind: 'carrier_zpl'; zpl: string; count: number }
  > {
    const ids = [...new Set(orderIds.filter(Boolean))]
    if (!ids.length) throw new BadRequestException(apiMessage('shipping.noOrder'))

    let requested = await this.prisma.order.findMany({
      where: { tenantId, id: { in: ids } },
      include: LABEL_ORDER_INCLUDE,
    })
    if (!requested.length) throw new BadRequestException(apiMessage('shipping.noOrder'))

    // Intigo: one rule for every print path. Create the parcel if needed, then the signed bordereau.
    // Never fall through to an After Lead label.
    if (this.orderCarriers) {
      await this.orderCarriers.ensureAssigned(
        tenantId,
        requested.map((o) => o.id),
      )
      requested = await this.prisma.order.findMany({
        where: { tenantId, id: { in: ids } },
        include: LABEL_ORDER_INCLUDE,
      })
    }
    const printKeys = await this.printCarrierKeys(tenantId, requested)
    const intigoRequested = requested.filter((o) => printKeys.get(o.id) === 'intigo')
    if (intigoRequested.length) {
      if (intigoRequested.length !== requested.length) {
        throw new BadRequestException(apiMessage('shipping.printIntigoSeparately'))
      }
      return this.intigoBordereauJob(tenantId, intigoRequested)
    }

    // « À étiqueter »: every parcel has a carrier BEFORE its label is printed (the label shows it); a carrier that
    // needs its own label / tracking barcode creates the parcel now.
    if (this.orderCarriers && (await this.isParcelOnly(tenantId))) {
      await this.prepareCarriersForPrint(tenantId, requested)
      requested = await this.prisma.order.findMany({
        where: { tenantId, id: { in: ids } },
        include: LABEL_ORDER_INCLUDE,
      })
    }

    const missingShipment = requested.filter((o) => !o.shipmentSyncedAt || !o.trackingNumber)
    const parcelOnly = missingShipment.length ? await this.isParcelOnly(tenantId) : false
    if (missingShipment.length && parcelOnly) {
      // PARCEL_ONLY / Étiquetage: create After Lead (or carrier) label on demand —
      // do not send the agent back to « Confirmées ».
      await this.ensureLabelsForPrint(tenantId, missingShipment.map((o) => o.id))
      requested = await this.prisma.order.findMany({
        where: { tenantId, id: { in: ids } },
        include: LABEL_ORDER_INCLUDE,
      })
    }

    const stillMissing = requested.filter((o) => !o.shipmentSyncedAt || !o.trackingNumber)
    if (stillMissing.length === requested.length) {
      throw new BadRequestException(
        parcelOnly || (await this.isParcelOnly(tenantId))
          ? NO_SHIPMENT_LABEL_PARCEL_MESSAGE
          : NO_SHIPMENT_LABEL_MESSAGE,
      )
    }

    const orders = requested.filter((o) => o.shipmentSyncedAt != null)
    if (!orders.length) {
      throw new BadRequestException(
        parcelOnly || (await this.isParcelOnly(tenantId))
          ? NO_SHIPMENT_LABEL_PARCEL_MESSAGE
          : NO_SHIPMENT_LABEL_MESSAGE,
      )
    }

    const anyPrintedByCarrier = orders.some((o) => {
      if (!o.carrierAccount) return false
      const adapter = this.registry.get(o.carrierAccount.carrierKey)
      return adapter?.capabilities.labels.printedByCarrier === true
    })
    if (anyPrintedByCarrier) {
      return { kind: 'carrier_pdf', orderIds: orders.map((o) => o.id) }
    }

    const allHtmlLabels = orders.every((o) => this.usesAfterLeadLabel(o))
    // PDF carrier tiers uniquement — Sans transporteur / interne / Intigo « After Lead » → HTML same-page.
    if (!allHtmlLabels) {
      const allHavePdf = orders.every((o) => o.labelPdf && o.labelPdf.length > 0)
      if (allHavePdf) {
        const merged = await this.getMergedLabelsPdf(tenantId, ids)
        if (merged.pdf) {
          return { kind: 'download_pdf', pdf: merged.pdf, orderIds: merged.orderIds }
        }
      }
    }

    const data = await this.buildLabelsPayload(tenantId, orders)
    // markPrinted côté client après afterprint (pas au clic / génération HTML).
    return { kind: 'labels', data, count: data.labels.length }
  }

  /**
   * Labels as ONE PDF (one label per page, exact paper size, no trailing blank page) generated here, opened by the
   * client in a new tab. Printed labels are recorded on success — never on the client's say-so.
   */
  async printLabelsPdf(
    tenantId: string,
    orderIds: string[],
    actorUserId?: string | null,
  ): Promise<
    | { kind: 'pdf'; pdf: Buffer; count: number; batchCount: number | null }
    | { kind: 'carrier_pdf'; orderIds: string[] }
    | { kind: 'carrier_zpl'; zpl: string; count: number; batchCount: number | null }
  > {
    const job = await this.createLabelsPrintJob(tenantId, orderIds)
    if (job.kind === 'carrier_pdf') return { kind: 'carrier_pdf', orderIds: job.orderIds }
    if (job.kind === 'download_pdf') {
      // getMergedLabelsPdf already recorded the print.
      return { kind: 'pdf', pdf: job.pdf, count: job.orderIds.length, batchCount: null }
    }
    if (job.kind === 'carrier_zpl') {
      const ids = [...new Set(orderIds)]
      const marked = await this.markPrinted(tenantId, ids, actorUserId)
      return {
        kind: 'carrier_zpl',
        zpl: job.zpl,
        count: job.count,
        batchCount: marked.batch?.orderCount ?? null,
      }
    }
    let pdf: Buffer
    let ids: string[]
    let count: number
    if (job.kind === 'carrier_html') {
      pdf = await this.labels.renderCarrierHtmlPdf(job.html)
      ids = [...new Set(orderIds)]
      count = job.count
    } else {
      pdf = await this.labels.renderLabelsPdf(job.data)
      ids = job.data.labels.map((l) => l.orderId)
      count = job.count
    }
    const marked = await this.markPrinted(tenantId, ids, actorUserId)
    return { kind: 'pdf', pdf, count, batchCount: marked.batch?.orderCount ?? null }
  }

  /**
   * Before printing in « À étiqueter »: assigns the carrier of every order that has none (an order that still has none
   * blocks the print: « Choisissez un transporteur »), then creates the parcel at the carriers that require their own
   * label / tracking barcode. Idempotent: an order already created at its carrier is left alone.
   * Intigo: batch create (chunks of 50); per-order failures are persisted as shipmentLastError (Corriger / Réessayer).
   */
  private async prepareCarriersForPrint(tenantId: string, orders: LabelOrder[]) {
    const service = this.orderCarriers
    if (!service) return
    const eligible = orders.filter((o) => o.status === OrderStatus.CONFIRMED && !o.cancelled)
    if (!eligible.length) return
    const refs = await service.ensureAssigned(
      tenantId,
      eligible.map((o) => o.id),
    )
    const without = eligible.filter((o) => !refs.get(o.id))
    if (without.length) {
      throw new BadRequestException(apiMessage('shipping.printNeedsCarrier'))
    }
    const needing = eligible.filter((o) => refs.get(o.id)!.labelFirst)
    if (!needing.length) return
    const settings = await this.settings.getSettings(tenantId)
    const pickupDate = this.settings.computePickupDate(settings.dailyCutoffTime)

    const intigoNeeding = needing.filter((o) => refs.get(o.id)!.carrierKey === 'intigo')
    const otherNeeding = needing.filter((o) => refs.get(o.id)!.carrierKey !== 'intigo')

    if (intigoNeeding.length && this.intigo) {
      const byAccount = new Map<string, typeof intigoNeeding>()
      for (const o of intigoNeeding) {
        const accountId = refs.get(o.id)!.id
        const list = byAccount.get(accountId) ?? []
        list.push(o)
        byAccount.set(accountId, list)
      }
      for (const [accountId, group] of byAccount) {
        const account = await this.prisma.carrierAccount.findUnique({ where: { id: accountId } })
        if (!account) continue
        const fresh = await this.prisma.order.findMany({
          where: { tenantId, id: { in: group.map((g) => g.id) } },
          include: LABEL_ORDER_INCLUDE,
        })
        const outcomes = await this.intigo.createParcelsForOrders({ account, orders: fresh })
        for (const order of fresh) {
          const outcome = outcomes.get(order.id)
          if (!outcome) continue
          await this.intigo.persistCreateOutcome(order.id, account.id, outcome)
          if (outcome.ok) {
            await this.prisma.order.updateMany({
              where: { id: order.id, tenantId },
              data: {
                labelPrecreatedAt: new Date(),
                ...(order.labelPrintedAt && order.carrier === CARRIER_NONE
                  ? { labelVersion: { increment: 1 } }
                  : {}),
              },
            })
          }
        }
      }
      // Failures stay without NID → createLabelsPrintJob filters them; UI Corriger via shipmentLastError.
      // If every Intigo order failed, the outer stillMissing check throws.
    }

    for (const o of otherNeeding) {
      const carrier = refs.get(o.id)!
      const atCarrier = Boolean(o.shipmentSyncedAt && o.trackingNumber && o.carrier && o.carrier !== CARRIER_NONE)
      if (atCarrier) continue
      try {
        await this.syncOne(tenantId, o.id, {
          carrierAccountId: carrier.id,
          pickupDate,
          settings,
          allowStatuses: [OrderStatus.CONFIRMED],
          replaceProvisional: true,
          viaScanSend: true,
        })
      } catch (err) {
        const reason = (err instanceof Error ? err.message : String(err)).slice(0, 300)
        throw new BadRequestException(
          apiMessage('shipping.printPrecreateFailed', {
            carrier: carrier.name,
            ref: o.externalNumber?.trim() || o.id.slice(0, 8),
            reason,
          }),
        )
      }
      await this.prisma.order.updateMany({
        where: { id: o.id, tenantId },
        data: {
          labelPrecreatedAt: new Date(),
          ...(o.labelPrintedAt && o.carrier === CARRIER_NONE ? { labelVersion: { increment: 1 } } : {}),
        },
      })
    }
  }

  /** Assigned livreur wins: that is the carrier printed on the order before the parcel exists. */
  private async printCarrierKeys(
    tenantId: string,
    orders: Array<{
      id: string
      carrier?: string | null
      assignedCarrierAccountId?: string | null
      carrierAccount?: { carrierKey: string } | null
    }>,
  ): Promise<Map<string, string>> {
    const assignedIds = [
      ...new Set(orders.map((o) => o.assignedCarrierAccountId).filter((id): id is string => Boolean(id))),
    ]
    const assigned = assignedIds.length
      ? await this.prisma.carrierAccount.findMany({
          where: { tenantId, id: { in: assignedIds } },
          select: { id: true, carrierKey: true },
        })
      : []
    const keyByAccount = new Map(assigned.map((a) => [a.id, a.carrierKey]))
    const out = new Map<string, string>()
    for (const o of orders) {
      const key =
        (o.assignedCarrierAccountId ? keyByAccount.get(o.assignedCarrierAccountId) : undefined) ||
        o.carrierAccount?.carrierKey ||
        o.carrier ||
        ''
      out.set(o.id, key)
    }
    return out
  }

  /**
   * Create-at-print, then Intigo's signed bordereau in the workspace format.
   * Any Intigo error stops the print: no After Lead label is generated.
   */
  private async intigoBordereauJob(
    tenantId: string,
    orders: LabelOrder[],
  ): Promise<
    | { kind: 'carrier_html'; html: string; count: number }
    | { kind: 'carrier_zpl'; zpl: string; count: number }
  > {
    if (!this.intigo || !this.intigoActions) {
      throw new BadRequestException(apiMessage('shipping.intigoUnavailable'))
    }
    if (this.orderCarriers) {
      await this.orderCarriers.ensureAssigned(
        tenantId,
        orders.map((o) => o.id),
      )
    }
    const fresh = await this.prisma.order.findMany({
      where: { tenantId, id: { in: orders.map((o) => o.id) } },
      include: LABEL_ORDER_INCLUDE,
    })
    const byAccount = new Map<string, LabelOrder[]>()
    for (const order of fresh) {
      const accountId = order.assignedCarrierAccountId || order.carrierAccountId
      if (!accountId) {
        throw new BadRequestException(apiMessage('shipping.printNeedsCarrier'))
      }
      const list = byAccount.get(accountId) ?? []
      list.push(order)
      byAccount.set(accountId, list)
    }
    try {
      for (const [accountId, group] of byAccount) {
        const account = await this.prisma.carrierAccount.findFirst({
          where: { id: accountId, tenantId, carrierKey: 'intigo' },
        })
        if (!account) throw new BadRequestException(apiMessage('shipping.carrierInvalid'))
        const outcomes = await this.intigo.createParcelsForOrders({ account, orders: group })
        for (const order of group) {
          const outcome = outcomes.get(order.id)
          if (!outcome) {
            throw new BadRequestException(
              apiMessage('shipping.intigoBordereauFailed', { reason: order.externalNumber || order.id }),
            )
          }
          await this.intigo.persistCreateOutcome(order.id, account.id, outcome)
          if (!outcome.ok) {
            throw new BadRequestException(
              apiMessage('shipping.intigoBordereauFailed', { reason: outcome.error }),
            )
          }
          await this.prisma.order.updateMany({
            where: { id: order.id, tenantId },
            data: { labelPrecreatedAt: new Date() },
          })
        }
      }
      const ready = await this.prisma.order.findMany({
        where: { tenantId, id: { in: fresh.map((o) => o.id) } },
        select: { id: true, trackingNumber: true, externalNumber: true },
      })
      const missing = ready.filter((o) => !trackingValidForCarrier('intigo', o.trackingNumber))
      if (missing.length) {
        throw new BadRequestException(
          apiMessage('shipping.intigoBordereauFailed', {
            reason: missing[0]!.externalNumber || missing[0]!.id,
          }),
        )
      }
      const label = await this.intigoActions.labelHtml(
        tenantId,
        ready.map((o) => o.id),
      )
      if (label.kind === 'zpl') return { kind: 'carrier_zpl', zpl: label.body, count: ready.length }
      return { kind: 'carrier_html', html: label.body, count: ready.length }
    } catch (err) {
      if (err instanceof BadRequestException) throw err
      if (err instanceof IntigoApiError) {
        throw new BadRequestException(
          err.messageCode
            ? { message: err.message, messageCode: err.messageCode, ...(err.messageParams ? { messageParams: err.messageParams } : {}) }
            : apiMessage('shipping.intigoBordereauFailed', { reason: err.message }),
        )
      }
      const reason = err instanceof Error ? err.message : String(err)
      throw new BadRequestException(apiMessage('shipping.intigoBordereauFailed', { reason }))
    }
  }

  /** After Lead label (shared template), rendered at print time — not a carrier-provided label. */
  private usesAfterLeadLabel(o: LabelOrder): boolean {
    const key = o.carrierAccount?.carrierKey || o.carrier || ''
    if (key === 'intigo') return false
    if (!key || key === 'internal' || key === CARRIER_NONE) return true
    // Other label-first carriers never use the After Lead ALM template.
    return false
  }

  /** « Unité » / « Pack ×2 » (several bags joined) per order, in the document language, from the reserved bags. */
  private async bagFormatsByOrder(tenantId: string, orderIds: string[], locale: DocLocale): Promise<Map<string, string>> {
    const out = new Map<string, string>()
    if (!orderIds.length) return out
    const rows = await this.prisma.wmsPrepackAllocation.findMany({
      where: { tenantId, orderId: { in: orderIds }, status: WmsPrepackAllocationStatus.RESERVED },
      select: { orderId: true, templateId: true, template: { select: { name: true, lines: { select: { qty: true } } } } },
    })
    const byOrder = new Map<string, Map<string, { text: string; qty: number }>>()
    for (const r of rows) {
      if (!r.orderId) continue
      const packQty = r.template.lines.length === 1 ? r.template.lines[0]!.qty : null
      const text =
        packQty == null
          ? r.template.name
          : packQty <= 1
            ? docText(locale, 'printDoc.label.bag.unit')
            : docText(locale, 'printDoc.label.bag.pack', { n: packQty })
      const bags = byOrder.get(r.orderId) ?? new Map()
      const cur = bags.get(r.templateId)
      if (cur) cur.qty += 1
      else bags.set(r.templateId, { text, qty: 1 })
      byOrder.set(r.orderId, bags)
    }
    for (const [orderId, bags] of byOrder) {
      out.set(
        orderId,
        [...bags.values()].map((b) => (b.qty > 1 ? `${b.qty} × ${b.text}` : b.text)).join(' + '),
      )
    }
    return out
  }

  /** Label rows for the shared template: browser print and server-side PDF use the same payload. */
  private async buildLabelsPayload(tenantId: string, orders: LabelOrder[]): Promise<PrintLabelsPayload> {
    // Multi-brand: resolve sender per order boutique (+ warehouse), not a single company name.
    const senderCache = new Map<string, Awaited<ReturnType<TenantCompanyService['resolveSender']>>>()
    const resolveOrderSender = async (o: LabelOrder) => {
      const key = `${o.warehouseId ?? ''}|${o.boutiqueId ?? ''}`
      let s = senderCache.get(key)
      if (!s) {
        s = await this.company.resolveSender(tenantId, o.warehouseId, o.boutiqueId)
        senderCache.set(key, s)
      }
      return s
    }

    const [settings, tenant, documentLocale, tokens, firstSender] = await Promise.all([
      this.settings.getSettings(tenantId),
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }),
      this.company.documentLocale(tenantId),
      perfStep('labels.scanToken', () =>
        this.scanTokens.ensureForPrintMany(tenantId, orders.map((o) => o.id)),
      ),
      orders[0] ? resolveOrderSender(orders[0]) : this.company.resolveSender(tenantId, null, null),
    ])
    this.company.assertSenderReady(firstSender)
    // Per-store "open package" default (Settings › Boutiques); order value > store > workspace.
    const storeIds = [...new Set(orders.map((o) => o.boutiqueId).filter((x): x is string => !!x))]
    const storeOpen = new Map<string, boolean | null>(
      storeIds.length
        ? (
            await this.prisma.boutique.findMany({
              where: { tenantId, id: { in: storeIds } },
              select: { id: true, packageOpenDefault: true },
            })
          ).map((b) => [b.id, b.packageOpenDefault] as const)
        : [],
    )
    for (const o of orders.slice(1)) {
      this.company.assertSenderReady(await resolveOrderSender(o))
    }

    // The carrier assigned to each parcel is printed big at the top of its label.
    const assignedCarriers = this.orderCarriers
      ? await this.orderCarriers.resolveMany(tenantId, orders)
      : new Map<string, { name: string; carrierKey?: string } | null>()
    const bagFormats = await this.bagFormatsByOrder(
      tenantId,
      orders.map((o) => o.id),
      documentLocale,
    )
    const firstCarrier = orders[0]?.carrier?.trim() || ''
    const storeName = firstSender.name || tenant?.name?.trim() || 'Boutique'
    const firstIsOwn =
      assignedCarriers.get(orders[0]?.id ?? '')?.carrierKey === 'internal' ||
      orders[0]?.carrierAccount?.carrierKey === 'internal'
    const carrierName = firstIsOwn
      ? storeName
      : assignedCarriers.get(orders[0]?.id ?? '')?.name?.trim() ||
        orders[0]?.carrierAccount?.name?.trim() ||
        (firstCarrier && firstCarrier !== CARRIER_NONE && firstCarrier !== 'internal' ? firstCarrier : '—')
    const decimals = settings.labelDecimals === 2 ? 2 : 3
    const showTaxId = settings.showTaxIdOnLabel === true
    const maxLines = 8

    // Two orders of the workspace with the same number cannot share a short code: those use the id-based one.
    const numbers = [...new Set(orders.map((o) => labelOrderBase(o.externalNumber)).filter((x): x is string => !!x))]
    const sameNumber = numbers.length
      ? await this.prisma.order.findMany({
          where: {
            tenantId,
            OR: numbers.flatMap((n) => [
              { externalNumber: { equals: `#${n}`, mode: 'insensitive' as const } },
              { externalNumber: { equals: n, mode: 'insensitive' as const } },
            ]),
          },
          select: { externalNumber: true },
        })
      : []
    const perNumber = new Map<string, number>()
    for (const r of sameNumber) {
      const b = labelOrderBase(r.externalNumber)
      if (b) perNumber.set(b, (perNumber.get(b) ?? 0) + 1)
    }

    const labels: PrintLabelRow[] = await mapLimit(orders, REQUEST_DB_CONCURRENCY, async (o) => {
      const sender = await resolveOrderSender(o)
      const vatRate = sender.vatRate || 19
      const tracking = await perfStep('labels.tracking', () => this.ensureCode128Tracking(tenantId, o))
      // Encodes the label version: a label reprinted after a carrier change no longer matches the old one.
      const base = labelOrderBase(o.externalNumber)
      const barcodeValue = labelBarcode({
        externalNumber: o.externalNumber,
        id: o.id,
        labelVersion: o.labelVersion,
        clash: base ? (perNumber.get(base) ?? 0) > 1 : false,
      })
      const issued = tokens.get(o.id) ?? (await this.scanTokens.ensureForPrint(tenantId, o.id))
      const parsed = this.parsePrintLines(o.lines)
      const { fee: shippingFee, total: totalTtc } = orderCod(o)
      const linesSum = parsed.reduce((s, l) => s + l.lineTotal, 0)
      const discount = Math.max(0, Math.round((linesSum + shippingFee - totalTtc) * 1000) / 1000)
      const totalHt = vatRate > 0 ? totalTtc / (1 + vatRate / 100) : totalTtc
      const vatAmount = totalTtc - totalHt
      const shown = parsed.slice(0, maxLines)
      const omitted = Math.max(0, parsed.length - shown.length)
      // The QR carries the label version like the barcode does (`…/s/<token>?v=2`): an old sticker is told apart.
      const qrUrl = labelQrUrl(issued.url, o.labelVersion)
      const [qrSvg, barcodeSvg] = await perfStep('labels.svg', () =>
        Promise.all([
          this.labels.toSvg('qrcode', qrUrl, { scale: 4, widthMm: 25 }),
          code128LabelSvg(barcodeValue),
        ]),
      )
      if (!qrSvg || !barcodeSvg) {
        this.logger.error(
          `Label SVG vide order=${o.id} ref=${o.externalNumber ?? ''} qr=${Boolean(qrSvg)} barcode=${Boolean(barcodeSvg)} urlLen=${qrUrl.length}`,
        )
        throw new BadRequestException(
          apiMessage('shipping.qrBarcodeFailed'),
        )
      }
      const packageOpen =
        o.packageOpen != null
          ? o.packageOpen
          : ((o.boutiqueId ? storeOpen.get(o.boutiqueId) : null) ?? settings.packageOpenDefault)
      const remark = courierRemark(o.deliveryNote?.trim() || o.shippingNotes, o.deliveryNotBefore)
      return {
        orderId: o.id,
        ref: o.externalNumber ?? o.id.slice(-8),
        // Printed as text only: the barcode carries the short code.
        trackingNumber: tracking,
        barcodeCode: barcodeValue,
        // « Mes propres livreurs »: the store prints its own name, there is no carrier company to show.
        carrierName:
          assignedCarriers.get(o.id)?.carrierKey === 'internal' || o.carrierAccount?.carrierKey === 'internal'
            ? sender.name || tenant?.name?.trim() || 'Boutique'
            : assignedCarriers.get(o.id)?.name?.trim() || o.carrierAccount?.name?.trim() || undefined,
        bagFormat: bagFormats.get(o.id) ?? null,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        shippingAddress: carrierAddressLine(o.shippingAddress, o.shippingCity, o.shippingGov),
        shippingCity: o.shippingCity,
        shippingGov: o.shippingGov,
        shippingLocality: o.shippingLocality,
        shippingLandmark: o.shippingLandmark,
        shippingZip: o.shippingZip,
        shippingNotes: o.shippingNotes,
        remark,
        warehouseName: o.warehouse?.name ?? null,
        sender: {
          name: sender.name,
          phone: sender.phone,
          address: sender.address,
          // The matricule fiscal never leaves the server unless the label setting is on.
          mf: showTaxId ? sender.mf : '',
          logo: sender.logo ?? null,
        },
        storeName: sender.name || tenant?.name?.trim() || 'Boutique',
        packageOpen,
        isCod: o.isCod,
        currency: o.currency || 'TND',
        shippingFee,
        discount,
        discountLabel: discount > 0 ? orderDiscountLabel(Array.isArray(o.lines) ? (o.lines as Array<{ channelDiscountLabel?: string }>) : []) : null,
        discountUnits: discount > 0 ? discountOfferUnits(o.lines) : null,
        totalTtc,
        totalHt,
        vatAmount,
        vatRate,
        lines: shown,
        linesOmitted: omitted,
        qrSvg,
        barcodeSvg,
        qrUrl,
        dateLabel: formatGregorianDate(new Date()),
      }
    })

    return {
      type: 'labels',
      labelFormat: settings.labelFormat as 'A6_THERMAL' | 'A4_1' | 'A4_4' | 'ZPL',
      carrierName,
      storeName,
      showHtVat: settings.showHtVat,
      showTaxId,
      decimals,
      sender: {
        name: firstSender.name,
        phone: firstSender.phone,
        address: firstSender.address,
        mf: showTaxId ? firstSender.mf : '',
        logo: firstSender.logo ?? null,
      },
      labels,
      createdAt: new Date().toISOString(),
      documentLocale,
    }
  }

  async createPickingPrintJob(
    tenantId: string,
    opts: { warehouseId?: string | null; statuses?: OrderStatus[]; orderIds?: string[] },
  ): Promise<PrintPickingPayload> {
    const statuses =
      opts.statuses ?? [OrderStatus.PACKING, OrderStatus.READY_TO_SHIP, OrderStatus.CONFIRMED]
    const where: Prisma.OrderWhereInput = {
      tenantId,
      cancelled: false,
      status: { in: statuses },
      ...(opts.warehouseId ? { warehouseId: opts.warehouseId } : {}),
      ...(opts.orderIds?.length ? { id: { in: opts.orderIds } } : {}),
    }
    const orders = await this.prisma.order.findMany({
      where,
      include: { warehouse: { select: { id: true, name: true } } },
      orderBy: [{ warehouseId: 'asc' }, { createdAt: 'asc' }],
      take: 500,
    })
    type PickRow = {
      title: string
      sku: string | null
      qty: number
      locationCode?: string | null
      fifoHint?: string | null
    }
    const agg = new Map<string, PickRow>()
    const detail: PrintPickingPayload['orders'] = []
    // Sections par entrepôt : les commandes sont déjà triées par warehouseId.
    const sectionsMap = new Map<
      string,
      {
        warehouseName: string
        aggregated: Map<string, PickRow>
        orders: typeof detail
      }
    >()
    const addTo = (map: Map<string, PickRow>, row: PickRow) => {
      const key = `${row.locationCode ?? ''}|${row.sku ?? ''}|${row.title}`
      const prev = map.get(key)
      if (prev) prev.qty += row.qty
      else map.set(key, { ...row })
    }
    const orderIds = orders.map((o) => o.id)
    const [tokens, company, allocations] = await Promise.all([
      perfStep('picking.scanToken', () => this.scanTokens.ensureForPrintMany(tenantId, orderIds)),
      this.company.get(tenantId),
      // WMS : emplacement + indice FIFO de la tâche de picking ; sinon les lignes de la commande.
      this.wmsPick
        ? perfStep('picking.wmsAllocation', () => this.wmsPick!.allocationForOrders(tenantId, orderIds))
        : Promise.resolve(null),
    ])
    const qrSvgs = await perfStep('picking.qr', () =>
      mapLimit(orders, REQUEST_DB_CONCURRENCY, async (o) => {
        const issued = tokens.get(o.id) ?? (await this.scanTokens.ensureForPrint(tenantId, o.id))
        return { issued, qrSvg: await this.labels.toSvg('qrcode', issued.url, { scale: 2 }) }
      }),
    )
    for (const [index, o] of orders.entries()) {
      const { issued, qrSvg } = qrSvgs[index]!
      const alloc = allocations?.get(o.id) ?? null
      const rows: PickRow[] = alloc?.length
        ? alloc.map((a) => ({
            title: a.title,
            sku: a.sku,
            qty: a.qty,
            locationCode: a.locationCode,
            fifoHint: a.fifoHint,
          }))
        : this.parseLines(o.lines).map((l) => ({ title: l.title, sku: l.sku ?? null, qty: l.quantity }))
      const orderRow = {
        ref: o.externalNumber ?? o.id.slice(-8),
        customer: o.customerName,
        warehouseName: o.warehouse?.name ?? null,
        lines: rows.map((r) => ({
          title: r.title,
          qty: r.qty,
          locationCode: r.locationCode,
          fifoHint: r.fifoHint,
        })),
        qrSvg: qrSvg || null,
        qrUrl: issued.url,
      }
      detail.push(orderRow)
      const sectionName = o.warehouse?.name ?? 'Sans entrepôt'
      let section = sectionsMap.get(sectionName)
      if (!section) {
        section = { warehouseName: sectionName, aggregated: new Map(), orders: [] }
        sectionsMap.set(sectionName, section)
      }
      section.orders.push(orderRow)
      for (const r of rows) {
        addTo(agg, r)
        addTo(section.aggregated, r)
      }
    }
    const sections = [...sectionsMap.values()].map((s) => ({
      warehouseName: s.warehouseName,
      aggregated: [...s.aggregated.values()].sort((a, b) => a.title.localeCompare(b.title)),
      orders: s.orders,
    }))
    const warehouseNames = [
      ...new Set(orders.map((o) => o.warehouse?.name).filter(Boolean) as string[]),
    ]
    const warehouseName =
      warehouseNames.length === 1
        ? warehouseNames[0]!
        : warehouseNames.length > 1
          ? `${warehouseNames.length} entrepôts`
          : 'Tous entrepôts'
    const storeName =
      company.tradeName?.trim() || company.legalName?.trim() || null
    return {
      type: 'picking',
      warehouseName,
      warehouseCount: warehouseNames.length,
      documentLocale: company.documentLocale,
      storeName,
      generatedAt: new Date().toISOString(),
      aggregated: [...agg.values()].sort((a, b) => a.title.localeCompare(b.title)),
      orders: detail,
      sections,
    }
  }

  async getMergedLabelsPdf(tenantId: string, orderIds: string[], actorUserId?: string | null): Promise<{
    pdf: Buffer | null
    printedByCarrier: boolean
    orderIds: string[]
    skipped: string[]
  }> {
    let requested = await this.prisma.order.findMany({
      where: { tenantId, id: { in: orderIds } },
      include: LABEL_ORDER_INCLUDE,
    })
    if (this.orderCarriers && requested.length) {
      await this.orderCarriers.ensureAssigned(
        tenantId,
        requested.map((o) => o.id),
      )
      requested = await this.prisma.order.findMany({
        where: { tenantId, id: { in: orderIds } },
        include: LABEL_ORDER_INCLUDE,
      })
    }
    const printKeys = await this.printCarrierKeys(tenantId, requested)
    if (requested.some((o) => printKeys.get(o.id) === 'intigo')) {
      if (requested.some((o) => printKeys.get(o.id) !== 'intigo')) {
        throw new BadRequestException(apiMessage('shipping.printIntigoSeparately'))
      }
      const job = await this.intigoBordereauJob(tenantId, requested)
      if (job.kind === 'carrier_zpl') {
        throw new BadRequestException(
          apiMessage('shipping.intigoBordereauFailed', { reason: 'ZPL' }),
        )
      }
      const pdf = await this.labels.renderCarrierHtmlPdf(job.html)
      const ids = requested.map((o) => o.id)
      await this.markPrinted(tenantId, ids, actorUserId)
      return { pdf, printedByCarrier: false, orderIds: ids, skipped: [] }
    }
    const orders = requested.filter((o) => o.shipmentSyncedAt != null)
    if (orders.length === 0) {
      throw new BadRequestException(apiMessage('shipping.noSyncedOrder'))
    }
    const anyPrintedByCarrier = orders.some((o) => {
      if (!o.carrierAccount) return false
      const adapter = this.registry.get(o.carrierAccount.carrierKey)
      return adapter?.capabilities.labels.printedByCarrier === true
    })
    if (anyPrintedByCarrier) {
      return {
        pdf: null,
        printedByCarrier: true,
        orderIds: orders.map((o) => o.id),
        skipped: [],
      }
    }
    // After Lead labels: one render per consecutive run (shared template, current settings and document
    // language) — stored PDFs from older shipments are ignored. Carrier-provided PDFs stay as stored.
    const pdfs: Buffer[] = []
    const used: string[] = []
    const skipped: string[] = []
    let run: LabelOrder[] = []
    const flushRun = async () => {
      if (!run.length) return
      const data = await this.buildLabelsPayload(tenantId, run)
      pdfs.push(await this.labels.renderLabelsPdf(data))
      used.push(...run.map((o) => o.id))
      run = []
    }
    for (const o of orders) {
      if (this.usesAfterLeadLabel(o)) {
        run.push(o)
        continue
      }
      await flushRun()
      if (o.labelPdf) {
        pdfs.push(Buffer.from(o.labelPdf))
        used.push(o.id)
      } else {
        skipped.push(o.id)
      }
    }
    await flushRun()
    if (pdfs.length === 0) {
      throw new BadRequestException(apiMessage('shipping.noLabelPdf'))
    }
    const merged = await this.labels.mergePdfs(pdfs)
    await this.markPrinted(tenantId, used, actorUserId)
    return { pdf: merged, printedByCarrier: false, orderIds: used, skipped }
  }

  /**
   * PDF fusionné : liste de préparation (agrégée) puis étiquettes.
   */
  async mergePreparePdf(
    tenantId: string,
    orderIds: string[],
    opts: { includePickingList?: boolean; includeLabels?: boolean },
  ): Promise<{
    pdf: Buffer | null
    printedByCarrier: boolean
    message?: string
  }> {
    const includePicking = opts.includePickingList !== false
    const includeLabels = opts.includeLabels !== false
    if (!includePicking && !includeLabels) {
      throw new BadRequestException(apiMessage('shipping.nothingToPrint'))
    }
    if (orderIds.length === 0) {
      throw new BadRequestException(apiMessage('shipping.noOrder'))
    }

    const parts: Buffer[] = []
    let printedByCarrier = false

    if (includePicking) {
      const picking = await this.pickingListPdf(tenantId, {
        orderIds,
        statuses: [
          OrderStatus.CONFIRMED,
          OrderStatus.PACKING,
          OrderStatus.READY_TO_SHIP,
        ],
      })
      parts.push(picking)
    }

    if (includeLabels) {
      const labels = await this.getMergedLabelsPdf(tenantId, orderIds)
      if (labels.printedByCarrier) {
        printedByCarrier = true
      } else if (labels.pdf) {
        parts.push(labels.pdf)
      }
    }

    if (parts.length === 0) {
      return {
        pdf: null,
        printedByCarrier: true,
        ...apiMessage('shipping.labelsPrintedByCarrier'),
      }
    }
    const pdf = parts.length === 1 ? parts[0]! : await this.labels.mergePdfs(parts)
    return { pdf, printedByCarrier }
  }

  /** Same payload as the browser picking print (WMS locations included), rendered server-side. */
  async pickingListPdf(
    tenantId: string,
    opts: { warehouseId?: string | null; statuses?: OrderStatus[]; orderIds?: string[] },
  ): Promise<Buffer> {
    const data = await this.createPickingPrintJob(tenantId, opts)
    return this.labels.renderPickingListPdf(data)
  }

  async readyChipOrderIds(
    tenantId: string,
    chip: 'unsynced' | 'synced' | 'printed',
  ): Promise<string[]> {
    const base = {
      tenantId,
      status: OrderStatus.READY_TO_SHIP,
      cancelled: false,
    }
    const where =
      chip === 'unsynced'
        ? { ...base, shipmentSyncedAt: null }
        : chip === 'synced'
          ? { ...base, shipmentSyncedAt: { not: null }, labelPrintedAt: null }
          : { ...base, labelPrintedAt: { not: null } }
    const rows = await this.prisma.order.findMany({
      where,
      select: { id: true },
      take: 2000,
    })
    return rows.map((o) => o.id)
  }

  private async isParcelOnly(tenantId: string): Promise<boolean> {
    try {
      const inv = await this.stock.getSettings(tenantId)
      return inv.reservationMode === 'PARCEL_ONLY'
    } catch {
      return false
    }
  }

  /**
   * Étiquetage / print: create tracking + shipmentSyncedAt for confirmed parcel orders
   * that never went through classic « préparation » handoff.
   */
  private async ensureLabelsForPrint(tenantId: string, orderIds: string[]) {
    if (!orderIds.length) return
    const settings = await this.settings.getSettings(tenantId)
    const pickupDate = this.settings.computePickupDate(settings.dailyCutoffTime)
    const allowStatuses: OrderStatus[] = [
      OrderStatus.CONFIRMED,
      OrderStatus.PACKING,
      OrderStatus.READY_TO_SHIP,
      OrderStatus.AWAITING_PARCEL,
      OrderStatus.AWAITING_STOCK,
    ]
    const errors: string[] = []
    const rows = await this.prisma.order.findMany({
      where: { tenantId, id: { in: orderIds } },
      include: LABEL_ORDER_INCLUDE,
    })
    const keys = await this.printCarrierKeys(tenantId, rows)
    for (const orderId of orderIds) {
      if (keys.get(orderId) === 'intigo') {
        errors.push(apiMessage('shipping.intigoBordereauFailed', { reason: orderId }).message)
        continue
      }
      try {
        // The carrier is only called at send time (scan → Envoyer): this label carries the After Lead number.
        await this.syncOne(tenantId, orderId, {
          carrierAccountId: CARRIER_NONE,
          pickupDate,
          settings,
          allowStatuses,
        })
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        this.logger.warn(`ensureLabel print ${orderId}: ${msg}`)
        errors.push(msg)
      }
    }
    // Surface the first sync failure so Étiquetage never fails silently.
    if (errors.length === orderIds.length) {
      throw new BadRequestException(errors[0] ?? NO_SHIPMENT_LABEL_PARCEL_MESSAGE)
    }
  }

  private async syncOne(
    tenantId: string,
    orderId: string,
    ctx: {
      carrierAccountId?: string
      pickupDate: Date
      settings: Awaited<ReturnType<ShippingSettingsService['getSettings']>>
      allowStatuses: OrderStatus[]
      /** Send time: an After Lead (provisional) tracking number is replaced by the carrier's. */
      replaceProvisional?: boolean
      /** Carrier creation is only allowed from the scan modal send (PARCEL_ONLY workspaces). */
      viaScanSend?: boolean
    },
    batch?: { preloaded?: SyncOrder; shared?: SyncShared },
  ) {
    const order =
      batch?.preloaded ??
      (await this.prisma.order.findFirst({
        where: { id: orderId, tenantId },
        include: { warehouse: { select: SYNC_WAREHOUSE_SELECT } },
      }))
    if (!order) throw new Error('Commande introuvable')
    if (order.cancelled || order.status === OrderStatus.CANCELLED) {
      throw new Error('Commande annulée')
    }
    if (!ctx.allowStatuses.includes(order.status)) {
      throw new Error(
        `Statut ${order.status} — attendu ${ctx.allowStatuses.join('|')}`,
      )
    }
    const provisional =
      ctx.replaceProvisional === true &&
      (order.carrier === CARRIER_NONE || isAfterLeadTracking(order.trackingNumber))
    if (
      order.shipmentSyncedAt &&
      order.trackingNumber &&
      !provisional &&
      trackingValidForCarrier(order.carrier, order.trackingNumber)
    ) {
      return {
        orderId: order.id,
        trackingNumber: order.trackingNumber,
        carrier: order.carrier ?? 'unknown',
        pickupDate: (order.pickupDate ?? ctx.pickupDate).toISOString(),
        printedByCarrier: false,
      }
    }

    const senderKey = `${order.warehouseId ?? ''}|${order.boutiqueId ?? ''}`
    let senderPromise = batch?.shared?.senders.get(senderKey)
    if (!senderPromise) {
      senderPromise = this.company.resolveSender(tenantId, order.warehouseId, order.boutiqueId)
      batch?.shared?.senders.set(senderKey, senderPromise)
    }
    // Choix explicite « Sans transporteur » du dialogue : ne jamais
    // retomber sur le transporteur par défaut du tenant.
    const [issued, senderResolved, account] = await Promise.all([
      perfStep('sync.scanToken', () => this.scanTokens.ensureForPrint(tenantId, order.id)),
      perfStep('sync.sender', () => senderPromise),
      ctx.carrierAccountId === CARRIER_NONE
        ? Promise.resolve(null)
        : perfStep('sync.resolveCarrier', () => {
            const key = [
              ctx.carrierAccountId ?? '',
              order.warehouseId ?? '',
              order.shippingGov ?? '',
              order.shippingCity ?? '',
              order.boutiqueId ?? '',
            ].join('|')
            let accountPromise = batch?.shared?.accounts.get(key)
            if (!accountPromise) {
              accountPromise = this.accounts.resolveForOrder(
                tenantId,
                order.warehouseId,
                ctx.carrierAccountId,
                {
                  warehouseId: order.warehouseId,
                  shippingGov: order.shippingGov,
                  shippingCity: order.shippingCity,
                  boutiqueId: order.boutiqueId,
                },
              )
              batch?.shared?.accounts.set(key, accountPromise)
            }
            return accountPromise
          }),
    ])
    this.company.assertSenderReady(senderResolved)
    const sender = {
      name: senderResolved.name,
      phone: senderResolved.phone,
      address: senderResolved.address,
      city: senderResolved.city,
      gov: senderResolved.gov,
    }


    /** Mode Sans transporteur — numéro After Lead + label HTML (pas de compte). */
    // « Mes propres livreurs » is a real livreur but has no carrier API: same After Lead number + label, and the order
    // keeps the in-house livreur assigned.
    const ownLivreur = account?.carrierKey === 'internal' ? account : null
    if (!account || ownLivreur) {
      const trackingNumber = this.generateAfterLeadTracking(order)
      await perfStep('sync.orderUpdate', () => this.prisma.order.update({
        where: { id: order.id },
        data: {
          carrier: CARRIER_NONE,
          carrierAccountId: ownLivreur?.id ?? null,
          trackingNumber,
          // tracking already starts with AL… — do not prefix again (was AL-AL…).
          carrierRef: trackingNumber,
          shipmentSyncedAt: new Date(),
          shipmentLastError: null,
          pickupDate: ctx.pickupDate,
          labelPdf: null,
          labelUrl: null,
        },
      }))
      if (batch?.shared) batch.shared.deferredCosts.push({ orderId: order.id })
      else {
        await perfStep('sync.shippingCost', () => this.shippingCosts.applyEstimateFromTariff(order.id))
      }
      return {
        orderId: order.id,
        trackingNumber,
        carrier: CARRIER_NONE,
        pickupDate: ctx.pickupDate.toISOString(),
        printedByCarrier: false,
      }
    }

    // « Colis prêts »: the scan modal is the only way to create a parcel at a carrier.
    if (!ctx.viaScanSend && (await this.isParcelOnly(tenantId))) {
      throw new Error('Envoi au livreur uniquement depuis « Scanner les colis »')
    }
    const adapter = this.registry.require(account.carrierKey)
    await assertCarrierCallAllowed(this.prisma, tenantId, account.carrierKey)
    const creds = this.accounts.decryptCredentials(account.credentialsEnc)
    const input = this.toCarrierInput(order)
    const created = await perfStep('carrier.createShipment', () => adapter.createShipment(input, {
      account: {
        id: account.id,
        carrierKey: account.carrierKey,
        name: account.name,
        credentials: creds,
      },
      sender,
      labelFormat: ctx.settings.labelFormat,
      pickupDate: ctx.pickupDate,
      qrUrl: issued.url,
    }), { external: true })

    let labelPdf: Buffer | null = null
    let labelUrl: string | null = null
    if (created.label?.type === 'pdf' && Buffer.isBuffer(created.label.data)) {
      labelPdf = created.label.data
    } else if (created.label?.type === 'url' && typeof created.label.data === 'string') {
      labelPdf = await this.labels.renderQrCoverSheet({
        qrSvg: await this.labels.toSvg('qrcode', issued.url, { scale: 3, widthMm: 30 }),
        qrUrl: issued.url,
        trackingNumber: created.trackingNumber,
        ref: order.externalNumber ?? order.id.slice(-8),
        customerName: order.customerName,
        documentLocale: await this.company.documentLocale(tenantId),
      })
      labelUrl = created.label.data
    }

    await this.prisma.order.update({
      where: { id: order.id },
      data: {
        carrier: account.carrierKey,
        carrierAccountId: account.id,
        trackingNumber: created.trackingNumber,
        carrierRef: created.carrierRef ?? null,
        shipmentSyncedAt: new Date(),
        shipmentLastError: null,
        pickupDate: ctx.pickupDate,
        ...(labelPdf ? { labelPdf: new Uint8Array(labelPdf) } : {}),
        labelUrl,
      },
    })
    // Intigo remplit déjà via persistCreateOutcome ; sinon grille ESTIMATE.
    if (account.carrierKey !== 'intigo') {
      if (batch?.shared) {
        batch.shared.deferredCosts.push({ orderId: order.id, carrierAccountId: account.id })
      } else {
        await this.shippingCosts.applyEstimateFromTariff(order.id, {
          carrierAccountId: account.id,
        })
      }
    }

    return {
      orderId: order.id,
      trackingNumber: created.trackingNumber,
      carrier: account.carrierKey,
      pickupDate: ctx.pickupDate.toISOString(),
      printedByCarrier: adapter.capabilities.labels.printedByCarrier,
    }
  }

  /** Code 128 (jeu B) : ASCII imprimable, sans caractères de contrôle. */
  code128Safe(raw: string): string {
    const cleaned = raw.replace(/[^\x20-\x7E]/g, '').trim()
    return cleaned.slice(0, 48) || 'AL'
  }

  private async ensureCode128Tracking(
    tenantId: string,
    order: { id: string; trackingNumber: string | null },
  ): Promise<string> {
    const current = order.trackingNumber?.trim() || order.id.slice(-10).toUpperCase()
    const safe = this.code128Safe(current)
    if (order.trackingNumber && safe !== order.trackingNumber) {
      await this.prisma.order.updateMany({
        where: { id: order.id, tenantId },
        data: { trackingNumber: safe },
      })
    }
    return safe
  }

  private generateAfterLeadTracking(order: {
    id: string
    externalNumber: string | null
  }): string {
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '')
    const salt = randomBytes(3).toString('hex').toUpperCase()
    const ref = (order.externalNumber ?? order.id.slice(-6)).replace(/[^A-Za-z0-9]/g, '')
    const hash = createHash('sha1')
      .update(`${order.id}:${day}:${salt}`)
      .digest('hex')
      .slice(0, 4)
      .toUpperCase()
    return `AL${day}${ref.slice(-6).toUpperCase()}${hash}${salt.slice(0, 2)}`
  }

  private toCarrierInput(order: {
    id: string
    externalNumber: string | null
    customerName: string
    customerPhone: string
    shippingAddress: string
    shippingCity: string
    shippingGov: string | null
    shippingNotes: string | null
    total: Prisma.Decimal | number
    currency: string
    isCod: boolean
    shippingFee: Prisma.Decimal | number
    lines: unknown
    warehouse?: CarrierOrderInput['warehouse']
  }): CarrierOrderInput {
    return {
      id: order.id,
      externalNumber: order.externalNumber,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      shippingAddress: carrierAddressLine(order.shippingAddress, order.shippingCity, order.shippingGov),
      shippingCity: order.shippingCity,
      shippingGov: order.shippingGov,
      shippingNotes: order.shippingNotes,
      total: Number(order.total),
      currency: order.currency,
      isCod: order.isCod,
      shippingFee: Number(order.shippingFee),
      lines: this.parseLines(order.lines),
      warehouse: order.warehouse ?? null,
    }
  }

  private parseLines(raw: unknown): Array<{ title: string; quantity: number; sku?: string | null }> {
    return this.parsePrintLines(raw).map((l) => ({
      title: l.title,
      quantity: l.qty,
      sku: null,
    }))
  }

  private parsePrintLines(
    raw: unknown,
  ): Array<{ title: string; qty: number; unitPrice: number; lineTotal: number }> {
    if (!Array.isArray(raw)) return []
    return raw.map((l) => {
      const row = l as Record<string, unknown>
      const rawTitle = String(row.catalogTitle ?? row.title ?? row.name ?? '')
      // Ne jamais imprimer UUID / IDs bruts
      const cleaned = rawTitle.replace(
        /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
        '',
      )
      const variant = (row.variantTitle as string) ?? null
      let title = displayProductTitle(cleaned, variant) || 'Article'
      const comps = Array.isArray(row.bundleComponents)
        ? (row.bundleComponents as Array<{ qty?: number; title?: string }>)
        : []
      if (row.isBundle && comps.length) {
        const detail = comps
          .map((c) => `${Number(c.qty) || 1}× ${String(c.title || '').trim() || '—'}`)
          .filter(Boolean)
          .join(', ')
        if (detail) title = `${title} (${detail})`
      }
      const qty = Number(row.quantity ?? row.qty ?? 1) || 1
      const unitPrice = Number(row.unitPrice ?? row.price ?? 0) || 0
      return {
        title,
        qty,
        unitPrice,
        lineTotal: Math.round(unitPrice * qty * 1000) / 1000,
      }
    })
  }
}
