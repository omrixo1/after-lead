import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common'
import {
  InventoryMovementType,
  Prisma,
  VariantBarcodeKind,
  WarehouseZoneType,
} from '@prisma/client'

import { AuditSource } from '@prisma/client'

import { ActivityLogService } from '../activity/activity-log.service'
import { apiMessage } from '../common/api-text'
import { reasonWithCode } from '../common/stored-reason'
import { PrismaService } from '../prisma/prisma.service'
import {
  excludeKitMarkerBarcodes,
  isKitMarkerBarcode,
} from './kit-shopify-marker'
import { StockLayerService } from './stock-layer.service'
import { StockService } from './stock.service'
import { WmsLocationService } from './wms-location.service'

/**
 * WMS : arbre zones/emplacements, bulk create, déplacement, barcodes.
 * Flux doc : Réception → Rangement → Préparation → Colisage → Lot → Expédition.
 */
@Injectable()
export class WmsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly locations: WmsLocationService,
    private readonly stock: StockService,
    private readonly stockLayers: StockLayerService,
    @Optional() private readonly activity?: ActivityLogService,
    @Optional() private readonly stockEvents?: import('./stock-events.service').StockEventsService,
  ) {}

  async getTree(tenantId: string, warehouseId: string) {
    const wh = await this.prisma.warehouse.findFirst({
      where: { id: warehouseId, tenantId, archivedAt: null },
    })
    if (!wh) throw new NotFoundException(apiMessage('inventory.warehouseNotFound'))
    if (wh.kind !== 'INTERNAL' || wh.stockLocked) {
      throw new BadRequestException(apiMessage('wms.unavailableOnWarehouse'))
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
    if (!loc) throw new NotFoundException(apiMessage('wms.locationNotFound'))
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
    if (!wh) throw new NotFoundException(apiMessage('inventory.warehouseNotFound'))
    await this.locations.ensureZonesForWarehouse(tenantId, wh.id)
    const zone = await this.prisma.warehouseZone.findUnique({
      where: {
        warehouseId_type: {
          warehouseId: wh.id,
          type: args.zoneType ?? 'STORAGE',
        },
      },
    })
    if (!zone) throw new BadRequestException(apiMessage('wms.zoneNotFound'))

    const aisle = args.aisle.trim().toUpperCase()
    if (!aisle) throw new BadRequestException(apiMessage('wms.aisleRequired'))
    const rackFrom = Math.min(args.rackFrom, args.rackTo)
    const rackTo = Math.max(args.rackFrom, args.rackTo)
    const levelFrom = Math.min(args.levelFrom, args.levelTo)
    const levelTo = Math.max(args.levelFrom, args.levelTo)
    if (rackTo - rackFrom > 50 || levelTo - levelFrom > 20) {
      throw new BadRequestException(apiMessage('wms.rangeTooLarge'))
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
    if (qty <= 0) throw new BadRequestException(apiMessage('wms.invalidQuantity'))
    if (args.fromLocationId === args.toLocationId) {
      throw new BadRequestException(apiMessage('wms.sameLocations'))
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
      if (!from || !to) throw new NotFoundException(apiMessage('wms.locationNotFound'))
      if (from.warehouseId !== to.warehouseId) {
        throw new BadRequestException(apiMessage('wms.useTransferBetweenWarehouses'))
      }
      if (!variant) throw new NotFoundException(apiMessage('inventory.variantNotFound'))

      await this.stock.applyLocationMove(tx, {
        variantId: args.variantId,
        warehouseId: from.warehouseId,
        fromLocationId: from.id,
        toLocationId: to.id,
        qty,
      })

      await this.stockLayers.splitMove(tx, {
        tenantId: args.tenantId,
        variantId: args.variantId,
        fromLocationId: from.id,
        toLocationId: to.id,
        toWarehouseId: from.warehouseId,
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
          ...reasonWithCode(`MOVE ${from.code} → ${to.code}`),
          actorUserId: args.actorUserId ?? null,
        },
      })

      if (this.activity) {
        await this.activity.append(tx, {
          tenantId: args.tenantId,
          actorUserId: args.actorUserId,
          action: 'wms.move',
          entityType: 'InventoryLevel',
          entityId: args.variantId,
          description: `MOVE ${from.code} → ${to.code} ×${qty}`,
          source: AuditSource.WEB,
          metadata: { module: 'wms' },
        })
      }

      return { ok: true as const, from: from.code, to: to.code, qty, warehouseId: from.warehouseId }
    }).then((result) => {
      this.stockEvents?.notifyChanged(args.tenantId, result.warehouseId, [
        args.fromLocationId,
        args.toLocationId,
      ])
      return { ok: result.ok, from: result.from, to: result.to, qty: result.qty }
    })
  }

  async upsertBarcode(
    tenantId: string,
    variantId: string,
    value: string,
    kind: VariantBarcodeKind = 'ALIAS',
  ) {
    const v = value.trim()
    if (!v) throw new BadRequestException(apiMessage('inventory.barcodeEmpty'))
    const variant = await this.prisma.variant.findFirst({ where: { id: variantId, tenantId } })
    if (!variant) throw new NotFoundException(apiMessage('inventory.variantNotFound'))
    const clash = await this.prisma.variantBarcode.findUnique({
      where: { tenantId_value: { tenantId, value: v } },
    })
    // Kit-state markers are internal — never treat as a real EAN clash for merchants.
    if (clash && clash.variantId !== variantId && !isKitMarkerBarcode(clash.value)) {
      throw new BadRequestException(apiMessage('inventory.barcodeInUse'))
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
    if (!variant) throw new NotFoundException(apiMessage('inventory.variantNotFound'))
    if (variant.barcode?.trim()) return { barcode: variant.barcode, created: false }
    const existing = await this.prisma.variantBarcode.findFirst({
      where: excludeKitMarkerBarcodes({ variantId, kind: 'INTERNAL' }),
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

  async listBarcodes(tenantId: string, variantId: string) {
    const variant = await this.prisma.variant.findFirst({
      where: { id: variantId, tenantId },
      select: { id: true, barcode: true, sku: true, title: true },
    })
    if (!variant) throw new NotFoundException(apiMessage('inventory.variantNotFound'))
    const aliases = await this.prisma.variantBarcode.findMany({
      where: excludeKitMarkerBarcodes({ tenantId, variantId }),
      orderBy: { createdAt: 'asc' },
    })
    return { variant, aliases }
  }

  /**
   * `stockable`: stock screens (move, count, receiving) never resolve a quantity offer — it has no stock of its own.
   * Selling screens (POS, packing) keep resolving it.
   */
  async resolveBarcode(tenantId: string, raw: string, opts?: { stockable?: boolean }) {
    const value = raw.trim()
    if (!value) return null
    // Fake kit-state barcodes must never resolve as scannable product codes.
    if (isKitMarkerBarcode(value)) return null
    const select = {
      id: true,
      title: true,
      sku: true,
      barcode: true,
      productId: true,
      isQuantityOffer: true,
      isBundle: true,
      kitPendingShopify: true,
    } as const
    const strip = <T extends { isQuantityOffer: boolean; isBundle: boolean; kitPendingShopify: boolean }>(v: T | null) => {
      if (!v || (opts?.stockable && (v.isQuantityOffer || v.isBundle || v.kitPendingShopify))) return null
      const { isQuantityOffer: _offer, isBundle: _kit, kitPendingShopify: _pending, ...rest } = v
      return rest
    }
    const alias = await this.prisma.variantBarcode.findUnique({
      where: { tenantId_value: { tenantId, value } },
      include: { variant: { select } },
    })
    if (alias) {
      if (isKitMarkerBarcode(alias.value)) return null
      return strip(alias.variant)
    }
    const variant = await this.prisma.variant.findFirst({
      where: { tenantId, OR: [{ barcode: value }, { sku: value }] },
      select,
    })
    return strip(variant)
  }
}
