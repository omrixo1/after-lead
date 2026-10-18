import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common'
import { OrderStatus, Prisma, StockSourceMode } from '@prisma/client'

import {
  canCancelFromExternal,
  canFulfillmentTransition,
  canTransition,
  orderStatusRank,
} from '../apps/core/order-status'
import type { StoredOrderLine } from '../inventory/inventory.types'
import { InventorySettingsService } from '../inventory/inventory-settings.service'
import { StockService } from '../inventory/stock.service'
import { PrismaService } from '../prisma/prisma.service'
import { OrdersEventsService } from './orders-events.service'
import { resolveStockEffect } from './order-stock-effects'
import type {
  StockEffect,
  TransitionContext,
  TransitionResult,
} from './order-transition.types'

type Tx = Prisma.TransactionClient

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
    @Optional() private readonly ordersEvents?: OrdersEventsService,
  ) {}

  onModuleInit() {
    this.stock.setTransitionService(this)
  }

  async transition(
    orderId: string,
    toStatus: OrderStatus,
    ctx: TransitionContext,
  ): Promise<TransitionResult> {
    const settings = await this.inventorySettings.getSettings(ctx.tenantId)
    const channelMode = settings.stockSourceMode === StockSourceMode.CHANNEL

    const run = (tx: Tx) =>
      this.runInTx(tx, orderId, toStatus, ctx, {
        channelMode,
        allowConfirmUnmapped: settings.allowConfirmUnmapped,
      })

    const result = ctx.tx
      ? await run(ctx.tx)
      : await this.prisma.$transaction((tx) => run(tx))

    if (!ctx.silent && !ctx.tx && this.ordersEvents && result.fromStatus !== result.appliedStatus) {
      this.ordersEvents.notifyUpdated(ctx.tenantId, orderId, {
        status: result.appliedStatus,
        isCod: result.isCod,
      })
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
      }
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

  private async runInTx(
    tx: Tx,
    orderId: string,
    toStatus: OrderStatus,
    ctx: TransitionContext,
    opts: {
      channelMode: boolean
      allowConfirmUnmapped: boolean
    },
  ): Promise<TransitionResult & { isCod: boolean }> {
    const locked = await tx.$queryRaw<
      Array<{
        id: string
        tenantId: string
        status: OrderStatus
        lines: unknown
        isCod: boolean
      }>
    >`
      SELECT id, "tenantId", status, lines, "isCod"
      FROM "Order"
      WHERE id = ${orderId} AND "tenantId" = ${ctx.tenantId}
      FOR UPDATE
    `
    const order = locked[0]
    if (!order) throw new NotFoundException('Commande introuvable')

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

    this.assertAllowed(fromStatus, toStatus, ctx)

    let appliedStatus = toStatus
    let stockEffect = resolveStockEffect(fromStatus, appliedStatus)
    let shortages: TransitionResult['shortages']
    const lines = (Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[]

    if (stockEffect === 'RESERVE') {
      const reserve = await this.stock.tryReserveOrder({
        tenantId: ctx.tenantId,
        orderId,
        lines,
        actorUserId: ctx.actorUserId ?? undefined,
        tx,
        skipLocalReserve: opts.channelMode,
        allowConfirmUnmapped: opts.allowConfirmUnmapped,
      })
      if (!reserve.ok) {
        appliedStatus = OrderStatus.AWAITING_STOCK
        stockEffect = 'NONE'
        shortages = reserve.shortages
      }
    } else if (stockEffect === 'RELEASE') {
      await this.stock.releaseOrder({
        tenantId: ctx.tenantId,
        orderId,
        lines,
        actorUserId: ctx.actorUserId ?? undefined,
        tx,
        skipLocal: opts.channelMode,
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
    } else if (stockEffect === 'RETURN') {
      await this.applyReturns(tx, {
        tenantId: ctx.tenantId,
        orderId,
        lines,
        decisions: ctx.returnDecisions,
        actorUserId: ctx.actorUserId,
      })
    }

    const patch = { ...(ctx.orderPatch ?? {}) } as Prisma.OrderUpdateInput
    // Attente stock : conserver/poser confirmedAt si la commande a été confirmée.
    if (appliedStatus === OrderStatus.AWAITING_STOCK) {
      const alreadySet = patch.confirmedAt != null
      if (!alreadySet && fromStatus === OrderStatus.CONFIRMED) {
        patch.confirmedAt = new Date()
      }
    }
    if (appliedStatus === OrderStatus.UNREACHABLE && patch.unreachableAt == null) {
      patch.unreachableAt = new Date()
    }
    await tx.order.update({
      where: { id: orderId },
      data: {
        ...patch,
        status: appliedStatus,
      },
    })

    await tx.orderStatusHistory.create({
      data: {
        orderId,
        fromStatus,
        toStatus: appliedStatus,
        actorUserId: ctx.actorUserId ?? null,
        reason:
          ctx.reason?.trim() ||
          (shortages?.length
            ? `stock_shortage→${appliedStatus}`
            : `${ctx.source}:${fromStatus}→${appliedStatus}`),
      },
    })

    return {
      orderId,
      fromStatus,
      toStatus,
      stockEffect,
      appliedStatus,
      shortages,
      lines,
      isCod: order.isCod,
    }
  }

  private assertAllowed(from: OrderStatus, to: OrderStatus, ctx: TransitionContext) {
    if (ctx.source === 'undo') return
    if (ctx.source === 'system') {
      if (canTransition(from, to)) return
      if (from === OrderStatus.AWAITING_STOCK && to === OrderStatus.CONFIRMED) return
      if (from === OrderStatus.AWAITING_STOCK && to === OrderStatus.PENDING) return
      throw new BadRequestException(`Transition système invalide ${from} → ${to}`)
    }
    if (ctx.source === 'webhook' || ctx.allowExternalRank) {
      if (to === OrderStatus.CANCELLED && canCancelFromExternal(from)) return
      if (orderStatusRank(to) > orderStatusRank(from)) return
      if (canTransition(from, to)) return
      throw new BadRequestException(`Transition webhook invalide ${from} → ${to}`)
    }
    if (ctx.source === 'shipping' || ctx.source === 'scan' || ctx.source === 'courier') {
      if (canFulfillmentTransition(from, to)) return
      if (canTransition(from, to)) return
      throw new BadRequestException(`Transition fulfillment invalide ${from} → ${to}`)
    }
    if (!canTransition(from, to)) {
      throw new BadRequestException(`Transition invalide : ${from} → ${to}`)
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
    },
  ) {
    const decisions = args.decisions ?? []
    for (let i = 0; i < args.lines.length; i++) {
      const line = args.lines[i]!
      if (!line.variantId || line.lineType === 'CUSTOM' || line.mappingStatus === 'CUSTOM') {
        continue
      }
      const decision =
        decisions.find((d) => d.lineIndex === i) ||
        decisions.find((d) => d.variantId && d.variantId === line.variantId)
      const mode = decision?.mode ?? 'RETURN_IN'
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
}
