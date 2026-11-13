import { Injectable } from '@nestjs/common'
import { Prisma, WarehouseZoneType, type WarehouseLocation } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'

type Tx = Prisma.TransactionClient

const ZONE_DEFAULTS: Array<{ type: WarehouseZoneType; name: string; sortOrder: number }> = [
  { type: 'RECEIVING', name: 'Réception', sortOrder: 10 },
  { type: 'QUALITY_CHECK', name: 'Contrôle qualité', sortOrder: 15 },
  { type: 'STORAGE', name: 'Stockage', sortOrder: 20 },
  { type: 'PICKING', name: 'Picking', sortOrder: 25 },
  { type: 'STAGING', name: 'Préparation', sortOrder: 30 },
  { type: 'PACKING', name: 'Colisage', sortOrder: 35 },
  { type: 'SHIPPING', name: 'Expédition', sortOrder: 40 },
  { type: 'RETURNS_QC', name: 'Retours / QC', sortOrder: 50 },
  { type: 'QUARANTINE', name: 'Quarantaine', sortOrder: 55 },
  { type: 'SCRAP', name: 'Rebut', sortOrder: 60 },
]

/**
 * Emplacements WMS : zones défaut + STOCK-GENERAL.
 * Les ops stock warehouse-level ciblent l’emplacement défaut tant que
 * le picking Phase 2 n’alloue pas autrement.
 */
@Injectable()
export class WmsLocationService {
  constructor(private readonly prisma: PrismaService) {}

  async ensureZonesForWarehouse(
    tenantId: string,
    warehouseId: string,
    db: Tx | PrismaService = this.prisma,
  ) {
    const existing = await db.warehouseZone.findMany({
      where: { warehouseId },
      select: { type: true },
    })
    const present = new Set(existing.map((z) => z.type))
    for (const z of ZONE_DEFAULTS) {
      if (present.has(z.type)) continue
      await db.warehouseZone.upsert({
        where: { warehouseId_type: { warehouseId, type: z.type } },
        create: {
          tenantId,
          warehouseId,
          type: z.type,
          name: z.name,
          sortOrder: z.sortOrder,
        },
        update: {},
      })
    }
  }

  async ensureDefaultLocation(
    tenantId: string,
    warehouseId: string,
    db: Tx | PrismaService = this.prisma,
  ): Promise<WarehouseLocation> {
    await this.ensureZonesForWarehouse(tenantId, warehouseId, db)
    const existing = await db.warehouseLocation.findUnique({
      where: { warehouseId_code: { warehouseId, code: 'STOCK-GENERAL' } },
    })
    if (existing) return existing
    const storage = await db.warehouseZone.findUnique({
      where: { warehouseId_type: { warehouseId, type: 'STORAGE' } },
    })
    if (!storage) throw new Error(`Zone STORAGE manquante pour WH ${warehouseId}`)
    return db.warehouseLocation.create({
      data: {
        tenantId,
        warehouseId,
        zoneId: storage.id,
        code: 'STOCK-GENERAL',
        barcode: `LOC-${warehouseId.slice(-8).toUpperCase()}`,
        pickable: true,
        active: true,
        sortOrder: 0,
        isDefault: true,
      },
    })
  }

  async defaultLocationId(
    tenantId: string,
    warehouseId: string,
    db: Tx | PrismaService = this.prisma,
  ): Promise<string> {
    const loc = await this.ensureDefaultLocation(tenantId, warehouseId, db)
    return loc.id
  }

  /** Emplacement zone Réception (RECV-IN) pour rangement. */
  async ensureReceivingLocation(
    tenantId: string,
    warehouseId: string,
    db: Tx | PrismaService = this.prisma,
  ) {
    await this.ensureZonesForWarehouse(tenantId, warehouseId, db)
    const existing = await db.warehouseLocation.findUnique({
      where: { warehouseId_code: { warehouseId, code: 'RECV-IN' } },
    })
    if (existing) return existing
    const zone = await db.warehouseZone.findUnique({
      where: { warehouseId_type: { warehouseId, type: 'RECEIVING' } },
    })
    if (!zone) throw new Error(`Zone RECEIVING manquante pour WH ${warehouseId}`)
    return db.warehouseLocation.create({
      data: {
        tenantId,
        warehouseId,
        zoneId: zone.id,
        code: 'RECV-IN',
        barcode: `LOC-RECV-${warehouseId.slice(-6).toUpperCase()}`,
        pickable: false,
        active: true,
        sortOrder: 0,
        isDefault: false,
      },
    })
  }

  async receivingLocationId(
    tenantId: string,
    warehouseId: string,
    db: Tx | PrismaService = this.prisma,
  ): Promise<string> {
    const loc = await this.ensureReceivingLocation(tenantId, warehouseId, db)
    return loc.id
  }

  /** Agrégat compartiments sur tous les emplacements d’un entrepôt. */
  async sumLevelsForWarehouse(
    variantId: string,
    warehouseId: string,
    db: Tx | PrismaService = this.prisma,
  ) {
    const rows = await db.inventoryLevel.findMany({
      where: { variantId, warehouseId },
    })
    return rows.reduce(
      (acc, r) => ({
        onHand: acc.onHand + r.onHand,
        reserved: acc.reserved + r.reserved,
        qualityControl: acc.qualityControl + r.qualityControl,
        damaged: acc.damaged + r.damaged,
        safetyStock: acc.safetyStock + r.safetyStock,
        incoming: acc.incoming + r.incoming,
        reorderPoint: Math.max(acc.reorderPoint, r.reorderPoint),
      }),
      {
        onHand: 0,
        reserved: 0,
        qualityControl: 0,
        damaged: 0,
        safetyStock: 0,
        incoming: 0,
        reorderPoint: 0,
      },
    )
  }
}
