import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  forwardRef,
} from '@nestjs/common'
import {
  MembershipRole,
  OrderStatus,
  PickTaskStatus,
  PickWaveKind,
  Prisma,
  ReservationMode,
  WmsPrepackAllocationStatus,
} from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { TenantMetaCacheService } from '../common/tenant/tenant-meta-cache.service'
import { storedReason } from '../common/stored-reason'
import { seedOrderStages } from '../orders/order-stages'
import { OrderTransitionService } from '../orders/order-transition.service'
import { PrismaService } from '../prisma/prisma.service'
import type { StoredOrderLine } from './inventory.types'
import { InventorySettingsService } from './inventory-settings.service'
import { StockService } from './stock.service'
import { WmsPrepackService } from './wms-prepack.service'

export type ReservationModePreview = {
  from: ReservationMode
  to: ReservationMode
  missingTemplates: Array<{ variantId: string; title: string; sku: string | null; isBundle: boolean }>
  shelfReservedOrders: number
  parcelReservedOrders: number
  openPickTasks: number
  canApply: boolean
  blockers: string[]
}

const OPEN_FULFILL_STATUSES: OrderStatus[] = [
  OrderStatus.CONFIRMED,
  OrderStatus.PACKING,
  OrderStatus.READY_TO_SHIP,
  OrderStatus.AWAITING_STOCK,
  OrderStatus.AWAITING_PARCEL,
  OrderStatus.STORE_PICKUP,
]

@Injectable()
export class ReservationModeService {
  private readonly logger = new Logger(ReservationModeService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly metaCache: TenantMetaCacheService,
    @Inject(forwardRef(() => InventorySettingsService))
    private readonly inventorySettings: InventorySettingsService,
    @Inject(forwardRef(() => StockService))
    private readonly stock: StockService,
    @Inject(forwardRef(() => WmsPrepackService))
    private readonly prepack: WmsPrepackService,
    @Inject(forwardRef(() => OrderTransitionService))
    private readonly transitions: OrderTransitionService,
  ) {}

  async preview(tenantId: string, to: ReservationMode): Promise<ReservationModePreview> {
    const settings = await this.inventorySettings.getSettings(tenantId)
    const from = settings.reservationMode ?? ReservationMode.SHELF
    const blockers: string[] = []
    if (to === ReservationMode.PARCEL_ONLY && !settings.wmsEnabled) {
      blockers.push(apiMessage('inventory.reservationModeWmsRequired').message)
    }

    const missingTemplates =
      to === ReservationMode.PARCEL_ONLY ? await this.prepack.listVariantsMissingTemplate(tenantId) : []

    const [shelfReservedOrders, parcelReservedOrders, openPickTasks] = await Promise.all([
      this.countShelfReservedOrders(tenantId),
      this.prisma.wmsPrepackAllocation.groupBy({
        by: ['orderId'],
        where: {
          tenantId,
          status: { in: [WmsPrepackAllocationStatus.RESERVED, WmsPrepackAllocationStatus.USED] },
          order: { status: { in: OPEN_FULFILL_STATUSES } },
        },
      }).then((rows) => rows.length),
      this.prisma.$queryRaw<Array<{ c: bigint }>>`
        SELECT COUNT(*)::bigint AS c
        FROM "PickTask" t
        JOIN "Order" o ON o.id = t."orderId"
        WHERE t."tenantId" = ${tenantId}
          AND t.status::text IN ('OPEN', 'IN_PROGRESS')
          AND o.status::text = ANY(${OPEN_FULFILL_STATUSES.map(String)})
      `.then((rows) => Number(rows[0]?.c ?? 0)),
    ])

    return {
      from,
      to,
      missingTemplates,
      shelfReservedOrders,
      parcelReservedOrders,
      openPickTasks,
      canApply: blockers.length === 0 && from !== to,
      blockers,
    }
  }

