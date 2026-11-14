import { BadRequestException, Injectable } from '@nestjs/common'
import {
  Prisma,
  StockLayerSourceType,
  type StockLayer,
  type WmsIssueRule,
} from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'

type Tx = Prisma.TransactionClient

export type LayerConsumeSlice = {
  layerId: string
  qty: number
  receivedAt: Date
  unitCost: Prisma.Decimal | null
  batchNumber: string | null
  expiryDate: Date | null
  sourceType: StockLayerSourceType
  sourceRef: string | null
}

export type PickAllocation = {
  locationId: string
  locationCode: string
  sortOrder: number
  qty: number
  oldestReceivedAt: Date
}

/**
 * Couches FIFO (Phase 2) / FEFO (Phase 5) — invariant :
 * sum(qtyRemaining) par (variant, location) == InventoryLevel.onHand.
 */
@Injectable()
export class StockLayerService {
  constructor(private readonly prisma: PrismaService) {}

  async createInbound(
    tx: Tx,
    args: {
      tenantId: string
      variantId: string
      warehouseId: string
      locationId: string
      qty: number
      sourceType: StockLayerSourceType
      sourceRef?: string | null
      unitCost?: number | null
      receivedAt?: Date
      batchNumber?: string | null
      expiryDate?: Date | null
    },
  ): Promise<StockLayer | null> {
    const qty = Math.trunc(args.qty)
    if (qty <= 0) return null
    return tx.stockLayer.create({
      data: {
        tenantId: args.tenantId,
        variantId: args.variantId,
        warehouseId: args.warehouseId,
        locationId: args.locationId,
        receivedAt: args.receivedAt ?? new Date(),
        sourceType: args.sourceType,
        sourceRef: args.sourceRef ?? null,
        qtyReceived: qty,
        qtyRemaining: qty,
        unitCost: args.unitCost ?? null,
        batchNumber: args.batchNumber ?? null,
        expiryDate: args.expiryDate ?? null,
      },
    })
  }

  /**
   * Consomme les couches les plus anciennes d’un emplacement (FIFO)
   * ou les plus proches de la péremption (FEFO, Phase 5).
   */
  async consumeAtLocation(
    tx: Tx,
    args: {
      tenantId: string
      variantId: string
      locationId: string
      qty: number
      issueRule?: WmsIssueRule
    },
  ): Promise<LayerConsumeSlice[]> {
    const need = Math.trunc(args.qty)
    if (need <= 0) return []
    const orderBy =
      args.issueRule === 'FEFO'
        ? [{ expiryDate: 'asc' as const }, { receivedAt: 'asc' as const }, { id: 'asc' as const }]
        : [{ receivedAt: 'asc' as const }, { id: 'asc' as const }]

    const layers = await tx.stockLayer.findMany({
      where: {
        tenantId: args.tenantId,
        variantId: args.variantId,
        locationId: args.locationId,
        qtyRemaining: { gt: 0 },
      },
      orderBy,
    })

    let remaining = need
    const slices: LayerConsumeSlice[] = []
    const updates: Array<{ id: string; qtyRemaining: number }> = []
    for (const layer of layers) {
      if (remaining <= 0) break
      const take = Math.min(layer.qtyRemaining, remaining)
      updates.push({ id: layer.id, qtyRemaining: layer.qtyRemaining - take })
      slices.push({
        layerId: layer.id,
        qty: take,
        receivedAt: layer.receivedAt,
        unitCost: layer.unitCost,
        batchNumber: layer.batchNumber,
        expiryDate: layer.expiryDate,
        sourceType: layer.sourceType,
        sourceRef: layer.sourceRef,
      })
      remaining -= take
    }
    await this.setRemaining(tx, updates)

    if (remaining > 0) {
      // Données pré-FIFO / drift : couche MIGRATION synthétique consommée immédiatement
      const synth = await tx.stockLayer.create({
        data: {
          tenantId: args.tenantId,
          variantId: args.variantId,
          warehouseId:
            (
              await tx.warehouseLocation.findFirst({
                where: { id: args.locationId },
                select: { warehouseId: true },
              })
            )?.warehouseId ?? '',
          locationId: args.locationId,
          receivedAt: new Date(),
          sourceType: StockLayerSourceType.MIGRATION,
          sourceRef: 'consume-deficit',
          qtyReceived: remaining,
          qtyRemaining: 0,
        },
      })
      slices.push({
        layerId: synth.id,
        qty: remaining,
        receivedAt: synth.receivedAt,
        unitCost: null,
        batchNumber: null,
        expiryDate: null,
        sourceType: StockLayerSourceType.MIGRATION,
        sourceRef: 'consume-deficit',
      })
    }
    return slices
  }

