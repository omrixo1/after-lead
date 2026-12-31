import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common'
import { ModuleRef } from '@nestjs/core'
import { OrderReturnReason, OrderStatus, Prisma, StockSourceMode } from '@prisma/client'

import { transitionAllowed } from '../apps/core/lifecycle'
import { apiMessage } from '../common/api-text'
import { perfStep } from '../common/perf-trace'
import { reasonWithCode, storedReason } from '../common/stored-reason'
import { CARRIER_NONE } from '../common/feature-flags'
import { isReservedStatus, type StoredOrderLine } from '../inventory/inventory.types'
import { STAGED_BAG_SQL } from '../inventory/stock-position'
import { expandPackReturn } from '../inventory/pack-returns'
import { lineKitComponents } from '../inventory/kit-snapshot'
import { kitComponentDisplayTitle } from '../inventory/kit-component-title'
import { KitSnapshotService } from '../inventory/kit-snapshot.service'
import { KitCandidatesService } from '../inventory/kit-candidates.service'
import { InventorySettingsService } from '../inventory/inventory-settings.service'
import { StockService } from '../inventory/stock.service'
import { WmsPrepackService } from '../inventory/wms-prepack.service'
import { PrismaService } from '../prisma/prisma.service'
import { DEFAULT_CONFIRMATION_SETTINGS } from '../confirmation/confirmation.types'
import { normalizeCallHoursFields, toCallHours } from '../confirmation/confirmation-schedule'
import {
  defaultPostponeCallbackAt,
  defaultRelancePlan,
  normalizeRelancePlan,
  unpackCallOutcomeStorage,
} from '../confirmation/relance-plan'
import { UpsellPointsService } from '../confirmation/upsell-points.service'
import { appendOrderEvents, eventsForTransition, productIdsFromLines } from './order-domain-events'
import { assertZoneComplete } from './delegation-guard'
import { phoneNormalizedOf } from './phone-normalized'
import { OrderChangeHooks } from './order-change-hooks.service'
import { OrderOutboxService } from './order-outbox.service'
import { firstEnabledStageId, resolveStageAssignment } from './order-stages'
import { holdStockEffect, splitDamagedReturnLines, splitPartialLines } from './order-stock-effects'
import { StockRuleService } from '../inventory/stock-rule.service'
import { parseStockRules, resolveStockEffectForRules, rulesForVersion } from './stock-rules'
import { resolveStockRule } from './stock-rule-defs'
import type {
  StockEffect,
  TransitionContext,
  TransitionResult,
} from './order-transition.types'

type Tx = Prisma.TransactionClient
type StagedRestore = { parcels: number; warehouseIds: string[]; variantIds: string[] }

/** Statuses where an order no longer holds its scanned bags: they go back to the shelf (or open on a damaged return). */
const BAG_PUT_BACK_STATUSES = new Set<OrderStatus>([
  OrderStatus.PENDING,
  OrderStatus.POSTPONED,
  OrderStatus.UNREACHABLE,
  OrderStatus.AWAITING_STOCK,
  OrderStatus.CANCELLED,
  OrderStatus.RETURNED,
  OrderStatus.RETURN_QC,
])
/** The parcel physically left with the carrier. */
const HANDED_OVER_STATUSES = new Set<OrderStatus>([
  OrderStatus.SHIPPED,
  OrderStatus.OUT_FOR_DELIVERY,
  OrderStatus.DELIVERY_FAILED,
  OrderStatus.RETURN_IN_TRANSIT,
])
/** Transitions not triggered by a person (sync, carrier, background jobs). */
const AUTOMATIC_SOURCES = new Set<TransitionContext['source']>(['webhook', 'system', 'courier', 'shipping', 'reconciliation'])
/** An agent confirming (call queue, orders table / drawer, bulk): the strict « no ready parcel » rule applies to them only. */
const AGENT_CONFIRM_SOURCES = new Set<TransitionContext['source']>(['queue', 'table', 'drawer', 'bulk'])
/** Statuses that hold no reservation yet: leaving them for Confirmée is a (re)confirmation. */
const NOT_RESERVED_FROM = new Set<OrderStatus>([
  OrderStatus.PENDING,
  OrderStatus.POSTPONED,
  OrderStatus.UNREACHABLE,
  OrderStatus.CANCELLED,
])

const STAGE_ROW_SELECT = {
  id: true,
  globalStatus: true,
  enabled: true,
  position: true,
  hidden: true,
  isDefault: true,
  modeScope: true,
} as const satisfies Prisma.OrderStageSelect
type StageRow = Prisma.OrderStageGetPayload<{ select: typeof STAGE_ROW_SELECT }>

/**
 * Unique point d’écriture de Order.status.
 * Applique stock + historique + SSE de façon atomique.
 */
@Injectable()
export class OrderTransitionService implements OnModuleInit {
  private readonly logger = new Logger(OrderTransitionService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
    private readonly inventorySettings: InventorySettingsService,
    private readonly moduleRef: ModuleRef,
    @Optional() private readonly prepack?: WmsPrepackService,
    @Optional() private readonly outbox?: OrderOutboxService,
    @Optional() private readonly stockRuleService?: StockRuleService,
    @Optional() private readonly changeHooks?: OrderChangeHooks,
    @Optional() private readonly kitSnapshot?: KitSnapshotService,
    @Optional() private readonly kitCandidates?: KitCandidatesService,
  ) {}

  onModuleInit() {
    this.stock.setTransitionService(this)
  }

  async transition(
    orderId: string,
    toStatus: OrderStatus,
    ctx: TransitionContext,
  ): Promise<TransitionResult> {
    const settings =
      ctx.stockSettings ??
      (await perfStep('transition.settings', () => this.inventorySettings.getSettings(ctx.tenantId)))
    const channelMode = settings.stockSourceMode === StockSourceMode.CHANNEL
    const reservationMode = settings.reservationMode ?? 'SHELF'

    if (
      !ctx.tx &&
      toStatus === OrderStatus.CANCELLED &&
      !AUTOMATIC_SOURCES.has(ctx.source) &&
      !ctx.skipCarrierCancel
    ) {
      const redirected = await this.prepareIntigoOrderCancel(orderId, toStatus, ctx)
      if (redirected) return redirected
    }

    if (!ctx.tx && BAG_PUT_BACK_STATUSES.has(toStatus)) {
      await this.prepareStagedBagsExit(orderId, toStatus, ctx)
    }

    const run = (tx: Tx) =>
      this.runInTx(tx, orderId, toStatus, ctx, {
        channelMode,
        allowConfirmUnmapped: settings.allowConfirmUnmapped,
        reservationMode,
        allowConfirmWithoutParcel: settings.allowConfirmWithoutParcel === true,
      })

    const result = ctx.tx
      ? await run(ctx.tx)
      : await perfStep('transition.tx', () =>
          // Remote Supabase pooler RTT: default 5s interactive TX times out mid-confirm (P2028).
          this.prisma.$transaction((tx) => run(tx), { timeout: 30_000, maxWait: 15_000 }),
        )

    if (!ctx.tx && result.fromStatus !== result.appliedStatus) {
      void this.outbox?.dispatchBatch(25)
      this.changeHooks?.emit({
        tenantId: ctx.tenantId,
        orderId,
        fromStatus: result.fromStatus,
        toStatus: result.appliedStatus,
        fromStageId: result.fromStageId ?? null,
        toStageId: result.toStageId ?? null,
        actorUserId: ctx.actorUserId,
        source: ctx.source,
      })
    }

    if (result.stagedRestore && !ctx.tx) {
      for (const warehouseId of result.stagedRestore.warehouseIds) this.prepack?.notify(ctx.tenantId, warehouseId)
      this.stock.scheduleVariantPushes(ctx.tenantId, result.stagedRestore.variantIds)
      // Bags put back by a cancelled / unlabelled order are ready again: the oldest waiting order takes them.
      if (reservationMode === 'PARCEL_ONLY') void this.prepack?.promoteWhenParcelMode(ctx.tenantId)
    }

    if (result.stockEffect === 'RETURN' && !ctx.tx) {
      const anyReturnIn =
        !ctx.returnDecisions?.length ||
        ctx.returnDecisions.some((d) => d.mode === 'RETURN_IN')
      if (anyReturnIn) {
        await this.stock.promoteAwaitingStockFifo(ctx.tenantId).catch((err) =>
          this.logger.warn(
            `promote after return: ${err instanceof Error ? err.message : String(err)}`,
          ),
        )
        if (reservationMode === 'PARCEL_ONLY') {
          await this.prepack?.promoteAwaitingParcelFifo(ctx.tenantId).catch((err) =>
            this.logger.warn(
              `promote parcels after return: ${err instanceof Error ? err.message : String(err)}`,
            ),
          )
        }
      }
    }

    if (!ctx.tx && result.fromStatus !== result.appliedStatus) {
      void this.notifyUpsellPoints(ctx.tenantId, orderId, result.appliedStatus, ctx)
      void this.maybeCompleteLot(ctx.tenantId, orderId, result.appliedStatus)
      void this.maybeDetachFromLot(
        ctx.tenantId,
        orderId,
        result.fromStatus,
        result.appliedStatus,
      )
      void this.ensureCarrierOnConfirm(ctx.tenantId, orderId, result.appliedStatus)
    }

    return {
      orderId: result.orderId,
      fromStatus: result.fromStatus,
      toStatus: result.toStatus,
      stockEffect: result.stockEffect,
      appliedStatus: result.appliedStatus,
      shortages: result.shortages,
      lines: result.lines,
    }
  }

