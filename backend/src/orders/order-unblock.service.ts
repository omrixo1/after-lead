import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  forwardRef,
} from '@nestjs/common'
import { OrderStatus, Prisma } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { reasonWithCode, storedReason } from '../common/stored-reason'
import { InventorySettingsService } from '../inventory/inventory-settings.service'
import type { StoredOrderLine } from '../inventory/inventory.types'
import { isShelfReleaseJson, shelfReleaseJson } from '../inventory/shelf-release'
import { StockService } from '../inventory/stock.service'
import { WmsPrepackService } from '../inventory/wms-prepack.service'
import { PrismaService } from '../prisma/prisma.service'
import { IntigoCreateQueueService } from '../shipping/intigo-create-queue.service'
import { WarehouseReleaseService } from '../shipping/warehouse-release.service'
import {
  missingTemplateVariantId,
  orderBlockReasons,
  type OrderBlockReason,
} from './order-block-reasons'
import { OrderTransitionService } from './order-transition.service'
import { OrdersEventsService } from './orders-events.service'

export type UnblockResult = {
  orderId: string
  ref: string
  unblocked: boolean
  reasons: OrderBlockReason[]
  remainingReason: OrderBlockReason | null
  status: OrderStatus
}

@Injectable()
export class OrderUnblockService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly prepack: WmsPrepackService,
    private readonly stock: StockService,
    private readonly transitions: OrderTransitionService,
    private readonly inventorySettings: InventorySettingsService,
    private readonly ordersEvents: OrdersEventsService,
    @Optional()
    @Inject(forwardRef(() => IntigoCreateQueueService))
    private readonly intigoCreate?: IntigoCreateQueueService,
    @Optional()
    @Inject(forwardRef(() => WarehouseReleaseService))
    private readonly warehouseRelease?: WarehouseReleaseService,
  ) {}

  async inspect(tenantId: string, orderId: string): Promise<UnblockResult> {
    const order = await this.load(tenantId, orderId)
    return this.resultOf(order)
  }

  async recheck(tenantId: string, orderId: string, actorUserId: string): Promise<UnblockResult> {
    await this.retryReservation(tenantId, orderId, actorUserId)
    const after = await this.settle(tenantId, orderId, actorUserId)
    this.ordersEvents.notifyUpdated(tenantId, orderId, { status: after.status })
    return after
  }

  async linkTemplate(
    tenantId: string,
    orderId: string,
    templateId: string,
    actorUserId: string,
  ): Promise<UnblockResult> {
    const order = await this.load(tenantId, orderId)
    this.assertBlocked(order)
    const variantId = await this.missingVariantId(tenantId, order)
    if (!variantId) throw new BadRequestException(apiMessage('orders.unblock.notBlocked'))
    const tpl = await this.prisma.wmsPackTemplate.findFirst({
      where: { id: templateId, tenantId, active: true },
      select: { id: true, name: true },
    })
    if (!tpl) throw new BadRequestException(apiMessage('orders.unblock.templateRequired'))
    await this.prisma.variant.update({
      where: { id: variantId },
      data: { packTemplateId: tpl.id },
    })
    await this.logHistory(order, actorUserId, storedReason('unblockTemplateLinked', { name: tpl.name }).reason)
    return this.recheck(tenantId, orderId, actorUserId)
  }

  async createTemplate(
    tenantId: string,
    orderId: string,
    body: { name?: string | null; lines: Array<{ variantId: string; qty: number }> },
    actorUserId: string,
  ): Promise<UnblockResult> {
    const order = await this.load(tenantId, orderId)
    this.assertBlocked(order)
    const variantId = await this.missingVariantId(tenantId, order)
    if (!variantId) throw new BadRequestException(apiMessage('orders.unblock.notBlocked'))
    const fromBody = (body.lines ?? []).filter((l) => l.variantId && l.qty > 0)
    const fromOrder = ((Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[])
      .filter((l) => l.variantId && (Number(l.quantity) || 0) > 0)
      .map((l) => ({ variantId: l.variantId as string, qty: Number(l.quantity) || 1 }))
    const lines = fromBody.length ? fromBody : fromOrder
    if (!lines.length) throw new BadRequestException(apiMessage('orders.unblock.templateRequired'))
    let templateId: string
    try {
      const created = await this.prepack.createTemplate(tenantId, actorUserId, {
        name: body.name,
        lines: lines.map((l) => ({ variantId: l.variantId, qty: l.qty })),
      })
      templateId = created.id
    } catch (err) {
      const existing = await this.findTemplateByLines(tenantId, lines)
      if (!existing) throw err
      templateId = existing.id
    }
    return this.linkTemplate(tenantId, orderId, templateId, actorUserId)
  }

  async shelfRelease(
    tenantId: string,
    orderId: string,
    reason: string,
    actorUserId: string,
  ): Promise<UnblockResult> {
    const note = reason.trim()
    if (!note) throw new BadRequestException(apiMessage('orders.unblock.reasonRequired'))
    const order = await this.load(tenantId, orderId)
    this.assertBlocked(order)
    const settings = await this.inventorySettings.getSettings(tenantId)
    if (settings.reservationMode !== 'PARCEL_ONLY') {
      throw new BadRequestException(apiMessage('orders.unblock.notBlocked'))
    }
    const lines = (Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[]
    await this.prepack.releaseForOrder(tenantId, orderId)
    const reserved = await this.stock.tryReserveOrder({
      tenantId,
      orderId,
      lines,
      actorUserId,
      preferredWarehouseId: order.warehouseId,
    })
    if (!reserved.ok) {
      throw new BadRequestException(apiMessage('orders.unblock.shelfShort'))
    }
    await this.prisma.order.update({
      where: { id: orderId },
      data: {
        warehouseId: reserved.warehouseId,
        parcelWaitJson: shelfReleaseJson(note) as unknown as Prisma.InputJsonValue,
        shipmentLastError: isMissingTemplateOnly(order.shipmentLastError) ? null : order.shipmentLastError,
      },
    })
    await this.logHistory(order, actorUserId, storedReason('unblockShelfRelease', { reason: note }).reason)
    if (order.status === OrderStatus.AWAITING_PARCEL || order.status === OrderStatus.AWAITING_STOCK) {
      await this.transitions.transition(orderId, OrderStatus.CONFIRMED, {
        tenantId,
        actorUserId,
        reason: storedReason('unblockShelfRelease', { reason: note }).reason,
        source: 'drawer',
        skipStockEffects: true,
      })
    }
    return this.recheck(tenantId, orderId, actorUserId)
  }

  async retryCarrier(tenantId: string, orderId: string, actorUserId: string): Promise<UnblockResult> {
    const order = await this.load(tenantId, orderId)
    this.assertBlocked(order)
    if (this.intigoCreate) {
      await this.intigoCreate.retry(tenantId, orderId)
    } else if (this.warehouseRelease) {
      await this.warehouseRelease.releaseOrders(tenantId, [orderId], {
        actorUserId,
        source: 'retry',
      })
    }
    await this.logHistory(order, actorUserId, storedReason('unblockCarrierRetry').reason)
    return this.recheck(tenantId, orderId, actorUserId)
  }

  private async retryReservation(tenantId: string, orderId: string, actorUserId: string) {
    const order = await this.load(tenantId, orderId)
    const settings = await this.inventorySettings.getSettings(tenantId)
    if (settings.reservationMode !== 'PARCEL_ONLY') return
    if (isShelfReleaseJson(order.parcelWaitJson)) return
    const lines = (Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[]
    const reserved = await this.prepack.tryReserveAtConfirm({
      tenantId,
      orderId,
      lines,
      actorUserId,
      preferredWarehouseId: order.warehouseId,
    })
    if (reserved.ok && (order.status === OrderStatus.AWAITING_PARCEL || order.status === OrderStatus.AWAITING_STOCK)) {
      await this.transitions.transition(orderId, OrderStatus.CONFIRMED, {
        tenantId,
        actorUserId,
        reason: storedReason('unblockParcelReserve').reason,
        source: 'drawer',
      })
    }
  }

  private async settle(tenantId: string, orderId: string, actorUserId: string): Promise<UnblockResult> {
    const order = await this.load(tenantId, orderId)
    const reasons = orderBlockReasons(order)
    if (!reasons.length && order.shipmentLastError && !order.releasedToWarehouseAt) {
      await this.prisma.order.update({
        where: { id: orderId },
        data: { shipmentLastError: null },
      })
    }
    if (!reasons.length && this.warehouseRelease && !order.releasedToWarehouseAt) {
      const settings = await this.inventorySettings.getSettings(tenantId)
      if (settings.warehouseReleaseMode === 'AUTO_ON_CONFIRM' || settings.reservationMode === 'PARCEL_ONLY') {
        await this.warehouseRelease.releaseOrders(tenantId, [orderId], {
          actorUserId,
          source: 'retry',
        })
      }
    }
    const fresh = await this.load(tenantId, orderId)
    return this.resultOf(fresh)
  }

  private resultOf(order: LoadedOrder): UnblockResult {
    const reasons = orderBlockReasons(order)
    return {
      orderId: order.id,
      ref: order.externalNumber?.replace(/^#+/, '') || order.id,
      unblocked: reasons.length === 0,
      reasons,
      remainingReason: reasons[0] ?? null,
      status: order.status,
    }
  }

  private async missingVariantId(tenantId: string, order: LoadedOrder): Promise<string | null> {
    const fromWait = missingTemplateVariantId(order.parcelWaitJson)
    if (fromWait) return fromWait
    const lines = (Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[]
    const demand = await this.prepack.resolveParcelDemand(tenantId, lines)
    return demand.missingTemplates[0]?.variantId ?? lines.find((l) => l.variantId)?.variantId ?? null
  }

  private async findTemplateByLines(tenantId: string, lines: Array<{ variantId: string; qty: number }>) {
    const { normalizePrepackLines, prepackSignature } = await import('../inventory/wms-prepack-match')
    const signature = prepackSignature(normalizePrepackLines(lines))
    return this.prisma.wmsPackTemplate.findUnique({
      where: { tenantId_signature: { tenantId, signature } },
      select: { id: true },
    })
  }

  private assertBlocked(order: LoadedOrder) {
    if (!orderBlockReasons(order).length && order.releasedToWarehouseAt) {
      throw new BadRequestException(apiMessage('orders.unblock.notBlocked'))
    }
    if (
      order.status !== OrderStatus.CONFIRMED &&
      order.status !== OrderStatus.AWAITING_STOCK &&
      order.status !== OrderStatus.AWAITING_PARCEL
    ) {
      throw new BadRequestException(apiMessage('orders.unblock.notBlocked'))
    }
  }

  private async logHistory(
    order: { id: string; status: OrderStatus },
    actorUserId: string,
    reason: string,
  ) {
    const at = new Date()
    await this.prisma.orderStatusHistory.create({
      data: {
        orderId: order.id,
        fromStatus: order.status,
        toStatus: order.status,
        actorUserId,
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

  private async load(tenantId: string, orderId: string): Promise<LoadedOrder> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: {
        id: true,
        status: true,
        lines: true,
        warehouseId: true,
        externalNumber: true,
        releasedToWarehouseAt: true,
        shipmentLastError: true,
        parcelWaitJson: true,
      },
    })
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    return order
  }
}

type LoadedOrder = {
  id: string
  status: OrderStatus
  lines: Prisma.JsonValue
  warehouseId: string | null
  externalNumber: string | null
  releasedToWarehouseAt: Date | null
  shipmentLastError: string | null
  parcelWaitJson: Prisma.JsonValue
}

function isMissingTemplateOnly(error: string | null): boolean {
  return orderBlockReasons({ shipmentLastError: error }).every((r) => r !== 'carrier')
}