  /** MOVE / transfert : consomme à la source, recrée à la dest en préservant receivedAt. */
  async splitMove(
    tx: Tx,
    args: {
      tenantId: string
      variantId: string
      fromLocationId: string
      toLocationId: string
      toWarehouseId: string
      qty: number
      issueRule?: WmsIssueRule
    },
  ) {
    const slices = await this.consumeAtLocation(tx, {
      tenantId: args.tenantId,
      variantId: args.variantId,
      locationId: args.fromLocationId,
      qty: args.qty,
      issueRule: args.issueRule,
    })
    const data = slices
      .filter((s) => Math.trunc(s.qty) > 0)
      .map((s): Prisma.StockLayerCreateManyInput => {
        const deficit =
          s.sourceRef === 'consume-deficit' && s.sourceType === StockLayerSourceType.MIGRATION
        return {
          tenantId: args.tenantId,
          variantId: args.variantId,
          warehouseId: args.toWarehouseId,
          locationId: args.toLocationId,
          receivedAt: s.receivedAt,
          sourceType: deficit ? StockLayerSourceType.MIGRATION : s.sourceType,
          sourceRef: deficit ? 'move-deficit' : s.sourceRef,
          qtyReceived: Math.trunc(s.qty),
          qtyRemaining: Math.trunc(s.qty),
          unitCost: deficit ? null : s.unitCost,
          batchNumber: deficit ? null : s.batchNumber,
          expiryDate: deficit ? null : s.expiryDate,
        }
      })
    if (data.length) await tx.stockLayer.createMany({ data })
    return slices
  }

  /** One statement for every consumed layer (a pick may span several receipts). */
  private async setRemaining(tx: Tx, updates: Array<{ id: string; qtyRemaining: number }>) {
    if (updates.length === 0) return
    if (updates.length === 1) {
      await tx.stockLayer.update({
        where: { id: updates[0]!.id },
        data: { qtyRemaining: updates[0]!.qtyRemaining },
      })
      return
    }
    const rows = Prisma.join(updates.map((u) => Prisma.sql`(${u.id}::text, ${u.qtyRemaining}::int)`))
    await tx.$executeRaw`
      UPDATE "StockLayer" AS s
      SET "qtyRemaining" = v.qty, "updatedAt" = CURRENT_TIMESTAMP
      FROM (VALUES ${rows}) AS v(id, qty)
      WHERE s.id = v.id
    `
  }

  /**
   * Alloue une qty à préparer : emplacements détenant les couches les plus
   * anciennes d’abord, puis chemin de picking (sortOrder).
   */
  async allocateFifoLocations(
    db: Tx | PrismaService,
    args: {
      tenantId: string
      warehouseId: string
      variantId: string
      qty: number
      issueRule?: WmsIssueRule
    },
  ): Promise<PickAllocation[]> {
    const need = Math.trunc(args.qty)
    if (need <= 0) return []

    const layers = await db.stockLayer.findMany({
      where: {
        tenantId: args.tenantId,
        warehouseId: args.warehouseId,
        variantId: args.variantId,
        qtyRemaining: { gt: 0 },
        location: { pickable: true, active: true },
      },
      include: {
        location: { select: { id: true, code: true, sortOrder: true } },
      },
      orderBy:
        args.issueRule === 'FEFO'
          ? [{ expiryDate: 'asc' }, { receivedAt: 'asc' }, { id: 'asc' }]
          : [{ receivedAt: 'asc' }, { id: 'asc' }],
    })

    // Agrège par emplacement en respectant l’ordre FIFO des couches
    const byLoc = new Map<
      string,
      { code: string; sortOrder: number; qty: number; oldest: Date }
    >()
    let remaining = need
    for (const layer of layers) {
      if (remaining <= 0) break
      const take = Math.min(layer.qtyRemaining, remaining)
      const cur = byLoc.get(layer.locationId)
      if (cur) {
        cur.qty += take
      } else {
        byLoc.set(layer.locationId, {
          code: layer.location.code,
          sortOrder: layer.location.sortOrder,
          qty: take,
          oldest: layer.receivedAt,
        })
      }
      remaining -= take
    }

    if (remaining > 0) {
      throw new BadRequestException(
        apiMessage('wms.fifoLayersShort', { remaining }),
      )
    }

    return [...byLoc.entries()]
      .map(([locationId, v]) => ({
        locationId,
        locationCode: v.code,
        sortOrder: v.sortOrder,
        qty: v.qty,
        oldestReceivedAt: v.oldest,
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.locationCode.localeCompare(b.locationCode))
  }

  /** Drift couches vs onHand (pour cron / dry-run). */
  async findDrifts(limit = 50) {
    return this.prisma.$queryRaw<
      Array<{
        tenantId: string
        variantId: string
        locationId: string
        onHand: number
        layerSum: number
      }>
    >`
      SELECT wh."tenantId" AS "tenantId",
             il."variantId", il."locationId", il."onHand",
             COALESCE(SUM(sl."qtyRemaining"), 0)::int AS "layerSum"
      FROM "InventoryLevel" il
      JOIN "Warehouse" wh ON wh.id = il."warehouseId"
      LEFT JOIN "StockLayer" sl
        ON sl."variantId" = il."variantId" AND sl."locationId" = il."locationId"
      GROUP BY wh."tenantId", il."variantId", il."locationId", il."onHand"
      HAVING il."onHand" <> COALESCE(SUM(sl."qtyRemaining"), 0)
      LIMIT ${limit}
    `
  }
}
