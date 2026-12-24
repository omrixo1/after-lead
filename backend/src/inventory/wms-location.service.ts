import { Injectable, Logger } from '@nestjs/common'
import { Prisma, WarehouseZoneType, type PrismaClient, type WarehouseLocation } from '@prisma/client'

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
  { type: 'RETURNS_QC', name: 'Retours / contrôle qualité', sortOrder: 50 },
  { type: 'QUARANTINE', name: 'Quarantaine', sortOrder: 55 },
  { type: 'SCRAP', name: 'Rebut', sortOrder: 60 },
]

const DEFAULT_LOCATION_CODE = 'STOCK-GENERAL'
const RECEIVING_LOCATION_CODE = 'RECV-IN'
export const DAMAGED_LOCATION_CODE = 'ENDOMMAGE'

function defaultLocationData(warehouseId: string) {
  return {
    code: DEFAULT_LOCATION_CODE,
    barcode: `LOC-${warehouseId.slice(-8).toUpperCase()}`,
    pickable: true,
    active: true,
    sortOrder: 0,
    isDefault: true,
  }
}

function receivingLocationData(warehouseId: string) {
  return {
    code: RECEIVING_LOCATION_CODE,
    barcode: `LOC-RECV-${warehouseId.slice(-6).toUpperCase()}`,
    pickable: false,
    active: true,
    sortOrder: 0,
    isDefault: false,
  }
}

/**
 * New warehouse: default zones + STOCK-GENERAL + RECV-IN. Non-internal warehouses
 * (provider-managed) only get STORAGE + STOCK-GENERAL, like the backfill migration.
 */
export async function seedWarehouseLocations(
  db: Tx | PrismaClient,
  tenantId: string,
  warehouseId: string,
  opts: { internal?: boolean } = {},
) {
  const internal = opts.internal ?? true
  const zones = internal ? ZONE_DEFAULTS : ZONE_DEFAULTS.filter((z) => z.type === 'STORAGE')
  await db.warehouseZone.createMany({
    data: zones.map((z) => ({ tenantId, warehouseId, type: z.type, name: z.name, sortOrder: z.sortOrder })),
    skipDuplicates: true,
  })
  const rows = await db.warehouseZone.findMany({
    where: { warehouseId, type: { in: ['STORAGE', 'RECEIVING'] } },
    select: { id: true, type: true },
  })
  const zoneId = (type: WarehouseZoneType) => rows.find((z) => z.type === type)?.id
  const storage = zoneId('STORAGE')
  const receiving = zoneId('RECEIVING')
  if (!storage || (internal && !receiving)) throw new Error(`Zones défaut manquantes pour WH ${warehouseId}`)
  await db.warehouseLocation.createMany({
    data: [
      { tenantId, warehouseId, ...defaultLocationData(warehouseId), zoneId: storage },
      ...(internal && receiving
        ? [{ tenantId, warehouseId, ...receivingLocationData(warehouseId), zoneId: receiving }]
        : []),
    ],
    skipDuplicates: true,
  })
}

/**
 * Emplacements WMS : zones défaut + STOCK-GENERAL.
 * Les ops stock warehouse-level ciblent l’emplacement défaut tant que
 * le picking Phase 2 n’alloue pas autrement.
 */
@Injectable()
export class WmsLocationService {
  private readonly logger = new Logger(WmsLocationService.name)

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Default zones in one statement (existing ones untouched). Setup/admin paths only:
   * warehouses are seeded at creation (`seedWarehouse`) and by migration.
   */
  async ensureZonesForWarehouse(
    tenantId: string,
    warehouseId: string,
    db: Tx | PrismaService = this.prisma,
  ) {
    await db.warehouseZone.createMany({
      data: ZONE_DEFAULTS.map((z) => ({
        tenantId,
        warehouseId,
        type: z.type,
        name: z.name,
        sortOrder: z.sortOrder,
      })),
      skipDuplicates: true,
    })
  }

  /** New warehouse: default zones + STOCK-GENERAL + RECV-IN. */
  async seedWarehouse(tenantId: string, warehouseId: string, db: Tx | PrismaService = this.prisma) {
    await seedWarehouseLocations(db, tenantId, warehouseId)
  }

  /**
   * Request path: one lookup. Seeds only for a warehouse the backfill missed, on its own
   * connection (idempotent) so the caller's transaction stays short.
   */
  async ensureDefaultLocation(
    tenantId: string,
    warehouseId: string,
    db: Tx | PrismaService = this.prisma,
  ): Promise<WarehouseLocation> {
    const existing = await db.warehouseLocation.findUnique({
      where: { warehouseId_code: { warehouseId, code: DEFAULT_LOCATION_CODE } },
    })
    if (existing) return existing
    this.logger.warn(`seeding unseeded warehouse ${warehouseId} (default location)`)
    await this.seedWarehouse(tenantId, warehouseId, this.prisma)
    return db.warehouseLocation.findUniqueOrThrow({
      where: { warehouseId_code: { warehouseId, code: DEFAULT_LOCATION_CODE } },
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
    const existing = await db.warehouseLocation.findUnique({
      where: { warehouseId_code: { warehouseId, code: RECEIVING_LOCATION_CODE } },
    })
    if (existing) return existing
    this.logger.warn(`seeding unseeded warehouse ${warehouseId} (receiving location)`)
    await this.seedWarehouse(tenantId, warehouseId, this.prisma)
    return db.warehouseLocation.findUniqueOrThrow({
      where: { warehouseId_code: { warehouseId, code: RECEIVING_LOCATION_CODE } },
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

  /** Non-pickable « Endommagé » bin (SCRAP zone). Created on first damaged return. */
  async ensureDamagedLocation(
    tenantId: string,
    warehouseId: string,
    db: Tx | PrismaService = this.prisma,
  ): Promise<WarehouseLocation> {
    const existing = await db.warehouseLocation.findUnique({
      where: { warehouseId_code: { warehouseId, code: DAMAGED_LOCATION_CODE } },
    })
    if (existing) return existing
    await this.ensureZonesForWarehouse(tenantId, warehouseId, db)
    const scrap =
      (await db.warehouseZone.findFirst({
        where: { tenantId, warehouseId, type: 'SCRAP' },
        select: { id: true },
      })) ??
      (await db.warehouseZone.findFirst({
        where: { tenantId, warehouseId, type: 'QUARANTINE' },
        select: { id: true },
      }))
    if (!scrap) {
      return this.ensureDefaultLocation(tenantId, warehouseId, db)
    }
    try {
      return await db.warehouseLocation.create({
        data: {
          tenantId,
          warehouseId,
          zoneId: scrap.id,
          code: DAMAGED_LOCATION_CODE,
          barcode: `LOC-DMG-${warehouseId.slice(-6).toUpperCase()}`,
          pickable: false,
          active: true,
          sortOrder: 90,
          isDefault: false,
        },
      })
    } catch {
      return db.warehouseLocation.findUniqueOrThrow({
        where: { warehouseId_code: { warehouseId, code: DAMAGED_LOCATION_CODE } },
      })
    }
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
