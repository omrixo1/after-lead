import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common'
import { OrderStatus, Prisma, StockSourceMode } from '@prisma/client'

import { transitionAllowed } from '../apps/core/lifecycle'
import type { StoredOrderLine } from '../inventory/inventory.types'
import { InventorySettingsService } from '../inventory/inventory-settings.service'
import { StockService } from '../inventory/stock.service'
import { PrismaService } from '../prisma/prisma.service'
import { appendOrderEvents, eventsForTransition, productIdsFromLines } from './order-domain-events'
import { OrderOutboxService } from './order-outbox.service'
import { resolveStageAssignment } from './order-stages'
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
    @Optional() private readonly outbox?: OrderOutboxService,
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

    if (!ctx.tx && result.fromStatus !== result.appliedStatus) {
      void this.outbox?.dispatchBatch(25)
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
        stageId: string | null
        total: string | null
        shippingGov: string | null
        source: string
        connectionId: string | null
      }>
    >`
      SELECT id, "tenantId", status, lines, "isCod", "stageId",
             total::text AS total, "shippingGov", source, "connectionId"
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
    const stageRows = await tx.orderStage.findMany({
      where: { tenantId: ctx.tenantId, globalStatus: appliedStatus, enabled: true },
      select: { id: true, globalStatus: true, isDefault: true, enabled: true },
    })
    const stageId = resolveStageAssignment(stageRows, appliedStatus, ctx.targetStageId)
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
    await tx.orderStatusHistory.create({
      data: {
        orderId,
        fromStatus,
        toStatus: appliedStatus,
        actorUserId: ctx.actorUserId ?? null,
        enteredAt,
        reason:
          ctx.reason?.trim() ||
          (shortages?.length
            ? `stock_shortage→${appliedStatus}`
            : `${ctx.source}:${fromStatus}→${appliedStatus}`),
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
          ...(ctx.automationDepth ? { automationDepth: ctx.automationDepth } : {}),
          ...(ctx.causedByRuleId ? { causedByRuleId: ctx.causedByRuleId } : {}),
        },
      })),
    )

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
    if (!transitionAllowed(from, to, ctx.source, Boolean(ctx.allowExternalRank))) {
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