  async apply(args: {
    tenantId: string
    to: ReservationMode
    role?: MembershipRole | null
    actorUserId: string
  }): Promise<{ settings: Awaited<ReturnType<InventorySettingsService['getSettings']>>; preview: ReservationModePreview }> {
    this.inventorySettings.assertManage(args.role)
    const preview = await this.preview(args.tenantId, args.to)
    if (!preview.canApply) {
      throw new BadRequestException(
        preview.blockers[0] ?? apiMessage('inventory.reservationModeInvalid'),
      )
    }

    if (args.to === ReservationMode.PARCEL_ONLY) {
      await this.switchToParcelOnly(args.tenantId, args.actorUserId)
    } else {
      await this.switchToShelf(args.tenantId, args.actorUserId)
    }

    await this.prisma.tenantInventorySettings.upsert({
      where: { tenantId: args.tenantId },
      create: { tenantId: args.tenantId, reservationMode: args.to },
      update: { reservationMode: args.to },
    })
    this.metaCache.invalidatePrefix(TenantMetaCacheService.settingsKey(args.tenantId))
    return { settings: await this.inventorySettings.getSettings(args.tenantId), preview }
  }

  private async countShelfReservedOrders(tenantId: string): Promise<number> {
    const rows = await this.prisma.$queryRaw<Array<{ c: bigint }>>`
      SELECT COUNT(DISTINCT m."orderId")::bigint AS c
      FROM "InventoryMovement" m
      JOIN "Order" o ON o.id = m."orderId"
      WHERE m."tenantId" = ${tenantId}
        AND m.type = 'RESERVE'::"InventoryMovementType"
        AND o.status::text = ANY(${OPEN_FULFILL_STATUSES.map(String)})
        AND (
          SELECT COUNT(*) FROM "InventoryMovement" r
          WHERE r."orderId" = m."orderId" AND r.type = 'RELEASE'::"InventoryMovementType"
            AND r."variantId" = m."variantId"
            AND COALESCE(r."reserveCycle", 0) = COALESCE(m."reserveCycle", 0)
        ) < (
          SELECT COUNT(*) FROM "InventoryMovement" r2
          WHERE r2."orderId" = m."orderId" AND r2.type = 'RESERVE'::"InventoryMovementType"
            AND r2."variantId" = m."variantId"
            AND COALESCE(r2."reserveCycle", 0) = COALESCE(m."reserveCycle", 0)
        )
    `
    return Number(rows[0]?.c ?? 0)
  }

