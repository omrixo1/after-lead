import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common'
import {
  OrderStatus,
  WmsPrepackAllocationStatus,
} from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { storedReason } from '../common/stored-reason'
import { OrderTransitionService } from '../orders/order-transition.service'
import { PrismaService } from '../prisma/prisma.service'
import { InventorySettingsService } from './inventory-settings.service'
import { WmsPrepackService } from './wms-prepack.service'

/**
 * Team 2 — Étiquetage (PARCEL_ONLY): queue of reserved ready parcels by carrier,
 * batch label print ids, scan label → consume allocations → READY_TO_SHIP.
 * No pick waves.
 */
@Injectable()
export class WmsEtiquetageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventorySettings: InventorySettingsService,
    private readonly prepack: WmsPrepackService,
    @Optional() private readonly transitions?: OrderTransitionService,
  ) {}

  private async assertParcelOnly(tenantId: string) {
    const settings = await this.inventorySettings.getSettings(tenantId)
    if (settings.reservationMode !== 'PARCEL_ONLY') {
      throw new BadRequestException(apiMessage('inventory.reservationModeInvalid'))
    }
    return settings
  }

  /**
   * Confirmed (or packing) orders with ≥1 RESERVED prepack allocation in scope.
   */
  async queue(
    tenantId: string,
    warehouseIds: string[] | null,
    opts?: { carrierAccountId?: string | null },
  ) {
    await this.assertParcelOnly(tenantId)
    const carrierAccountId = opts?.carrierAccountId?.trim() || null

    const allocations = await this.prisma.wmsPrepackAllocation.findMany({
      where: {
        tenantId,
        status: WmsPrepackAllocationStatus.RESERVED,
        ...(warehouseIds ? { warehouseId: { in: warehouseIds } } : {}),
      },
      include: {
        template: { select: { id: true, code: true, name: true } },
        order: {
          select: {
            id: true,
            externalNumber: true,
            trackingNumber: true,
            status: true,
            warehouseId: true,
            carrierAccountId: true,
            customerName: true,
            carrierAccount: { select: { id: true, name: true, carrierKey: true } },
          },
        },
      },
      orderBy: { reservedAt: 'asc' },
    })

    const byOrder = new Map<
      string,
      {
        orderId: string
        externalNumber: string | null
        trackingNumber: string | null
        status: OrderStatus
        warehouseId: string | null
        customerName: string | null
        carrier: { id: string; name: string; carrierKey: string } | null
        bags: Array<{ templateId: string; code: string; name: string; qty: number }>
      }
    >()

    for (const a of allocations) {
      const o = a.order
      if (!o) continue
      if (o.status !== OrderStatus.CONFIRMED && o.status !== OrderStatus.PACKING) continue
      if (carrierAccountId && o.carrierAccountId !== carrierAccountId) continue
      let row = byOrder.get(o.id)
      if (!row) {
        row = {
          orderId: o.id,
          externalNumber: o.externalNumber,
          trackingNumber: o.trackingNumber,
          status: o.status,
          warehouseId: o.warehouseId,
          customerName: o.customerName,
          carrier: o.carrierAccount
            ? {
                id: o.carrierAccount.id,
                name: o.carrierAccount.name,
                carrierKey: o.carrierAccount.carrierKey,
              }
            : null,
          bags: [],
        }
        byOrder.set(o.id, row)
      }
      const existing = row.bags.find((b) => b.templateId === a.templateId)
      if (existing) existing.qty += 1
      else {
        row.bags.push({
          templateId: a.templateId,
          code: a.template.code,
          name: a.template.name,
          qty: 1,
        })
      }
    }

    const items = [...byOrder.values()].map((it) => {
      it.bags.sort((a, b) => a.name.localeCompare(b.name) || a.code.localeCompare(b.code))
      return {
        ...it,
        bagsTotal: it.bags.reduce((s, b) => s + b.qty, 0),
        // One carrier label per order, regardless of how many packed bags go in the outer bag.
        labels: 1,
      }
    })
    const carriers = new Map<string, { id: string | null; name: string; count: number }>()
    for (const it of items) {
      const key = it.carrier?.id ?? '__none__'
      const cur = carriers.get(key) ?? {
        id: it.carrier?.id ?? null,
        name: it.carrier?.name ?? 'Sans transporteur',
        count: 0,
      }
      cur.count += 1
      carriers.set(key, cur)
    }

    return {
      items,
      carriers: [...carriers.values()].sort((a, b) => a.name.localeCompare(b.name)),
      total: items.length,
    }
  }

  /** Validate orders are in the Étiquetage queue; client prints via /shipping/labels. */
  async batchPrintOrderIds(tenantId: string, orderIds: string[]) {
    await this.assertParcelOnly(tenantId)
    const ids = [...new Set(orderIds.map((id) => id.trim()).filter(Boolean))].slice(0, 500)
    if (!ids.length) throw new BadRequestException(apiMessage('common.required', { field: 'orderIds' }))

    const reserved = await this.prisma.wmsPrepackAllocation.groupBy({
      by: ['orderId'],
      where: {
        tenantId,
        orderId: { in: ids },
        status: WmsPrepackAllocationStatus.RESERVED,
      },
      _count: { _all: true },
    })
    const ok = new Set(reserved.map((r) => r.orderId))
    const missing = ids.filter((id) => !ok.has(id))
    if (missing.length) {
      throw new BadRequestException(apiMessage('prepack.notEnoughParcels', { free: 0, code: missing[0]! }))
    }
    return { orderIds: ids }
  }

  /**
   * Scan order label (tracking / external # / id) → consume all RESERVED bags → READY_TO_SHIP.
   * Lean path: one order lookup (+ reserved count), batched consume, status flip without stock rules.
   */
  async scan(
    tenantId: string,
    args: { labelBarcode: string; warehouseId?: string | null; actorUserId: string },
  ) {
    const settings = await this.assertParcelOnly(tenantId)
    const label = args.labelBarcode.trim()
    if (!label) throw new BadRequestException(apiMessage('common.required', { field: 'labelBarcode' }))

    const order = await this.prisma.order.findFirst({
      where: {
        tenantId,
        OR: [{ trackingNumber: label }, { externalNumber: label }, { id: label }],
        ...(args.warehouseId ? { warehouseId: args.warehouseId } : {}),
      },
      select: {
        id: true,
        status: true,
        warehouseId: true,
        externalNumber: true,
        trackingNumber: true,
        // Existence only — consume loads the full bag list in one TX.
        prepackAllocations: {
          where: { status: WmsPrepackAllocationStatus.RESERVED },
          select: { id: true },
          take: 1,
        },
      },
    })
    if (!order) {
      throw new NotFoundException(apiMessage('etiquetage.unknownLabel', { label }))
    }
    const ref = order.externalNumber?.trim() || order.trackingNumber?.trim() || order.id.slice(0, 10)

    if (!order.prepackAllocations.length) {
      if (
        order.status === OrderStatus.READY_TO_SHIP ||
        order.status === OrderStatus.OUT_FOR_DELIVERY ||
        order.status === OrderStatus.DELIVERED
      ) {
        throw new BadRequestException(apiMessage('etiquetage.alreadyReady', { ref }))
      }
      throw new BadRequestException(apiMessage('etiquetage.noReservedBags', { ref }))
    }

    const consumed = await this.prepack.consumeAllReservedForOrder(
      tenantId,
      order.id,
      args.actorUserId,
    )

    if (this.transitions) {
      const fromOk =
        order.status === OrderStatus.PACKING || order.status === OrderStatus.CONFIRMED
      if (fromOk) {
        await this.transitions.transition(order.id, OrderStatus.READY_TO_SHIP, {
          tenantId,
          actorUserId: args.actorUserId,
          reason: storedReason('packVerified').reason,
          source: 'scan',
          stockSettings: settings,
          // Bags already moved COLIS-PRETS → staging in consume — skip DEDUCT/SHIP.
          skipStockEffects: true,
        })
      }
    }

    return {
      ok: true as const,
      orderId: order.id,
      externalNumber: order.externalNumber,
      trackingNumber: order.trackingNumber,
      bagsUsed: consumed.used,
      remainingReserved: consumed.remainingReserved,
    }
  }
}
