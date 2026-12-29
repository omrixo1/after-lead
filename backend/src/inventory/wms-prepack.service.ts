import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
  Optional,
} from '@nestjs/common'
import { ModuleRef } from '@nestjs/core'
import {
  InventoryMovementType,
  OrderStatus,
  PickTaskStatus,
  Prisma,
  WmsDamageSource,
  WmsPrepackAllocationStatus,
  type WarehouseZoneType,
} from '@prisma/client'
import type { StoredReasonFields } from '@afterlead/shared'

import { apiMessage } from '../common/api-text'
import { storedReason } from '../common/stored-reason'
import { displayProductTitle } from '../confirmation/confirmation.types'
import { OrderChangeHooks } from '../orders/order-change-hooks.service'
import { OrderTransitionService } from '../orders/order-transition.service'
import { PrismaService } from '../prisma/prisma.service'
import { InventorySettingsService } from './inventory-settings.service'
import { planBags, planWaitingBags } from './pack-allocation'
import { lineUnitDemands, packFormatSizesOf } from './pack-format-sizes'
import { loadOfferInfo } from './quantity-offers'
import { isShelfReleaseJson } from './shelf-release'
import { StockEventsService } from './stock-events.service'
import { StockLayerService } from './stock-layer.service'
import { StockService } from './stock.service'
import { WmsLocationService } from './wms-location.service'
import {
  formatTemplateCode,
  looksLikeTemplateCode,
  normalizePrepackLines,
  orderPrepackSignature,
  prepackSignature,
  type PrepackLine,
} from './wms-prepack-match'

type Tx = Prisma.TransactionClient

type FormatChange = { variantId: string; size: number; templateId: string; code: string; name: string }
export type FormatSyncPlan = {
  create: Array<{ variantId: string; size: number; name: string }>
  reactivate: FormatChange[]
  deactivate: FormatChange[]
}
export type FormatSyncResult = { created: number; reactivated: number; deactivated: number }

export const PREPACK_LOCATION_CODE = 'COLIS-PRETS'
export const STAGING_LOCATION_CODE = 'STAGING-OUT'
const SUGGESTION_ORDERS = 3000
const SUGGESTION_DAYS = 30

export type MoveUnitsArgs = {
  tenantId: string
  warehouseId: string
  variantId: string
  fromLocationId: string
  toLocationId: string
  qty: number
  reason: StoredReasonFields
  actorUserId?: string | null
  orderId?: string | null
  handoutId?: string | null
  toBucket?: string
  check?: 'available' | 'physical'
  onShort?: (available: number) => Error
  /** Caller will write ledger rows in bulk (createMany). */
  skipLedger?: boolean
}

export type VariantLabel = {
  id: string
  sku: string | null
  barcode: string | null
  title: string
  imageUrl: string | null
  productId: string
  productTitle: string
  variantTitle: string | null
}

/**
 * Colis prêts : modèles (1×A, 2×A, A+B), stock de colis par entrepôt (emplacement COLIS-PRETS),
 * réservation à « Envoyer en préparation », utilisation au colisage, défaire des colis.
 */
/** One line of parcel demand: `qty` bags of a bundle's template. */
export type ParcelNeed = {
  templateId: string
  name: string
  code: string
  qty: number
}

/** One product line "variant × N": the bag formats it may take from (single-product models of that variant). */
export type UnitDemand = {
  variantId: string
  name: string
  units: number
  formats: Array<{ templateId: string; size: number; name: string; code: string }>
  /** What the line waits for in « Attente colis »: the exact Pack ×N when it exists, else N units. */
  wait: { templateId: string | null; name: string; qty: number }
}

@Injectable()
export class WmsPrepackService implements OnModuleInit {
  private readonly logger = new Logger(WmsPrepackService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
    private readonly stockLayers: StockLayerService,
    private readonly locations: WmsLocationService,
    private readonly inventorySettings: InventorySettingsService,
    private readonly moduleRef: ModuleRef,
    @Optional() private readonly changeHooks?: OrderChangeHooks,
    @Optional() private readonly stockEvents?: StockEventsService,
  ) {}

  onModuleInit() {
    // Keep allocations while the order still holds a parcel (confirm / label / packing).
    this.changeHooks?.register('wms.prepackRelease', async (change) => {
      const keep: OrderStatus[] = [
        OrderStatus.CONFIRMED,
        OrderStatus.AWAITING_PARCEL,
        OrderStatus.PACKING,
        OrderStatus.READY_TO_SHIP,
        OrderStatus.STORE_PICKUP,
      ]
      if (keep.includes(change.toStatus)) return
      const freed = await this.releaseForOrder(change.tenantId, change.orderId)
      // Cancel may already have released the bag inside the transition TX; still promote waiters.
      if (freed > 0 || change.toStatus === OrderStatus.CANCELLED) {
        // The bag this order held is free again: the oldest waiting confirmed order takes it.
        void this.promoteWhenParcelMode(change.tenantId)
      }
    })
  }

  // ——— Locations ———

  private async systemLocation(
    tenantId: string,
    warehouseId: string,
    spec: { code: string; zone: WarehouseZoneType; barcode: string },
  ) {
    const find = () =>
      this.prisma.warehouseLocation.findUnique({
        where: { warehouseId_code: { warehouseId, code: spec.code } },
      })
    const existing = await find()
    if (existing) return existing
    await this.locations.ensureZonesForWarehouse(tenantId, warehouseId)
    const zone = await this.prisma.warehouseZone.findUnique({
      where: { warehouseId_type: { warehouseId, type: spec.zone } },
    })
    if (!zone) throw new BadRequestException(apiMessage('wms.pickingZoneMissing'))
    await this.prisma.warehouseLocation.createMany({
      data: [
        {
          tenantId,
          warehouseId,
          zoneId: zone.id,
          code: spec.code,
          barcode: spec.barcode,
          pickable: false,
          active: true,
          sortOrder: 0,
          isDefault: false,
        },
      ],
      skipDuplicates: true,
    })
    return (await find())!
  }

  prepackLocation(tenantId: string, warehouseId: string) {
    return this.systemLocation(tenantId, warehouseId, {
      code: PREPACK_LOCATION_CODE,
      zone: 'PACKING',
      barcode: `LOC-PK-${warehouseId.slice(-6).toUpperCase()}`,
    })
  }

  stagingLocation(tenantId: string, warehouseId: string) {
    return this.systemLocation(tenantId, warehouseId, {
      code: STAGING_LOCATION_CODE,
      zone: 'STAGING',
      barcode: `LOC-STG-${warehouseId.slice(-6).toUpperCase()}`,
    })
  }

  /** « Chez <préparateur> » — one per worker and warehouse, never pickable. */
  async workerLocation(tenantId: string, warehouseId: string, userId: string, name: string) {
    const find = () =>
      this.prisma.warehouseLocation.findUnique({
        where: { warehouseId_heldByUserId: { warehouseId, heldByUserId: userId } },
      })
    const existing = await find()
    if (existing) return existing
    await this.locations.ensureZonesForWarehouse(tenantId, warehouseId)
    const zone = await this.prisma.warehouseZone.findUnique({
      where: { warehouseId_type: { warehouseId, type: 'PACKING' } },
    })
    if (!zone) throw new BadRequestException(apiMessage('wms.pickingZoneMissing'))
    const slug =
      name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .toUpperCase()
        .slice(0, 16) || 'PREP'
    const suffix = userId.slice(-4).toUpperCase()
    await this.prisma.warehouseLocation.createMany({
      data: [
        {
          tenantId,
          warehouseId,
          zoneId: zone.id,
          code: `CHEZ-${slug}-${suffix}`,
          barcode: `LOC-CHZ-${warehouseId.slice(-4).toUpperCase()}${suffix}`,
          heldByUserId: userId,
          pickable: false,
          active: true,
          sortOrder: 0,
          isDefault: false,
        },
      ],
      skipDuplicates: true,
    })
    return (await find())!
  }

  /** Destination for returned / unpacked units: a real storage location of the warehouse. */
  async damagedLocation(tenantId: string, warehouseId: string) {
    return this.locations.ensureDamagedLocation(tenantId, warehouseId)
  }

  async assertReturnLocation(tenantId: string, warehouseId: string, locationId: string | null | undefined) {
    if (!locationId) return this.locations.ensureDefaultLocation(tenantId, warehouseId)
    const loc = await this.prisma.warehouseLocation.findFirst({
      where: { id: locationId, tenantId, warehouseId, active: true, heldByUserId: null },
    })
    if (!loc || loc.code === PREPACK_LOCATION_CODE || loc.code === STAGING_LOCATION_CODE) {
      throw new BadRequestException(apiMessage('handout.badLocation'))
    }
    return loc
  }

  // ——— Stock moves ———

  /** MOVE between two locations of a warehouse: levels, FIFO layers and the ledger row. */
  async moveUnits(tx: Tx, a: MoveUnitsArgs) {
    await this.stock.applyLocationMove(tx, {
      variantId: a.variantId,
      warehouseId: a.warehouseId,
      fromLocationId: a.fromLocationId,
      toLocationId: a.toLocationId,
      qty: a.qty,
      check: a.check,
      onShort: a.onShort,
    })
    await this.stockLayers.splitMove(tx, {
      tenantId: a.tenantId,
      variantId: a.variantId,
      fromLocationId: a.fromLocationId,
      toLocationId: a.toLocationId,
      toWarehouseId: a.warehouseId,
      qty: a.qty,
    })
    if (a.skipLedger) return
    await tx.inventoryMovement.create({
      data: {
        tenantId: a.tenantId,
        variantId: a.variantId,
        warehouseId: a.warehouseId,
        locationFromId: a.fromLocationId,
        locationToId: a.toLocationId,
        type: InventoryMovementType.MOVE,
        qty: a.qty,
        orderId: a.orderId ?? null,
        handoutId: a.handoutId ?? null,
        toBucket: a.toBucket ?? null,
        reason: a.reason.reason,
        reasonCode: a.reason.reasonCode,
        ...(a.reason.reasonParams ? { reasonParams: a.reason.reasonParams } : {}),
        actorUserId: a.actorUserId ?? null,
      },
    })
  }

  /**
   * Many MOVEs in a fixed query budget: batch level updates, then FIFO layers per move, then optional createMany ledger.
   * Caller should pre-aggregate identical (variant, from, to) rows.
   */
  async moveUnitsMany(tx: Tx, moves: MoveUnitsArgs[], opts?: { skipLedger?: boolean }) {
    const list = moves.filter((m) => Math.trunc(m.qty) > 0)
    if (!list.length) return
    await this.stock.applyLocationMovesBatch(
      tx,
      list.map((m) => ({
        variantId: m.variantId,
        warehouseId: m.warehouseId,
        fromLocationId: m.fromLocationId,
        toLocationId: m.toLocationId,
        qty: m.qty,
        check: m.check,
        onShort: m.onShort,
      })),
    )
    for (const m of list) {
      await this.stockLayers.splitMove(tx, {
        tenantId: m.tenantId,
        variantId: m.variantId,
        fromLocationId: m.fromLocationId,
        toLocationId: m.toLocationId,
        toWarehouseId: m.warehouseId,
        qty: m.qty,
      })
    }
    if (opts?.skipLedger || list.every((m) => m.skipLedger)) return
    const ledger = list.filter((m) => !m.skipLedger)
    if (!ledger.length) return
    await tx.inventoryMovement.createMany({
      data: ledger.map((m) => ({
        tenantId: m.tenantId,
        variantId: m.variantId,
        warehouseId: m.warehouseId,
        locationFromId: m.fromLocationId,
        locationToId: m.toLocationId,
        type: InventoryMovementType.MOVE,
        qty: m.qty,
        orderId: m.orderId ?? null,
        handoutId: m.handoutId ?? null,
        toBucket: m.toBucket ?? null,
        reason: m.reason.reason,
        reasonCode: m.reason.reasonCode,
        ...(m.reason.reasonParams ? { reasonParams: m.reason.reasonParams } : {}),
        actorUserId: m.actorUserId ?? null,
      })),
    })
  }

