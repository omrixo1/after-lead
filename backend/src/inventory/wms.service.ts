import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import {
  InventoryMovementType,
  Prisma,
  StockLayerSourceType,
  VariantBarcodeKind,
  WarehouseZoneType,
} from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import { StockService } from './stock.service'
import { WmsLocationService } from './wms-location.service'

type Tx = Prisma.TransactionClient

/**
 * WMS Phase 1 : arbre zones/emplacements, bulk create, déplacement, barcodes.
 * Flux doc : Réception → Rangement → Préparation → Colisage → Lot → Expédition.
 */
@Injectable()
export class WmsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly locations: WmsLocationService,
    private readonly stock: StockService,
  ) {}

  async getTree(tenantId: string, warehouseId: string) {
    const wh = await this.prisma.warehouse.findFirst({
      where: { id: warehouseId, tenantId, archivedAt: null },
    })
    if (!wh) throw new NotFoundException('Entrepôt introuvable')
    if (wh.kind !== 'INTERNAL' || wh.stockLocked) {
      throw new BadRequestException('WMS indisponible sur cet entrepôt (miroir / fulfillment)')
    }
    await this.locations.ensureDefaultLocation(tenantId, warehouseId)
    const zones = await this.prisma.warehouseZone.findMany({
      where: { warehouseId, tenantId },
      orderBy: { sortOrder: 'asc' },
      include: {
        locations: {
          where: { active: true },
          orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
        },
      },
    })
    return { warehouse: wh, zones }
  }

  async listLocationStock(tenantId: string, locationId: string) {
    const loc = await this.prisma.warehouseLocation.findFirst({
      where: { id: locationId, tenantId },
      include: { zone: true, warehouse: true },
    })
    if (!loc) throw new NotFoundException('Emplacement introuvable')
    const levels = await this.prisma.inventoryLevel.findMany({
      where: { locationId, onHand: { gt: 0 } },
      include: {
        variant: { select: { id: true, title: true, sku: true, barcode: true, productId: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 500,
    })
    return { location: loc, levels }
  }

  /**
   * Bulk : allée A, racks 01..10, niveaux 1..4 → A-01-1 … A-10-4
   */
  async bulkCreateLocations(
    tenantId: string,
    args: {
      warehouseId: string
      zoneType?: WarehouseZoneType
      aisle: string
      rackFrom: number
      rackTo: number
      levelFrom: number
      levelTo: number
      bin?: string | null
      pickable?: boolean
    },
  ) {
    const wh = await this.prisma.warehouse.findFirst({
      where: { id: args.warehouseId, tenantId, kind: 'INTERNAL', archivedAt: null },
    })
    if (!wh) throw new NotFoundException('Entrepôt introuvable')
    await this.locations.ensureZonesForWarehouse(tenantId, wh.id)
    const zone = await this.prisma.warehouseZone.findUnique({
      where: {
        warehouseId_type: {
          warehouseId: wh.id,
          type: args.zoneType ?? 'STORAGE',
        },
      },
    })
    if (!zone) throw new BadRequestException('Zone introuvable')

    const aisle = args.aisle.trim().toUpperCase()
    if (!aisle) throw new BadRequestException('Allée requise')
    const rackFrom = Math.min(args.rackFrom, args.rackTo)
    const rackTo = Math.max(args.rackFrom, args.rackTo)
    const levelFrom = Math.min(args.levelFrom, args.levelTo)
    const levelTo = Math.max(args.levelFrom, args.levelTo)
    if (rackTo - rackFrom > 50 || levelTo - levelFrom > 20) {
      throw new BadRequestException('Plage trop large')
    }

    const created: string[] = []
    let sortOrder = 1000
    for (let rack = rackFrom; rack <= rackTo; rack++) {
      for (let level = levelFrom; level <= levelTo; level++) {
        const rackPad = String(rack).padStart(2, '0')
        const code = args.bin
          ? `${aisle}-${rackPad}-${level}-${args.bin.trim().toUpperCase()}`
          : `${aisle}-${rackPad}-${level}`
        const row = await this.prisma.warehouseLocation.upsert({
          where: { warehouseId_code: { warehouseId: wh.id, code } },
          create: {
            tenantId,
            warehouseId: wh.id,
            zoneId: zone.id,
            code,
            barcode: `LOC-${code.replace(/[^A-Z0-9]/gi, '')}`,
            pickable: args.pickable !== false,
            active: true,
            sortOrder: sortOrder++,
            isDefault: false,
          },
          update: { active: true, pickable: args.pickable !== false },
        })
        created.push(row.code)
      }
    }
    return { created: created.length, codes: created }
  }

  /**
   * Déplacer du stock entre emplacements (même WH) + couches FIFO (MOVE split).
   */
  async moveStock(args: {
    tenantId: string
    fromLocationId: string
    toLocationId: string
    variantId: string
    qty: number
    actorUserId?: string
  }) {
    const qty = Math.floor(args.qty)
    if (qty <= 0) throw new BadRequestException('Quantité invalide')
    if (args.fromLocationId === args.toLocationId) {
      throw new BadRequestException('Emplacements identiques')
    }

    return this.prisma.$transaction(async (tx) => {
      const [from, to, variant] = await Promise.all([
        tx.warehouseLocation.findFirst({
          where: { id: args.fromLocationId, tenantId: args.tenantId, active: true },
        }),
        tx.warehouseLocation.findFirst({
          where: { id: args.toLocationId, tenantId: args.tenantId, active: true },
        }),
        tx.variant.findFirst({ where: { id: args.variantId, tenantId: args.tenantId } }),
      ])
      if (!from || !to) throw new NotFoundException('Emplacement introuvable')
      if (from.warehouseId !== to.warehouseId) {
        throw new BadRequestException('Déplacement inter-entrepôt : utiliser Transfert')
      }
      if (!variant) throw new NotFoundException('Variante introuvable')

      await this.stock.applyLocationMove(tx, {
        variantId: args.variantId,
        warehouseId: from.warehouseId,
        fromLocationId: from.id,
        toLocationId: to.id,
        qty,
      })

      await this.consumeAndSplitLayers(tx, {
        tenantId: args.tenantId,
        variantId: args.variantId,
        fromLocationId: from.id,
        toLocationId: to.id,
        warehouseId: from.warehouseId,
        qty,
      })

      await tx.inventoryMovement.create({
        data: {
          tenantId: args.tenantId,
          variantId: args.variantId,
          warehouseId: from.warehouseId,
          locationFromId: from.id,
          locationToId: to.id,
          type: InventoryMovementType.MOVE,
          qty,
          reason: `MOVE ${from.code} → ${to.code}`,
          actorUserId: args.actorUserId ?? null,
        },
      })

      return { ok: true as const, from: from.code, to: to.code, qty }
    })
  }

  /** Consomme couches FIFO à la source et recrée à la destination (même receivedAt). */
  private async consumeAndSplitLayers(
    tx: Tx,
    args: {
      tenantId: string
      variantId: string
      fromLocationId: string
      toLocationId: string
      warehouseId: string
      qty: number
    },
  ) {
    let remaining = args.qty
    const layers = await tx.stockLayer.findMany({
      where: {
        tenantId: args.tenantId,
        variantId: args.variantId,
        locationId: args.fromLocationId,
        qtyRemaining: { gt: 0 },
      },
      orderBy: [{ receivedAt: 'asc' }, { id: 'asc' }],
    })
    for (const layer of layers) {
      if (remaining <= 0) break
      const take = Math.min(layer.qtyRemaining, remaining)
      await tx.stockLayer.update({
        where: { id: layer.id },
        data: { qtyRemaining: layer.qtyRemaining - take },
      })
      await tx.stockLayer.create({
        data: {
          tenantId: args.tenantId,
          variantId: args.variantId,
          warehouseId: args.warehouseId,
          locationId: args.toLocationId,
          receivedAt: layer.receivedAt,
          sourceType: layer.sourceType,
          sourceRef: layer.sourceRef,
          qtyReceived: take,
          qtyRemaining: take,
          unitCost: layer.unitCost,
          batchNumber: layer.batchNumber,
          expiryDate: layer.expiryDate,
        },
      })
      remaining -= take
    }
    if (remaining > 0) {
      // Couches manquantes (données pré-FIFO) : couche MIGRATION synthétique
      await tx.stockLayer.create({
        data: {
          tenantId: args.tenantId,
          variantId: args.variantId,
          warehouseId: args.warehouseId,
          locationId: args.toLocationId,
          receivedAt: new Date(),
          sourceType: StockLayerSourceType.MIGRATION,
          sourceRef: 'move-deficit',
          qtyReceived: remaining,
          qtyRemaining: remaining,
        },
      })
    }
  }

  async upsertBarcode(
    tenantId: string,
    variantId: string,
    value: string,
    kind: VariantBarcodeKind = 'ALIAS',
  ) {
    const v = value.trim()
    if (!v) throw new BadRequestException('Code-barres vide')
    const variant = await this.prisma.variant.findFirst({ where: { id: variantId, tenantId } })
    if (!variant) throw new NotFoundException('Variante introuvable')
    const clash = await this.prisma.variantBarcode.findUnique({
      where: { tenantId_value: { tenantId, value: v } },
    })
    if (clash && clash.variantId !== variantId) {
      throw new BadRequestException('Code-barres déjà utilisé')
    }
    if (kind === 'EAN' || kind === 'INTERNAL') {
      await this.prisma.variant.update({
        where: { id: variantId },
        data: { barcode: v },
      })
    }
    return this.prisma.variantBarcode.upsert({
      where: { tenantId_value: { tenantId, value: v } },
      create: { tenantId, variantId, value: v, kind },
      update: { kind },
    })
  }

  async ensureInternalBarcode(tenantId: string, variantId: string) {
    const variant = await this.prisma.variant.findFirst({ where: { id: variantId, tenantId } })
    if (!variant) throw new NotFoundException('Variante introuvable')
    if (variant.barcode?.trim()) return { barcode: variant.barcode, created: false }
    const existing = await this.prisma.variantBarcode.findFirst({
      where: { variantId, kind: 'INTERNAL' },
    })
    if (existing) {
      await this.prisma.variant.update({
        where: { id: variantId },
        data: { barcode: existing.value },
      })
      return { barcode: existing.value, created: false }
    }
    const code = `AL-${variantId.slice(-8).toUpperCase()}`
    await this.upsertBarcode(tenantId, variantId, code, 'INTERNAL')
    return { barcode: code, created: true }
  }

  async resolveBarcode(tenantId: string, raw: string) {
    const value = raw.trim()
    if (!value) return null
    const alias = await this.prisma.variantBarcode.findUnique({
      where: { tenantId_value: { tenantId, value } },
      include: { variant: { select: { id: true, title: true, sku: true, barcode: true, productId: true } } },
    })
    if (alias) return alias.variant
    return this.prisma.variant.findFirst({
      where: { tenantId, OR: [{ barcode: value }, { sku: value }] },
      select: { id: true, title: true, sku: true, barcode: true, productId: true },
    })
  }
}
