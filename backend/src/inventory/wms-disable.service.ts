import { ForbiddenException, Injectable, Logger, Optional } from '@nestjs/common'
import { AuditSource, MembershipRole, Prisma } from '@prisma/client'

import { ActivityLogService } from '../activity/activity-log.service'
import { apiMessage } from '../common/api-text'
import { storedReason } from '../common/stored-reason'
import { TenantMetaCacheService } from '../common/tenant/tenant-meta-cache.service'
import { PrismaService } from '../prisma/prisma.service'
import { StockLayerService } from './stock-layer.service'
import { StockService } from './stock.service'
import { wmsDisablePreview } from './wms-disable-preview'
import { WmsLocationService } from './wms-location.service'

/**
 * ON → OFF for « Emplacements (zones & casiers) »: every bin (and RECV-IN) hands its stock to
 * STOCK-GENERAL, FIFO layers follow, open putaway / pick tasks are closed — all in ONE transaction,
 * together with the setting itself.
 */
@Injectable()
export class WmsDisableService {
  private readonly logger = new Logger(WmsDisableService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly locations: WmsLocationService,
    private readonly stock: StockService,
    private readonly stockLayers: StockLayerService,
    private readonly metaCache: TenantMetaCacheService,
    @Optional() private readonly activity?: ActivityLogService,
  ) {}

  private assertManage(role?: MembershipRole | null) {
    if (role === MembershipRole.AGENT) throw new ForbiddenException(apiMessage('inventory.ownerAdminOnly'))
  }

  preview(tenantId: string, role?: MembershipRole | null) {
    this.assertManage(role)
    return wmsDisablePreview(this.prisma, tenantId)
  }

