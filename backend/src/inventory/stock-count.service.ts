import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { storedReason } from '../common/stored-reason'
import { PrismaService } from '../prisma/prisma.service'
import { InventorySettingsService } from './inventory-settings.service'
import { StockService } from './stock.service'
import { WmsLocationService } from './wms-location.service'
import { PREPACK_LOCATION_CODE, STAGING_LOCATION_CODE, WmsPrepackService } from './wms-prepack.service'

type Tx = Prisma.TransactionClient

export const STOCK_COUNT_MOTIVES = ['inventory', 'breakage', 'loss', 'correction'] as const
export type StockCountMotive = (typeof STOCK_COUNT_MOTIVES)[number]

const MOTIVE_REASON = {
  inventory: 'stockCount',
  breakage: 'stockCountBreakage',
  loss: 'stockCountLoss',
  correction: 'stockCountCorrection',
} as const satisfies Record<StockCountMotive, string>

export type StockCountInput = {
  warehouseId: string
  variantId: string
  /** Loose units physically counted on each shelf location (damaged / QC units included). */
  locations?: Array<{ locationId: string; counted: number }>
  /** Ready bags counted per format of the product (Unité, Pack ×2, …). */
  bags?: Array<{ templateId: string; counted: number }>
  motive?: StockCountMotive
}

/**
 * « Compter » : the person counts what is physically there (loose units per shelf location + ready bags per format),
 * the system writes the differences as ADJUST movements. Never touches STAGING-OUT (bags scanned for orders) nor the
 * « Chez … » locations (open dotations): those move only through their own flows.
 */