  /**
   * Person cancel with an Intigo parcel: POST /cancel first. 1100 → Annulée; 2xxx → Retour en cours
   * until 6900; 3xxx → request sent, status unchanged. Blocked statuses refuse the cancel.
   */
  private async prepareIntigoOrderCancel(
    orderId: string,
    toStatus: OrderStatus,
    ctx: TransitionContext,
  ): Promise<TransitionResult | null> {
    let actions: {
      cancelForOrderCancel: (
        tenantId: string,
        orderId: string,
        actor: { userId: string },
      ) => Promise<
        | { handled: false }
        | {
            handled: true
            kind: string
            orderTarget: 'CANCELLED' | 'RETURN_IN_TRANSIT' | 'KEEP'
            message: string
          }
      >
    } | null = null
    try {
      const { IntigoActionsService } = await import('../shipping/intigo/intigo-actions.service')
      actions = this.moduleRef.get(IntigoActionsService, { strict: false })
    } catch {
      return null
    }
    if (!actions) return null
    const outcome = await actions.cancelForOrderCancel(ctx.tenantId, orderId, {
      userId: ctx.actorUserId ?? 'system',
    })
    if (!outcome.handled) return null
    ctx.skipCarrierCancel = true
    if (outcome.orderTarget === 'CANCELLED' && ctx.cancelReason) {
      await this.prisma.order.updateMany({
        where: { id: orderId, tenantId: ctx.tenantId },
        data: { cancelReason: ctx.cancelReason },
      })
    }
    if (outcome.orderTarget === 'KEEP') {
      const order = await this.prisma.order.findFirst({
        where: { id: orderId, tenantId: ctx.tenantId },
        select: { status: true, lines: true, isCod: true, stageId: true },
      })
      if (!order) throw new NotFoundException('Commande introuvable')
      return {
        orderId,
        fromStatus: order.status,
        toStatus,
        stockEffect: 'NONE',
        appliedStatus: order.status,
        fromStageId: order.stageId,
        toStageId: order.stageId,
        lines: (Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[],
      }
    }
    if (outcome.orderTarget === 'RETURN_IN_TRANSIT') {
      return this.transition(orderId, OrderStatus.RETURN_IN_TRANSIT, ctx)
    }
    return null
  }

  /**
   * Scanned bags (USED, units still in STAGING-OUT) leave the flow: the label was printed and the parcel maybe created
   * at the carrier. Before the handover the parcel is cancelled at the carrier first (a refusal blocks a person, is
   * logged for automatic sources). After the handover a person must record the carrier return instead of cancelling.
   */
  private async prepareStagedBagsExit(orderId: string, toStatus: OrderStatus, ctx: TransitionContext) {
    if (toStatus === OrderStatus.RETURNED || toStatus === OrderStatus.RETURN_QC) return
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId: ctx.tenantId },
      select: { status: true, trackingNumber: true, carrier: true, shipmentSyncedAt: true },
    })
    if (!order || order.status === toStatus) return
    const staged = await this.prisma.$queryRaw<Array<{ n: number }>>`
      SELECT COUNT(*)::int AS n
      FROM "WmsPrepackAllocation" a
      JOIN "Order" o ON o.id = a."orderId"
      WHERE a."orderId" = ${orderId} AND a."tenantId" = ${ctx.tenantId} AND ${STAGED_BAG_SQL}
    `
    const atCarrier = Boolean(
      order.shipmentSyncedAt && order.trackingNumber && order.carrier && order.carrier !== CARRIER_NONE,
    )
    const cancelling = toStatus === OrderStatus.CANCELLED
    // Staged bags need a carrier cancel before restore. A transmitted shipment is also cancelled
    // when the order itself is cancelled, even if no bag was scanned yet.
    if (!staged[0]?.n && !(cancelling && atCarrier)) return
    this.assertAllowed(order.status, toStatus, ctx)
    const byPerson = !AUTOMATIC_SOURCES.has(ctx.source)
    if (HANDED_OVER_STATUSES.has(order.status)) {
      if (byPerson) throw new BadRequestException(apiMessage('prepack.bagsAtCarrier'))
      return
    }
    if (!atCarrier) return
    if (ctx.skipCarrierCancel) return
    try {
      const { ShipmentService } = await import('../shipping/shipment.service')
      await this.moduleRef.get(ShipmentService, { strict: false }).cancelAtCarrier(ctx.tenantId, orderId)
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err)
      if (byPerson) throw new BadRequestException(apiMessage('prepack.carrierCancelFailed', { error }))
      this.logger.warn(`carrier cancel before bag restore (${orderId}): ${error}`)
    }
  }

  /** Apply assignment rules / default carrier when confirmation enters reserve-like statuses. */
  private async ensureCarrierOnConfirm(
    tenantId: string,
    orderId: string,
    appliedStatus: OrderStatus,
  ) {
    if (
      appliedStatus !== OrderStatus.CONFIRMED &&
      appliedStatus !== OrderStatus.AWAITING_PARCEL &&
      appliedStatus !== OrderStatus.AWAITING_STOCK
    ) {
      return
    }
    try {
      const { CarrierAccountsService } = await import('../shipping/carrier-accounts.service')
      const carriers = this.moduleRef.get(CarrierAccountsService, { strict: false })
      if (!carriers) return
      const order = await this.prisma.order.findFirst({
        where: { id: orderId, tenantId },
        select: {
          carrierAccountId: true,
          warehouseId: true,
          shippingGov: true,
          shippingCity: true,
          boutiqueId: true,
        },
      })
      if (!order || order.carrierAccountId) return
      const account = await carriers.resolveForOrder(tenantId, order.warehouseId, null, {
        shippingGov: order.shippingGov,
        shippingCity: order.shippingCity,
        warehouseId: order.warehouseId,
        boutiqueId: order.boutiqueId,
      })
      if (!account) return
      // Do not overwrite a carrier the merchant set in the same moment as confirm.
      await this.prisma.order.updateMany({
        where: { id: orderId, tenantId, carrierAccountId: null },
        data: { carrierAccountId: account.id },
      })
    } catch (err) {
      this.logger.warn(
        `carrier assign on confirm: ${err instanceof Error ? err.message : String(err)}`,
      )
    }
  }

  /** A parcel that leaves « Prêt à expédier » (sending cancelled, order cancelled) leaves its lot by itself. */
  private async maybeDetachFromLot(
    tenantId: string,
    orderId: string,
    fromStatus: OrderStatus,
    toStatus: OrderStatus,
  ) {
    const leftReady =
      fromStatus === OrderStatus.READY_TO_SHIP &&
      toStatus !== OrderStatus.READY_TO_SHIP &&
      toStatus !== OrderStatus.SHIPPED &&
      toStatus !== OrderStatus.OUT_FOR_DELIVERY
    const cancelled = toStatus === OrderStatus.CANCELLED
    if (!leftReady && !cancelled) return
    try {
      const { ShipmentLotsService } = await import('../shipping/shipment-lots.service')
      const lots = this.moduleRef.get(ShipmentLotsService, { strict: false })
      await lots?.detachOrder(tenantId, orderId)
    } catch (err) {
      this.logger.warn(
        `lot detach: ${err instanceof Error ? err.message : String(err)}`,
      )
    }
  }

  /** Lot → DONE quand toutes ses commandes sont finales. */
  private async maybeCompleteLot(
    tenantId: string,
    orderId: string,
    toStatus: OrderStatus,
  ) {
    const finals: OrderStatus[] = [
      OrderStatus.DELIVERED,
      OrderStatus.RETURNED,
      OrderStatus.CANCELLED,
      OrderStatus.LOST,
    ]
    if (!finals.includes(toStatus)) return
    try {
      const order = await this.prisma.order.findFirst({
        where: { id: orderId, tenantId },
        select: { lotId: true },
      })
      if (!order?.lotId) return
      const lot = await this.prisma.shipmentLot.findFirst({
        where: { id: order.lotId, tenantId },
        include: { orders: { select: { status: true } } },
      })
      if (!lot || lot.status !== 'HANDED_OVER' || lot.orders.length === 0) return
      if (!lot.orders.every((o) => finals.includes(o.status))) return
      await this.prisma.shipmentLot.update({
        where: { id: lot.id },
        data: { status: 'DONE', doneAt: new Date() },
      })
      await this.prisma.auditLog.create({
        data: {
          tenantId,
          action: 'lot.done',
          entityType: 'ShipmentLot',
          entityId: lot.id,
          description: 'lot.done',
          metadata: {},
        },
      })
    } catch (err) {
      this.logger.warn(
        `lot done: ${err instanceof Error ? err.message : String(err)}`,
      )
    }
  }

  private async notifyUpsellPoints(
    tenantId: string,
    orderId: string,
    toStatus: OrderStatus,
    ctx: TransitionContext,
  ) {
    try {
      const upsell = this.moduleRef.get(UpsellPointsService, { strict: false })
      let partialRatio: number | undefined
      if (toStatus === OrderStatus.PARTIALLY_DELIVERED && ctx.partialDelivery?.accepted?.length) {
        const order = await this.prisma.order.findUnique({
          where: { id: orderId },
          select: { lines: true, total: true, shippingFee: true },
        })
        const lines = Array.isArray(order?.lines) ? (order!.lines as StoredOrderLine[]) : []
        const fullQty = lines.reduce((s, l) => s + Number(l.quantity ?? 0), 0)
        const kept = ctx.partialDelivery.accepted.reduce((s, a) => s + a.quantity, 0)
        partialRatio = fullQty > 0 ? kept / fullQty : 0.5
      }
      await upsell?.onOrderStatusChange({
        tenantId,
        orderId,
        toStatus,
        partialRatio,
      })
    } catch (err) {
      this.logger.warn(
        `upsell points status: ${err instanceof Error ? err.message : String(err)}`,
      )
    }
  }

  private async runInTx(
    tx: Tx,
    orderId: string,
    toStatus: OrderStatus,
    ctx: TransitionContext,
    opts: {
      channelMode: boolean
      allowConfirmUnmapped: boolean
      reservationMode: 'SHELF' | 'PARCEL_ONLY'
      allowConfirmWithoutParcel: boolean
    },
  ): Promise<TransitionResult & { isCod: boolean; stagedRestore?: StagedRestore | null }> {
    const locked = await tx.$queryRaw<
      Array<{
        id: string
        tenantId: string
        status: OrderStatus
        lines: unknown
        isCod: boolean
        stageId: string | null
        total: string | null
        shippingGov: string | null
        shippingCity: string | null
        source: string
        connectionId: string | null
        holdResumeStatus: OrderStatus | null
        holdKeptReservation: boolean
        stockRuleVersion: number | null
        updatedAt: Date
        confirmedAt: Date | null
      }>
    >`
      SELECT id, "tenantId", status, lines, "isCod", "stageId",
             total::text AS total, "shippingGov", "shippingCity", source, "connectionId",
             "holdResumeStatus", "holdKeptReservation", "stockRuleVersion",
             "updatedAt", "confirmedAt"
      FROM "Order"
      WHERE id = ${orderId} AND "tenantId" = ${ctx.tenantId}
      FOR UPDATE
    `
    const order = locked[0]
    if (!order) throw new NotFoundException('Commande introuvable')

    if (ctx.expectedUpdatedAt != null && ctx.expectedUpdatedAt !== '') {
      const expectedMs = new Date(ctx.expectedUpdatedAt).getTime()
      const actualMs = new Date(order.updatedAt).getTime()
      if (!Number.isFinite(expectedMs) || Math.abs(expectedMs - actualMs) > 1) {
        throw new ConflictException(apiMessage('confirmation.orderChangedByOther'))
      }
    }

    const fromStatus = order.status
    if (fromStatus === toStatus) {
      return {
        orderId,
        fromStatus,
        toStatus,
        stockEffect: 'NONE',
        appliedStatus: toStatus,
        lines: (Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[],
        isCod: order.isCod,
      }
    }

    // An order without products can never be confirmed (nor sent to a waiting status as if it were).
    if (
      (toStatus === OrderStatus.CONFIRMED ||
        toStatus === OrderStatus.AWAITING_STOCK ||
        toStatus === OrderStatus.AWAITING_PARCEL) &&
      !(Array.isArray(order.lines) && order.lines.length > 0)
    ) {
      throw new BadRequestException(apiMessage('confirmation.emptyOrder'))
    }

    // Confirming needs the delivery zone (gouvernorat + délégation of that gouvernorat), whatever the workspace or the
    // carrier, on every path (button, bulk, API, automation). An order that is already confirmed (waiting for stock or
    // a parcel) or resumed from a pause keeps moving.
    if (
      (toStatus === OrderStatus.CONFIRMED ||
        toStatus === OrderStatus.AWAITING_STOCK ||
        toStatus === OrderStatus.AWAITING_PARCEL) &&
      fromStatus !== OrderStatus.CONFIRMED &&
      fromStatus !== OrderStatus.AWAITING_STOCK &&
      fromStatus !== OrderStatus.AWAITING_PARCEL &&
      fromStatus !== OrderStatus.ON_HOLD
    ) {
      assertZoneComplete({ shippingGov: order.shippingGov, shippingCity: order.shippingCity })
    }

    if (fromStatus === OrderStatus.ON_HOLD && toStatus !== order.holdResumeStatus) {
      throw new BadRequestException('La reprise doit revenir au statut précédent')
    }
    if (toStatus === OrderStatus.PARTIALLY_DELIVERED && !ctx.partialDelivery?.accepted?.length) {
      throw new BadRequestException('Livraison partielle : lignes acceptées et montant requis')
    }

    this.assertCodCollection(toStatus, ctx)
    this.assertAllowed(fromStatus, toStatus, ctx)

    // « Colis prêts uniquement » + « Confirmer sans colis prêt » OFF (default): an agent cannot confirm an order whose
    // bags (product × quantity format) are not ready. Jobs, sync and the oldest-first promotion are never blocked.
    const strictParcel =
      opts.reservationMode === 'PARCEL_ONLY' &&
      !opts.allowConfirmWithoutParcel &&
      toStatus === OrderStatus.CONFIRMED &&
      NOT_RESERVED_FROM.has(fromStatus) &&
      AGENT_CONFIRM_SOURCES.has(ctx.source)

    let appliedStatus = toStatus
    const inventory = await tx.tenantInventorySettings.findUnique({
      where: { tenantId: ctx.tenantId },
      select: { stockRules: true, stockRuleVersion: true, stockRuleHistory: true },
    })
    const currentRules = parseStockRules(inventory?.stockRules)
    const currentVersion = inventory?.stockRuleVersion ?? 1
    const history = Array.isArray(inventory?.stockRuleHistory)
      ? inventory.stockRuleHistory.map((row) => parseStockRules(row))
      : []
    const legacyRules = rulesForVersion(history, currentRules, currentVersion, order.stockRuleVersion)
    let stockAlreadyOut = false
    if (toStatus === OrderStatus.RETURNED && legacyRules.deductAt === 'DELIVERED') {
      const seen = await tx.orderStatusHistory.findFirst({
        where: { orderId, toStatus: OrderStatus.DELIVERED },
        select: { id: true },
      })
      stockAlreadyOut = Boolean(seen) || fromStatus === OrderStatus.DELIVERED
    }

    let lines = (Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[]
    let shortages: TransitionResult['shortages']

    const confirming =
      NOT_RESERVED_FROM.has(fromStatus) &&
      (toStatus === OrderStatus.CONFIRMED ||
        toStatus === OrderStatus.AWAITING_STOCK ||
        toStatus === OrderStatus.AWAITING_PARCEL)
    const preparing = toStatus === OrderStatus.PACKING || toStatus === OrderStatus.READY_TO_SHIP
    if ((confirming || preparing) && this.kitCandidates) {
      const vids = lines
        .filter((l) => l.lineType !== 'CUSTOM' && l.mappingStatus !== 'CUSTOM' && l.variantId)
        .filter((l) => !(l.isBundle && l.bundleComponents?.length))
        .map((l) => l.variantId!)
      const blocked = await this.kitCandidates.undefinedKitVariantIds(ctx.tenantId, vids)
      if (blocked.size) {
        const first = lines.find((l) => l.variantId && blocked.has(l.variantId))
        throw new BadRequestException(
          apiMessage('inventory.undefinedKit', {
            title: first?.catalogTitle || first?.title || first?.variantId || '',
          }),
        )
      }
    }
    if (this.kitSnapshot && (confirming || lines.some((l) => l.variantId && l.isBundle && !l.bundleComponents?.length))) {
      const frozen = await this.kitSnapshot.freezeLines(ctx.tenantId, lines, tx, {
        refreshFromCatalog: confirming,
      })
      if (frozen.changed) {
        lines = frozen.lines
        await tx.order.update({
          where: { id: orderId },
          data: { lines: lines as unknown as Prisma.InputJsonValue },
        })
      } else {
        lines = frozen.lines
      }
    }

    // ── Règles de stock déclaratives (déclencheur étape > statut global) ──
    let stockEffect: StockEffect = 'NONE'
    let ruleApplied = false
    let targetStageRows: StageRow[] | undefined
    const involvesHold = appliedStatus === OrderStatus.ON_HOLD || fromStatus === OrderStatus.ON_HOLD
    if (ctx.skipStockEffects) {
      // Status + history + SSE only — stock already applied by the caller.
      ruleApplied = true
      stockEffect = 'NONE'
    } else if (!involvesHold && !ctx.partialDelivery && this.stockRuleService) {
      const versionedRules = await this.stockRuleService.rulesForOrderVersion(
        tx,
        ctx.tenantId,
        order.stockRuleVersion,
        currentVersion,
        inventory?.stockRuleHistory,
      )
      if (versionedRules) {
        // Les règles déclaratives font autorité : aucune correspondance =
        // aucun effet (le repli « ancien preset » ne vaut que pour les
        // commandes figées sur une version antérieure au modèle par règles).
        ruleApplied = true
        // Étape cible provisoire (recalculée après les effets comme avant).
        targetStageRows = await tx.orderStage.findMany({
          where: { tenantId: ctx.tenantId, globalStatus: toStatus, enabled: true },
          select: STAGE_ROW_SELECT,
        })
        const targetStageId = resolveStageAssignment(targetStageRows, toStatus, ctx.targetStageId, opts.reservationMode)
        const matched = resolveStockRule(versionedRules, targetStageId, toStatus)
        if (matched) {
          const actorUserId = ctx.actorUserId ?? undefined
          // Lignes « Endommagé » d’abord : la règle ne traite ensuite que le dehors restant.
          if (
            toStatus === OrderStatus.RETURNED &&
            (matched.action === 'RESTOCK' || matched.action === 'TO_QC')
          ) {
            const { damagedLines } = splitDamagedReturnLines(lines, ctx.returnDecisions)
            if (damagedLines.length) {
              await this.stock.sendOrderOutToBucket({
                tenantId: ctx.tenantId,
                orderId,
                lines: damagedLines,
                bucket: 'ENDOMMAGE',
                actorUserId,
                tx,
                skipLocal: opts.channelMode,
              })
            }
          }
          switch (matched.action) {
            case 'RESERVE': {
              if (ctx.deferReserve) break
              const reserve = await this.applyReserve({
                tenantId: ctx.tenantId,
                orderId,
                lines,
                actorUserId,
                tx,
                channelMode: opts.channelMode,
                allowConfirmUnmapped: opts.allowConfirmUnmapped,
                reservationMode: opts.reservationMode,
                strictParcel,
              })
              if (!reserve.ok) {
                appliedStatus = reserve.awaitingStatus
                shortages = reserve.shortages
              } else {
                stockEffect = 'RESERVE'
              }
              break
            }
            case 'DEDUCT':
              await this.stock.shipOrder({
                tenantId: ctx.tenantId,
                orderId,
                lines,
                actorUserId,
                tx,
                skipLocal: opts.channelMode,
              })
              stockEffect = 'SHIP'
              break
            case 'RESTOCK':
              // « Colis prêts uniquement »: an intact return is the same packed bag → back to Colis prêts (the
              // ledger then shows nothing left outside, so the loose restock below is a no-op for it).
              if (
                toStatus === OrderStatus.RETURNED &&
                opts.reservationMode === 'PARCEL_ONLY' &&
                this.prepack &&
                !opts.channelMode &&
                !(ctx.returnDecisions ?? []).some((d) => d.mode === 'DAMAGED' || d.packMode === 'partial') &&
                (await tx.inventoryMovement.findFirst({
                  where: { tenantId: ctx.tenantId, orderId, type: 'SHIP' },
                  select: { id: true },
                }))
              ) {
                await this.prepack.restoreIntactParcelsForOrder({ tenantId: ctx.tenantId, orderId, actorUserId, tx })
              }
              if (
                toStatus === OrderStatus.CANCELLED &&
                opts.reservationMode === 'PARCEL_ONLY' &&
                this.prepack &&
                !opts.channelMode
              ) {
                await this.prepack.releaseForOrder(ctx.tenantId, orderId, tx)
              }
              await this.stock.restockOrder({
                tenantId: ctx.tenantId,
                orderId,
                lines,
                actorUserId,
                tx,
                skipLocal: opts.channelMode,
                reason:
                  toStatus === OrderStatus.CANCELLED
                    ? storedReason('releaseCancel').reason
                    : storedReason('releaseEdit').reason,
              })
              stockEffect = 'RELEASE'
              break
            case 'TO_QC':
              await this.stock.sendOrderOutToBucket({
                tenantId: ctx.tenantId,
                orderId,
                lines,
                bucket: 'QC',
                actorUserId,
                tx,
                skipLocal: opts.channelMode,
              })
              stockEffect = 'RETURN'
              break
            case 'TO_DAMAGED':
              await this.stock.sendOrderOutToBucket({
                tenantId: ctx.tenantId,
                orderId,
                lines,
                bucket: 'ENDOMMAGE',
                actorUserId,
                tx,
                skipLocal: opts.channelMode,
              })
              stockEffect = 'RETURN'
              break
            case 'CUSTOM':
              if (matched.fromBucket && matched.toBucket) {
                await this.stock.moveOrderBuckets({
                  tenantId: ctx.tenantId,
                  orderId,
                  lines,
                  fromBucket: matched.fromBucket,
                  toBucket: matched.toBucket,
                  undoPrevious: matched.undoPrevious,
                  actorUserId,
                  tx,
                  skipLocal: opts.channelMode,
                })
              }
              break
            case 'NONE':
            default:
              break
          }
        }
      }
    }

    if (!ruleApplied) {
      stockEffect = resolveStockEffectForRules(fromStatus, appliedStatus, legacyRules, stockAlreadyOut)
      if (appliedStatus === OrderStatus.ON_HOLD) stockEffect = 'NONE'
      else if (fromStatus === OrderStatus.ON_HOLD) {
        stockEffect = holdStockEffect(order.holdKeptReservation, appliedStatus)
      }
    }

    if (!ruleApplied && stockEffect === 'RESERVE' && ctx.deferReserve) stockEffect = 'NONE'
    if (!ruleApplied) {
      if (stockEffect === 'RESERVE') {
        const reserve = await this.applyReserve({
          tenantId: ctx.tenantId,
          orderId,
          lines,
          actorUserId: ctx.actorUserId ?? undefined,
          tx,
          channelMode: opts.channelMode,
          allowConfirmUnmapped: opts.allowConfirmUnmapped,
          reservationMode: opts.reservationMode,
          strictParcel,
        })
        if (!reserve.ok) {
          appliedStatus = reserve.awaitingStatus
          stockEffect = 'NONE'
          shortages = reserve.shortages
        }
      } else if (stockEffect === 'RELEASE') {
        if (
          appliedStatus === OrderStatus.CANCELLED &&
          opts.reservationMode === 'PARCEL_ONLY' &&
          this.prepack &&
          !opts.channelMode
        ) {
          await this.prepack.releaseForOrder(ctx.tenantId, orderId, tx)
        }
        await this.stock.releaseOrder({
          tenantId: ctx.tenantId,
          orderId,
          lines,
          actorUserId: ctx.actorUserId ?? undefined,
          tx,
          skipLocal: opts.channelMode,
          reason:
            appliedStatus === OrderStatus.CANCELLED
              ? storedReason('releaseCancel').reason
              : storedReason('releaseEdit').reason,
        })
      } else if (stockEffect === 'SHIP') {
        await this.stock.shipOrder({
          tenantId: ctx.tenantId,
          orderId,
          lines,
          actorUserId: ctx.actorUserId ?? undefined,
          tx,
          skipLocal: opts.channelMode,
        })
      } else if (stockEffect === 'PARTIAL' && ctx.partialDelivery) {
        const split = splitPartialLines(lines, ctx.partialDelivery.accepted)
        if (isReservedStatus(fromStatus)) {
          if (split.acceptedLines.length) {
            await this.stock.shipOrder({
              tenantId: ctx.tenantId,
              orderId,
              lines: split.acceptedLines,
              actorUserId: ctx.actorUserId ?? undefined,
              tx,
              skipLocal: opts.channelMode,
            })
          }
          if (split.refusedLines.length) {
            await this.stock.releaseOrder({
              tenantId: ctx.tenantId,
              orderId,
              lines: split.refusedLines,
              actorUserId: ctx.actorUserId ?? undefined,
              tx,
              skipLocal: opts.channelMode,
              reason: storedReason('releaseEdit').reason,
            })
          }
        } else {
          for (const line of split.refusedLines) {
            if (!line.variantId || line.lineType === 'CUSTOM' || line.mappingStatus === 'CUSTOM') continue
            await this.stock.returnLine({
              tenantId: ctx.tenantId,
              orderId,
              variantId: line.variantId,
              qty: line.quantity,
              mode: 'RETURN_IN',
              actorUserId: ctx.actorUserId ?? undefined,
              tx,
              skipPromote: true,
            })
          }
        }
      } else if (stockEffect === 'RETURN') {
        await this.applyReturns(tx, {
          tenantId: ctx.tenantId,
          orderId,
          lines,
          decisions: ctx.returnDecisions,
          actorUserId: ctx.actorUserId,
          reservationMode: opts.reservationMode,
        })
      }
    }

    // Scanned bags whose units never left (still in STAGING-OUT): put back once the order leaves the flow.
    let stagedRestore: StagedRestore | null = null
    if (this.prepack && !ctx.skipStockEffects && BAG_PUT_BACK_STATUSES.has(appliedStatus)) {
      const decisions = ctx.returnDecisions ?? []
      const opened =
        appliedStatus === OrderStatus.RETURN_QC ||
        (appliedStatus === OrderStatus.RETURNED &&
          decisions.some((d) => d.mode === 'DAMAGED' || d.packMode === 'partial'))
      let loose: { damaged: Map<string, number>; qc?: boolean } | null = null
      if (opened) {
        const damaged =
          appliedStatus === OrderStatus.RETURNED
            ? await this.stock.expandDemand(ctx.tenantId, splitDamagedReturnLines(lines, decisions).damagedLines, tx)
            : new Map()
        loose = {
          damaged: new Map([...damaged].map(([variantId, need]) => [variantId, need.qty])),
          qc: appliedStatus === OrderStatus.RETURN_QC,
        }
      }
      const restored = await this.prepack.restoreStagedBagsForOrder({
        tenantId: ctx.tenantId,
        orderId,
        tx,
        actorUserId: ctx.actorUserId,
        loose,
      })
      if (restored.parcels > 0) stagedRestore = restored
    }

    const patch = { ...(ctx.orderPatch ?? {}) } as Prisma.OrderUpdateInput
    if (typeof patch.customerPhone === 'string') patch.phoneNormalized = phoneNormalizedOf(patch.customerPhone)
    if (order.stockRuleVersion == null) patch.stockRuleVersion = currentVersion
    // Confirmée / Attente stock / Attente colis : poser confirmedAt dès que l’agent a confirmé le client.
    if (
      appliedStatus === OrderStatus.CONFIRMED ||
      appliedStatus === OrderStatus.AWAITING_STOCK ||
      appliedStatus === OrderStatus.AWAITING_PARCEL
    ) {
      const alreadySet = patch.confirmedAt != null || order.confirmedAt != null
      if (!alreadySet) {
        patch.confirmedAt = new Date()
      }
    }
    if (appliedStatus === OrderStatus.POSTPONED) {
      const raw =
        ctx.callbackAt !== undefined
          ? ctx.callbackAt
          : patch.callbackAt !== undefined
            ? (patch.callbackAt as Date | string | null)
            : undefined
      patch.callbackAt = await this.resolvePostponeCallbackAt(tx, ctx.tenantId, raw)
    }
    if (appliedStatus === OrderStatus.UNREACHABLE && patch.unreachableAt == null) {
      patch.unreachableAt = new Date()
    }
    if (appliedStatus === OrderStatus.ON_HOLD) {
      patch.holdResumeStatus = fromStatus
      patch.holdKeptReservation = isReservedStatus(fromStatus)
    }
    if (fromStatus === OrderStatus.ON_HOLD) {
      patch.holdResumeStatus = null
      patch.holdKeptReservation = false
    }
    if (appliedStatus === OrderStatus.LOST) patch.carrierClaim = true
    if (fromStatus === OrderStatus.LOST) patch.carrierClaim = false
    if (ctx.cancelReason && appliedStatus === OrderStatus.CANCELLED) patch.cancelReason = ctx.cancelReason
    if (ctx.deliveryFailureReason && appliedStatus === OrderStatus.DELIVERY_FAILED) {
      patch.deliveryFailureReason = ctx.deliveryFailureReason
    }
    if (appliedStatus === OrderStatus.PARTIALLY_DELIVERED && ctx.partialDelivery) {
      patch.amountCollected = new Prisma.Decimal(ctx.partialDelivery.amountCollected)
      patch.partialAccepted = ctx.partialDelivery.accepted as unknown as Prisma.InputJsonValue
      patch.returnReason = ctx.returnReason ?? OrderReturnReason.PARTIAL_REFUSAL
    } else if (ctx.returnReason && (appliedStatus === OrderStatus.RETURNED || appliedStatus === OrderStatus.RETURN_IN_TRANSIT)) {
      patch.returnReason = ctx.returnReason
    }
    if (ctx.deliveryRescheduleAt !== undefined) patch.deliveryRescheduleAt = ctx.deliveryRescheduleAt
    if (appliedStatus === OrderStatus.PAID && ctx.codCollection) {
      patch.codCollectedAmount = new Prisma.Decimal(ctx.codCollection.amount)
      patch.codCollectionRef = ctx.codCollection.reference.trim()
    }
    const stageRows =
      targetStageRows && appliedStatus === toStatus
        ? targetStageRows
        : await tx.orderStage.findMany({
            where: { tenantId: ctx.tenantId, globalStatus: appliedStatus, enabled: true },
            select: STAGE_ROW_SELECT,
          })
    const stageId = resolveStageAssignment(stageRows, appliedStatus, ctx.targetStageId, opts.reservationMode)
    await tx.order.update({
      where: { id: orderId },
      data: {
        ...patch,
        status: appliedStatus,
        ...(stageId ? { stage: { connect: { id: stageId } } } : {}),
      },
    })

    const enteredAt = new Date()
    await tx.orderStatusHistory.updateMany({
      where: { orderId, exitedAt: null },
      data: { exitedAt: enteredAt },
    })
    if (
      fromStatus === OrderStatus.EXCHANGE_REQUESTED &&
      appliedStatus === OrderStatus.RETURN_REQUESTED
    ) {
      await this.openExchangeOrder(tx, ctx.tenantId, orderId)
    }

    await tx.orderStatusHistory.create({
      data: {
        orderId,
        fromStatus,
        toStatus: appliedStatus,
        actorUserId: ctx.actorUserId ?? null,
        enteredAt,
        ...(() => {
          const coded = reasonWithCode(
            ctx.reason?.trim() ||
              (shortages?.length
                ? `stock_shortage→${appliedStatus}`
                : `${ctx.source}:${fromStatus}→${appliedStatus}`),
          )
          const prev =
            coded.reasonParams && typeof coded.reasonParams === 'object' && !Array.isArray(coded.reasonParams)
              ? (coded.reasonParams as Record<string, unknown>)
              : {}
          return {
            ...coded,
            reasonParams: {
              ...prev,
              changeSource: ctx.source,
              ...(ctx.reason?.trim() ? { changeDetail: ctx.reason.trim() } : {}),
            },
          }
        })(),
      },
    })

    await appendOrderEvents(
      tx,
      eventsForTransition({
        tenantId: ctx.tenantId,
        orderId,
        fromStatus,
        toStatus: appliedStatus,
        fromStageId: order.stageId,
        toStageId: stageId ?? order.stageId,
        source: ctx.source,
        actorUserId: ctx.actorUserId,
        stockEffect,
        snapshot: {
          amount: order.total,
          governorate: order.shippingGov,
          sourceStore: order.connectionId ?? order.source,
          productIds: productIdsFromLines(lines),
        },
      }).map((draft) => ({
        ...draft,
        extra: {
          ...(ctx.silent ? { skipLive: true } : {}),
        },
      })),
    )

    return {
      orderId,
      fromStatus,
      toStatus,
      stockEffect,
      appliedStatus,
      fromStageId: order.stageId,
      toStageId: stageId ?? order.stageId,
      shortages,
      lines,
      isCod: order.isCod,
      stagedRestore,
    }
  }

  /** Commande liée, statut PENDING, exchangeOfOrderId = commande d’origine. */
  private async openExchangeOrder(tx: Tx, tenantId: string, originId: string) {
    const existing = await tx.order.findFirst({
      where: { tenantId, exchangeOfOrderId: originId },
      select: { id: true },
    })
    if (existing) return
    const src = await tx.order.findFirst({ where: { id: originId, tenantId } })
    if (!src) return
    const stageId = await firstEnabledStageId(tx, tenantId, OrderStatus.PENDING)
    const created = await tx.order.create({
      data: {
        tenantId,
        connectionId: src.connectionId,
        source: src.source,
        status: OrderStatus.PENDING,
        stageId,
        exchangeOfOrderId: originId,
        currency: src.currency,
        total: src.total,
        shippingFee: src.shippingFee,
        isCod: src.isCod,
        paymentMethod: src.paymentMethod,
        customerName: src.customerName,
        customerPhone: src.customerPhone,
        phoneNormalized: src.phoneNormalized ?? phoneNormalizedOf(src.customerPhone),
        customerPhone2: src.customerPhone2,
        customerEmail: src.customerEmail,
        shippingCity: src.shippingCity,
        shippingAddress: src.shippingAddress,
        shippingGov: src.shippingGov,
        lines: src.lines as Prisma.InputJsonValue,
      },
    })
    await tx.orderStatusHistory.create({
      data: {
        orderId: created.id,
        fromStatus: null,
        toStatus: OrderStatus.PENDING,
        ...storedReason('exchangeOf', { id: originId }),
        reasonParams: { id: originId, changeSource: 'system', rule: 'exchange' },
      },
    })
    const lines = (Array.isArray(src.lines) ? src.lines : []) as StoredOrderLine[]
    await appendOrderEvents(tx, [
      {
        type: 'order.created',
        tenantId,
        orderId: created.id,
        fromStatus: null,
        toStatus: OrderStatus.PENDING,
        fromStageId: null,
        toStageId: stageId,
        actor: { kind: 'system', userId: null },
        source: 'system',
        snapshot: {
          amount: src.total?.toString() ?? null,
          governorate: src.shippingGov,
          sourceStore: src.connectionId ?? src.source,
          productIds: productIdsFromLines(lines),
        },
        extra: { exchangeOfOrderId: originId },
      },
    ])
  }

  /**
   * COD uniquement : PAID (Encaissement reçu) est posé par la réconciliation
   * transporteur/fulfillment, ou manuellement par un OWNER/TENANT_ADMIN qui
   * fournit le montant reversé et une référence. Jamais par un agent/canal.
   */
  private assertCodCollection(to: OrderStatus, ctx: TransitionContext) {
    if (to !== OrderStatus.PAID) return
    // POS : encaissement immédiat à la caisse (montant + n° de vente requis).
    if (ctx.source === 'pos') {
      const amount = ctx.codCollection?.amount
      const reference = ctx.codCollection?.reference?.trim()
      if (amount == null || !Number.isFinite(amount) || amount < 0 || !reference) {
        throw new BadRequestException(
          'Encaissement POS : montant et numéro de vente requis.',
        )
      }
      return
    }
    if (['shipping', 'scan', 'courier', 'system', 'undo', 'reconciliation'].includes(ctx.source)) return
    const isManager = ctx.actorRole === 'OWNER' || ctx.actorRole === 'TENANT_ADMIN'
    const amount = ctx.codCollection?.amount
    const reference = ctx.codCollection?.reference?.trim()
    if (!isManager || amount == null || !Number.isFinite(amount) || amount <= 0 || !reference) {
      throw new BadRequestException(
        'Encaissement COD : réservé à la réconciliation livreur/fulfillment, ou à un responsable (OWNER/ADMIN) avec montant et référence du versement.',
      )
    }
  }

  private assertAllowed(from: OrderStatus, to: OrderStatus, ctx: TransitionContext) {
    if (!transitionAllowed(from, to, ctx.source, Boolean(ctx.allowExternalRank))) {
      throw new BadRequestException(
        apiMessage('confirmation.statusAlreadyChanged'),
      )
    }
  }

  private async applyReturns(
    tx: Tx,
    args: {
      tenantId: string
      orderId: string
      lines: StoredOrderLine[]
      decisions?: TransitionContext['returnDecisions']
      actorUserId?: string | null
      reservationMode: 'SHELF' | 'PARCEL_ONLY'
    },
  ) {
    const decisions = args.decisions ?? []
    // Parcel mode + intact (whole, not damaged): restore USED parcels to COLIS-PRETS.
    // Partial / damaged → components (or units) back to shelf / Endommagé, no parcel restore.
    if (args.reservationMode === 'PARCEL_ONLY' && this.prepack) {
      const anyPartial = decisions.some((d) => d.packMode === 'partial')
      const anyDamaged = decisions.some((d) => d.mode === 'DAMAGED')
      if (!anyPartial && !anyDamaged) {
        const restored = await this.prepack.restoreIntactParcelsForOrder({
          tenantId: args.tenantId,
          orderId: args.orderId,
          actorUserId: args.actorUserId,
          tx,
        })
        if (restored.restored > 0) return
      }
    }
    for (let i = 0; i < args.lines.length; i++) {
      const line = args.lines[i]!
      if (!line.variantId || line.lineType === 'CUSTOM' || line.mappingStatus === 'CUSTOM') {
        continue
      }
      const decision =
        decisions.find((d) => d.lineIndex === i) ||
        decisions.find((d) => d.variantId && d.variantId === line.variantId)
      const mode = decision?.mode ?? 'RETURN_IN'
      // Lines saved before the variant became a quantity offer carry no snapshot: offers hold no stock,
      // so their return must go to the base item through the catalog component.
      const isOfferNow =
        !line.bundleComponents?.length && !line.isBundle
          ? Boolean(
              await tx.variant.findFirst({
                where: { id: line.variantId, tenantId: args.tenantId, isQuantityOffer: true },
                select: { id: true },
              }),
            )
          : false
      const snapped = lineKitComponents(line)
      const comps = snapped.length
        ? snapped
        : line.isBundle || isOfferNow
          ? (
              await tx.bundleComponent.findMany({
                where: { bundleVariantId: line.variantId },
                select: {
                  componentVariantId: true,
                  qty: true,
                  componentVariant: { select: { title: true, product: { select: { title: true } } } },
                },
              })
            ).map((c) => ({
              variantId: c.componentVariantId,
              qty: c.qty,
              title: kitComponentDisplayTitle(c.componentVariant.product.title, c.componentVariant.title),
            }))
          : []
      if (comps.length) {
        const putaway = expandPackReturn({
          orderLineQty: line.quantity,
          components: comps,
          mode: decision?.packMode === 'partial' ? 'partial' : 'whole',
          selected: decision?.selectedComponents,
        })
        for (const c of putaway) {
          await this.stock.returnLine({
            tenantId: args.tenantId,
            orderId: args.orderId,
            variantId: c.variantId,
            qty: c.qty,
            mode,
            actorUserId: args.actorUserId ?? undefined,
            tx,
            skipPromote: true,
          })
        }
        continue
      }
      await this.stock.returnLine({
        tenantId: args.tenantId,
        orderId: args.orderId,
        variantId: line.variantId,
        qty: line.quantity,
        mode,
        actorUserId: args.actorUserId ?? undefined,
        tx,
        skipPromote: true,
      })
    }
  }

  private async applyReserve(args: {
    tenantId: string
    orderId: string
    lines: StoredOrderLine[]
    actorUserId?: string
    tx: Tx
    channelMode: boolean
    allowConfirmUnmapped: boolean
    reservationMode: 'SHELF' | 'PARCEL_ONLY'
    /** Reject (rolls the transaction back) instead of waiting for a parcel. */
    strictParcel?: boolean
  }): Promise<
    | { ok: true }
    | {
        ok: false
        awaitingStatus: OrderStatus
        shortages: import('../inventory/inventory.types').StockShortage[]
      }
  > {
    if (args.reservationMode === 'PARCEL_ONLY' && this.prepack) {
      const reserve = await this.prepack.tryReserveAtConfirm({
        tenantId: args.tenantId,
        orderId: args.orderId,
        lines: args.lines,
        actorUserId: args.actorUserId,
        tx: args.tx,
      })
      if (!reserve.ok) {
        if (args.strictParcel) {
          const detail = [...new Set(reserve.missing.map((m) => m.name))].join(', ')
          throw new BadRequestException(apiMessage('confirmation.noReadyParcel', { detail }))
        }
        return {
          ok: false,
          awaitingStatus: OrderStatus.AWAITING_PARCEL,
          shortages: reserve.shortages,
        }
      }
      return { ok: true }
    }
    const reserve = await this.stock.tryReserveOrder({
      tenantId: args.tenantId,
      orderId: args.orderId,
      lines: args.lines,
      actorUserId: args.actorUserId,
      tx: args.tx,
      skipLocalReserve: args.channelMode,
      allowConfirmUnmapped: args.allowConfirmUnmapped,
    })
    if (!reserve.ok) {
      return {
        ok: false,
        awaitingStatus: OrderStatus.AWAITING_STOCK,
        shortages: reserve.shortages,
      }
    }
    return { ok: true }
  }

  /**
   * Scheduled delivery released: reserve now what entering Confirmée would have reserved (stock rules of the order's
   * version, or the legacy preset). Short → Attente stock / colis, like a fresh confirmation.
   */
  async reserveDeferredConfirm(args: {
    tenantId: string
    orderId: string
    actorUserId?: string | null
  }): Promise<{ appliedStatus: OrderStatus; reserved: boolean }> {
    const settings = await this.inventorySettings.getSettings(args.tenantId)
    const opts = {
      channelMode: settings.stockSourceMode === StockSourceMode.CHANNEL,
      allowConfirmUnmapped: settings.allowConfirmUnmapped,
      reservationMode: settings.reservationMode ?? 'SHELF',
      allowConfirmWithoutParcel: settings.allowConfirmWithoutParcel === true,
    } as const
    const result = await this.prisma.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<
          Array<{ status: OrderStatus; lines: unknown; stageId: string | null; stockRuleVersion: number | null }>
        >`
          SELECT status, lines, "stageId", "stockRuleVersion"
          FROM "Order"
          WHERE id = ${args.orderId} AND "tenantId" = ${args.tenantId}
          FOR UPDATE
        `
        const order = locked[0]
        if (!order) throw new NotFoundException('Commande introuvable')
        if (order.status !== OrderStatus.CONFIRMED) {
          return { appliedStatus: order.status, reserved: false, tr: null }
        }
        const inventory = await tx.tenantInventorySettings.findUnique({
          where: { tenantId: args.tenantId },
          select: { stockRules: true, stockRuleVersion: true, stockRuleHistory: true },
        })
        const currentRules = parseStockRules(inventory?.stockRules)
        const currentVersion = inventory?.stockRuleVersion ?? 1
        const versionedRules = await this.stockRuleService?.rulesForOrderVersion(
          tx,
          args.tenantId,
          order.stockRuleVersion,
          currentVersion,
          inventory?.stockRuleHistory,
        )
        let reserves: boolean
        if (versionedRules) {
          reserves = resolveStockRule(versionedRules, order.stageId, OrderStatus.CONFIRMED)?.action === 'RESERVE'
        } else {
          const history = Array.isArray(inventory?.stockRuleHistory)
            ? inventory.stockRuleHistory.map((row) => parseStockRules(row))
            : []
          const legacy = rulesForVersion(history, currentRules, currentVersion, order.stockRuleVersion)
          reserves = resolveStockEffectForRules(OrderStatus.PENDING, OrderStatus.CONFIRMED, legacy, false) === 'RESERVE'
        }
        if (!reserves) return { appliedStatus: OrderStatus.CONFIRMED, reserved: false, tr: null }
        const lines = (Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[]
        const reserve = await this.applyReserve({
          tenantId: args.tenantId,
          orderId: args.orderId,
          lines,
          actorUserId: args.actorUserId ?? undefined,
          tx,
          channelMode: opts.channelMode,
          allowConfirmUnmapped: opts.allowConfirmUnmapped,
          reservationMode: opts.reservationMode,
        })
        if (reserve.ok) return { appliedStatus: OrderStatus.CONFIRMED, reserved: true, tr: null }
        const tr = await this.runInTx(
          tx,
          args.orderId,
          reserve.awaitingStatus,
          {
            tenantId: args.tenantId,
            actorUserId: args.actorUserId ?? null,
            source: 'system',
            reason: `stock_shortage→${reserve.awaitingStatus}`,
            skipStockEffects: true,
          },
          opts,
        )
        return { appliedStatus: tr.appliedStatus, reserved: false, tr }
      },
      { timeout: 30_000, maxWait: 15_000 },
    )
    if (result.tr && result.tr.fromStatus !== result.tr.appliedStatus) {
      void this.outbox?.dispatchBatch(25)
      this.changeHooks?.emit({
        tenantId: args.tenantId,
        orderId: args.orderId,
        fromStatus: result.tr.fromStatus,
        toStatus: result.tr.appliedStatus,
        fromStageId: result.tr.fromStageId ?? null,
        toStageId: result.tr.toStageId ?? null,
        actorUserId: args.actorUserId ?? null,
        source: 'system',
      })
    }
    return { appliedStatus: result.appliedStatus, reserved: result.reserved }
  }

  /**
   * After confirmation upsell / qty / pack swap on an already-reserved order:
   * release + re-reserve; demote to Attente colis/stock if short.
   */
  async reReserveAfterLineChange(args: {
    tenantId: string
    orderId: string
    actorUserId?: string
  }): Promise<TransitionResult | null> {
    const order = await this.prisma.order.findFirst({
      where: { id: args.orderId, tenantId: args.tenantId },
      select: { status: true, lines: true },
    })
    if (!order) return null
    const reservedLike: OrderStatus[] = [
      OrderStatus.CONFIRMED,
      OrderStatus.AWAITING_PARCEL,
      OrderStatus.AWAITING_STOCK,
      OrderStatus.PACKING,
      OrderStatus.READY_TO_SHIP,
      OrderStatus.STORE_PICKUP,
    ]
    if (!reservedLike.includes(order.status)) return null

    const settings = await this.inventorySettings.getSettings(args.tenantId)
    const lines = (Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[]

    if (settings.reservationMode === 'PARCEL_ONLY' && this.prepack) {
      await this.stock.releaseOrder({
        tenantId: args.tenantId,
        orderId: args.orderId,
        lines,
        actorUserId: args.actorUserId,
        reason: storedReason('releaseEdit').reason,
      }).catch(() => undefined)
      const reserve = await this.prepack.tryReserveAtConfirm({
        tenantId: args.tenantId,
        orderId: args.orderId,
        lines,
        actorUserId: args.actorUserId,
      })
      if (reserve.ok) {
        if (order.status === OrderStatus.AWAITING_PARCEL || order.status === OrderStatus.AWAITING_STOCK) {
          return this.transition(args.orderId, OrderStatus.CONFIRMED, {
            tenantId: args.tenantId,
            actorUserId: args.actorUserId ?? null,
            reason: storedReason('reReserveAfterEdit').reason,
            source: 'drawer',
            stockSettings: settings,
          })
        }
        return null
      }
      if (order.status !== OrderStatus.AWAITING_PARCEL) {
        return this.transition(args.orderId, OrderStatus.AWAITING_PARCEL, {
          tenantId: args.tenantId,
          actorUserId: args.actorUserId ?? null,
          reason: storedReason('reReserveAfterEdit').reason,
          source: 'drawer',
          stockSettings: settings,
        })
      }
      return null
    }

    await this.prepack?.releaseForOrder(args.tenantId, args.orderId)
    await this.stock.releaseOrder({
      tenantId: args.tenantId,
      orderId: args.orderId,
      lines,
      actorUserId: args.actorUserId,
      reason: storedReason('releaseEdit').reason,
    })
    const reserve = await this.stock.tryReserveOrder({
      tenantId: args.tenantId,
      orderId: args.orderId,
      lines,
      actorUserId: args.actorUserId,
      allowConfirmUnmapped: settings.allowConfirmUnmapped,
    })
    if (reserve.ok) {
      if (order.status === OrderStatus.AWAITING_STOCK || order.status === OrderStatus.AWAITING_PARCEL) {
        return this.transition(args.orderId, OrderStatus.CONFIRMED, {
          tenantId: args.tenantId,
          actorUserId: args.actorUserId ?? null,
          reason: storedReason('reReserveAfterEdit').reason,
          source: 'drawer',
          stockSettings: settings,
        })
      }
      return null
    }
    if (order.status !== OrderStatus.AWAITING_STOCK) {
      return this.transition(args.orderId, OrderStatus.AWAITING_STOCK, {
        tenantId: args.tenantId,
        actorUserId: args.actorUserId ?? null,
        reason: storedReason('reReserveAfterEdit').reason,
        source: 'drawer',
        stockSettings: settings,
      })
    }
    return null
  }

  /** POSTPONED must always carry a callbackAt (Reporter sheet or relance-plan default). */
  private async resolvePostponeCallbackAt(
    tx: Tx,
    tenantId: string,
    raw: Date | string | null | undefined,
  ): Promise<Date> {
    const row = await tx.tenantConfirmationSettings.findUnique({ where: { tenantId } })
    const callHours = normalizeCallHoursFields({
      workDays: row?.workDays,
      closedDates: row?.closedDates,
      exceptionOpenings: row?.exceptionOpenings,
    })
    const unpacked = row?.callOutcomeRules
      ? unpackCallOutcomeStorage(row.callOutcomeRules)
      : { relancePlan: defaultRelancePlan() }
    const settings = {
      ...DEFAULT_CONFIRMATION_SETTINGS,
      workdayStart: row?.workdayStart ?? DEFAULT_CONFIRMATION_SETTINGS.workdayStart,
      workdayEnd: row?.workdayEnd ?? DEFAULT_CONFIRMATION_SETTINGS.workdayEnd,
      timezone: row?.timezone ?? DEFAULT_CONFIRMATION_SETTINGS.timezone,
      ...callHours,
      relancePlan: normalizeRelancePlan(unpacked.relancePlan),
    }
    if (raw != null && raw !== '') {
      const at = raw instanceof Date ? raw : new Date(raw)
      if (!Number.isNaN(at.getTime())) return toCallHours(at, settings)
    }
    return defaultPostponeCallbackAt(settings)
  }
}
