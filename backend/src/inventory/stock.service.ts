import { BadRequestException, Injectable, Logger } from '@nestjs/common'
import {
  InventoryMovementType,
  OrderStatus,
  Prisma,
  type InventoryLevel,
} from '@prisma/client'

import { NotificationsService } from '../apps/core/notifications.service'
import { PrismaService } from '../prisma/prisma.service'
import type { StockShortage, StoredOrderLine } from './inventory.types'
import { WarehouseService } from './warehouse.service'

type Tx = Prisma.TransactionClient

@Injectable()
export class StockService {
  private readonly logger = new Logger(StockService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly warehouses: WarehouseService,
    private readonly notifications: NotificationsService,
  ) {}

  async getSettings(tenantId: string) {
    return this.prisma.tenantInventorySettings.upsert({
      where: { tenantId },
      create: { tenantId },
      update: {},
    })
  }

  async patchSettings(
    tenantId: string,
    patch: Partial<{
      sellWithoutStock: boolean
      allowConfirmUnmapped: boolean
      pushStockToShopify: boolean
    }>,
  ) {
    return this.prisma.tenantInventorySettings.upsert({
      where: { tenantId },
      create: { tenantId, ...patch },
      update: patch,
    })
  }

  /** available = onHand - reserved */
  availableOf(level: Pick<InventoryLevel, 'onHand' | 'reserved'>) {
    return level.onHand - level.reserved
  }

  /**
   * Expand order lines (bundles → components). Returns variantId → qty needed.
   */
  async expandDemand(
    tenantId: string,
    lines: StoredOrderLine[],
    db: Tx | PrismaService = this.prisma,
  ): Promise<Map<string, { qty: number; title: string; sku: string | null }>> {
    const demand = new Map<string, { qty: number; title: string; sku: string | null }>()
    for (const line of lines) {
      if (!line.variantId || line.mappingStatus === 'UNMAPPED') continue
      const variant = await db.variant.findFirst({
        where: { id: line.variantId, tenantId },
        include: { bundleComponents: true },
      })
      if (!variant) continue
      if (variant.isBundle && variant.bundleComponents.length) {
        for (const c of variant.bundleComponents) {
          const need = c.qty * line.quantity
          const comp = await db.variant.findUnique({ where: { id: c.componentVariantId } })
          const prev = demand.get(c.componentVariantId)
          demand.set(c.componentVariantId, {
            qty: (prev?.qty ?? 0) + need,
            title: comp?.title ?? 'Composant',
            sku: comp?.sku ?? null,
          })
        }
      } else {
        const prev = demand.get(variant.id)
        demand.set(variant.id, {
          qty: (prev?.qty ?? 0) + line.quantity,
          title: variant.title || line.title,
          sku: variant.sku,
        })
      }
    }
    return demand
  }

  private async lockLevel(
    tx: Tx,
    variantId: string,
    warehouseId: string,
  ): Promise<InventoryLevel> {
    const rows = await tx.$queryRaw<InventoryLevel[]>`
      SELECT * FROM "InventoryLevel"
      WHERE "variantId" = ${variantId} AND "warehouseId" = ${warehouseId}
      FOR UPDATE
    `
    if (rows[0]) return rows[0]
    await tx.inventoryLevel.create({
      data: { variantId, warehouseId, onHand: 0, reserved: 0 },
    })
    const again = await tx.$queryRaw<InventoryLevel[]>`
      SELECT * FROM "InventoryLevel"
      WHERE "variantId" = ${variantId} AND "warehouseId" = ${warehouseId}
      FOR UPDATE
    `
    return again[0]!
  }

