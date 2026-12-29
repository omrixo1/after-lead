import { confirmZoneCheck } from '@afterlead/shared'
import { Injectable, Logger, Optional } from '@nestjs/common'
import { Order, OrderStatus, Prisma } from '@prisma/client'

import { ConfirmationQueueEventsService } from '../../confirmation/confirmation-queue-events.service'
import { storeZip } from '../../orders/address-details'
import { CatalogSyncService } from '../../inventory/catalog-sync.service'
import type { StoredOrderLine } from '../../inventory/inventory.types'
import {
  nextOpenIngressStatus,
  readBlockOrdersWithoutStockBeforeConfirm,
} from '../../inventory/ingress-stock-block'
import { StockService } from '../../inventory/stock.service'
import { appendOrderEvents, productIdsFromLines } from '../../orders/order-domain-events'
import { firstEnabledStageId } from '../../orders/order-stages'
import { OrderTransitionService } from '../../orders/order-transition.service'
import { OrdersEventsService } from '../../orders/orders-events.service'
import { PrismaService } from '../../prisma/prisma.service'
import { SalesChannelsService } from '../../sales-channels/sales-channels.service'
import { SHIPPING_EDITED_TAG } from '../../orders/shipping-tag'
import { phoneNormalizedOf } from '../../orders/phone-normalized'
import { cleanCustomerName, type NormalizedOrder } from './normalized-order'
import { canCancelFromExternal, isEditableByExternal, mapExternalStatusHint, orderStatusRank } from './order-status'

export type OrderUpsertResult = {
  order: Order
  kind: 'created' | 'updated' | 'noop'
  /** Eligible for Confirmation queue SSE (COD PENDING). */
  queueEligible: boolean
}