@Injectable()
export class StockCountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
    private readonly locations: WmsLocationService,
    private readonly inventorySettings: InventorySettingsService,
    private readonly prepack: WmsPrepackService,
  ) {}

  private async assertTarget(tenantId: string, warehouseId: string, variantId: string) {
    const [wh, variant] = await Promise.all([
      this.prisma.warehouse.findFirst({ where: { id: warehouseId, tenantId, archivedAt: null } }),
      this.prisma.variant.findFirst({
        where: { id: variantId, tenantId },
        select: { id: true, sku: true, title: true, isQuantityOffer: true, product: { select: { title: true } } },
      }),
    ])
    if (!wh) throw new NotFoundException(apiMessage('inventory.warehouseNotFound'))
    if (wh.stockLocked) throw new BadRequestException(apiMessage('inventory.shipperManagedStock'))
    if (!variant) throw new NotFoundException(apiMessage('inventory.variantNotFound'))
    if (variant.isQuantityOffer) {
      throw new BadRequestException(apiMessage('inventory.offerHasNoStock', { title: variant.title || variant.id }))
    }
    return { wh, variant }
  }

  /** What the count dialog shows: countable locations with their current units, bag formats, what is out of reach. */
  async sheet(tenantId: string, warehouseId: string, variantId: string) {
    const { wh, variant } = await this.assertTarget(tenantId, warehouseId, variantId)
    const defaultLoc = await this.locations.ensureDefaultLocation(tenantId, wh.id)
    const levels = await this.prisma.inventoryLevel.findMany({
      where: { warehouseId: wh.id, variantId },
      include: { location: { select: { id: true, code: true, heldByUserId: true, active: true } } },
    })
    let staging = 0
    let withPacker = 0
    const rows = new Map<string, { locationId: string; code: string; onHand: number; qualityControl: number; damaged: number }>()
    for (const l of levels) {
      if (l.location.heldByUserId) {
        withPacker += l.onHand
        continue
      }
      if (l.location.code === STAGING_LOCATION_CODE) {
        staging += l.onHand
        continue
      }
      if (l.location.code === PREPACK_LOCATION_CODE) continue
      rows.set(l.locationId, {
        locationId: l.locationId,
        code: l.location.code,
        onHand: l.onHand,
        qualityControl: l.qualityControl,
        damaged: l.damaged,
      })
    }
    if (!rows.has(defaultLoc.id)) {
      rows.set(defaultLoc.id, { locationId: defaultLoc.id, code: defaultLoc.code, onHand: 0, qualityControl: 0, damaged: 0 })
    }
    const formats = (await this.prepack.packFormatsView(tenantId, [variantId])).items[0]?.formats ?? []
    const stocks = formats.length
      ? await this.prisma.wmsPrepackStock.findMany({
          where: { tenantId, warehouseId: wh.id, templateId: { in: formats.map((f) => f.templateId) } },
          select: { templateId: true, qtyParcels: true, qtyReserved: true, labelsToRemove: true },
        })
      : []
    const stockOf = new Map(stocks.map((s) => [s.templateId, s]))
    return {
      warehouse: { id: wh.id, name: wh.name },
      variant: { id: variant.id, sku: variant.sku, title: variant.product?.title || variant.title },
      locations: [...rows.values()].sort((a, b) => a.code.localeCompare(b.code)),
      bags: formats.map((f) => {
        const s = stockOf.get(f.templateId)
        return {
          templateId: f.templateId,
          name: f.name,
          size: f.size,
          parcels: s?.qtyParcels ?? 0,
          reserved: s?.qtyReserved ?? 0,
          labelsToRemove: s?.labelsToRemove ?? 0,
        }
      }),
      outOfCount: { staging, withPacker },
    }
  }

  async apply(tenantId: string, actorUserId: string, input: StockCountInput) {
    await this.inventorySettings.assertStockMutationsAllowed(tenantId)
    const { wh } = await this.assertTarget(tenantId, input.warehouseId, input.variantId)
    const motive: StockCountMotive = STOCK_COUNT_MOTIVES.includes(input.motive as StockCountMotive)
      ? (input.motive as StockCountMotive)
      : 'inventory'
    const counted = (input.locations ?? []).map((l) => ({ locationId: String(l.locationId ?? ''), counted: wholeCount(l.counted) }))
    const bagCounts = (input.bags ?? []).map((b) => ({ templateId: String(b.templateId ?? ''), counted: wholeCount(b.counted) }))
    if (!counted.length && !bagCounts.length) throw new BadRequestException(apiMessage('wms.invalidQuantity'))

    const locs = counted.length
      ? await this.prisma.warehouseLocation.findMany({
          where: { id: { in: counted.map((c) => c.locationId) }, tenantId, warehouseId: wh.id },
          select: { id: true, code: true, heldByUserId: true, active: true },
        })
      : []
    const locById = new Map(locs.map((l) => [l.id, l]))
    for (const c of counted) {
      const loc = locById.get(c.locationId)
      if (!loc || !loc.active || loc.heldByUserId || loc.code === STAGING_LOCATION_CODE || loc.code === PREPACK_LOCATION_CODE) {
        throw new BadRequestException(apiMessage('stockCount.badLocation'))
      }
    }
    const templates = bagCounts.length
      ? await this.prisma.wmsPackTemplate.findMany({
          where: { id: { in: bagCounts.map((b) => b.templateId) }, tenantId },
          select: { id: true, name: true, lines: { select: { variantId: true, qty: true } } },
        })
      : []
    const tplById = new Map(templates.map((t) => [t.id, t]))
    for (const b of bagCounts) {
      const tpl = tplById.get(b.templateId)
      // Only the product's own formats: a count never changes another product's stock.
      if (!tpl || tpl.lines.length !== 1 || tpl.lines[0]!.variantId !== input.variantId) {
        throw new BadRequestException(apiMessage('prepack.templateNotFound'))
      }
    }
    const prepackLoc = bagCounts.length ? await this.prepack.prepackLocation(tenantId, wh.id) : null

    const changes: Array<{ kind: 'location' | 'bags'; ref: string; before: number; after: number }> = []
    await this.prisma.$transaction(
      async (tx) => {
        for (const c of counted) {
          const loc = locById.get(c.locationId)!
          const level = await this.stock.lockLevelAtLocation(tx, input.variantId, loc.id, wh.id)
          if (c.counted < level.qualityControl + level.damaged) {
            throw new BadRequestException(
              apiMessage('stockCount.belowBlocked', { location: loc.code, blocked: level.qualityControl + level.damaged }),
            )
          }
          const delta = c.counted - level.onHand
          if (!delta) continue
          const reason = storedReason(MOTIVE_REASON[motive], { location: loc.code, before: level.onHand, after: c.counted })
          await this.stock.adjustAtLocation(tx, {
            tenantId,
            warehouseId: wh.id,
            variantId: input.variantId,
            locationId: loc.id,
            delta,
            reason,
            actorUserId,
            sourceRef: 'count',
          })
          changes.push({ kind: 'location', ref: loc.code, before: level.onHand, after: c.counted })
        }
        for (const b of bagCounts) {
          const tpl = tplById.get(b.templateId)!
          const size = tpl.lines[0]!.qty
          const rows = await tx.$queryRaw<Array<{ qtyParcels: number; qtyReserved: number; labelsToRemove: number }>>`
            SELECT "qtyParcels", "qtyReserved", "labelsToRemove" FROM "WmsPrepackStock"
            WHERE "warehouseId" = ${wh.id} AND "templateId" = ${tpl.id}
            FOR UPDATE
          `
          const cur = rows[0] ?? { qtyParcels: 0, qtyReserved: 0, labelsToRemove: 0 }
          if (b.counted < cur.qtyReserved) {
            throw new BadRequestException(apiMessage('stockCount.bagsBelowReserved', { name: tpl.name, reserved: cur.qtyReserved }))
          }
          const diff = b.counted - cur.qtyParcels
          if (!diff) continue
          const reason = storedReason(MOTIVE_REASON[motive], { location: tpl.name, before: cur.qtyParcels, after: b.counted })
          await this.stock.adjustAtLocation(tx, {
            tenantId,
            warehouseId: wh.id,
            variantId: input.variantId,
            locationId: prepackLoc!.id,
            delta: diff * size,
            reason,
            actorUserId,
            sourceRef: 'count',
          })
          await tx.$executeRaw`
            INSERT INTO "WmsPrepackStock" (id, "tenantId", "warehouseId", "templateId", "qtyParcels", "updatedAt")
            VALUES (${`ps_${wh.id.slice(-8)}_${tpl.id}`}, ${tenantId}, ${wh.id}, ${tpl.id}, ${b.counted}::int, CURRENT_TIMESTAMP)
            ON CONFLICT ("warehouseId", "templateId")
            DO UPDATE SET "qtyParcels" = ${b.counted}::int,
                          "labelsToRemove" = LEAST("WmsPrepackStock"."labelsToRemove", ${b.counted}::int),
                          "updatedAt" = CURRENT_TIMESTAMP
          `
          await tx.wmsPrepackBatch.create({
            data: {
              tenantId,
              warehouseId: wh.id,
              templateId: tpl.id,
              kind: 'COUNT',
              parcels: diff,
              actorUserId,
              note: `count:${cur.qtyParcels}->${b.counted}`,
            },
          })
          changes.push({ kind: 'bags', ref: tpl.name, before: cur.qtyParcels, after: b.counted })
        }
      },
      { timeout: 30_000, maxWait: 15_000 },
    )
    if (changes.length) {
      this.prepack.notify(tenantId, wh.id)
      this.stock.scheduleVariantPushes(tenantId, [input.variantId])
      if (changes.some((c) => c.after > c.before)) {
        await this.stock.promoteAwaitingStockFifo(tenantId).catch(() => undefined)
      }
    }
    return { changes }
  }
}

function wholeCount(v: unknown): number {
  const n = Math.trunc(Number(v))
  if (!Number.isFinite(n) || n < 0) throw new BadRequestException(apiMessage('wms.invalidQuantity'))
  return n
}