  /** 4a–4c for one tenant only. */
  private async switchToParcelOnly(tenantId: string, actorUserId: string) {
    // Ensure Attente colis appears as a visible orders tab for this tenant.
    await seedOrderStages(this.prisma, tenantId)

    const orders = await this.prisma.order.findMany({
      where: {
        tenantId,
        OR: [
          { status: { in: [OrderStatus.CONFIRMED, OrderStatus.PACKING, OrderStatus.READY_TO_SHIP, OrderStatus.STORE_PICKUP] } },
          { status: OrderStatus.AWAITING_STOCK, confirmedAt: { not: null } },
          { status: OrderStatus.AWAITING_PARCEL },
        ],
      },
      select: { id: true, lines: true, warehouseId: true, status: true },
      orderBy: [{ confirmedAt: 'asc' }, { createdAt: 'asc' }],
    })

    for (const order of orders) {
      const lines = order.lines as StoredOrderLine[]
      await this.stock.releaseOrder({
        tenantId,
        orderId: order.id,
        lines,
        actorUserId,
      })
      await this.prepack.releaseForOrder(tenantId, order.id)

      const reserved = await this.prepack.tryReserveAtConfirm({
        tenantId,
        orderId: order.id,
        lines,
        preferredWarehouseId: order.warehouseId,
        actorUserId,
      })
      if (reserved.ok) {
        await this.prisma.order.update({
          where: { id: order.id },
          data: {
            warehouseId: reserved.warehouseId,
            parcelWaitJson: Prisma.DbNull,
            confirmedAt: new Date(),
          },
        })
        if (
          order.status !== OrderStatus.CONFIRMED &&
          order.status !== OrderStatus.PACKING &&
          order.status !== OrderStatus.READY_TO_SHIP &&
          order.status !== OrderStatus.STORE_PICKUP
        ) {
          await this.transitions.transition(order.id, OrderStatus.CONFIRMED, {
            tenantId,
            actorUserId,
            reason: storedReason('reReserveAfterEdit').reason,
            source: 'system',
          })
        }
      } else {
        await this.prisma.order.update({
          where: { id: order.id },
          data: {
            warehouseId: reserved.warehouseId ?? order.warehouseId,
            parcelWaitJson: reserved.missing as never,
            confirmedAt: new Date(),
          },
        })
        if (order.status !== OrderStatus.AWAITING_PARCEL) {
          await this.transitions.transition(order.id, OrderStatus.AWAITING_PARCEL, {
            tenantId,
            actorUserId,
            reason: storedReason('reReserveAfterEdit').reason,
            source: 'system',
          })
        }
      }
    }

    const openOrderIds = orders.map((o) => o.id)
    if (openOrderIds.length) {
      await this.prisma.pickTask.updateMany({
        where: {
          tenantId,
          orderId: { in: openOrderIds },
          status: { in: [PickTaskStatus.OPEN, PickTaskStatus.IN_PROGRESS] },
        },
        data: { status: PickTaskStatus.CANCELLED, completedAt: new Date() },
      })
    }

    await this.prisma.pickWave.updateMany({
      where: {
        tenantId,
        kind: { in: [PickWaveKind.MONO, PickWaveKind.MULTI] },
        status: { in: ['OPEN', 'PICKING'] },
      },
      data: { status: 'CANCELLED', completedAt: new Date() },
    })
    this.logger.log(`Tenant ${tenantId}: switched to PARCEL_ONLY (${orders.length} orders re-reserved)`)
  }

  private async switchToShelf(tenantId: string, actorUserId: string) {
    const orders = await this.prisma.order.findMany({
      where: {
        tenantId,
        OR: [
          { status: { in: [OrderStatus.CONFIRMED, OrderStatus.PACKING, OrderStatus.READY_TO_SHIP, OrderStatus.STORE_PICKUP] } },
          { status: OrderStatus.AWAITING_PARCEL },
          { status: OrderStatus.AWAITING_STOCK, confirmedAt: { not: null } },
        ],
      },
      select: { id: true, lines: true, warehouseId: true, status: true },
      orderBy: [{ confirmedAt: 'asc' }, { createdAt: 'asc' }],
    })

    for (const order of orders) {
      const lines = order.lines as StoredOrderLine[]
      await this.prepack.releaseForOrder(tenantId, order.id)
      const reserve = await this.stock.tryReserveOrder({
        tenantId,
        orderId: order.id,
        lines,
        actorUserId,
        preferredWarehouseId: order.warehouseId,
      })
      if (reserve.ok) {
        await this.prisma.order.update({
          where: { id: order.id },
          data: {
            warehouseId: reserve.warehouseId,
            parcelWaitJson: Prisma.DbNull,
          },
        })
        if (order.status === OrderStatus.AWAITING_PARCEL || order.status === OrderStatus.AWAITING_STOCK) {
          await this.transitions.transition(order.id, OrderStatus.CONFIRMED, {
            tenantId,
            actorUserId,
            reason: storedReason('reReserveAfterEdit').reason,
            source: 'system',
          })
        }
      } else {
        await this.prisma.order.update({
          where: { id: order.id },
          data: {
            parcelWaitJson: Prisma.DbNull,
            confirmedAt: new Date(),
          },
        })
        if (order.status !== OrderStatus.AWAITING_STOCK) {
          await this.transitions.transition(order.id, OrderStatus.AWAITING_STOCK, {
            tenantId,
            actorUserId,
            reason: storedReason('reReserveAfterEdit').reason,
            source: 'system',
          })
        }
      }
    }
    this.logger.log(`Tenant ${tenantId}: switched to SHELF (${orders.length} orders re-reserved)`)
  }
}