@Injectable()
export class OrderIngestService {
  private readonly logger = new Logger(OrderIngestService.name)

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly queueEvents?: ConfirmationQueueEventsService,
    @Optional() private readonly ordersEvents?: OrdersEventsService,
    @Optional() private readonly catalogSync?: CatalogSyncService,
    @Optional() private readonly transitions?: OrderTransitionService,
    @Optional() private readonly stock?: StockService,
    @Optional() private readonly salesChannels?: SalesChannelsService,
  ) {}

  /**
   * Channel order with FREE shipping (fee 0): when the tenant turned the setting ON, the default delivery fee (store
   * override, else the workspace fee) is added to the fee and to the total. The agent sees it as the « Livraison »
   * line of the confirmation card and can remove it before confirming. Never touches orders that already carry a fee.
   */
  private async withFreeShippingFee(
    db: Prisma.TransactionClient | PrismaService,
    tenantId: string,
    order: NormalizedOrder,
    boutiqueId: string | null,
  ): Promise<NormalizedOrder> {
    if (Number(order.shippingFee ?? 0) > 0) return order
    const needsShipping = (order.lines as Array<{ requiresShipping?: boolean }>).some((l) => l.requiresShipping !== false)
    if (!needsShipping) return order
    const settings = await db.tenantInventorySettings.findUnique({
      where: { tenantId },
      select: { addShippingToFreeChannelOrders: true, manualOrderShippingFee: true },
    })
    if (!settings?.addShippingToFreeChannelOrders) return order
    const storeFee = boutiqueId
      ? (await db.boutique.findFirst({ where: { id: boutiqueId, tenantId }, select: { shippingFeeOverride: true } }))
          ?.shippingFeeOverride
      : null
    const fee = Math.round(Number(storeFee ?? settings.manualOrderShippingFee ?? 0) * 1000) / 1000
    if (!Number.isFinite(fee) || fee <= 0) return order
    return { ...order, shippingFee: fee, total: Math.round((Number(order.total) + fee) * 1000) / 1000 }
  }

  private asTx(db: Prisma.TransactionClient | PrismaService): Prisma.TransactionClient | undefined {
    // PrismaService has $transaction; TransactionClient does not.
    return typeof (db as PrismaService).$transaction === 'function'
      ? undefined
      : (db as Prisma.TransactionClient)
  }

  /**
   * Seul point d’écriture des commandes externes.
   * Idempotent sur (connectionId, externalId).
   * Si `db` (TX) est fourni : pas d’emit live — appeler `emitLive` après commit.
   */
  async upsertFromNormalized(input: {
    tenantId: string
    connectionId: string
    source: string
    order: NormalizedOrder
    /** Optional transaction client (keeps claim→DONE on one DB connection). */
    db?: Prisma.TransactionClient
    /**
     * orders/create : saute le findUnique initial (1 RTT de moins).
     * En cas de P2002 on bascule sur update.
     */
    preferCreate?: boolean
  }): Promise<OrderUpsertResult> {
    const { tenantId, connectionId, source } = input
    let order = input.order
    const db = input.db ?? this.prisma
    const inTx = Boolean(input.db)
    if (!order.externalId?.trim()) {
      throw new Error('NormalizedOrder.externalId requis')
    }

    let existing = input.preferCreate
      ? null
      : await db.order.findUnique({
          where: {
            connectionId_externalId: {
              connectionId,
              externalId: order.externalId,
            },
          },
        })

    if (order.cancelled) {
      if (!existing) {
        existing = await db.order.findUnique({
          where: {
            connectionId_externalId: {
              connectionId,
              externalId: order.externalId,
            },
          },
        })
      }
      const result = await this.applyExternalCancel({ tenantId, connectionId, source, order, existing, db })
      if (!inTx) this.emitLive(tenantId, result)
      return result
    }

    if (existing && existing.tenantId !== tenantId) {
      this.logger.warn(`Reject cross-tenant order write ${order.externalId}`)
      throw new Error('Connexion / commande hors tenant')
    }

    const rawLines = order.lines as unknown as Array<Record<string, unknown>>
    const enrichedLines = this.catalogSync
      ? await this.catalogSync.enrichOrderLines({
          tenantId,
          connectionId,
          lines: rawLines,
          db: input.db,
          // Channel variants sold as N units ("2 pièces") are stored in physical units from the start.
          applyUnitsPerItem: true,
        })
      : rawLines.map((l) => ({ ...l, mappingStatus: 'UNMAPPED', variantId: null }))
    const lines = enrichedLines as unknown as Prisma.InputJsonValue
    const raw = (order.raw ?? null) as Prisma.InputJsonValue
    const customerName = cleanCustomerName(order.customer.name) || order.customer.name

    const storedLines = enrichedLines as unknown as StoredOrderLine[]
    const blockBeforeConfirm = await this.blockOrdersWithoutStockBeforeConfirm(db, tenantId)
    // Confirmation first: incoming Shopify orders enter En attente whatever the stock,
    // unless the hidden « Bloquer avant confirmation » setting is ON.
    const stockOk =
      !blockBeforeConfirm || !this.stock
        ? true
        : (
            await this.stock.evaluateIngressStock({
              tenantId,
              lines: storedLines,
              shippingGov: order.shipping.governorate ?? null,
              tx: this.asTx(db),
            })
          ).ok
    const ingressStatus: OrderStatus = nextOpenIngressStatus({
      current: OrderStatus.PENDING,
      confirmedAt: null,
      stockOk,
      blockBeforeConfirm,
    })
    let ingressStageId =
      typeof db.orderStage?.count === 'function' ? await firstEnabledStageId(db, tenantId, ingressStatus) : null

    // Canal de vente + boutique déduits de la connexion (créés si besoin).
    const channelRef = this.salesChannels
      ? await this.salesChannels.resolveForConnection(db, tenantId, connectionId)
      : null

    // Étape d’arrivée propre au canal (Réglages → Canaux → Commandes
    // entrantes) : seulement pour les commandes qui arrivent en En attente.
    if (ingressStatus === OrderStatus.PENDING && channelRef && this.salesChannels) {
      const customStageId = await this.salesChannels.resolveIncomingStageId(
        db,
        tenantId,
        channelRef.salesChannelId,
      )
      if (customStageId) ingressStageId = customStageId
    }

    // Réglage « Ajouter les frais de livraison aux commandes en livraison gratuite » (OFF par défaut) : sinon la
    // commande importée garde EXACTEMENT les frais et le total du canal.
    order = await this.withFreeShippingFee(db, tenantId, order, channelRef?.boutiqueId ?? null)

    // Pas de findUnique (preferCreate) ou ligne absente → upsert ON CONFLICT
    // (safe en TX ; évite P2002/25P02 si orders/updated gagne la course).
    if (!existing) {
      const created = await db.order.upsert({
        where: {
          connectionId_externalId: {
            connectionId,
            externalId: order.externalId,
          },
        },
        create: {
          tenantId,
          connectionId,
          salesChannelId: channelRef?.salesChannelId ?? null,
          boutiqueId: channelRef?.boutiqueId ?? null,
          source,
          externalId: order.externalId,
          externalNumber: order.externalNumber ?? null,
          status: ingressStatus,
          stageId: ingressStageId,
          currency: order.currency || 'TND',
          total: new Prisma.Decimal(order.total),
          shippingFee: new Prisma.Decimal(order.shippingFee ?? 0),
          isCod: true,
          paymentMethod: 'COD',
          tags: order.onlinePaymentDetected ? ['online_payment'] : [],
          customerName,
          customerPhone: order.customer.phone,
          phoneNormalized: phoneNormalizedOf(order.customer.phone),
          customerPhone2: order.customer.phone2 ?? null,
          customerEmail: order.customer.email ?? null,
          shippingCity: order.shipping.city,
          shippingAddress: order.shipping.address,
          shippingGov: order.shipping.governorate ?? null,
          shippingZip: storeZip(order.shipping.zip),
          customerAddressRaw: order.shipping.raw ?? null,
          shippingNotes: order.shipping.notes ?? null,
          lines,
          originalLines: lines,
          externalStatus: order.externalStatus ?? null,
          cancelled: false,
          raw,
          createdAtExternal: order.createdAt,
          utmSource: order.utmSource ?? null,
          utmMedium: order.utmMedium ?? null,
          utmCampaign: order.utmCampaign ?? null,
        },
        update: {
          externalNumber: order.externalNumber ?? undefined,
          currency: order.currency || undefined,
          total: new Prisma.Decimal(order.total),
          shippingFee: new Prisma.Decimal(order.shippingFee ?? 0),
          isCod: true,
          paymentMethod: 'COD',
          ...(order.onlinePaymentDetected ? { tags: ['online_payment'] } : {}),
          customerName,
          customerPhone: order.customer.phone,
          phoneNormalized: phoneNormalizedOf(order.customer.phone),
          customerPhone2: order.customer.phone2 ?? null,
          customerEmail: order.customer.email ?? undefined,
          shippingCity: order.shipping.city,
          shippingAddress: order.shipping.address,
          shippingGov: order.shipping.governorate ?? undefined,
          shippingZip: storeZip(order.shipping.zip) ?? undefined,
          customerAddressRaw: order.shipping.raw ?? undefined,
          shippingNotes: order.shipping.notes ?? undefined,
          lines,
          externalStatus: order.externalStatus ?? undefined,
          raw,
          ...(order.utmSource != null ? { utmSource: order.utmSource } : {}),
          ...(order.utmMedium != null ? { utmMedium: order.utmMedium } : {}),
          ...(order.utmCampaign != null ? { utmCampaign: order.utmCampaign } : {}),
          // Le canal découle de la connexion (lien unique) : on le
          // (ré)aligne à chaque mise à jour — backfill des anciennes
          // commandes incluses.
          ...(channelRef
            ? { salesChannelId: channelRef.salesChannelId, boutiqueId: channelRef.boutiqueId }
            : {}),
        },
      })
      // Éviter le ping sur upsert→update (race preferCreate) : create pur a createdAt ≈ updatedAt
      const isCreate =
        Math.abs(created.createdAt.getTime() - created.updatedAt.getTime()) < 250
      if (isCreate) {
        await db.orderStatusHistory.create({
          data: {
            orderId: created.id,
            fromStatus: null,
            toStatus: created.status,
            actorUserId: null,
            reason: source === 'shopify' ? 'Shopify' : source,
            reasonParams: { changeSource: 'webhook', channel: source },
          },
        })
        await appendOrderEvents(db, [
          {
            type: 'order.created',
            tenantId,
            orderId: created.id,
            fromStatus: null,
            toStatus: ingressStatus,
            fromStageId: null,
            toStageId: ingressStageId,
            actor: { kind: 'integration', userId: null },
            source,
            snapshot: {
              amount: order.total.toString(),
              governorate: order.shipping.governorate ?? null,
              sourceStore: connectionId,
              productIds: productIdsFromLines(storedLines),
            },
            extra: { skipLive: true },
          },
        ])
      }
      const gated = await this.applyStockStatusAfterUpsert({
        tenantId,
        order: created,
        stockOk,
        blockBeforeConfirm,
        db,
      })
      const result: OrderUpsertResult = {
        order: gated,
        kind: isCreate ? 'created' : 'updated',
        queueEligible:
          isCreate && gated.status === OrderStatus.PENDING && !gated.unreachableAt,
      }
      if (!inTx) this.emitLive(tenantId, result)
      return result
    }

    // Mises à jour externes : client / adresse / lignes uniquement si encore PENDING.
    if (!isEditableByExternal(existing.status)) {
      const hint = mapExternalStatusHint(order.externalStatus)
      const changeSummary = this.diffExternalCustomerFields(existing, order)
      const basePatch: Prisma.OrderUpdateInput = {
        externalStatus: order.externalStatus ?? existing.externalStatus,
        raw,
        ...(changeSummary
          ? {
              externalChangedAt: new Date(),
              externalChangeSummary: changeSummary as Prisma.InputJsonValue,
            }
          : {}),
      }
      if (hint && orderStatusRank(hint) > orderStatusRank(existing.status) && hint !== 'CANCELLED') {
        if (this.transitions) {
          await this.transitions.transition(existing.id, hint, {
            tenantId,
            source: 'webhook',
            allowExternalRank: true,
            reason: `external:${order.externalStatus ?? hint}`,
            orderPatch: basePatch as Record<string, unknown>,
            tx: this.asTx(db),
            silent: true,
          })
          const orderRow = await db.order.findUniqueOrThrow({ where: { id: existing.id } })
          const result: OrderUpsertResult = { order: orderRow, kind: 'updated', queueEligible: false }
          if (!inTx) this.emitLive(tenantId, result)
          return result
        }
        throw new Error('OrderTransitionService requis pour transition webhook')
      }
      if (changeSummary) {
        const orderRow = await db.order.update({
          where: { id: existing.id },
          data: basePatch,
        })
        const result: OrderUpsertResult = { order: orderRow, kind: 'updated', queueEligible: false }
        if (!inTx) this.emitLive(tenantId, result)
        return result
      }
      return { order: existing, kind: 'noop', queueEligible: false }
    }

    const hintStatus = this.pickStatus(existing.status, order.externalStatus)
    // Open orders: confirmation first unless « Bloquer les commandes sans stock avant confirmation » is ON.
    let nextStatus = hintStatus
    if (
      (existing.status === OrderStatus.PENDING || existing.status === OrderStatus.AWAITING_STOCK) &&
      hintStatus === existing.status
    ) {
      nextStatus = nextOpenIngressStatus({
        current: existing.status,
        confirmedAt: existing.confirmedAt,
        stockOk,
        blockBeforeConfirm,
      })
    } else if (
      hintStatus === OrderStatus.PENDING &&
      blockBeforeConfirm &&
      !stockOk &&
      (existing.status === OrderStatus.PENDING || existing.status === OrderStatus.AWAITING_STOCK) &&
      !existing.confirmedAt
    ) {
      nextStatus = OrderStatus.AWAITING_STOCK
    }

    // An agent-edited delivery fee survives channel re-syncs: the total follows the channel net of its own fee.
    const keepAgentFee = existing.tags.includes(SHIPPING_EDITED_TAG)
    const syncedFee = keepAgentFee ? Number(existing.shippingFee) : Number(order.shippingFee ?? 0)
    const syncedTotal = keepAgentFee
      ? Math.round((Number(order.total) - Number(order.shippingFee ?? 0) + syncedFee) * 1000) / 1000
      : Number(order.total)
    // A complete delivery zone (picked by an agent, or detected) survives channel re-syncs: gouvernorat + délégation are
    // mandatory to confirm, so a store update must not blank them.
    const keepZone = confirmZoneCheck(existing.shippingGov, existing.shippingCity).kind === 'ok'
    const fieldPatch = {
      externalNumber: order.externalNumber ?? existing.externalNumber,
      currency: order.currency || existing.currency,
      total: new Prisma.Decimal(syncedTotal),
      shippingFee: new Prisma.Decimal(syncedFee),
      isCod: true,
      paymentMethod: 'COD',
      ...(order.onlinePaymentDetected && !existing.tags.includes('online_payment')
        ? { tags: [...existing.tags, 'online_payment'] }
        : {}),
      customerName,
      customerPhone: order.customer.phone,
      phoneNormalized: phoneNormalizedOf(order.customer.phone),
      customerPhone2: order.customer.phone2 ?? existing.customerPhone2,
      customerEmail: order.customer.email ?? existing.customerEmail,
      shippingCity: keepZone ? existing.shippingCity : order.shipping.city,
      shippingAddress: order.shipping.address,
      shippingGov: keepZone ? existing.shippingGov : (order.shipping.governorate ?? existing.shippingGov),
      shippingZip: storeZip(order.shipping.zip) ?? existing.shippingZip,
      customerAddressRaw: order.shipping.raw ?? existing.customerAddressRaw,
      shippingNotes: order.shipping.notes ?? existing.shippingNotes,
      lines,
      externalStatus: order.externalStatus ?? existing.externalStatus,
      raw,
    }

    if (nextStatus !== existing.status && this.transitions) {
      const source =
        nextStatus === OrderStatus.AWAITING_STOCK || nextStatus === OrderStatus.PENDING
          ? ('system' as const)
          : ('webhook' as const)
      await this.transitions.transition(existing.id, nextStatus, {
        tenantId,
        source,
        allowExternalRank: source === 'webhook',
        reason:
          nextStatus === OrderStatus.AWAITING_STOCK
            ? 'ingress_stock_gate'
            : nextStatus === OrderStatus.PENDING && existing.status === OrderStatus.AWAITING_STOCK
              ? 'ingress_stock_recovered'
              : `external:${order.externalStatus ?? nextStatus}`,
        orderPatch: fieldPatch as Record<string, unknown>,
        tx: this.asTx(db),
        silent: true,
      })
    } else {
      await db.order.update({
        where: { id: existing.id },
        data: fieldPatch,
      })
    }
    const orderRow = await db.order.findUniqueOrThrow({ where: { id: existing.id } })
    const becameQueueEligible =
      !orderRow.unreachableAt &&
      orderRow.status === OrderStatus.PENDING &&
      existing.status === OrderStatus.AWAITING_STOCK
    const result: OrderUpsertResult = {
      order: orderRow,
      kind: 'updated',
      queueEligible: becameQueueEligible,
    }
    if (!inTx) this.emitLive(tenantId, result)
    return result
  }

  private async blockOrdersWithoutStockBeforeConfirm(
    db: Prisma.TransactionClient | PrismaService,
    tenantId: string,
  ): Promise<boolean> {
    const row = await db.tenantInventorySettings.findUnique({
      where: { tenantId },
      select: { stockRules: true },
    })
    return readBlockOrdersWithoutStockBeforeConfirm(row?.stockRules)
  }

  /** Après create/upsert : aligner status sur le gate stock (si le réglage est ON). */
  private async applyStockStatusAfterUpsert(args: {
    tenantId: string
    order: Order
    stockOk: boolean
    blockBeforeConfirm: boolean
    db: Prisma.TransactionClient | PrismaService
  }): Promise<Order> {
    const { tenantId, order, stockOk, blockBeforeConfirm, db } = args
    const want = nextOpenIngressStatus({
      current: order.status,
      confirmedAt: order.confirmedAt,
      stockOk,
      blockBeforeConfirm,
    })
    if (order.status === want) return order
    if (
      order.status !== OrderStatus.PENDING &&
      order.status !== OrderStatus.AWAITING_STOCK
    ) {
      return order
    }
    if (!this.transitions) {
      throw new Error('OrderTransitionService requis pour applyStockStatusAfterUpsert')
    }
    await this.transitions.transition(order.id, want, {
      tenantId,
      source: 'system',
      reason: want === OrderStatus.PENDING ? 'ingress_stock_ok' : 'ingress_stock_gate',
      tx: this.asTx(db),
      silent: true,
    })
    return db.order.findUniqueOrThrow({ where: { id: order.id } })
  }

  /** Emit SSE après commit TX (Commandes + Confirmation). */
  emitLive(tenantId: string, result: OrderUpsertResult) {
    if (result.kind === 'noop') return
    const { order } = result
    if (result.kind === 'created') {
      this.ordersEvents?.notifyCreated(tenantId, order.id, {
        status: order.status,
        isCod: order.isCod,
      })
      if (result.queueEligible) {
        this.queueEvents?.notifyOrderAvailable(tenantId, {
          orderId: order.id,
          reason: 'created',
        })
      }
      return
    }
    this.ordersEvents?.notifyUpdated(tenantId, order.id, {
      status: order.status,
      isCod: order.isCod,
    })
    if (result.queueEligible) {
      this.queueEvents?.notifyOrderAvailable(tenantId, {
        orderId: order.id,
        reason: 'eligible',
      })
    }
  }

  private pickStatus(current: OrderStatus, external?: string | null): OrderStatus {
    const hint = mapExternalStatusHint(external)
    if (!hint || hint === 'CANCELLED') return current
    if (orderStatusRank(hint) > orderStatusRank(current)) return hint
    return current
  }

  /** Diff adresse / téléphone / lignes si Shopify modifie après confirmation. */
  private diffExternalCustomerFields(
    existing: {
      customerPhone: string
      shippingAddress: string
      shippingCity: string
      lines: unknown
    },
    order: NormalizedOrder,
  ): Record<string, unknown> | null {
    const changes: Record<string, unknown> = {}
    if (order.customer.phone && order.customer.phone !== existing.customerPhone) {
      changes.phone = { from: existing.customerPhone, to: order.customer.phone }
    }
    if (order.shipping.address && order.shipping.address !== existing.shippingAddress) {
      changes.address = { from: existing.shippingAddress, to: order.shipping.address }
    }
    if (order.shipping.city && order.shipping.city !== existing.shippingCity) {
      changes.city = { from: existing.shippingCity, to: order.shipping.city }
    }
    const prevLines = JSON.stringify(existing.lines ?? [])
    const nextLines = JSON.stringify(order.lines ?? [])
    if (prevLines !== nextLines) {
      changes.lines = { fromCount: Array.isArray(existing.lines) ? existing.lines.length : 0, toCount: order.lines.length }
    }
    return Object.keys(changes).length ? changes : null
  }

  private async applyExternalCancel(args: {
    tenantId: string
    connectionId: string
    source: string
    order: NormalizedOrder
    existing: Awaited<ReturnType<PrismaService['order']['findUnique']>>
    db: Prisma.TransactionClient | PrismaService
  }): Promise<OrderUpsertResult> {
    const { tenantId, connectionId, source, order, existing, db } = args
    const customerName = cleanCustomerName(order.customer.name) || order.customer.name
    if (!existing) {
      const channelRef = this.salesChannels
        ? await this.salesChannels.resolveForConnection(db, tenantId, connectionId)
        : null
      const orderRow = await db.order.create({
        data: {
          tenantId,
          connectionId,
          salesChannelId: channelRef?.salesChannelId ?? null,
          boutiqueId: channelRef?.boutiqueId ?? null,
          source,
          externalId: order.externalId,
          externalNumber: order.externalNumber ?? null,
          status: 'CANCELLED',
          stageId: await firstEnabledStageId(db, tenantId, OrderStatus.CANCELLED),
          currency: order.currency || 'TND',
          total: new Prisma.Decimal(order.total),
          shippingFee: new Prisma.Decimal(order.shippingFee ?? 0),
          isCod: true,
          paymentMethod: 'COD',
          customerName,
          customerPhone: order.customer.phone,
          phoneNormalized: phoneNormalizedOf(order.customer.phone),
          customerPhone2: order.customer.phone2 ?? null,
          customerEmail: order.customer.email ?? null,
          shippingCity: order.shipping.city,
          shippingAddress: order.shipping.address,
          shippingGov: order.shipping.governorate ?? null,
          shippingZip: storeZip(order.shipping.zip),
          customerAddressRaw: order.shipping.raw ?? null,
          shippingNotes: order.shipping.notes ?? null,
          lines: order.lines as unknown as Prisma.InputJsonValue,
          externalStatus: order.externalStatus ?? 'cancelled',
          cancelled: true,
          raw: (order.raw ?? null) as Prisma.InputJsonValue,
          createdAtExternal: order.createdAt,
        },
      })
      await db.orderStatusHistory.create({
        data: {
          orderId: orderRow.id,
          fromStatus: null,
          toStatus: OrderStatus.CANCELLED,
          actorUserId: null,
          reason: 'shopify_cancelled',
          reasonParams: { changeSource: 'webhook', channel: source, rule: 'shopify_cancelled' },
        },
      })
      return { order: orderRow, kind: 'created', queueEligible: false }
    }

    if (existing.tenantId !== tenantId) throw new Error('Connexion / commande hors tenant')

    if (canCancelFromExternal(existing.status)) {
      if (!this.transitions) {
        throw new Error('OrderTransitionService requis pour cancel webhook')
      }
      await this.transitions.transition(existing.id, OrderStatus.CANCELLED, {
        tenantId,
        source: 'webhook',
        allowExternalRank: true,
        reason: 'shopify_cancelled',
        orderPatch: {
          cancelled: true,
          cancelFlagged: false,
          externalStatus: order.externalStatus ?? 'cancelled',
          raw: (order.raw ?? existing.raw) as Prisma.InputJsonValue,
        },
        tx: this.asTx(db),
        silent: true,
      })
      const orderRow = await db.order.findUniqueOrThrow({ where: { id: existing.id } })
      return { order: orderRow, kind: 'updated', queueEligible: false }
    }

    const orderRow = await db.order.update({
      where: { id: existing.id },
      data: {
        cancelFlagged: true,
        externalStatus: order.externalStatus ?? existing.externalStatus,
        raw: (order.raw ?? existing.raw) as Prisma.InputJsonValue,
      },
    })
    return { order: orderRow, kind: 'updated', queueEligible: false }
  }
}
