import { Injectable, Logger } from '@nestjs/common'
import { InventoryMovementType, OrderStatus, Prisma, StockSourceMode } from '@prisma/client'

import { reasonWithCode } from '../common/stored-reason'
import { CatalogSyncService } from '../inventory/catalog-sync.service'
import type { StoredOrderLine } from '../inventory/inventory.types'
import { InventorySettingsService } from '../inventory/inventory-settings.service'
import { StockService } from '../inventory/stock.service'
import { WarehouseService } from '../inventory/warehouse.service'
import { PrismaService } from '../prisma/prisma.service'

export type BackfillReport = {
  tenantId: string
  dryRun: boolean
  ordersScanned: number
  ordersUpdated: number
  linesRemapped: number
  linesCustom: number
  variantIdRewrites: number
  reservationFixes: Array<{
    variantId: string
    before: number
    after: number
    delta: number
  }>
}

@Injectable()
export class OrderLineBackfillService {
  private readonly logger = new Logger(OrderLineBackfillService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalogSync: CatalogSyncService,
    private readonly stock: StockService,
    private readonly warehouses: WarehouseService,
    private readonly inventorySettings: InventorySettingsService,
  ) {}

  /**
   * Re-enrichit toutes les lignes de commandes du tenant via ProductMapping actuel.
   * Puis optionnellement réaligne `reserved` After Lead.
   */
  async backfillOrderLineMappings(
    tenantId: string,
    opts?: {
      dryRun?: boolean
      /** Map oldVariantId → canonical (après merge duplicates). */
      variantRewrite?: Map<string, string>
      reconcileReservations?: boolean
    },
  ): Promise<BackfillReport> {
    const dryRun = opts?.dryRun ?? false
    const rewrite = opts?.variantRewrite
    const report: BackfillReport = {
      tenantId,
      dryRun,
      ordersScanned: 0,
      ordersUpdated: 0,
      linesRemapped: 0,
      linesCustom: 0,
      variantIdRewrites: 0,
      reservationFixes: [],
    }

    const orders = await this.prisma.order.findMany({
      where: { tenantId },
      select: { id: true, connectionId: true, lines: true, status: true },
    })
    report.ordersScanned = orders.length

    for (const order of orders) {
      const raw = (Array.isArray(order.lines) ? order.lines : []) as Array<
        Record<string, unknown>
      >
      if (!raw.length) continue

      let enriched = await this.catalogSync.enrichOrderLines({
        tenantId,
        connectionId: order.connectionId,
        lines: raw,
      })

      if (rewrite?.size) {
        enriched = enriched.map((line) => {
          const vid = line.variantId != null ? String(line.variantId) : null
          if (vid && rewrite.has(vid)) {
            report.variantIdRewrites++
            return { ...line, variantId: rewrite.get(vid), mappingStatus: 'MAPPED' }
          }
          return line
        })
      }

      const before = JSON.stringify(order.lines)
      const after = JSON.stringify(enriched)
      for (const line of enriched) {
        if (line.mappingStatus === 'MAPPED' && line.variantId) report.linesRemapped++
        if (line.mappingStatus === 'CUSTOM' || line.lineType === 'CUSTOM') report.linesCustom++
      }

      if (before === after) continue
      report.ordersUpdated++
      if (!dryRun) {
        await this.prisma.order.update({
          where: { id: order.id },
          data: { lines: enriched as unknown as Prisma.InputJsonValue },
        })
      }
    }

    if (opts?.reconcileReservations !== false) {
      const fixes = await this.reconcileReservations(tenantId, { dryRun })
      report.reservationFixes = fixes
    }

    this.logger.log(
      `backfill tenant=${tenantId} dryRun=${dryRun} scanned=${report.ordersScanned} updated=${report.ordersUpdated}`,
    )
    return report
  }

  /**
   * After Lead : reserved level = Σ qty des lignes MAPPED des commandes CONFIRMED/READY_TO_SHIP.
   * Écart corrigé via ADJUST (reason logged) + bump reserved.
   */
  async reconcileReservations(
    tenantId: string,
    opts?: { dryRun?: boolean },
  ): Promise<BackfillReport['reservationFixes']> {
    const dryRun = opts?.dryRun ?? false
    const settings = await this.inventorySettings.getSettings(tenantId)
    if (settings.stockSourceMode === StockSourceMode.CHANNEL) {
      return []
    }

    const open = await this.prisma.order.findMany({
      where: {
        tenantId,
        status: { in: [OrderStatus.CONFIRMED, OrderStatus.READY_TO_SHIP] },
      },
      select: { lines: true },
    })

    const expected = new Map<string, number>()
    for (const o of open) {
      const lines = (Array.isArray(o.lines) ? o.lines : []) as StoredOrderLine[]
      const demand = await this.stock.expandDemand(tenantId, lines)
      for (const [variantId, need] of demand) {
        expected.set(variantId, (expected.get(variantId) ?? 0) + need.qty)
      }
    }

    const wh = await this.warehouses.ensureDefaultWarehouse(tenantId)
    const levels = await this.prisma.inventoryLevel.findMany({
      where: { warehouseId: wh.id },
    })

    const fixes: BackfillReport['reservationFixes'] = []
    for (const level of levels) {
      const after = expected.get(level.variantId) ?? 0
      if (level.reserved === after) continue
      const delta = after - level.reserved
      fixes.push({
        variantId: level.variantId,
        before: level.reserved,
        after,
        delta,
      })
      if (dryRun) continue
      await this.prisma.$transaction(async (tx) => {
        await tx.inventoryMovement.create({
          data: {
            tenantId,
            variantId: level.variantId,
            warehouseId: wh.id,
            type: InventoryMovementType.ADJUST,
            qty: 0,
            ...reasonWithCode(`reconcile_reserved:${level.reserved}→${after}`),
          },
        })
        await tx.inventoryLevel.update({
          where: { id: level.id },
          data: { reserved: after },
        })
      })
    }
    return fixes
  }

  /** Réécrit variantId dans Order.lines après merge duplicate. */
  async rewriteVariantIdsInOrders(
    tenantId: string,
    rewrite: Map<string, string>,
  ): Promise<number> {
    if (!rewrite.size) return 0
    const report = await this.backfillOrderLineMappings(tenantId, {
      dryRun: false,
      variantRewrite: rewrite,
      reconcileReservations: true,
    })
    return report.variantIdRewrites
  }
}