  async apply(args: { tenantId: string; role?: MembershipRole | null; actorUserId?: string | null }) {
    this.assertManage(args.role)
    const { tenantId } = args
    const before = await this.prisma.tenantInventorySettings.findUnique({ where: { tenantId } })
    if (before && !before.wmsEnabled) {
      return { moved: { locations: 0, variants: 0, units: 0 }, closedPutawayTasks: 0, closedPickTasks: 0, closedPickWaves: 0 }
    }

    // Seeding is idempotent and cheap; keep it out of the transaction.
    const warehouses = await this.prisma.warehouse.findMany({
      where: { tenantId, kind: 'INTERNAL' },
      select: { id: true },
    })
    const target = new Map<string, string>()
    for (const w of warehouses) target.set(w.id, await this.locations.defaultLocationId(tenantId, w.id))

    const result = await this.prisma.$transaction(
      async (tx) => {
        const preview = await wmsDisablePreview(tx, tenantId)
        const reason = storedReason('wmsOffConsolidate')

        for (const wh of preview.warehouses) {
          const toLocationId = target.get(wh.id)
          if (!toLocationId) continue
          const sources = wh.locations.map((l) => l.id)

          // History first (needs the quantities before they are zeroed): one MOVE per variant × bin.
          await tx.$executeRaw`
            INSERT INTO "InventoryMovement" (
              id, "tenantId", "variantId", "warehouseId", "locationFromId", "locationToId",
              type, qty, reason, "reasonCode", "reasonParams", "actorUserId", "createdAt"
            )
            SELECT 'im_' || md5(random()::text || clock_timestamp()::text || il.id),
                   ${tenantId}, il."variantId", il."warehouseId", il."locationId", ${toLocationId},
                   'MOVE'::"InventoryMovementType", il."onHand", ${reason.reason}, ${reason.reasonCode},
                   NULL, ${args.actorUserId ?? null}, CURRENT_TIMESTAMP
            FROM "InventoryLevel" il
            WHERE il."locationId" IN (${Prisma.join(sources)}) AND il."onHand" > 0
          `

          // All compartments land on the default level (created when missing).
          await tx.$executeRaw`
            INSERT INTO "InventoryLevel" (
              id, "variantId", "warehouseId", "locationId",
              "onHand", "reserved", "qualityControl", "damaged", "safetyStock", "incoming",
              "reorderPoint", "updatedAt"
            )
            SELECT 'il_' || md5(random()::text || clock_timestamp()::text || il."variantId"),
                   il."variantId", ${wh.id}, ${toLocationId},
                   SUM(il."onHand"), SUM(il."reserved"), SUM(il."qualityControl"), SUM(il."damaged"),
                   SUM(il."safetyStock"), SUM(il."incoming"), MAX(il."reorderPoint"), CURRENT_TIMESTAMP
            FROM "InventoryLevel" il
            WHERE il."locationId" IN (${Prisma.join(sources)})
            GROUP BY il."variantId"
            ON CONFLICT ("variantId", "locationId") DO UPDATE SET
              "onHand" = "InventoryLevel"."onHand" + EXCLUDED."onHand",
              "reserved" = "InventoryLevel"."reserved" + EXCLUDED."reserved",
              "qualityControl" = "InventoryLevel"."qualityControl" + EXCLUDED."qualityControl",
              "damaged" = "InventoryLevel"."damaged" + EXCLUDED."damaged",
              "safetyStock" = "InventoryLevel"."safetyStock" + EXCLUDED."safetyStock",
              "incoming" = "InventoryLevel"."incoming" + EXCLUDED."incoming",
              "reorderPoint" = GREATEST("InventoryLevel"."reorderPoint", EXCLUDED."reorderPoint"),
              "updatedAt" = CURRENT_TIMESTAMP
          `
          await tx.$executeRaw`
            UPDATE "InventoryLevel"
            SET "onHand" = 0, "reserved" = 0, "qualityControl" = 0, "damaged" = 0,
                "safetyStock" = 0, "incoming" = 0, "updatedAt" = CURRENT_TIMESTAMP
            WHERE "locationId" IN (${Prisma.join(sources)})
          `
          // FIFO layers follow their units.
          await tx.$executeRaw`
            UPDATE "StockLayer" SET "locationId" = ${toLocationId}, "updatedAt" = CURRENT_TIMESTAMP
            WHERE "locationId" IN (${Prisma.join(sources)})
          `
        }

        // Open pick tasks: units already picked go back from STAGING-OUT, then the task is closed.
        const openPicks = await tx.pickTask.findMany({
          where: { tenantId, status: { in: ['OPEN', 'IN_PROGRESS', 'SHORT'] } },
          select: { id: true, warehouseId: true, orderId: true, lines: { select: { id: true, variantId: true, qtyPicked: true } } },
        })
        for (const task of openPicks) {
          const toLocationId = target.get(task.warehouseId)
          const staging = await tx.warehouseLocation.findUnique({
            where: { warehouseId_code: { warehouseId: task.warehouseId, code: 'STAGING-OUT' } },
            select: { id: true },
          })
          if (!toLocationId || !staging) continue
          for (const line of task.lines) {
            if (line.qtyPicked <= 0) continue
            await this.stock.applyLocationMove(tx, {
              variantId: line.variantId,
              warehouseId: task.warehouseId,
              fromLocationId: staging.id,
              toLocationId,
              qty: line.qtyPicked,
              check: 'physical',
            })
            await this.stockLayers.splitMove(tx, {
              tenantId,
              variantId: line.variantId,
              fromLocationId: staging.id,
              toLocationId,
              toWarehouseId: task.warehouseId,
              qty: line.qtyPicked,
            })
            await tx.inventoryMovement.create({
              data: {
                tenantId,
                variantId: line.variantId,
                warehouseId: task.warehouseId,
                locationFromId: staging.id,
                locationToId: toLocationId,
                type: 'MOVE',
                qty: line.qtyPicked,
                orderId: task.orderId,
                ...storedReason('shortPickReturn'),
                actorUserId: args.actorUserId ?? null,
              },
            })
          }
        }
        const closedPicks = await tx.pickTask.updateMany({
          where: { tenantId, status: { in: ['OPEN', 'IN_PROGRESS', 'SHORT'] } },
          data: { status: 'CANCELLED', completedAt: new Date() },
        })
        const closedWaves = await tx.pickWave.updateMany({
          where: { tenantId, status: { in: ['OPEN', 'PICKING', 'SORTING'] } },
          data: { status: 'CANCELLED', completedAt: new Date() },
        })
        const closedPutaway = await tx.putawayTask.updateMany({
          where: { tenantId, status: { in: ['OPEN', 'IN_PROGRESS'] } },
          data: { status: 'CANCELLED', completedAt: new Date() },
        })

        await tx.tenantInventorySettings.upsert({
          where: { tenantId },
          create: { tenantId, wmsEnabled: false },
          update: { wmsEnabled: false },
        })
        return { preview, closedPicks: closedPicks.count, closedWaves: closedWaves.count, closedPutaway: closedPutaway.count }
      },
      { timeout: 60_000, maxWait: 15_000 },
    )

    this.metaCache.invalidatePrefix(TenantMetaCacheService.settingsKey(tenantId))
    if (this.activity) {
      try {
        await this.activity.append(this.prisma, {
          tenantId,
          actorUserId: args.actorUserId ?? null,
          actorRole: args.role ?? null,
          action: 'settings.inventory.updated',
          entityType: 'TenantInventorySettings',
          entityId: tenantId,
          summaryParams: { fields: 'wmsEnabled' },
          description: `WMS off: ${result.preview.totals.units} unit(s) moved to STOCK-GENERAL`,
          changes: { wmsEnabled: { before: true, after: false } },
          source: AuditSource.WEB,
          metadata: {
            module: 'inventory',
            movedLocations: result.preview.totals.locations,
            movedUnits: result.preview.totals.units,
            closedPickTasks: result.closedPicks,
            closedPutawayTasks: result.closedPutaway,
          },
        })
      } catch (err) {
        this.logger.error(`wms disable audit failed: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    return {
      moved: result.preview.totals,
      closedPutawayTasks: result.closedPutaway,
      closedPickTasks: result.closedPicks,
      closedPickWaves: result.closedWaves,
    }
  }
}