  private async writeMovement(
    tx: Tx,
    args: {
      tenantId: string
      variantId: string
      warehouseId: string
      type: InventoryMovementType
      qty: number
      orderId?: string | null
      reason?: string | null
      actorUserId?: string | null
    },
  ) {
    try {
      await tx.inventoryMovement.create({
        data: {
          tenantId: args.tenantId,
          variantId: args.variantId,
          warehouseId: args.warehouseId,
          type: args.type,
          qty: args.qty,
          orderId: args.orderId ?? null,
          reason: args.reason ?? null,
          actorUserId: args.actorUserId ?? null,
        },
      })
      return true
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return false // idempotent retry
      }
      throw err
    }
  }

  /**
   * Tente RESERVE pour une commande. Retourne shortages si impossible
   * (sauf sellWithoutStock). Pas de réserve partielle.
   */
  async tryReserveOrder(args: {
    tenantId: string
    orderId: string
    lines: StoredOrderLine[]
    actorUserId?: string
  }): Promise<{ ok: true } | { ok: false; shortages: StockShortage[] }> {
    const settings = await this.getSettings(args.tenantId)
    const unmapped = args.lines.filter((l) => l.mappingStatus === 'UNMAPPED' || !l.variantId)
    if (unmapped.length && !settings.allowConfirmUnmapped) {
      throw new BadRequestException(
        'Lignes non liées au catalogue — mappez les produits avant de confirmer (ou activez « autoriser sans stock » / confirm unmapped).',
      )
    }

    return this.prisma.$transaction(async (tx) => {
      const wh = await this.warehouses.ensureDefaultWarehouse(args.tenantId, tx)
      const demand = await this.expandDemand(args.tenantId, args.lines, tx)
      const shortages: StockShortage[] = []

      for (const [variantId, need] of demand) {
        const level = await this.lockLevel(tx, variantId, wh.id)
        const available = this.availableOf(level)
        if (!settings.sellWithoutStock && available < need.qty) {
          shortages.push({
            variantId,
            title: need.title,
            sku: need.sku,
            need: need.qty,
            available,
          })
        }
      }
      if (shortages.length) return { ok: false as const, shortages }

      for (const [variantId, need] of demand) {
        const level = await this.lockLevel(tx, variantId, wh.id)
        const wrote = await this.writeMovement(tx, {
          tenantId: args.tenantId,
          variantId,
          warehouseId: wh.id,
          type: InventoryMovementType.RESERVE,
          qty: -need.qty,
          orderId: args.orderId,
          actorUserId: args.actorUserId,
        })
        if (!wrote) continue
        await tx.inventoryLevel.update({
          where: { id: level.id },
          data: { reserved: level.reserved + need.qty },
        })
      }
      return { ok: true as const }
    })
  }

  async releaseOrder(args: {
    tenantId: string
    orderId: string
    lines: StoredOrderLine[]
    actorUserId?: string
  }) {
    return this.prisma.$transaction(async (tx) => {
      const wh = await this.warehouses.ensureDefaultWarehouse(args.tenantId, tx)
      const demand = await this.expandDemand(args.tenantId, args.lines, tx)
      for (const [variantId, need] of demand) {
        const level = await this.lockLevel(tx, variantId, wh.id)
        const wrote = await this.writeMovement(tx, {
          tenantId: args.tenantId,
          variantId,
          warehouseId: wh.id,
          type: InventoryMovementType.RELEASE,
          qty: need.qty,
          orderId: args.orderId,
          actorUserId: args.actorUserId,
        })
        if (!wrote) continue
        await tx.inventoryLevel.update({
          where: { id: level.id },
          data: { reserved: Math.max(0, level.reserved - need.qty) },
        })
      }
    })
  }

  async shipOrder(args: {
    tenantId: string
    orderId: string
    lines: StoredOrderLine[]
    actorUserId?: string
  }) {
    return this.prisma.$transaction(async (tx) => {
      const wh = await this.warehouses.ensureDefaultWarehouse(args.tenantId, tx)
      const demand = await this.expandDemand(args.tenantId, args.lines, tx)
      for (const [variantId, need] of demand) {
        const level = await this.lockLevel(tx, variantId, wh.id)
        const wrote = await this.writeMovement(tx, {
          tenantId: args.tenantId,
          variantId,
          warehouseId: wh.id,
          type: InventoryMovementType.SHIP,
          qty: -need.qty,
          orderId: args.orderId,
          actorUserId: args.actorUserId,
        })
        if (!wrote) continue
        await tx.inventoryLevel.update({
          where: { id: level.id },
          data: {
            onHand: level.onHand - need.qty,
            reserved: Math.max(0, level.reserved - need.qty),
          },
        })
      }
    })
  }

  async receive(args: {
    tenantId: string
    lines: Array<{ variantId: string; qty: number }>
    reason?: string
    actorUserId?: string
    type?: 'RECEIVE' | 'ADJUST'
  }) {
    const type =
      args.type === 'ADJUST' ? InventoryMovementType.ADJUST : InventoryMovementType.RECEIVE
    await this.prisma.$transaction(async (tx) => {
      const wh = await this.warehouses.ensureDefaultWarehouse(args.tenantId, tx)
      for (const line of args.lines) {
        if (!line.qty) continue
        const level = await this.lockLevel(tx, line.variantId, wh.id)
        await this.writeMovement(tx, {
          tenantId: args.tenantId,
          variantId: line.variantId,
          warehouseId: wh.id,
          type,
          qty: line.qty,
          reason: args.reason ?? null,
          actorUserId: args.actorUserId,
        })
        await tx.inventoryLevel.update({
          where: { id: level.id },
          data: { onHand: level.onHand + line.qty },
        })
      }
    })
    await this.promoteAwaitingStockFifo(args.tenantId)
  }

  async returnLine(args: {
    tenantId: string
    orderId: string
    variantId: string
    qty: number
    mode: 'RETURN_IN' | 'DAMAGED'
    actorUserId?: string
  }) {
    await this.prisma.$transaction(async (tx) => {
      const wh = await this.warehouses.ensureDefaultWarehouse(args.tenantId, tx)
      const level = await this.lockLevel(tx, args.variantId, wh.id)
      const type =
        args.mode === 'DAMAGED' ? InventoryMovementType.DAMAGED : InventoryMovementType.RETURN_IN
      const wrote = await this.writeMovement(tx, {
        tenantId: args.tenantId,
        variantId: args.variantId,
        warehouseId: wh.id,
        type,
        qty: args.mode === 'RETURN_IN' ? args.qty : -args.qty,
        orderId: args.orderId,
        actorUserId: args.actorUserId,
      })
      if (!wrote) return
      if (args.mode === 'RETURN_IN') {
        await tx.inventoryLevel.update({
          where: { id: level.id },
          data: { onHand: level.onHand + args.qty },
        })
      }
      // DAMAGED: ledger only (no restock)
    })
    if (args.mode === 'RETURN_IN') await this.promoteAwaitingStockFifo(args.tenantId)
  }

  /** Promouvoir AWAITING_STOCK → CONFIRMED+RESERVE en FIFO (confirmation date). */
  async promoteAwaitingStockFifo(tenantId: string) {
    const waiting = await this.prisma.order.findMany({
      where: { tenantId, status: OrderStatus.AWAITING_STOCK },
      orderBy: { updatedAt: 'asc' },
      take: 50,
    })
    for (const order of waiting) {
      const lines = (Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[]
      const result = await this.tryReserveOrder({
        tenantId,
        orderId: order.id,
        lines,
      })
      if (!result.ok) continue
      await this.prisma.order.update({
        where: { id: order.id },
        data: { status: OrderStatus.CONFIRMED },
      })
      await this.prisma.orderStatusHistory.create({
        data: {
          orderId: order.id,
          fromStatus: OrderStatus.AWAITING_STOCK,
          toStatus: OrderStatus.CONFIRMED,
          reason: 'auto_promote_stock',
        },
      })
      await this.notifications
        .notifyTenantManagers(tenantId, {
          type: 'stock_promoted',
          title: `Commande ${order.externalNumber ?? order.id} confirmée (stock)`,
          body: 'Stock reçu — commande sortie de « Attente stock ».',
          href: `/app/orders?status=CONFIRMED`,
        })
        .catch((err) =>
          this.logger.warn(`notify promote: ${err instanceof Error ? err.message : String(err)}`),
        )
    }
  }

  async levelsForVariants(tenantId: string, variantIds: string[]) {
    if (!variantIds.length) return new Map<string, { onHand: number; reserved: number; available: number; reorderPoint: number }>()
    const wh = await this.warehouses.ensureDefaultWarehouse(tenantId)
    const levels = await this.prisma.inventoryLevel.findMany({
      where: { warehouseId: wh.id, variantId: { in: variantIds } },
    })
    const map = new Map<
      string,
      { onHand: number; reserved: number; available: number; reorderPoint: number }
    >()
    for (const id of variantIds) {
      const level = levels.find((l) => l.variantId === id)
      const onHand = level?.onHand ?? 0
      const reserved = level?.reserved ?? 0
      map.set(id, {
        onHand,
        reserved,
        available: onHand - reserved,
        reorderPoint: level?.reorderPoint ?? 0,
      })
    }
    return map
  }
}