  /**
   * Set-based FIFO: give newly free bags of one template to the oldest AWAITING_PARCEL orders
   * that wait for exactly 1× that template (the common Sac ×1 / Pack ×N case).
   * Returns promoted order ids (caller transitions them after commit).
   */
  async assignFreeBagsFifo(
    tx: Tx,
    a: { tenantId: string; warehouseId: string; templateId: string; bags: number },
  ): Promise<string[]> {
    const bags = Math.trunc(a.bags)
    if (bags <= 0) return []
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      WITH waiting AS (
        SELECT o.id,
          ROW_NUMBER() OVER (
            ORDER BY COALESCE(o."confirmedAt", o."createdAt") ASC, o."createdAt" ASC, o.id ASC
          ) AS rn
        FROM "Order" o
        WHERE o."tenantId" = ${a.tenantId}
          AND o.status = ${OrderStatus.AWAITING_PARCEL}::"OrderStatus"
          AND (o."warehouseId" IS NULL OR o."warehouseId" = ${a.warehouseId})
          AND jsonb_typeof(o."parcelWaitJson") = 'array'
          AND jsonb_array_length(o."parcelWaitJson") = 1
          AND (o."parcelWaitJson"->0->>'templateId') = ${a.templateId}
          AND COALESCE((o."parcelWaitJson"->0->>'qty')::int, 0) = 1
      ),
      picked AS (
        SELECT id FROM waiting WHERE rn <= ${bags}::int
      ),
      stock AS (
        UPDATE "WmsPrepackStock" s
        SET "qtyReserved" = s."qtyReserved" + (SELECT COUNT(*)::int FROM picked),
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE s."warehouseId" = ${a.warehouseId}
          AND s."templateId" = ${a.templateId}
          AND s."qtyParcels" - s."qtyReserved" >= (SELECT COUNT(*)::int FROM picked)
        RETURNING s."templateId"
      ),
      alloc AS (
        INSERT INTO "WmsPrepackAllocation" (
          id, "tenantId", "orderId", "warehouseId", "templateId", status, "reservedAt", "updatedAt"
        )
        SELECT
          replace(gen_random_uuid()::text, '-', ''),
          ${a.tenantId},
          p.id,
          ${a.warehouseId},
          ${a.templateId},
          ${WmsPrepackAllocationStatus.RESERVED}::"WmsPrepackAllocationStatus",
          CURRENT_TIMESTAMP,
          CURRENT_TIMESTAMP
        FROM picked p
        WHERE EXISTS (SELECT 1 FROM stock)
        RETURNING "orderId"
      ),
      ord AS (
        UPDATE "Order" o
        SET status = ${OrderStatus.CONFIRMED}::"OrderStatus",
            "warehouseId" = ${a.warehouseId},
            "parcelWaitJson" = NULL,
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE o.id IN (SELECT "orderId" FROM alloc)
        RETURNING o.id
      )
      SELECT id FROM ord
    `
    return rows.map((r) => r.id)
  }

  notify(tenantId: string, warehouseId: string) {
    this.stockEvents?.notifyChanged(tenantId, warehouseId)
  }

  async variantLabels(variantIds: string[]): Promise<Map<string, VariantLabel>> {
    if (!variantIds.length) return new Map()
    const rows = await this.prisma.variant.findMany({
      where: { id: { in: [...new Set(variantIds)] } },
      select: {
        id: true,
        sku: true,
        barcode: true,
        title: true,
        imageUrl: true,
        productId: true,
        product: { select: { id: true, title: true, imageUrl: true } },
      },
    })
    return new Map(
      rows.map((v) => {
        const productTitle = (v.product?.title ?? '').trim() || v.sku || v.id
        const variantTitle = (v.title ?? '').trim() || null
        return [
          v.id,
          {
            id: v.id,
            sku: v.sku,
            barcode: v.barcode,
            title: displayProductTitle(v.product?.title, v.title) || v.sku || v.id,
            // Catalogue product photo first (same as product pages); variant photo only as fallback.
            imageUrl: v.product?.imageUrl ?? v.imageUrl ?? null,
            productId: v.product?.id ?? v.productId,
            productTitle,
            variantTitle,
          },
        ]
      }),
    )
  }

  // ——— Templates ———

  /**
   * "Pack ×N" bag models are derived from the quantity offers: no manual setup. Creates the missing
   * ones (a model the merchant deactivated is respected). Idempotent; one cheap query when all exist.
   */
  async ensureOfferBagModels(tenantId: string): Promise<void> {
    const offers = await this.prisma.variant.findMany({
      where: { tenantId, isQuantityOffer: true, bundleComponents: { some: { qty: { gt: 1 } } } },
      select: { bundleComponents: { select: { componentVariantId: true, qty: true } } },
    })
    const wanted = new Map<string, { baseVariantId: string; qty: number }>()
    for (const o of offers) {
      const c = o.bundleComponents[0]
      if (c && c.qty > 1) wanted.set(`${c.componentVariantId}:${c.qty}`, { baseVariantId: c.componentVariantId, qty: c.qty })
    }
    if (!wanted.size) return
    const signatures = [...wanted.values()].map((w) => prepackSignature(normalizePrepackLines([{ variantId: w.baseVariantId, qty: w.qty }])))
    const existing = await this.prisma.wmsPackTemplate.findMany({
      where: { tenantId, signature: { in: signatures } },
      select: { signature: true },
    })
    const have = new Set(existing.map((t) => t.signature))
    const missing = [...wanted.values()].filter(
      (w) => !have.has(prepackSignature(normalizePrepackLines([{ variantId: w.baseVariantId, qty: w.qty }]))),
    )
    if (!missing.length) return
    const bases = await this.prisma.variant.findMany({
      where: { tenantId, id: { in: missing.map((m) => m.baseVariantId) } },
      select: { id: true, title: true, product: { select: { title: true } } },
    })
    const byId = new Map(bases.map((b) => [b.id, b]))
    for (const m of missing) {
      const base = byId.get(m.baseVariantId)
      if (base) await this.activeDedicatedTemplate(tenantId, base, m.qty).catch(() => undefined)
    }
  }

  async listTemplates(tenantId: string, opts?: { warehouseIds?: string[] | null; includeInactive?: boolean }) {
    await this.ensureOfferBagModels(tenantId)
    const templates = await this.prisma.wmsPackTemplate.findMany({
      where: { tenantId, ...(opts?.includeInactive ? {} : { active: true }) },
      orderBy: [{ active: 'desc' }, { code: 'asc' }],
      include: {
        lines: true,
        stocks: {
          where: opts?.warehouseIds ? { warehouseId: { in: opts.warehouseIds } } : {},
          select: { warehouseId: true, qtyParcels: true, qtyReserved: true },
        },
      },
    })
    const labels = await this.variantLabels(templates.flatMap((t) => t.lines.map((l) => l.variantId)))
    return templates.map((t) => this.templateView(t, labels))
  }

  private templateView(
    t: {
      id: string
      code: string
      name: string
      active: boolean
      createdAt: Date
      lines: Array<{ variantId: string; qty: number }>
      stocks?: Array<{ warehouseId: string; qtyParcels: number; qtyReserved: number }>
    },
    labels: Map<string, VariantLabel>,
  ) {
    const stocks = t.stocks ?? []
    const parcels = stocks.reduce((s, x) => s + x.qtyParcels, 0)
    const reserved = stocks.reduce((s, x) => s + x.qtyReserved, 0)
    return {
      id: t.id,
      code: t.code,
      name: t.name,
      active: t.active,
      createdAt: t.createdAt,
      units: t.lines.reduce((s, l) => s + l.qty, 0),
      /** Single-product bag: 1 = « Unité », N = « Pack ×N ». Null for mixed bundles. */
      packQty: t.lines.length === 1 ? t.lines[0]!.qty : null,
      lines: t.lines.map((l) => ({ variantId: l.variantId, qty: l.qty, variant: labels.get(l.variantId) ?? null })),
      stock: {
        parcels,
        reserved,
        free: parcels - reserved,
        byWarehouse: stocks.map((s) => ({ ...s, free: s.qtyParcels - s.qtyReserved })),
      },
    }
  }

  private describe(lines: PrepackLine[], labels: Map<string, VariantLabel>) {
    return lines.map((l) => `${l.qty} × ${labels.get(l.variantId)?.title ?? l.variantId}`).join(' + ')
  }

  /**
   * Keep WmsPackTemplate 1:1 with a commercial pack (bundle variant).
   * Reuses an existing template with the same signature when present.
   */
  async upsertTemplateForBundle(
    tenantId: string,
    bundleVariantId: string,
    opts?: { name?: string | null; actorUserId?: string | null },
  ): Promise<{ templateId: string | null; signature: string | null }> {
    // Quantity offers never own a template: the base's 1× bag (or a dedicated N× model matched by signature).
    const isOffer = await this.prisma.variant.findFirst({
      where: { id: bundleVariantId, tenantId, isQuantityOffer: true },
      select: { id: true },
    })
    if (isOffer) return { templateId: null, signature: null }
    const components = await this.prisma.bundleComponent.findMany({
      where: { bundleVariantId },
      select: { componentVariantId: true, qty: true },
    })
    if (!components.length) {
      await this.prisma.variant.update({
        where: { id: bundleVariantId },
        data: { packTemplateId: null, isBundle: false },
      })
      return { templateId: null, signature: null }
    }
    const lines = normalizePrepackLines(
      components.map((c) => ({ variantId: c.componentVariantId, qty: c.qty })),
    )
    const signature = prepackSignature(lines)
    const bundle = await this.prisma.variant.findFirst({
      where: { id: bundleVariantId, tenantId },
      include: { product: { select: { title: true } } },
    })
    if (!bundle) throw new NotFoundException(apiMessage('inventory.variantNotFound'))
    const name =
      opts?.name?.trim().slice(0, 120) ||
      bundle.title?.trim() ||
      bundle.product.title ||
      'Pack'

    let tpl = await this.prisma.wmsPackTemplate.findUnique({
      where: { tenantId_signature: { tenantId, signature } },
    })
    if (!tpl) {
      const created = await this.createTemplate(tenantId, opts?.actorUserId ?? null, {
        name,
        lines,
      })
      tpl = await this.prisma.wmsPackTemplate.findUniqueOrThrow({ where: { id: created.id } })
    } else {
      await this.prisma.wmsPackTemplate.update({
        where: { id: tpl.id },
        data: { active: true, name: name.slice(0, 120) },
      })
    }
    await this.prisma.variant.update({
      where: { id: bundleVariantId },
      data: { packTemplateId: tpl.id, isBundle: true },
    })
    return { templateId: tpl.id, signature }
  }

  /**
   * 1 product (or synced bundle) = 1 packed bag. Creates the model on first use
   * so missing templates never block dotation / PARCEL_ONLY reservation.
   */
  async ensureUnitTemplate(
    tenantId: string,
    variantId: string,
    actorUserId?: string | null,
  ): Promise<{ id: string; code: string; name: string; active: boolean } | null> {
    const v = await this.prisma.variant.findFirst({
      where: { id: variantId, tenantId },
      select: {
        id: true,
        sku: true,
        title: true,
        isBundle: true,
        packTemplateId: true,
        isQuantityOffer: true,
        packTemplate: { select: { id: true, code: true, name: true, active: true } },
        product: { select: { title: true } },
        bundleComponents: { select: { componentVariantId: true, qty: true }, take: 1 },
      },
    })
    if (!v) return null
    // « 2 pièces » is not a physical item: it packs as N bags of its base (default model).
    if (v.isQuantityOffer) {
      const comp = v.bundleComponents[0]
      return comp ? this.ensureUnitTemplate(tenantId, comp.componentVariantId, actorUserId) : null
    }
    if (v.packTemplate?.active) {
      return { id: v.packTemplate.id, code: v.packTemplate.code, name: v.packTemplate.name, active: true }
    }
    if (v.isBundle || v.bundleComponents.length) {
      const synced = await this.upsertTemplateForBundle(tenantId, variantId, { actorUserId })
      if (!synced.templateId) return null
      const tpl = await this.prisma.wmsPackTemplate.findUnique({
        where: { id: synced.templateId },
        select: { id: true, code: true, name: true, active: true },
      })
      return tpl
    }
    const signature = prepackSignature([{ variantId: v.id, qty: 1 }])
    const existing = await this.prisma.wmsPackTemplate.findUnique({
      where: { tenantId_signature: { tenantId, signature } },
    })
    if (existing) {
      if (!existing.active) {
        await this.prisma.wmsPackTemplate.update({ where: { id: existing.id }, data: { active: true } })
      }
      if (v.packTemplateId !== existing.id) {
        await this.prisma.variant.update({ where: { id: v.id }, data: { packTemplateId: existing.id } })
      }
      return { id: existing.id, code: existing.code, name: existing.name, active: true }
    }
    const name = displayProductTitle(v.product.title, v.title)
    const created = await this.createTemplate(tenantId, actorUserId ?? null, {
      name,
      lines: [{ variantId: v.id, qty: 1 }],
    })
    await this.prisma.variant.update({
      where: { id: v.id },
      data: { packTemplateId: created.id },
    })
    return { id: created.id, code: created.code, name: created.name, active: created.active }
  }

  async ensureMissingTemplates(tenantId: string, actorUserId?: string | null) {
    const missing = await this.listVariantsMissingTemplate(tenantId)
    let created = 0
    for (const m of missing) {
      const tpl = await this.ensureUnitTemplate(tenantId, m.variantId, actorUserId)
      if (tpl) created += 1
    }
    const remaining = await this.listVariantsMissingTemplate(tenantId)
    return { created, remaining }
  }

  async createTemplate(
    tenantId: string,
    actorUserId: string | null,
    body: { name?: string | null; lines: PrepackLine[] },
  ) {
    const lines = normalizePrepackLines(Array.isArray(body?.lines) ? body.lines : [])
    if (!lines.length) throw new BadRequestException(apiMessage('prepack.templateEmpty'))
    const variants = await this.prisma.variant.count({
      where: { tenantId, id: { in: lines.map((l) => l.variantId) } },
    })
    if (variants !== lines.length) throw new BadRequestException(apiMessage('prepack.templateEmpty'))
    const signature = prepackSignature(lines)
    const existing = await this.prisma.wmsPackTemplate.findUnique({
      where: { tenantId_signature: { tenantId, signature } },
    })
    if (existing) {
      if (!existing.active) {
        await this.prisma.wmsPackTemplate.update({ where: { id: existing.id }, data: { active: true } })
        return (await this.listTemplates(tenantId)).find((t) => t.id === existing.id)!
      }
      throw new ConflictException(apiMessage('prepack.templateExists', { name: existing.name }))
    }
    const labels = await this.variantLabels(lines.map((l) => l.variantId))
    const name = body.name?.trim().slice(0, 120) || this.describe(lines, labels)
    for (let attempt = 0; attempt < 5; attempt++) {
      const last = await this.prisma.wmsPackTemplate.findFirst({
        where: { tenantId },
        orderBy: { code: 'desc' },
        select: { code: true },
      })
      const next = (Number(last?.code.replace(/\D/g, '')) || 0) + 1 + attempt
      try {
        const created = await this.prisma.wmsPackTemplate.create({
          data: {
            tenantId,
            code: formatTemplateCode(next),
            name,
            signature,
            createdByUserId: actorUserId,
            lines: { create: lines },
          },
          include: { lines: true, stocks: true },
        })
        return this.templateView(created, labels)
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err
        const target = String((err.meta as { target?: unknown })?.target ?? '')
        if (target.includes('signature')) {
          const winner = await this.prisma.wmsPackTemplate.findUnique({
            where: { tenantId_signature: { tenantId, signature } },
          })
          throw new ConflictException(apiMessage('prepack.templateExists', { name: winner?.name ?? '' }))
        }
      }
    }
    throw new ConflictException(apiMessage('prepack.templateExists', { name: '' }))
  }

  async updateTemplate(tenantId: string, id: string, body: { name?: string | null; active?: boolean }) {
    const tpl = await this.prisma.wmsPackTemplate.findFirst({ where: { id, tenantId } })
    if (!tpl) throw new NotFoundException(apiMessage('prepack.templateNotFound'))
    await this.prisma.wmsPackTemplate.update({
      where: { id },
      data: {
        ...(typeof body.name === 'string' && body.name.trim() ? { name: body.name.trim().slice(0, 120) } : {}),
        ...(typeof body.active === 'boolean' ? { active: body.active } : {}),
      },
    })
    return (await this.listTemplates(tenantId, { includeInactive: true })).find((t) => t.id === id)!
  }

  /** Most frequent exact order contents of the last 30 days that have no template yet. */
  async suggestions(tenantId: string, limit = 12) {
    const since = new Date(Date.now() - SUGGESTION_DAYS * 86_400_000)
    const [orders, templates] = await Promise.all([
      this.prisma.order.findMany({
        where: { tenantId, createdAt: { gte: since }, status: { notIn: [OrderStatus.CANCELLED] } },
        orderBy: { createdAt: 'desc' },
        take: SUGGESTION_ORDERS,
        select: { lines: true },
      }),
      this.prisma.wmsPackTemplate.findMany({ where: { tenantId }, select: { signature: true } }),
    ])
    const taken = new Set(templates.map((t) => t.signature))
    const counts = new Map<string, number>()
    // « 2 pièces » lines are 2 units of their base: suggest models of the physical item, not of the offer.
    const lineVariantIds = orders.flatMap((o) =>
      (Array.isArray(o.lines) ? (o.lines as Array<{ variantId?: string | null }>) : []).map((l) => l?.variantId ?? ''),
    )
    const offers = await loadOfferInfo(this.prisma, lineVariantIds)
    for (const o of orders) {
      const sig = orderPrepackSignature(o.lines, offers)
      if (!sig || taken.has(sig)) continue
      counts.set(sig, (counts.get(sig) ?? 0) + 1)
    }
    const top = [...counts]
      .filter(([, n]) => n >= 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
    const parsed = top.map(([sig, orders]) => ({
      orders,
      lines: sig.split('|').map((p) => {
        const i = p.lastIndexOf(':')
        return { variantId: p.slice(0, i), qty: Number(p.slice(i + 1)) }
      }),
    }))
    const labels = await this.variantLabels(parsed.flatMap((s) => s.lines.map((l) => l.variantId)))
    return {
      days: SUGGESTION_DAYS,
      items: parsed.map((s) => ({
        orders: s.orders,
        name: this.describe(s.lines, labels),
        lines: s.lines.map((l) => ({ ...l, variant: labels.get(l.variantId) ?? null })),
      })),
    }
  }

  // ——— Parcel stock ———

  /** Parcel stock per template (scoped warehouses) + units of each product held in parcels. */
  async stockView(tenantId: string, warehouseIds: string[] | null) {
    const rows = await this.prisma.wmsPrepackStock.findMany({
      where: {
        tenantId,
        ...(warehouseIds ? { warehouseId: { in: warehouseIds } } : {}),
        qtyParcels: { gt: 0 },
      },
      include: {
        template: { include: { lines: true } },
        warehouse: { select: { id: true, name: true } },
      },
      orderBy: { template: { code: 'asc' } },
    })
    const labels = await this.variantLabels(rows.flatMap((r) => r.template.lines.map((l) => l.variantId)))
    const units = new Map<string, number>()
    for (const r of rows) {
      for (const l of r.template.lines) units.set(l.variantId, (units.get(l.variantId) ?? 0) + l.qty * r.qtyParcels)
    }
    // Columns of the « Colis prêts » table: each listed product's own offer sizes (Unité, ×2, …), nothing to configure.
    const productIds = [...new Set(rows.flatMap((r) => r.template.lines.map((l) => l.variantId)))]
    await this.syncFormats(tenantId, productIds)
    const sizesOf = await packFormatSizesOf(this.prisma, tenantId, productIds)
    return {
      formatSizes: [...sizesOf].map(([variantId, sizes]) => ({ variantId, sizes })),
      items: rows.map((r) => ({
        warehouse: r.warehouse,
        parcels: r.qtyParcels,
        reserved: r.qtyReserved,
        free: r.qtyParcels - r.qtyReserved,
        labelsToRemove: r.labelsToRemove,
        template: this.templateView({ ...r.template, stocks: [] }, labels),
      })),
      unitsByVariant: [...units].map(([variantId, qty]) => ({ variantId, qty })),
    }
  }

  /**
   * « Colis à préparer » (Préparation › Colis prêts): confirmed orders waiting for a ready bag, oldest confirmation
   * first, plus the same demand grouped by bag format with the loose stock a packer can draw on. Read-only.
   */
  async waitingToPack(tenantId: string, warehouseIds: string[] | null) {
    const orders = await this.prisma.order.findMany({
      where: {
        tenantId,
        status: OrderStatus.AWAITING_PARCEL,
        ...(warehouseIds ? { warehouseId: { in: warehouseIds } } : {}),
      },
      select: {
        id: true,
        externalNumber: true,
        confirmedAt: true,
        createdAt: true,
        warehouseId: true,
        parcelWaitJson: true,
        lines: true,
        boutiqueId: true,
        boutique: { select: { id: true, name: true, color: true } },
      },
      orderBy: [{ confirmedAt: 'asc' }, { createdAt: 'asc' }],
      take: 200,
    })
    type Missing = { templateId: string | null; name: string; qty: number; variantId?: string | null; reason?: string | null }
    const missingOf = (json: unknown): Missing[] =>
      Array.isArray(json)
        ? (json as Array<Partial<Missing>>)
            .map((m) => ({
              templateId: m.templateId ?? null,
              name: String(m.name ?? ''),
              qty: Math.trunc(Number(m.qty) || 0),
              variantId: m.variantId ?? null,
              reason: m.reason ?? null,
            }))
            .filter((m) => m.qty > 0 && m.name)
        : []

    const keyOf = (m: Missing) => m.templateId ?? `name:${m.name}`
    // One row per bag format (a template = product + units per bag); an order counts once per format even when
    // several of its lines wait for the same format (« ×2 » + « ×1 » of one product resolved to ×1 bags).
    // Formats are company-wide (all brands of the same variant share one bag demand).
    const formats = new Map<
      string,
      {
        templateId: string | null
        name: string
        bags: number
        orderIds: Set<string>
        oldestConfirmedAt: string | null
        variantId: string | null
        reason: string | null
      }
    >()
    const items = orders.map((o) => {
      const merged = new Map<string, Missing>()
      for (const m of missingOf(o.parcelWaitJson)) {
        const cur = merged.get(keyOf(m))
        if (cur) cur.qty += m.qty
        else merged.set(keyOf(m), { ...m })
      }
      const missing = [...merged.values()]
      const at = (o.confirmedAt ?? o.createdAt).toISOString()
      for (const m of missing) {
        const key = keyOf(m)
        const cur = formats.get(key) ?? {
          templateId: m.templateId,
          name: m.name,
          bags: 0,
          orderIds: new Set<string>(),
          oldestConfirmedAt: at,
          variantId: m.variantId ?? null,
          reason: m.reason ?? null,
        }
        cur.bags += m.qty
        cur.orderIds.add(o.id)
        if (!cur.variantId && m.variantId) cur.variantId = m.variantId
        formats.set(key, cur)
      }
      return {
        id: o.id,
        externalNumber: o.externalNumber,
        warehouseId: o.warehouseId,
        confirmedAt: at,
        missing,
        lines: o.lines,
        boutique: o.boutique
          ? { id: o.boutique.id, name: o.boutique.name, color: o.boutique.color }
          : null,
      }
    })

    // Unconfigured kits (no BundleComponent / kitPendingShopify) never silently skip: surface them even
    // when parcelWaitJson omitted the line.
    const lineVariantIds = [
      ...new Set(
        items.flatMap((o) =>
          (Array.isArray(o.lines) ? (o.lines as Array<{ variantId?: string }>) : [])
            .map((l) => l.variantId)
            .filter((id): id is string => Boolean(id)),
        ),
      ),
    ]
    const kitRows = lineVariantIds.length
      ? await this.prisma.variant.findMany({
          where: { tenantId, id: { in: lineVariantIds }, isQuantityOffer: false },
          select: {
            id: true,
            title: true,
            isBundle: true,
            kitPendingShopify: true,
            packTemplateId: true,
            product: { select: { title: true } },
            bundleComponents: { select: { id: true }, take: 1 },
          },
        })
      : []
    const unconfiguredKits = new Map(
      kitRows
        .filter((v) => (v.isBundle && v.bundleComponents.length === 0) || v.kitPendingShopify)
        .map((v) => [v.id, displayProductTitle(v.product.title, v.title) || v.title || v.id] as const),
    )
    for (const o of items) {
      const at = o.confirmedAt
      const stored = Array.isArray(o.lines) ? (o.lines as Array<{ variantId?: string; quantity?: number; title?: string }>) : []
      for (const line of stored) {
        const vid = line.variantId
        if (!vid || !unconfiguredKits.has(vid)) continue
        const name = unconfiguredKits.get(vid)!
        const qty = Math.max(1, Math.trunc(Number(line.quantity) || 1))
        const key = `unconfigured:${vid}`
        const cur = formats.get(key) ?? {
          templateId: null,
          name,
          bags: 0,
          orderIds: new Set<string>(),
          oldestConfirmedAt: at,
          variantId: vid,
          reason: 'NO_TEMPLATE',
        }
        if (!cur.orderIds.has(o.id)) cur.bags += qty
        cur.orderIds.add(o.id)
        formats.set(key, cur)
        if (!o.missing.some((m) => m.variantId === vid || (!m.templateId && m.name === name))) {
          o.missing.push({ templateId: null, name, qty, variantId: vid, reason: 'NO_TEMPLATE' })
        }
      }
    }

    // Loose units (onHand − reserved) of each format's product: what a packer can still turn into bags.
    const templateIds = [...formats.values()].map((f) => f.templateId).filter((x): x is string => Boolean(x))
    const templates = templateIds.length
      ? await this.prisma.wmsPackTemplate.findMany({
          where: { tenantId, id: { in: templateIds } },
          select: { id: true, name: true, lines: { select: { variantId: true, qty: true } } },
        })
      : []
    const variantIds = [...new Set(templates.flatMap((t) => t.lines.map((l) => l.variantId)))]
    const labels = await this.variantLabels(variantIds)
    const levelRows = variantIds.length
      ? await this.prisma.inventoryLevel.findMany({
          where: {
            variantId: { in: variantIds },
            warehouse: { tenantId },
            ...(warehouseIds ? { warehouseId: { in: warehouseIds } } : {}),
            onHand: { gt: 0 },
          },
          select: {
            variantId: true,
            onHand: true,
            reserved: true,
            damaged: true,
            qualityControl: true,
            location: { select: { code: true, heldByUserId: true } },
          },
        })
      : []
    const shelfByVariant = new Map<string, number>()
    const withPackerByVariant = new Map<string, number>()
    const looseByVariant = new Map<string, number>()
    for (const l of levelRows) {
      const held = Boolean(l.location?.heldByUserId)
      const code = l.location?.code ?? ''
      if (held) {
        withPackerByVariant.set(l.variantId, (withPackerByVariant.get(l.variantId) ?? 0) + l.onHand)
      } else if (code !== PREPACK_LOCATION_CODE && code !== STAGING_LOCATION_CODE) {
        const physical = Math.max(0, l.onHand - l.damaged - l.qualityControl)
        shelfByVariant.set(l.variantId, (shelfByVariant.get(l.variantId) ?? 0) + physical)
      }
      looseByVariant.set(
        l.variantId,
        (looseByVariant.get(l.variantId) ?? 0) + Math.max(0, l.onHand - l.reserved),
      )
    }
    const templateById = new Map(templates.map((t) => [t.id, t]))
    const orderById = new Map(items.map((o) => [o.id, o]))
    // Only single-product bags have a clear loose-stock figure (units in the bag = its size).
    const rows = [...formats.values()].map((f) => {
      const t = f.templateId ? templateById.get(f.templateId) : null
      const line = t && t.lines.length === 1 ? t.lines[0]! : null
      const kitLines = t && t.lines.length > 1 ? t.lines : null
      const unconfigured = !t && (f.reason === 'NO_TEMPLATE' || !f.templateId)
      const label = line ? labels.get(line.variantId) : null
      const orderRefs = [...f.orderIds]
        .map((id) => orderById.get(id))
        .filter((o): o is (typeof items)[number] => Boolean(o))
        .map((o) => ({ id: o.id, externalNumber: o.externalNumber }))
      const kind: 'single' | 'kit' | 'unconfigured' = unconfigured ? 'unconfigured' : kitLines ? 'kit' : 'single'
      return {
        templateId: f.templateId,
        name: f.name,
        bags: f.bags,
        oldestConfirmedAt: f.oldestConfirmedAt,
        orders: f.orderIds.size,
        orderRefs,
        kind,
        kitVariantId: unconfigured ? f.variantId : null,
        lines: kitLines
          ? kitLines.map((l) => ({
              variantId: l.variantId,
              qty: l.qty,
              variant: labels.get(l.variantId) ?? null,
            }))
          : null,
        variantId: line?.variantId ?? null,
        productName: label?.title ?? f.name,
        productId: label?.productId ?? null,
        productTitle: label?.productTitle ?? null,
        variantTitle: label?.variantTitle ?? null,
        sku: label?.sku ?? null,
        imageUrl: label?.imageUrl ?? null,
        unitsPerBag: line ? Math.max(1, line.qty) : null,
        shelfUnits: line ? (shelfByVariant.get(line.variantId) ?? 0) : null,
        withPackerUnits: line ? (withPackerByVariant.get(line.variantId) ?? 0) : null,
      }
    })
    // The loose units of one product are shared by its formats: plan them over the waiting bags, largest first.
    const planByVariant = new Map<string, Map<string, number>>()
    for (const variantId of new Set(rows.map((r) => r.variantId).filter((x): x is string => Boolean(x)))) {
      const plan = planWaitingBags(
        looseByVariant.get(variantId) ?? 0,
        rows
          .filter((r) => r.variantId === variantId)
          .map((r) => ({ key: r.templateId ?? r.name, size: r.unitsPerBag ?? 1, bags: r.bags })),
      )
      planByVariant.set(variantId, plan)
    }
    const suggestionLines = new Map<string, number>()
    const packPlanMixed: Array<{ templateId: string; parcels: number }> = []
    for (const r of rows) {
      if (r.kind === 'kit' && r.templateId && r.lines) {
        packPlanMixed.push({ templateId: r.templateId, parcels: r.bags })
        for (const l of r.lines) {
          suggestionLines.set(l.variantId, (suggestionLines.get(l.variantId) ?? 0) + l.qty * r.bags)
        }
      } else if (r.kind === 'single' && r.variantId && r.unitsPerBag) {
        suggestionLines.set(r.variantId, (suggestionLines.get(r.variantId) ?? 0) + r.unitsPerBag * r.bags)
      }
    }
    return {
      orders: items.map(({ lines: _lines, ...o }) => o),
      formats: rows.map((r) => {
        const plan = r.variantId ? planByVariant.get(r.variantId) : null
        return {
          ...r,
          looseUnits: r.variantId ? (looseByVariant.get(r.variantId) ?? 0) : null,
          packable: r.kind === 'unconfigured' ? 0 : plan ? (plan.get(r.templateId ?? r.name) ?? 0) : null,
          packPlan: plan
            ? rows
                .filter((x) => x.variantId === r.variantId && (plan.get(x.templateId ?? x.name) ?? 0) > 0)
                .sort((a, b) => (b.unitsPerBag ?? 1) - (a.unitsPerBag ?? 1))
                .map((x) => ({ unitsPerBag: x.unitsPerBag ?? 1, bags: plan.get(x.templateId ?? x.name) ?? 0 }))
            : null,
        }
      }),
      suggestion: {
        lines: [...suggestionLines.entries()].map(([variantId, qty]) => ({ variantId, qty })),
        packPlanMixed,
      },
    }
  }

  /** « Défaire des colis » : free parcels back to a location, or to Endommagé. */
  async unpack(
    tenantId: string,
    actorUserId: string | null,
    body: {
      warehouseId: string
      templateId: string
      parcels: number
      toLocationId?: string | null
      damaged?: boolean
      reasonCode?: string | null
      note?: string | null
    },
  ) {
    const parcels = Math.trunc(Number(body.parcels))
    if (!Number.isFinite(parcels) || parcels <= 0) throw new BadRequestException(apiMessage('wms.invalidQuantity'))
    await this.inventorySettings.assertStockMutationsAllowed(tenantId)
    const tpl = await this.prisma.wmsPackTemplate.findFirst({
      where: { id: body.templateId, tenantId },
      include: { lines: true },
    })
    if (!tpl) throw new NotFoundException(apiMessage('prepack.templateNotFound'))
    if (body.damaged && !body.reasonCode?.trim()) {
      throw new BadRequestException(apiMessage('handout.damageReasonRequired'))
    }
    const [from, target] = await Promise.all([
      this.prepackLocation(tenantId, body.warehouseId),
      body.damaged
        ? this.damagedLocation(tenantId, body.warehouseId)
        : this.assertReturnLocation(tenantId, body.warehouseId, body.toLocationId),
    ])
    const reason = storedReason('prepackUnpack', { code: tpl.name, parcels })
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.$executeRaw`
        UPDATE "WmsPrepackStock"
        SET "qtyParcels" = "qtyParcels" - ${parcels}::int, "updatedAt" = CURRENT_TIMESTAMP
        WHERE "warehouseId" = ${body.warehouseId} AND "templateId" = ${tpl.id}
          AND "qtyParcels" - "qtyReserved" >= ${parcels}::int
      `
      if (!n) {
        const row = await tx.wmsPrepackStock.findUnique({
          where: { warehouseId_templateId: { warehouseId: body.warehouseId, templateId: tpl.id } },
        })
        throw new BadRequestException(
          apiMessage('prepack.notEnoughParcels', { free: row ? row.qtyParcels - row.qtyReserved : 0, name: tpl.name }),
        )
      }
      for (const l of tpl.lines) {
        const qty = l.qty * parcels
        await this.moveUnits(tx, {
          tenantId,
          warehouseId: body.warehouseId,
          variantId: l.variantId,
          fromLocationId: from.id,
          toLocationId: target.id,
          qty,
          reason,
          actorUserId,
          toBucket: body.damaged ? 'ENDOMMAGE' : undefined,
        })
        if (body.damaged) {
          await this.stock.markDamagedAtLocation(tx, {
            variantId: l.variantId,
            warehouseId: body.warehouseId,
            locationId: target.id,
            qty,
          })
          await tx.wmsDamageReport.create({
            data: {
              tenantId,
              warehouseId: body.warehouseId,
              variantId: l.variantId,
              locationId: target.id,
              qty,
              source: WmsDamageSource.PREPACK,
              reasonCode: body.reasonCode!.trim().slice(0, 40),
              note: body.note?.trim().slice(0, 500) || null,
              reportedByUserId: actorUserId,
            },
          })
        }
      }
      await tx.wmsPrepackBatch.create({
        data: {
          tenantId,
          warehouseId: body.warehouseId,
          templateId: tpl.id,
          kind: body.damaged ? 'DAMAGED' : 'UNPACK',
          parcels,
          actorUserId,
          note: body.note?.trim().slice(0, 500) || null,
        },
      })
    })
    this.notify(tenantId, body.warehouseId)
    return { ok: true as const }
  }

  // ——— Orders ———

  /**
   * « Envoyer en préparation » : orders that exactly match an active template take one free
   * parcel (atomic). Returns the orders that need no pick task (reserved now or before).
   */
  async reserveForOrders(
    tenantId: string,
    warehouseId: string,
    orders: Array<{ id: string; lines: unknown }>,
  ): Promise<Set<string>> {
    const covered = new Set<string>()
    if (!orders.length) return covered
    const live = await this.prisma.wmsPrepackAllocation.findMany({
      where: {
        tenantId,
        orderId: { in: orders.map((o) => o.id) },
        status: { in: [WmsPrepackAllocationStatus.RESERVED, WmsPrepackAllocationStatus.USED] },
      },
      select: { orderId: true },
    })
    for (const a of live) covered.add(a.orderId)
    const pending = orders
      .filter((o) => !covered.has(o.id))
      .map((o) => ({ id: o.id, sig: orderPrepackSignature(o.lines) }))
      .filter((o): o is { id: string; sig: string } => o.sig != null)
    if (!pending.length) return covered
    const templates = await this.prisma.wmsPackTemplate.findMany({
      where: {
        tenantId,
        OR: [{ active: true }, { stocks: { some: { qtyParcels: { gt: 0 } } } }],
        signature: { in: [...new Set(pending.map((o) => o.sig))] },
      },
      select: { id: true, signature: true },
    })
    if (!templates.length) return covered
    const bySig = new Map(templates.map((t) => [t.signature, t.id]))
    const free = await this.prisma.wmsPrepackStock.findMany({
      where: { warehouseId, templateId: { in: templates.map((t) => t.id) } },
      select: { templateId: true, qtyParcels: true, qtyReserved: true },
    })
    const freeBy = new Map(free.map((s) => [s.templateId, s.qtyParcels - s.qtyReserved]))
    for (const o of pending) {
      const templateId = bySig.get(o.sig)
      if (!templateId || (freeBy.get(templateId) ?? 0) <= 0) continue
      try {
        const ok = await this.prisma.$transaction(async (tx) => {
          const n = await tx.$executeRaw`
            UPDATE "WmsPrepackStock"
            SET "qtyReserved" = "qtyReserved" + 1, "updatedAt" = CURRENT_TIMESTAMP
            WHERE "warehouseId" = ${warehouseId} AND "templateId" = ${templateId}
              AND "qtyReserved" < "qtyParcels"
          `
          if (!n) return false
          await tx.wmsPrepackAllocation.create({
            data: { tenantId, orderId: o.id, warehouseId, templateId },
          })
          return true
        })
        if (ok) {
          covered.add(o.id)
          freeBy.set(templateId, (freeBy.get(templateId) ?? 1) - 1)
        } else {
          freeBy.set(templateId, 0)
        }
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          covered.add(o.id)
          continue
        }
        throw err
      }
    }
    return covered
  }

  async releaseForOrder(
    tenantId: string,
    orderId: string,
    tx?: Prisma.TransactionClient,
  ) {
    return this.releaseForOrdersBatch(tenantId, [orderId], tx)
  }

  /** Set-based release of RESERVED parcel allocations for many orders. */
  async releaseForOrdersBatch(
    tenantId: string,
    orderIds: string[],
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    if (!orderIds.length) return 0
    const ids = Prisma.join(orderIds)
    const db = tx ?? this.prisma
    /** Number of bag models whose reservation was freed (0 = nothing was held). */
    return db.$executeRaw`
      WITH released AS (
        UPDATE "WmsPrepackAllocation"
        SET status = 'RELEASED'::"WmsPrepackAllocationStatus",
            "releasedAt" = CURRENT_TIMESTAMP,
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE "tenantId" = ${tenantId}
          AND "orderId" IN (${ids})
          AND status = 'RESERVED'::"WmsPrepackAllocationStatus"
        RETURNING "warehouseId", "templateId"
      ),
      agg AS (
        SELECT "warehouseId", "templateId", COUNT(*)::int AS n
        FROM released
        GROUP BY "warehouseId", "templateId"
      )
      UPDATE "WmsPrepackStock" s
      SET "qtyReserved" = GREATEST(s."qtyReserved" - a.n, 0), "updatedAt" = CURRENT_TIMESTAMP
      FROM agg a
      WHERE s."warehouseId" = a."warehouseId" AND s."templateId" = a."templateId"
    `
  }

  /** Per order: the reserved / used parcel, or a matching template with free parcels. */
  async availabilityForOrders(tenantId: string, orders: Array<{ id: string; lines: unknown; warehouseId: string | null }>) {
    // packQty: 1 = « Unité », N = « Pack ×N » (single-product bag), null for mixed bundles.
    const out = new Map<
      string,
      { status: 'RESERVED' | 'USED' | 'AVAILABLE'; code: string; name: string; packQty: number | null }
    >()
    if (!orders.length) return out
    const allocations = await this.prisma.wmsPrepackAllocation.findMany({
      where: {
        tenantId,
        orderId: { in: orders.map((o) => o.id) },
        status: { in: [WmsPrepackAllocationStatus.RESERVED, WmsPrepackAllocationStatus.USED] },
      },
      select: {
        orderId: true,
        status: true,
        template: { select: { code: true, name: true, lines: { select: { qty: true } } } },
      },
    })
    for (const a of allocations) {
      out.set(a.orderId, {
        status: a.status as 'RESERVED' | 'USED',
        code: a.template.code,
        name: a.template.name,
        packQty: packQtyOf(a.template.lines),
      })
    }
    const rest = orders
      .filter((o) => !out.has(o.id))
      .map((o) => ({ ...o, sig: orderPrepackSignature(o.lines) }))
      .filter((o): o is typeof o & { sig: string } => o.sig != null)
    if (!rest.length) return out
    const templates = await this.prisma.wmsPackTemplate.findMany({
      where: {
        tenantId,
        OR: [{ active: true }, { stocks: { some: { qtyParcels: { gt: 0 } } } }],
        signature: { in: [...new Set(rest.map((o) => o.sig))] },
      },
      select: {
        signature: true,
        code: true,
        name: true,
        lines: { select: { qty: true } },
        stocks: { select: { warehouseId: true, qtyParcels: true, qtyReserved: true } },
      },
    })
    const bySig = new Map(templates.map((t) => [t.signature, t]))
    for (const o of rest) {
      const t = bySig.get(o.sig)
      if (!t) continue
      const free = t.stocks
        .filter((s) => !o.warehouseId || s.warehouseId === o.warehouseId)
        .reduce((n, s) => n + s.qtyParcels - s.qtyReserved, 0)
      if (free > 0) out.set(o.id, { status: 'AVAILABLE', code: t.code, name: t.name, packQty: packQtyOf(t.lines) })
    }
    return out
  }

  /**
   * Pack station: the scanned code is a parcel template. Uses the order's reserved parcel, or
   * takes a free one when picking has not started. null = not a template code (normal scan).
   */
  async useForOrder(
    tenantId: string,
    orderId: string,
    raw: string,
    actorUserId?: string | null,
  ): Promise<
    | null
    | { ok: true; code: string; remainingReserved: number; usedCount: number; totalAllocations: number }
    | { ok: false; code: 'WRONG_PARCEL' | 'NOT_MATCHING' | 'NO_PARCEL' | 'ALREADY_PICKED'; message: ReturnType<typeof apiMessage> }
  > {
    const scanned = raw.trim().toUpperCase()
    if (!looksLikeTemplateCode(scanned)) return null
    const tpl = await this.prisma.wmsPackTemplate.findUnique({
      where: { tenantId_code: { tenantId, code: scanned } },
      include: { lines: true },
    })
    if (!tpl) return null
    const [order, allocations] = await Promise.all([
      this.prisma.order.findFirst({
        where: { id: orderId, tenantId },
        select: { id: true, lines: true, warehouseId: true },
      }),
      this.prisma.wmsPrepackAllocation.findMany({
        where: {
          orderId,
          status: { in: [WmsPrepackAllocationStatus.RESERVED, WmsPrepackAllocationStatus.USED] },
        },
        include: { template: { select: { code: true, name: true } } },
        orderBy: { reservedAt: 'asc' },
      }),
    ])
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))

    const reservedForTpl = allocations.filter(
      (a) => a.status === WmsPrepackAllocationStatus.RESERVED && a.templateId === tpl.id,
    )
    const reservedOther = allocations.filter(
      (a) => a.status === WmsPrepackAllocationStatus.RESERVED && a.templateId !== tpl.id,
    )
    const usedForTpl = allocations.filter(
      (a) => a.status === WmsPrepackAllocationStatus.USED && a.templateId === tpl.id,
    )
    const totalAllocations = allocations.length

    // All matching allocations already used and no other reserved → idempotent complete
    if (totalAllocations > 0 && reservedForTpl.length === 0 && reservedOther.length === 0) {
      if (usedForTpl.length > 0 || allocations.every((a) => a.status === WmsPrepackAllocationStatus.USED)) {
        return {
          ok: true,
          code: tpl.code,
          remainingReserved: 0,
          usedCount: allocations.filter((a) => a.status === WmsPrepackAllocationStatus.USED).length,
          totalAllocations,
        }
      }
    }
    if (reservedForTpl.length === 0 && reservedOther.length > 0) {
      const expectedName = reservedOther[0]!.template?.name ?? ''
      return {
        ok: false,
        code: 'WRONG_PARCEL',
        message: apiMessage('prepack.wrongParcel', { expected: expectedName }),
      }
    }

    const settings = await this.inventorySettings.getSettings(tenantId)
    const parcelOnly = settings.reservationMode === 'PARCEL_ONLY'
    // Classic soft-match path: order signature must match template when no prior allocation
    if (!parcelOnly && reservedForTpl.length === 0 && orderPrepackSignature(order.lines) !== tpl.signature) {
      return { ok: false, code: 'NOT_MATCHING', message: apiMessage('prepack.notMatching', { name: tpl.name }) }
    }
    if (parcelOnly && reservedForTpl.length === 0 && totalAllocations === 0) {
      return { ok: false, code: 'NO_PARCEL', message: apiMessage('prepack.notEnoughParcels', { free: 0, name: tpl.name }) }
    }

    let warehouseId: string | null = reservedForTpl[0]?.warehouseId ?? order.warehouseId ?? null
    if (!warehouseId) warehouseId = settings.defaultWarehouse?.id ?? null
    if (!warehouseId) throw new BadRequestException(apiMessage('inventory.warehouseNotFound'))

    const alloc = reservedForTpl[0] ?? null
    if (!alloc) {
      const picked = await this.prisma.pickTaskLine.findFirst({
        where: {
          qtyPicked: { gt: 0 },
          task: { tenantId, orderId, status: { not: PickTaskStatus.CANCELLED } },
        },
        select: { id: true },
      })
      if (picked) {
        return { ok: false, code: 'ALREADY_PICKED', message: apiMessage('prepack.alreadyPicked') }
      }
    }
    const [from, staging] = await Promise.all([
      this.prepackLocation(tenantId, warehouseId),
      this.stagingLocation(tenantId, warehouseId),
    ])
    const whId = warehouseId
    const reason = storedReason('prepackUse', { code: tpl.name })
    const result = await this.prisma.$transaction(async (tx) => {
      if (alloc) {
        const claimed = await tx.$executeRaw`
          UPDATE "WmsPrepackAllocation"
          SET status = 'USED'::"WmsPrepackAllocationStatus", "usedAt" = CURRENT_TIMESTAMP,
              "usedByUserId" = ${actorUserId ?? null}, "updatedAt" = CURRENT_TIMESTAMP
          WHERE id = ${alloc.id} AND status = 'RESERVED'
        `
        if (!claimed) return 'RACE' as const
        await tx.$executeRaw`
          UPDATE "WmsPrepackStock"
          SET "qtyParcels" = "qtyParcels" - 1, "qtyReserved" = "qtyReserved" - 1, "updatedAt" = CURRENT_TIMESTAMP
          WHERE "warehouseId" = ${whId} AND "templateId" = ${tpl.id}
        `
      } else {
        const n = await tx.$executeRaw`
          UPDATE "WmsPrepackStock"
          SET "qtyParcels" = "qtyParcels" - 1, "updatedAt" = CURRENT_TIMESTAMP
          WHERE "warehouseId" = ${whId} AND "templateId" = ${tpl.id} AND "qtyParcels" - "qtyReserved" > 0
        `
        if (!n) return 'NO_PARCEL' as const
        await tx.wmsPrepackAllocation.create({
          data: {
            tenantId,
            orderId,
            warehouseId: whId,
            templateId: tpl.id,
            status: WmsPrepackAllocationStatus.USED,
            usedAt: new Date(),
            usedByUserId: actorUserId ?? null,
          },
        })
        await tx.pickTask.updateMany({
          where: { tenantId, orderId, status: { in: [PickTaskStatus.OPEN, PickTaskStatus.IN_PROGRESS] } },
          data: { status: PickTaskStatus.CANCELLED, completedAt: new Date() },
        })
      }
      for (const l of tpl.lines) {
        await this.moveUnits(tx, {
          tenantId,
          warehouseId: whId,
          variantId: l.variantId,
          fromLocationId: from.id,
          toLocationId: staging.id,
          qty: l.qty,
          reason,
          actorUserId,
          orderId,
        })
      }
      return 'OK' as const
    })
    if (result === 'RACE') {
      const remaining = await this.prisma.wmsPrepackAllocation.count({
        where: { orderId, status: WmsPrepackAllocationStatus.RESERVED },
      })
      const usedCount = await this.prisma.wmsPrepackAllocation.count({
        where: { orderId, status: WmsPrepackAllocationStatus.USED },
      })
      if (usedCount > 0) {
        return { ok: true, code: tpl.code, remainingReserved: remaining, usedCount, totalAllocations: usedCount + remaining }
      }
      return { ok: false, code: 'NO_PARCEL', message: apiMessage('prepack.notEnoughParcels', { free: 0, name: tpl.name }) }
    }
    if (result === 'NO_PARCEL') {
      return { ok: false, code: 'NO_PARCEL', message: apiMessage('prepack.notEnoughParcels', { free: 0, name: tpl.name }) }
    }
    this.notify(tenantId, whId)
    const remainingReserved = await this.prisma.wmsPrepackAllocation.count({
      where: { orderId, status: WmsPrepackAllocationStatus.RESERVED },
    })
    const usedCount = await this.prisma.wmsPrepackAllocation.count({
      where: { orderId, status: WmsPrepackAllocationStatus.USED },
    })
    return {
      ok: true,
      code: tpl.code,
      remainingReserved,
      usedCount,
      totalAllocations: usedCount + remainingReserved,
    }
  }

  ordersForAvailability(tenantId: string, ids: string[]) {
    return this.prisma.order.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, lines: true, warehouseId: true },
    })
  }

  /**
   * Étiquetage / label scan: mark every RESERVED allocation USED and move units
   * COLIS-PRETS → staging (same stock effect as scanning each template code).
   * Prefer `WmsEtiquetageService.scan` lean path; this remains for non-scan callers.
   */
  async consumeAllReservedForOrder(
    tenantId: string,
    orderId: string,
    actorUserId?: string | null,
  ): Promise<{ used: number; remainingReserved: number }> {
    const reserved = await this.prisma.wmsPrepackAllocation.findMany({
      where: { orderId, tenantId, status: WmsPrepackAllocationStatus.RESERVED },
      include: { template: { include: { lines: true } } },
      orderBy: { reservedAt: 'asc' },
    })
    if (!reserved.length) return { used: 0, remainingReserved: 0 }

    const whIds = [...new Set(reserved.map((a) => a.warehouseId))]
    const locByWh = new Map<string, { fromId: string; stagingId: string }>()
    await Promise.all(
      whIds.map(async (whId) => {
        const [from, staging] = await Promise.all([
          this.prepackLocation(tenantId, whId),
          this.stagingLocation(tenantId, whId),
        ])
        locByWh.set(whId, { fromId: from.id, stagingId: staging.id })
      }),
    )

    const used = await this.prisma.$transaction(
      async (tx) => {
        let n = 0
        for (const alloc of reserved) {
          const whId = alloc.warehouseId
          const tpl = alloc.template
          const locs = locByWh.get(whId)
          if (!locs) continue
          const reason = storedReason('prepackUse', { code: tpl.name })
          const claimed = await tx.$executeRaw`
            UPDATE "WmsPrepackAllocation"
            SET status = 'USED'::"WmsPrepackAllocationStatus", "usedAt" = CURRENT_TIMESTAMP,
                "usedByUserId" = ${actorUserId ?? null}, "updatedAt" = CURRENT_TIMESTAMP
            WHERE id = ${alloc.id} AND status = 'RESERVED'
          `
          if (!claimed) continue
          await tx.$executeRaw`
            UPDATE "WmsPrepackStock"
            SET "qtyParcels" = "qtyParcels" - 1, "qtyReserved" = "qtyReserved" - 1, "updatedAt" = CURRENT_TIMESTAMP
            WHERE "warehouseId" = ${whId} AND "templateId" = ${tpl.id}
          `
          for (const l of tpl.lines) {
            await this.moveUnits(tx, {
              tenantId,
              warehouseId: whId,
              variantId: l.variantId,
              fromLocationId: locs.fromId,
              toLocationId: locs.stagingId,
              qty: l.qty,
              reason,
              actorUserId,
              orderId,
            })
          }
          n += 1
        }
        return n
      },
      { timeout: 30_000, maxWait: 15_000 },
    )

    for (const whId of whIds) this.notify(tenantId, whId)

    const remainingReserved =
      used >= reserved.length
        ? 0
        : await this.prisma.wmsPrepackAllocation.count({
            where: { orderId, status: WmsPrepackAllocationStatus.RESERVED },
          })
    return { used, remainingReserved }
  }

  /**
   * Post-scan finalize: bags already USED + parcel counters already decremented.
   * Move units COLIS-PRETS → staging only (deferred off the HTTP critical path).
   */
  async moveUnitsForClaimedAllocations(
    tenantId: string,
    orderId: string,
    allocationIds: string[],
    actorUserId?: string | null,
  ): Promise<void> {
    if (!allocationIds.length) return
    const allocs = await this.prisma.wmsPrepackAllocation.findMany({
      where: {
        id: { in: allocationIds },
        tenantId,
        orderId,
        status: WmsPrepackAllocationStatus.USED,
      },
      include: { template: { include: { lines: true } } },
    })
    if (!allocs.length) return

    const whIds = [...new Set(allocs.map((a) => a.warehouseId))]
    const locByWh = new Map<string, { fromId: string; stagingId: string }>()
    await Promise.all(
      whIds.map(async (whId) => {
        const [from, staging] = await Promise.all([
          this.prepackLocation(tenantId, whId),
          this.stagingLocation(tenantId, whId),
        ])
        locByWh.set(whId, { fromId: from.id, stagingId: staging.id })
      }),
    )

    await this.prisma.$transaction(
      async (tx) => {
        // A cancel may have put the bags back since the read: move only the bags still USED (locked).
        const still = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "WmsPrepackAllocation"
          WHERE id IN (${Prisma.join(allocs.map((a) => a.id))}) AND status = 'USED'::"WmsPrepackAllocationStatus"
          ORDER BY id
          FOR UPDATE
        `
        const stillIds = new Set(still.map((r) => r.id))
        for (const alloc of allocs) {
          if (!stillIds.has(alloc.id)) continue
          const locs = locByWh.get(alloc.warehouseId)
          if (!locs) continue
          const reason = storedReason('prepackUse', { code: alloc.template.name })
          for (const l of alloc.template.lines) {
            await this.moveUnits(tx, {
              tenantId,
              warehouseId: alloc.warehouseId,
              variantId: l.variantId,
              fromLocationId: locs.fromId,
              toLocationId: locs.stagingId,
              qty: l.qty,
              reason,
              actorUserId,
              orderId,
            })
          }
        }
      },
      { timeout: 30_000, maxWait: 15_000 },
    )
  }

  /**
   * Parcel-mode confirm: resolve each order line to ready bags and reserve them.
   *  - bundle lines: one bag of the bundle's template per unit;
   *  - product lines "variant × N" (incl. EasySell quantity lines): 1 bag "Pack ×N" if free, else the fewest bags
   *    whose sizes add up to exactly N (larger packs first), else the line waits (all-or-nothing per line).
   * Release + re-reserve run in ONE transaction (the caller's `tx`, or a new one), so an agent's quantity change
   * can never leave the order half-reserved. Missing lines → `parcelWaitJson` for « Attente colis ».
   */
  async tryReserveAtConfirm(args: {
    tenantId: string
    orderId: string
    lines: import('./inventory.types').StoredOrderLine[]
    preferredWarehouseId?: string | null
    actorUserId?: string
    /** Same client as the caller’s transaction — never open a nested connection while Order is locked. */
    tx?: Prisma.TransactionClient
  }): Promise<
    | { ok: true; warehouseId: string }
    | {
        ok: false
        warehouseId: string | null
        missing: Array<{ templateId: string | null; name: string; qty: number; reason?: string; variantId?: string }>
        shortages: import('./inventory.types').StockShortage[]
        message?: string
      }
  > {
    const held = await (args.tx ?? this.prisma).order.findFirst({
      where: { id: args.orderId, tenantId: args.tenantId },
      select: { parcelWaitJson: true, warehouseId: true },
    })
    if (isShelfReleaseJson(held?.parcelWaitJson) && (await this.stock.hasActiveReservation(args.orderId, args.tx))) {
      const settings = await this.inventorySettings.getSettings(args.tenantId)
      return { ok: true, warehouseId: held?.warehouseId ?? args.preferredWarehouseId ?? settings.defaultWarehouse?.id ?? '' }
    }
    // Demand resolution may create bag models (default formats): do it on the pool, before any row lock is taken.
    const demand = await this.resolveParcelDemand(args.tenantId, args.lines)
    if (args.tx) return this.reserveDemand(args, demand, args.tx)
    return this.prisma.$transaction((tx) => this.reserveDemand(args, demand, tx), { maxWait: 5000, timeout: 10_000 })
  }

  private async reserveDemand(
    args: {
      tenantId: string
      orderId: string
      preferredWarehouseId?: string | null
    },
    demand: Awaited<ReturnType<WmsPrepackService['resolveParcelDemand']>>,
    db: Prisma.TransactionClient,
  ): Promise<
    | { ok: true; warehouseId: string }
    | {
        ok: false
        warehouseId: string | null
        missing: Array<{ templateId: string | null; name: string; qty: number; reason?: string; variantId?: string }>
        shortages: import('./inventory.types').StockShortage[]
        message?: string
      }
  > {
    await this.releaseForOrder(args.tenantId, args.orderId, db)
    if (demand.missingTemplates.length) {
      const missing = demand.missingTemplates.map((m) => ({
        templateId: null as string | null,
        name: m.title,
        qty: m.qty,
        reason: 'NO_TEMPLATE' as const,
        variantId: m.variantId,
      }))
      await db.order.update({
        where: { id: args.orderId },
        data: {
          parcelWaitJson: missing as never,
          shipmentLastError: apiMessage('inventory.missingPackTemplate').message,
        },
      })
      return {
        ok: false,
        warehouseId: args.preferredWarehouseId ?? null,
        missing,
        shortages: demand.missingTemplates.map((m) => ({
          variantId: m.variantId,
          title: m.title,
          sku: m.sku,
          need: m.qty,
          available: 0,
        })),
        message: apiMessage('inventory.missingPackTemplate').message,
      }
    }
    if (!demand.needs.length && !demand.unitDemands.length) {
      const settings = await this.inventorySettings.getSettings(args.tenantId)
      return { ok: true, warehouseId: args.preferredWarehouseId ?? settings.defaultWarehouse?.id ?? '' }
    }

    const settings = await this.inventorySettings.getSettings(args.tenantId)
    const warehouseId =
      args.preferredWarehouseId ??
      (await db.order.findFirst({
        where: { id: args.orderId, tenantId: args.tenantId },
        select: { warehouseId: true },
      }))?.warehouseId ??
      settings.defaultWarehouse?.id
    if (!warehouseId) {
      throw new BadRequestException(apiMessage('inventory.warehouseNotFound'))
    }

    // Lock every bag model involved, in a stable order (concurrent orders can't deadlock), then read the free counts.
    const templateIds = [
      ...new Set([
        ...demand.needs.map((n) => n.templateId),
        ...demand.unitDemands.flatMap((d) => d.formats.map((f) => f.templateId)),
      ]),
    ].sort()
    const locked = await db.$queryRaw<Array<{ templateId: string; qtyParcels: number; qtyReserved: number }>>`
      SELECT "templateId", "qtyParcels", "qtyReserved"
      FROM "WmsPrepackStock"
      WHERE "warehouseId" = ${warehouseId} AND "templateId" IN (${Prisma.join(templateIds)})
      ORDER BY "templateId"
      FOR UPDATE
    `
    const free = new Map(
      locked.map((r) => [r.templateId, Math.max(0, Number(r.qtyParcels) - Number(r.qtyReserved))] as const),
    )
    const take = new Map<string, number>()
    const reserveBags = (templateId: string, count: number) => {
      free.set(templateId, (free.get(templateId) ?? 0) - count)
      take.set(templateId, (take.get(templateId) ?? 0) + count)
    }

    const missing: Array<{ templateId: string | null; name: string; qty: number; reason?: string }> = []
    for (const need of demand.needs) {
      const want = Math.trunc(need.qty)
      if (want <= 0) continue
      const got = Math.min(want, free.get(need.templateId) ?? 0)
      if (got > 0) reserveBags(need.templateId, got)
      if (want - got > 0) missing.push({ templateId: need.templateId, name: need.name, qty: want - got, reason: 'NO_FREE' })
    }
    for (const d of demand.unitDemands) {
      const plan = planBags(
        d.units,
        d.formats.map((f) => ({ key: f.templateId, size: f.size, free: free.get(f.templateId) ?? 0 })),
      )
      if (plan) {
        for (const pick of plan) reserveBags(pick.key, pick.count)
      } else {
        missing.push({ ...d.wait, reason: 'NO_FREE' })
      }
    }

    for (const [templateId, count] of take) {
      await db.$executeRaw`
        UPDATE "WmsPrepackStock"
        SET "qtyReserved" = "qtyReserved" + ${count}::int, "updatedAt" = CURRENT_TIMESTAMP
        WHERE "warehouseId" = ${warehouseId} AND "templateId" = ${templateId}
      `
      await db.wmsPrepackAllocation.createMany({
        data: Array.from({ length: count }, () => ({
          tenantId: args.tenantId,
          orderId: args.orderId,
          warehouseId,
          templateId,
        })),
      })
    }

    await db.order.update({
      where: { id: args.orderId },
      data: {
        warehouseId,
        parcelWaitJson: missing.length ? (missing as never) : Prisma.DbNull,
      },
    })

    if (missing.length) {
      const detail = missing.map((m) => `${m.qty} × ${m.name}`).join(', ')
      return {
        ok: false,
        warehouseId,
        missing,
        shortages: missing.map((m) => ({
          variantId: m.templateId ?? '',
          title: m.name,
          sku: null,
          need: m.qty,
          available: 0,
        })),
        message: apiMessage('prepack.partialReserve', { detail }).message,
      }
    }
    const heldError = await db.order.findFirst({
      where: { id: args.orderId, tenantId: args.tenantId },
      select: { shipmentLastError: true },
    })
    if (heldError?.shipmentLastError && heldError.shipmentLastError.includes(apiMessage('inventory.missingPackTemplate').message)) {
      await db.order.update({ where: { id: args.orderId }, data: { shipmentLastError: null } })
    }
    this.notify(args.tenantId, warehouseId)
    return { ok: true, warehouseId }
  }

  /**
   * Pack formats of variants = their single-product bag models (one WmsPackTemplate per size). Includes inactive
   * models so « a format the merchant removed » is never recreated by the defaults.
   */
  async packFormatsOf(tenantId: string, variantIds: string[]) {
    const out = new Map<string, Array<{ templateId: string; size: number; name: string; code: string; active: boolean }>>()
    if (!variantIds.length) return out
    const templates = await this.prisma.wmsPackTemplate.findMany({
      where: { tenantId, lines: { some: { variantId: { in: variantIds } } } },
      select: { id: true, name: true, code: true, active: true, lines: { select: { variantId: true, qty: true } } },
    })
    for (const t of templates) {
      if (t.lines.length !== 1) continue
      const line = t.lines[0]!
      const list = out.get(line.variantId) ?? []
      list.push({ templateId: t.id, size: line.qty, name: t.name, code: t.code, active: t.active })
      out.set(line.variantId, list)
    }
    for (const list of out.values()) list.sort((a, b) => a.size - b.size)
    return out
  }

  /**
   * What `syncFormats` would change, without writing: every plain physical variant has « Unité » (×1) plus one bag
   * format per confirmed offer size (`packFormatSizesOf`). A missing format is created, an archived one that is wanted
   * again is reactivated (same id and code), a format that is no longer an offer is archived. Mixed bags and bags of a
   * commercial pack (bundle) are never touched.
   */
  async planFormatSync(tenantId: string, variantIds: string[]): Promise<FormatSyncPlan> {
    const plan: FormatSyncPlan = { create: [], reactivate: [], deactivate: [] }
    const ids = [...new Set(variantIds.filter(Boolean))]
    if (!ids.length) return plan
    const variants = await this.prisma.variant.findMany({
      where: {
        tenantId,
        id: { in: ids },
        isBundle: false,
        isQuantityOffer: false,
        bundleComponents: { none: {} },
      },
      // Stable order: bag-model codes (PK-00000N) are allotted in this order.
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, title: true, product: { select: { title: true } } },
    })
    if (!variants.length) return plan
    const plainIds = variants.map((v) => v.id)
    const [sizesOf, have, bundleLinked] = await Promise.all([
      packFormatSizesOf(this.prisma, tenantId, plainIds),
      this.packFormatsOf(tenantId, plainIds),
      this.prisma.wmsPackTemplate.findMany({
        where: { tenantId, lines: { some: { variantId: { in: plainIds } } }, linkedBundleVariants: { some: {} } },
        select: { id: true },
      }),
    ])
    const keep = new Set(bundleLinked.map((t) => t.id))
    for (const v of variants) {
      const name = displayProductTitle(v.product.title, v.title)
      const wanted = new Set<number>(sizesOf.get(v.id) ?? [1])
      const current = new Map((have.get(v.id) ?? []).map((f) => [f.size, f]))
      for (const size of [...wanted].sort((a, b) => a - b)) {
        const existing = current.get(size)
        if (existing?.active) continue
        if (existing) {
          plan.reactivate.push({ variantId: v.id, size, templateId: existing.templateId, code: existing.code, name: existing.name })
        } else {
          plan.create.push({ variantId: v.id, size, name: size === 1 ? name : `${name} × ${size}`.slice(0, 120) })
        }
      }
      for (const [size, f] of current) {
        if (!f.active || wanted.has(size) || keep.has(f.templateId)) continue
        plan.deactivate.push({ variantId: v.id, size, templateId: f.templateId, code: f.code, name: f.name })
      }
    }
    return plan
  }

  /**
   * Pack formats follow the offers, with nothing to configure (see `planFormatSync`). Idempotent and cheap when nothing
   * changed. Archived, never deleted: bags already made stay in stock and are used up (see `usableFormats`).
   * `replan`: waiting orders (« Colis à préparer ») are re-planned on the new formats — explicit triggers only (offer
   * confirmed / edited / removed, backfill); the lazy syncs of reads and reservations never re-plan.
   */
  async syncFormats(
    tenantId: string,
    variantIds: string[],
    actorUserId?: string | null,
    opts?: { replan?: boolean },
  ): Promise<FormatSyncResult> {
    const plan = await this.planFormatSync(tenantId, variantIds)
    const result = await this.applyFormatSync(tenantId, plan, actorUserId)
    if (opts?.replan && result.created + result.reactivated + result.deactivated > 0) {
      void this.promoteWhenParcelMode(tenantId)
    }
    return result
  }

  /** Whole workspace (workspace default offers changed, backfill), in chunks — see `plainVariantChunks`. */
  async syncAllFormats(
    tenantId: string,
    actorUserId?: string | null,
    opts?: { replan?: boolean },
  ): Promise<FormatSyncResult> {
    const total: FormatSyncResult = { created: 0, reactivated: 0, deactivated: 0 }
    for await (const ids of this.plainVariantChunks(tenantId)) {
      const r = await this.syncFormats(tenantId, ids, actorUserId)
      total.created += r.created
      total.reactivated += r.reactivated
      total.deactivated += r.deactivated
    }
    if (opts?.replan && total.created + total.reactivated + total.deactivated > 0) {
      void this.promoteWhenParcelMode(tenantId)
    }
    return total
  }

  /** Workspace default offers changed: every variant's formats follow, without holding the request. */
  syncAllFormatsInBackground(tenantId: string, actorUserId?: string | null): void {
    void this.syncAllFormats(tenantId, actorUserId, { replan: true }).catch((err) =>
      this.logger.warn(`sync formats ${tenantId}: ${err instanceof Error ? err.message : String(err)}`),
    )
  }

  /** Dry run of `syncAllFormats` (backfill report). */
  async planAllFormats(tenantId: string): Promise<FormatSyncPlan> {
    const plan: FormatSyncPlan = { create: [], reactivate: [], deactivate: [] }
    for await (const ids of this.plainVariantChunks(tenantId)) {
      const p = await this.planFormatSync(tenantId, ids)
      plan.create.push(...p.create)
      plan.reactivate.push(...p.reactivate)
      plan.deactivate.push(...p.deactivate)
    }
    return plan
  }

  /**
   * Plain variants a workspace sweep must look at: those that already have a bag format or carry an offer size of
   * their own. The others get their formats lazily the first time they are ordered, handed out or shown (`syncFormats`
   * from the reads), so a sweep never floods the bag lists with every archived / never-sold variant.
   */
  private async *plainVariantChunks(tenantId: string, size = 500): AsyncGenerator<string[]> {
    let cursor: string | undefined
    for (;;) {
      const rows = await this.prisma.variant.findMany({
        where: {
          tenantId,
          isBundle: false,
          isQuantityOffer: false,
          bundleComponents: { none: {} },
          OR: [
            { packTemplateLines: { some: { template: { tenantId } } } },
            { offers: { some: {} } },
            { usedInBundles: { some: { bundleVariant: { isQuantityOffer: true } } } },
            { mappings: { some: { active: true, unitsPerItem: { gt: 1 } } } },
          ],
        },
        orderBy: { id: 'asc' },
        take: size,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        select: { id: true },
      })
      if (!rows.length) return
      yield rows.map((r) => r.id)
      if (rows.length < size) return
      cursor = rows[rows.length - 1]!.id
    }
  }

  private async applyFormatSync(
    tenantId: string,
    plan: FormatSyncPlan,
    actorUserId?: string | null,
  ): Promise<FormatSyncResult> {
    const result: FormatSyncResult = { created: 0, reactivated: 0, deactivated: 0 }
    if (plan.reactivate.length) {
      await this.prisma.wmsPackTemplate.updateMany({
        where: { tenantId, id: { in: plan.reactivate.map((r) => r.templateId) } },
        data: { active: true },
      })
      result.reactivated = plan.reactivate.length
    }
    // Creates still sequential (unique code allocation), but size-1 templates for the same
    // batch share one ensure path via ensureUnitTemplate.
    for (const c of plan.create) {
      try {
        if (c.size === 1) await this.ensureUnitTemplate(tenantId, c.variantId, actorUserId)
        else {
          await this.createTemplate(tenantId, actorUserId ?? null, {
            name: c.name,
            lines: [{ variantId: c.variantId, qty: c.size }],
          })
        }
        result.created += 1
      } catch (err) {
        // A concurrent sync created it first: fine.
        if (!(err instanceof ConflictException)) throw err
      }
    }
    if (plan.deactivate.length) {
      await this.prisma.wmsPackTemplate.updateMany({
        where: { tenantId, id: { in: plan.deactivate.map((d) => d.templateId) } },
        data: { active: false },
      })
      result.deactivated = plan.deactivate.length
    }
    return result
  }

  /** Active formats + ready-parcel stock of each variant (product page + dotation). */
  async packFormatsView(tenantId: string, variantIds: string[]) {
    await this.syncFormats(tenantId, variantIds)
    const formats = await this.packFormatsOf(tenantId, variantIds)
    const ids = [...formats.values()].flatMap((l) => l.map((f) => f.templateId))
    const stocks = ids.length
      ? await this.prisma.wmsPrepackStock.findMany({
          where: { tenantId, templateId: { in: ids } },
          select: { templateId: true, qtyParcels: true, qtyReserved: true },
        })
      : []
    const stockOf = new Map<string, { parcels: number; reserved: number }>()
    for (const s of stocks) {
      const cur = stockOf.get(s.templateId) ?? { parcels: 0, reserved: 0 }
      cur.parcels += s.qtyParcels
      cur.reserved += s.qtyReserved
      stockOf.set(s.templateId, cur)
    }
    return {
      items: variantIds.map((variantId) => ({
        variantId,
        formats: (formats.get(variantId) ?? []).map((f) => {
          const st = stockOf.get(f.templateId) ?? { parcels: 0, reserved: 0 }
          return { ...f, parcels: st.parcels, reserved: st.reserved, free: st.parcels - st.reserved }
        }),
      })),
    }
  }

  async resolveParcelDemand(
    tenantId: string,
    lines: import('./inventory.types').StoredOrderLine[],
  ): Promise<{
    /** Bundle lines: `qty` bags of the bundle's template. */
    needs: ParcelNeed[]
    /** Product lines "variant × N" (and quantity offers, in base units): planned over the variant's pack formats. */
    unitDemands: UnitDemand[]
    missingTemplates: Array<{ variantId: string; title: string; sku: string | null; qty: number; isBundle: boolean }>
  }> {
    const needsMap = new Map<string, ParcelNeed>()
    const unitDemands: UnitDemand[] = []
    const missingTemplates: Array<{
      variantId: string
      title: string
      sku: string | null
      qty: number
      isBundle: boolean
    }> = []

    const lineVariantIds = [
      ...new Set(
        lines
          .filter((l) => l.variantId && l.requiresShipping !== false && l.lineType !== 'CUSTOM')
          .map((l) => l.variantId as string),
      ),
    ]
    if (!lineVariantIds.length) return { needs: [], unitDemands: [], missingTemplates: [] }

    // Quantity offers ("2 pièces"): their units are packed from the base item's formats.
    const offers = await loadOfferInfo(this.prisma, lineVariantIds)
    const variantIds = [...new Set([...lineVariantIds, ...[...offers.values()].map((o) => o.baseVariantId)])]
    const variants = await this.prisma.variant.findMany({
      where: { tenantId, id: { in: variantIds } },
      select: {
        id: true,
        sku: true,
        title: true,
        isBundle: true,
        packTemplateId: true,
        packTemplate: { select: { id: true, name: true, code: true, active: true, lines: { select: { variantId: true, qty: true } } } },
        product: { select: { title: true } },
        bundleComponents: { select: { componentVariantId: true }, take: 1 },
      },
    })
    const byId = new Map(variants.map((v) => [v.id, v]))
    const linkedCustom = (v: (typeof variants)[number]) => {
      const tpl = v.packTemplate?.active ? v.packTemplate : null
      if (!tpl) return false
      return !(tpl.lines.length === 1 && tpl.lines[0]!.variantId === v.id)
    }
    const isPlain = (v: (typeof variants)[number]) =>
      !v.isBundle && v.bundleComponents.length === 0 && !linkedCustom(v)

    const templateFor = async (v: (typeof variants)[number]) => {
      let template: { id: string; name: string; code: string; active: boolean } | null =
        v.packTemplate?.active ? v.packTemplate : null
      if (!template) {
        const sig = prepackSignature([{ variantId: v.id, qty: 1 }])
        template = await this.prisma.wmsPackTemplate.findFirst({
          where: { tenantId, signature: sig, active: true },
          select: { id: true, name: true, code: true, active: true },
        })
      }
      if (!template) template = await this.ensureUnitTemplate(tenantId, v.id)
      return template
    }

    // Default formats (×1/×2/×3) are created the first time a plain variant is ordered.
    const plainIds = variants.filter(isPlain).map((v) => v.id)
    await this.syncFormats(tenantId, plainIds)
    const formatsByVariant = await this.packFormatsOf(tenantId, plainIds)
    // An archived format (its offer was removed) keeps serving orders while it still holds free bags.
    const archivedIds = [...formatsByVariant.values()].flatMap((l) => l.filter((f) => !f.active).map((f) => f.templateId))
    const archivedWithStock = new Set(
      archivedIds.length
        ? (
            await this.prisma.wmsPrepackStock.findMany({
              where: { tenantId, templateId: { in: archivedIds }, qtyParcels: { gt: 0 } },
              select: { templateId: true, qtyParcels: true, qtyReserved: true },
            })
          )
            .filter((x) => x.qtyParcels > x.qtyReserved)
            .map((x) => x.templateId)
        : [],
    )

    const addNeed = (need: ParcelNeed) => {
      const cur = needsMap.get(need.templateId)
      if (cur) cur.qty += need.qty
      else needsMap.set(need.templateId, need)
    }

    /** "variant × units" over the variant's active pack formats; the missing-line label asks for the exact Pack ×N. */
    const addUnitDemand = async (v: (typeof variants)[number], units: number) => {
      const unit = await templateFor(v)
      if (!unit) {
        missingTemplates.push({
          variantId: v.id,
          title: displayProductTitle(v.product.title, v.title),
          sku: v.sku,
          qty: units,
          isBundle: false,
        })
        return
      }
      const all = formatsByVariant.get(v.id) ?? []
      const active = all.filter((f) => f.active)
      if (!active.some((f) => f.templateId === unit.id)) {
        active.push({ templateId: unit.id, size: 1, name: unit.name, code: unit.code, active: true })
      }
      // Waiting always asks for an active format; reservation may also draw on archived formats that still hold bags.
      const usable = [...active, ...all.filter((f) => !f.active && archivedWithStock.has(f.templateId))]
      const exact = active.find((f) => f.size === units)
      unitDemands.push({
        variantId: v.id,
        name: displayProductTitle(v.product.title, v.title),
        units,
        formats: usable.map((f) => ({ templateId: f.templateId, size: f.size, name: f.name, code: f.code })),
        wait: exact
          ? { templateId: exact.templateId, name: exact.name, qty: 1 }
          : { templateId: unit.id, name: unit.name, qty: units },
      })
    }

    // A line of N units asks for the ×N bag when that format exists, else N × Unité (see MERGE_SAME_VARIANT_LINES).
    const unitLines: Array<{ variantId: string; units: number }> = []
    for (const line of lines) {
      if (!line.variantId || line.requiresShipping === false || line.lineType === 'CUSTOM') continue
      const qty = Math.trunc(Number(line.quantity) || 0)
      if (qty <= 0) continue
      const v = byId.get(line.variantId)
      if (!v) continue

      const offer = offers.get(line.variantId)
      if (offer) {
        if (byId.has(offer.baseVariantId)) unitLines.push({ variantId: offer.baseVariantId, units: qty * offer.qty })
        continue
      }

      if (isPlain(v)) {
        unitLines.push({ variantId: v.id, units: qty })
        continue
      }

      const template = await templateFor(v)
      if (!template) {
        missingTemplates.push({
          variantId: v.id,
          title: displayProductTitle(v.product.title, v.title),
          sku: v.sku,
          qty,
          isBundle: v.isBundle,
        })
        continue
      }
      addNeed({ templateId: template.id, name: template.name, code: template.code, qty })
    }
    for (const d of lineUnitDemands(unitLines)) await addUnitDemand(byId.get(d.variantId)!, d.units)
    return { needs: [...needsMap.values()], unitDemands, missingTemplates }
  }

  /** Active "N× base" model of an offer (created on first use; a model the merchant deactivated is respected). */
  async activeDedicatedTemplate(
    tenantId: string,
    base: { id: string; title: string; product: { title: string } },
    n: number,
  ): Promise<{ id: string; name: string; code: string } | null> {
    const signature = prepackSignature(normalizePrepackLines([{ variantId: base.id, qty: n }]))
    const existing = await this.prisma.wmsPackTemplate.findUnique({
      where: { tenantId_signature: { tenantId, signature } },
      select: { id: true, name: true, code: true, active: true },
    })
    if (existing) return existing.active ? existing : null
    const created = await this.createTemplate(tenantId, null, {
      name: `${displayProductTitle(base.product.title, base.title)} × ${n}`.slice(0, 120),
      lines: [{ variantId: base.id, qty: n }],
    })
    return { id: created.id, name: created.name, code: created.code }
  }

  async listVariantsMissingTemplate(tenantId: string) {
    const variants = await this.prisma.variant.findMany({
      where: {
        tenantId,
        requiresShipping: true,
        isQuantityOffer: false,
        OR: [{ packTemplateId: null }, { packTemplate: { active: false } }],
      },
      select: {
        id: true,
        sku: true,
        title: true,
        isBundle: true,
        product: { select: { title: true, status: true } },
      },
      take: 200,
    })
    const missing: Array<{ variantId: string; title: string; sku: string | null; isBundle: boolean }> = []
    for (const v of variants) {
      if (v.product.status === 'ARCHIVED') continue
      const sig = prepackSignature([{ variantId: v.id, qty: 1 }])
      const tpl = await this.prisma.wmsPackTemplate.findFirst({
        where: { tenantId, signature: sig, active: true },
        select: { id: true },
      })
      if (tpl) continue
      missing.push({
        variantId: v.id,
        title: displayProductTitle(v.product.title, v.title),
        sku: v.sku,
        isBundle: v.isBundle,
      })
    }
    return missing
  }

  /**
   * Intact return: USED parcels → qtyParcels++ on COLIS-PRETS + units onto that location.
   * Allocation rows stay USED (ship history); a RETURN batch journals the restore.
   */
  async restoreIntactParcelsForOrder(args: {
    tenantId: string
    orderId: string
    actorUserId?: string | null
    tx?: Tx
    maxParcels?: number
  }): Promise<{ restored: number; byTemplate: Array<{ templateId: string; code: string; name: string; qty: number }> }> {
    const run = async (tx: Tx) => {
      const used = await tx.wmsPrepackAllocation.findMany({
        where: {
          tenantId: args.tenantId,
          orderId: args.orderId,
          status: WmsPrepackAllocationStatus.USED,
        },
        include: { template: { select: { id: true, code: true, name: true, lines: true } } },
        orderBy: { usedAt: 'asc' },
      })
      const take = args.maxParcels != null ? used.slice(0, Math.max(0, args.maxParcels)) : used
      type Group = {
        templateId: string
        code: string
        name: string
        qty: number
        lines: (typeof take)[number]['template']['lines']
        warehouseId: string
      }
      const byTemplate = new Map<string, Group>()
      for (const a of take) {
        const cur = byTemplate.get(a.templateId)
        if (cur) cur.qty += 1
        else {
          byTemplate.set(a.templateId, {
            templateId: a.templateId,
            code: a.template.code,
            name: a.template.name,
            qty: 1,
            lines: a.template.lines,
            warehouseId: a.warehouseId,
          })
        }
      }
      let restored = 0
      for (const group of byTemplate.values()) {
        const prepackLoc = await this.prepackLocation(args.tenantId, group.warehouseId)
        const recvId = await this.locations.receivingLocationId(args.tenantId, group.warehouseId, tx)
        const reason = storedReason('prepackReturnIntact', { code: group.name, parcels: group.qty })
        await tx.$executeRaw`
          INSERT INTO "WmsPrepackStock" (id, "tenantId", "warehouseId", "templateId", "qtyParcels", "updatedAt")
          VALUES (${`ps_${group.warehouseId.slice(-8)}_${group.templateId}`}, ${args.tenantId}, ${group.warehouseId}, ${group.templateId}, ${group.qty}::int, CURRENT_TIMESTAMP)
          ON CONFLICT ("warehouseId", "templateId")
          DO UPDATE SET "qtyParcels" = "WmsPrepackStock"."qtyParcels" + EXCLUDED."qtyParcels", "updatedAt" = CURRENT_TIMESTAMP
        `
        for (const l of group.lines) {
          const qty = l.qty * group.qty
          await this.stock.returnLine({
            tenantId: args.tenantId,
            orderId: args.orderId,
            variantId: l.variantId,
            qty,
            mode: 'RETURN_IN',
            actorUserId: args.actorUserId ?? undefined,
            warehouseId: group.warehouseId,
            tx,
            skipPromote: true,
          })
          if (recvId !== prepackLoc.id) {
            await this.moveUnits(tx, {
              tenantId: args.tenantId,
              warehouseId: group.warehouseId,
              variantId: l.variantId,
              fromLocationId: recvId,
              toLocationId: prepackLoc.id,
              qty,
              reason,
              actorUserId: args.actorUserId,
              orderId: args.orderId,
              check: 'physical',
              onShort: (available) =>
                new BadRequestException(apiMessage('prepack.notEnoughParcels', { free: available, name: group.name })),
            })
          }
        }
        await tx.wmsPrepackBatch.create({
          data: {
            tenantId: args.tenantId,
            warehouseId: group.warehouseId,
            templateId: group.templateId,
            kind: 'RETURN',
            parcels: group.qty,
            actorUserId: args.actorUserId ?? null,
            note: `order:${args.orderId}`,
          },
        })
        restored += group.qty
      }
      return {
        restored,
        byTemplate: [...byTemplate.values()].map((g) => ({
          templateId: g.templateId,
          code: g.code,
          name: g.name,
          qty: g.qty,
        })),
      }
    }
    const result = args.tx ? await run(args.tx) : await this.prisma.$transaction((tx) => run(tx))
    if (result.restored > 0) {
      const wh = (
        await this.prisma.wmsPrepackAllocation.findFirst({
          where: { orderId: args.orderId, tenantId: args.tenantId },
          select: { warehouseId: true },
        })
      )?.warehouseId
      if (wh) this.notify(args.tenantId, wh)
    }
    return result
  }

  /**
   * An order leaves the flow (cancelled, back to pending, returned) while its scanned bags never left the ledger: their
   * units still sit in STAGING-OUT (or in COLIS-PRETS while the post-scan move is pending), engaged by nothing.
   *  - default: the bags go back to COLIS-PRETS as free ready bags, flagged « Étiquette à retirer »;
   *  - `loose`: the bags are opened (damaged / partial / QC return): units back loose on the default location,
   *    `damaged` units per variant marked Endommagé there, everything in QC when `qc`.
   * No-op once the order has a SHIP movement (the units already left). The USED allocations become RELEASED, so a
   * re-confirmed order never counts its old bags again.
   */
  async restoreStagedBagsForOrder(args: {
    tenantId: string
    orderId: string
    tx: Tx
    actorUserId?: string | null
    loose?: { damaged: Map<string, number>; qc?: boolean } | null
  }): Promise<{ parcels: number; warehouseIds: string[]; variantIds: string[] }> {
    const { tx, tenantId, orderId } = args
    const none = { parcels: 0, warehouseIds: [] as string[], variantIds: [] as string[] }
    const shipped = await tx.inventoryMovement.findFirst({
      where: { tenantId, orderId, type: InventoryMovementType.SHIP },
      select: { id: true },
    })
    if (shipped) return none
    const used = await tx.$queryRaw<Array<{ id: string; warehouseId: string; templateId: string }>>`
      SELECT id, "warehouseId", "templateId" FROM "WmsPrepackAllocation"
      WHERE "tenantId" = ${tenantId} AND "orderId" = ${orderId} AND status = 'USED'::"WmsPrepackAllocationStatus"
      ORDER BY id
      FOR UPDATE
    `
    if (!used.length) return none
    const templates = await tx.wmsPackTemplate.findMany({
      where: { id: { in: [...new Set(used.map((u) => u.templateId))] } },
      select: { id: true, name: true, lines: { select: { variantId: true, qty: true } } },
    })
    const tplById = new Map(templates.map((t) => [t.id, t]))
    const byWarehouse = new Map<string, Map<string, number>>()
    for (const u of used) {
      const bags = byWarehouse.get(u.warehouseId) ?? new Map<string, number>()
      bags.set(u.templateId, (bags.get(u.templateId) ?? 0) + 1)
      byWarehouse.set(u.warehouseId, bags)
    }

    const damagedLeft = new Map(args.loose?.damaged ?? [])
    const variantIds = new Set<string>()
    let parcels = 0
    for (const [warehouseId, bags] of byWarehouse) {
      const [prepackLoc, stagingLoc] = await Promise.all([
        this.prepackLocation(tenantId, warehouseId),
        this.stagingLocation(tenantId, warehouseId),
      ])
      const shelfId = args.loose ? (await this.locations.ensureDefaultLocation(tenantId, warehouseId)).id : null
      // This order's own units in STAGING-OUT (never another order's): its MOVE rows in minus out.
      const stagedRows = await tx.$queryRaw<Array<{ variantId: string; qty: number }>>`
        SELECT "variantId",
               (SUM(CASE WHEN "locationToId" = ${stagingLoc.id} THEN qty ELSE 0 END)
                - SUM(CASE WHEN "locationFromId" = ${stagingLoc.id} THEN qty ELSE 0 END))::int AS qty
        FROM "InventoryMovement"
        WHERE "orderId" = ${orderId} AND type = 'MOVE'::"InventoryMovementType"
          AND ("locationToId" = ${stagingLoc.id} OR "locationFromId" = ${stagingLoc.id})
        GROUP BY "variantId"
      `
      const stagedLeft = new Map(stagedRows.map((r) => [r.variantId, Math.max(0, r.qty)]))
      for (const [templateId, count] of bags) {
        const tpl = tplById.get(templateId)
        if (!tpl) continue
        const reason = args.loose
          ? storedReason('prepackRestoreLoose', { code: tpl.name })
          : storedReason('prepackRestoreStaged', { code: tpl.name, parcels: count })
        for (const line of tpl.lines) {
          const units = line.qty * count
          const fromStaging = Math.min(units, stagedLeft.get(line.variantId) ?? 0)
          stagedLeft.set(line.variantId, (stagedLeft.get(line.variantId) ?? 0) - fromStaging)
          const target = shelfId ?? prepackLoc.id
          const move = async (fromLocationId: string, qty: number) => {
            if (qty <= 0 || fromLocationId === target) return
            await this.moveUnits(tx, {
              tenantId,
              warehouseId,
              variantId: line.variantId,
              fromLocationId,
              toLocationId: target,
              qty,
              reason,
              actorUserId: args.actorUserId,
              orderId,
              check: 'physical',
            })
          }
          await move(stagingLoc.id, fromStaging)
          // Not moved to STAGING-OUT yet (post-scan move pending): still in COLIS-PRETS.
          if (shelfId) await move(prepackLoc.id, units - fromStaging)
          if (shelfId) {
            const damaged = Math.min(units, damagedLeft.get(line.variantId) ?? 0)
            damagedLeft.set(line.variantId, (damagedLeft.get(line.variantId) ?? 0) - damaged)
            if (damaged > 0) {
              await this.stock.markDamagedAtLocation(tx, { variantId: line.variantId, warehouseId, locationId: shelfId, qty: damaged })
            }
            if (args.loose?.qc && units - damaged > 0) {
              await this.stock.markQcAtLocation(tx, { variantId: line.variantId, warehouseId, locationId: shelfId, qty: units - damaged })
            }
          }
          variantIds.add(line.variantId)
        }
        if (!shelfId) {
          await tx.$executeRaw`
            INSERT INTO "WmsPrepackStock" (id, "tenantId", "warehouseId", "templateId", "qtyParcels", "labelsToRemove", "updatedAt")
            VALUES (${`ps_${warehouseId.slice(-8)}_${templateId}`}, ${tenantId}, ${warehouseId}, ${templateId}, ${count}::int, ${count}::int, CURRENT_TIMESTAMP)
            ON CONFLICT ("warehouseId", "templateId")
            DO UPDATE SET "qtyParcels" = "WmsPrepackStock"."qtyParcels" + EXCLUDED."qtyParcels",
                          "labelsToRemove" = "WmsPrepackStock"."labelsToRemove" + EXCLUDED."labelsToRemove",
                          "updatedAt" = CURRENT_TIMESTAMP
          `
          await tx.wmsPrepackBatch.create({
            data: {
              tenantId,
              warehouseId,
              templateId,
              kind: 'RESTORE',
              parcels: count,
              actorUserId: args.actorUserId ?? null,
              note: `order:${orderId}`,
            },
          })
        }
        parcels += count
      }
    }
    await tx.wmsPrepackAllocation.updateMany({
      where: { tenantId, id: { in: used.map((u) => u.id) }, status: WmsPrepackAllocationStatus.USED },
      data: { status: WmsPrepackAllocationStatus.RELEASED, releasedAt: new Date() },
    })
    return { parcels, warehouseIds: [...byWarehouse.keys()], variantIds: [...variantIds] }
  }

  /** « Étiquette à retirer » done: the old labels were taken off these bags. */
  async clearLabelsToRemove(tenantId: string, warehouseId: string, templateId: string, count?: number) {
    const row = await this.prisma.wmsPrepackStock.findUnique({
      where: { warehouseId_templateId: { warehouseId, templateId } },
      select: { tenantId: true, labelsToRemove: true },
    })
    if (!row || row.tenantId !== tenantId) throw new NotFoundException(apiMessage('prepack.templateNotFound'))
    const take = Math.min(row.labelsToRemove, count ?? row.labelsToRemove)
    if (take > 0) {
      await this.prisma.wmsPrepackStock.update({
        where: { warehouseId_templateId: { warehouseId, templateId } },
        data: { labelsToRemove: { decrement: take } },
      })
      this.notify(tenantId, warehouseId)
    }
    return { cleared: take, left: row.labelsToRemove - take }
  }

  private readonly promoteChain = new Map<string, Promise<unknown>>()

  /** Frees from cancels / label removal: promote only in « Colis prêts uniquement » workspaces. Never throws. */
  async promoteWhenParcelMode(tenantId: string): Promise<void> {
    try {
      const settings = await this.inventorySettings.getSettings(tenantId)
      if (settings.reservationMode !== 'PARCEL_ONLY') return
      await this.promoteAwaitingParcelFifo(tenantId)
    } catch (err) {
      this.logger.warn(`promote parcels: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  /**
   * A ready bag became available (declared, returned, freed): promote the oldest AWAITING_PARCEL orders first
   * (by confirmation date). Runs one at a time per workspace so two triggers never fight over the same bag.
   */
  async promoteAwaitingParcelFifo(tenantId: string, warehouseId?: string) {
    const previous = this.promoteChain.get(tenantId) ?? Promise.resolve()
    const run = previous.catch(() => undefined).then(() => this.promoteWaitingNow(tenantId, warehouseId))
    this.promoteChain.set(tenantId, run)
    try {
      return await run
    } finally {
      if (this.promoteChain.get(tenantId) === run) this.promoteChain.delete(tenantId)
    }
  }

  private async promoteWaitingNow(tenantId: string, warehouseId?: string) {
    // Fast path: set-based FIFO for orders waiting on a single 1× bag of one template.
    const stocks = await this.prisma.wmsPrepackStock.findMany({
      where: {
        tenantId,
        ...(warehouseId ? { warehouseId } : {}),
        qtyParcels: { gt: 0 },
      },
      select: { warehouseId: true, templateId: true, qtyParcels: true, qtyReserved: true },
    })
    let promoted = 0
    const freeByWh = new Map<string, Array<{ templateId: string; free: number }>>()
    for (const s of stocks) {
      const free = s.qtyParcels - s.qtyReserved
      if (free <= 0) continue
      const list = freeByWh.get(s.warehouseId) ?? []
      list.push({ templateId: s.templateId, free })
      freeByWh.set(s.warehouseId, list)
    }
    for (const [whId, list] of freeByWh) {
      await this.prisma.$transaction(async (tx) => {
        for (const row of list) {
          const ids = await this.assignFreeBagsFifo(tx, {
            tenantId,
            warehouseId: whId,
            templateId: row.templateId,
            bags: row.free,
          })
          promoted += ids.length
        }
      })
    }

    // Complex waits (multi-line / multi-bag): one shared transaction, no nested pool round-trips.
    const waiting = await this.prisma.order.findMany({
      where: {
        tenantId,
        status: OrderStatus.AWAITING_PARCEL,
        ...(warehouseId ? { warehouseId } : {}),
      },
      select: { id: true, lines: true, warehouseId: true, confirmedAt: true },
      orderBy: [{ confirmedAt: 'asc' }, { createdAt: 'asc' }],
      take: 100,
    })
    if (!waiting.length) return { promoted }

    const transitions = this.moduleRef.get(OrderTransitionService, { strict: false })
    await this.prisma.$transaction(
      async (tx) => {
        for (const order of waiting) {
          const result = await this.tryReserveAtConfirm({
            tenantId,
            orderId: order.id,
            lines: order.lines as import('./inventory.types').StoredOrderLine[],
            preferredWarehouseId: order.warehouseId ?? warehouseId,
            tx,
          })
          if (!result.ok) continue
          await transitions.transition(order.id, OrderStatus.CONFIRMED, {
            tenantId,
            reason: storedReason('reReserveAfterEdit').reason,
            source: 'system',
            tx,
          })
          promoted += 1
        }
      },
      { timeout: 30_000, maxWait: 10_000 },
    )
    return { promoted }
  }
}

function packQtyOf(lines: Array<{ qty: number }>): number | null {
  return lines.length === 1 ? lines[0]!.qty : null
}
