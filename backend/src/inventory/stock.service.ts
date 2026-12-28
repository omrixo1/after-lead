import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  forwardRef,
} from '@nestjs/common'
import {
  InventoryMovementType,
  OrderStatus,
  Prisma,
  StockSourceMode,
  type InventoryLevel,
} from '@prisma/client'
import type { StoredReasonFields } from '@afterlead/shared'

import { NotificationsService } from '../apps/core/notifications.service'
import { apiMessage } from '../common/api-text'
import { scopeJobTenants } from '../common/jobs-scope'
import { reasonWithCode, storedReason } from '../common/stored-reason'
import { PrismaService } from '../prisma/prisma.service'
import { mapLimit, REQUEST_DB_CONCURRENCY } from '../common/map-limit'
import { perfStep } from '../common/perf-trace'
import { loadOfferInfo } from './quantity-offers'
import { excludeOpeningOffsetMovementsWhere } from './movement-opening-offset'
import { planBags } from './pack-allocation'
import { StockPushService } from './stock-push.service'
import {
  availableOf,
  formatStockHoldReason,
  type StockShortage,
  type StoredOrderLine,
} from './inventory.types'
import {
  LEVEL_LOCATION_SELECT,
  NOT_HELD_LEVEL,
  loadBagEngaged,
  positionOf,
  type BagEngaged,
} from './stock-position'
import { isGiftCardProduct, isPhysicalVariant } from './gift-card'
import { InventorySettingsService } from './inventory-settings.service'
import { providerWarehouseRole } from './provider-warehouse'
import { planAllocation, type AllocPlan } from './stock-allocation'
import {
  readProductSellWithoutStockOverride,
  readSellWithoutStockMode,
  readShopifyContinueByVariant,
  resolveSellWithoutStock,
} from './sell-without-stock'
import { StockLayerService } from './stock-layer.service'
import { WarehouseSelectionService, type DemandMap } from './warehouse-selection.service'
import { WarehouseService } from './warehouse.service'
import { WmsLocationService } from './wms-location.service'
import { WmsStructureService } from './wms-structure.service'
import { KitCandidatesService } from './kit-candidates.service'

type Tx = Prisma.TransactionClient

type CatalogVariant = Prisma.VariantGetPayload<{
  include: { product: { select: { id: true; sellWithoutStock: true; title: true } } }
}>
type DemandCatalog = {
  variantById: Map<string, CatalogVariant & { bundleComponents: Prisma.BundleComponentGetPayload<object>[] }>
  componentById: Map<string, CatalogVariant>
}

@Injectable()
export class StockService {
  private readonly logger = new Logger(StockService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly warehouses: WarehouseService,
    private readonly warehouseSelection: WarehouseSelectionService,
    private readonly wmsLocations: WmsLocationService,
    private readonly stockLayers: StockLayerService,
    private readonly notifications: NotificationsService,
    @Inject(forwardRef(() => InventorySettingsService))
    private readonly inventorySettings: InventorySettingsService,
    @Optional() private readonly stockPush?: StockPushService,
    @Optional() private readonly stockEvents?: import('./stock-events.service').StockEventsService,
    @Optional() private readonly wmsStructure?: WmsStructureService,
    @Optional()
    @Inject(forwardRef(() => KitCandidatesService))
    private readonly kitCandidates?: KitCandidatesService,
  ) {}

  async getSettings(tenantId: string) {
    return this.inventorySettings.getSettings(tenantId)
  }

  async patchSettings(
    tenantId: string,
    patch: Partial<{
      allowConfirmUnmapped: boolean
      defaultReorderPoint: number
      lowStockNotify: boolean
      channelInventoryLocationId: string | null
      warehouseSelectionMode: 'DEFAULT' | 'PRIORITY' | 'PROXIMITY'
      manualOrderStageId: string | null
      manualOrderShippingFee: number
      addShippingToFreeChannelOrders: boolean
      allowConfirmWithoutParcel: boolean
      blockOrdersWithoutStockBeforeConfirm: boolean
      sellWithoutStockMode: 'NEVER' | 'ALWAYS' | 'FOLLOW_SHOPIFY'
      qcAlertHours: number
      wmsEnabled: boolean
      wmsPackVerify: boolean
      wmsWavePicking: boolean
      wmsIssueRule: 'FIFO' | 'FEFO'
      warehouseReleaseMode: 'AUTO_ON_CONFIRM' | 'BATCH_SCHEDULE' | 'MANUAL'
      warehouseReleaseTimes: string[]
    }>,
    role?: import('@prisma/client').MembershipRole | null,
    actor?: { userId?: string | null; role?: import('@prisma/client').MembershipRole | null } | null,
  ) {
    return this.inventorySettings.patchSettings(tenantId, patch, role, actor)
  }

  private async resolveWarehouseId(
    tenantId: string,
    warehouseId: string | null | undefined,
    db: Tx | PrismaService = this.prisma,
  ) {
    if (warehouseId) {
      const wh = await db.warehouse.findFirst({
        where: { id: warehouseId, tenantId, archivedAt: null },
      })
      if (!wh) throw new BadRequestException(apiMessage('inventory.warehouseNotFound'))
      return wh
    }
    return this.warehouses.ensureDefaultWarehouse(tenantId, db)
  }

  private async orderWarehouse(
    tenantId: string,
    orderId: string,
    db: Tx | PrismaService = this.prisma,
  ) {
    const order = await db.order.findFirst({
      where: { id: orderId, tenantId },
      select: { warehouseId: true, shippingGov: true },
    })
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    if (order.warehouseId) {
      const wh = await db.warehouse.findFirst({
        where: { id: order.warehouseId, tenantId },
      })
      if (wh) return { warehouse: wh, shippingGov: order.shippingGov }
    }
    const warehouse = await this.warehouses.ensureDefaultWarehouse(tenantId, db)
    return { warehouse, shippingGov: order.shippingGov }
  }

  /** @deprecated prefer availableOf(..., channelMode) from inventory.types */
  availableOf(level: Pick<InventoryLevel, 'onHand' | 'reserved'>, channelMode = false) {
    return availableOf(level, channelMode)
  }

  /**
   * Expand order lines (bundles → components). Returns variantId → qty needed.
   * CUSTOM / UNMAPPED without variantId are ignored (no stock).
   * sellWithoutStock is the effective tenant card + per-product override.
   */
  async expandDemand(
    tenantId: string,
    lines: StoredOrderLine[],
    db: Tx | PrismaService = this.prisma,
  ): Promise<DemandMap> {
    const catalog = await this.loadDemandCatalog(tenantId, [lines], db)
    const policy = await this.loadSellWithoutStockPolicy(tenantId, db)
    return this.buildDemand(lines, catalog, policy)
  }

  /** expandDemand for several orders with one catalog load. */
  async expandDemandMany(
    tenantId: string,
    linesPerOrder: StoredOrderLine[][],
    db: Tx | PrismaService = this.prisma,
  ): Promise<DemandMap[]> {
    const catalog = await this.loadDemandCatalog(tenantId, linesPerOrder, db)
    const policy = await this.loadSellWithoutStockPolicy(tenantId, db)
    return linesPerOrder.map((lines) => this.buildDemand(lines, catalog, policy))
  }

  private async loadSellWithoutStockPolicy(tenantId: string, db: Tx | PrismaService) {
    const row =
      typeof db.tenantInventorySettings?.findUnique === 'function'
        ? await db.tenantInventorySettings.findUnique({
            where: { tenantId },
            select: { stockRules: true },
          })
        : null
    return {
      mode: readSellWithoutStockMode(row?.stockRules),
      overrides: row?.stockRules,
      shopifyContinue: readShopifyContinueByVariant(row?.stockRules),
    }
  }

  private productAllowsSellWithoutStock(
    product: { id?: string; sellWithoutStock?: boolean } | null | undefined,
    variant: { id: string; inventoryTracked?: boolean | null },
    policy: {
      mode: ReturnType<typeof readSellWithoutStockMode>
      overrides: unknown
      shopifyContinue: Record<string, true>
    },
  ): boolean {
    const productId = product?.id ?? ''
    return resolveSellWithoutStock({
      mode: policy.mode,
      override: readProductSellWithoutStockOverride(policy.overrides, productId, product?.sellWithoutStock),
      inventoryTracked: variant.inventoryTracked,
      inventoryPolicyContinue: Boolean(policy.shopifyContinue[variant.id]),
    })
  }

  private async loadDemandCatalog(
    tenantId: string,
    linesPerOrder: StoredOrderLine[][],
    db: Tx | PrismaService,
  ) {
    // Batch variant loads — remote pooler RTT makes per-line findFirst ruin list latency.
    const lineVariantIds = [
      ...new Set(
        linesPerOrder
          .flat()
          .filter(
            (line) =>
              line.lineType !== 'CUSTOM' &&
              line.mappingStatus !== 'CUSTOM' &&
              line.requiresShipping !== false &&
              !isGiftCardProduct('', line.title ?? '') &&
              Boolean(line.variantId) &&
              line.mappingStatus !== 'UNMAPPED',
          )
          .map((line) => line.variantId as string),
      ),
    ]
    if (!lineVariantIds.length) {
      return { variantById: new Map(), componentById: new Map() } as DemandCatalog
    }

    const variants = await db.variant.findMany({
      where: { tenantId, id: { in: lineVariantIds } },
      include: {
        bundleComponents: true,
        product: { select: { id: true, sellWithoutStock: true, title: true } },
      },
    })
    const variantById = new Map(variants.map((v) => [v.id, v]))
    const snapshotIds = linesPerOrder.flatMap((lines) =>
      lines.flatMap((line) =>
        (line.bundleComponents ?? [])
          .map((c) => c.componentVariantId || c.variantId)
          .filter((id): id is string => Boolean(id)),
      ),
    )
    const componentIds = [
      ...new Set([
        ...variants.flatMap((v) =>
          v.isBundle ? v.bundleComponents.map((c) => c.componentVariantId) : [],
        ),
        ...snapshotIds,
      ]),
    ]
    const components =
      componentIds.length === 0
        ? []
        : await db.variant.findMany({
            where: { id: { in: componentIds } },
            include: { product: { select: { id: true, sellWithoutStock: true, title: true } } },
          })
    const componentById = new Map(components.map((c) => [c.id, c]))
    return { variantById, componentById }
  }

  private buildDemand(
    lines: StoredOrderLine[],
    catalog: DemandCatalog,
    policy: {
      mode: ReturnType<typeof readSellWithoutStockMode>
      overrides: unknown
      shopifyContinue: Record<string, true>
    },
  ): DemandMap {
    const { variantById, componentById } = catalog
    const demand: DemandMap = new Map()
    for (const line of lines) {
      if (line.lineType === 'CUSTOM' || line.mappingStatus === 'CUSTOM') continue
      // Non physique signalé sur la ligne (carte cadeau…) : jamais de stock.
      if (line.requiresShipping === false || isGiftCardProduct('', line.title ?? '')) continue
      if (!line.variantId || line.mappingStatus === 'UNMAPPED') continue
      const variant = variantById.get(line.variantId)
      if (!variant) continue
      // Digital / gift card / requires_shipping=false (title fallback for older imports): no stock checks.
      if (!isPhysicalVariant({ requiresShipping: variant.requiresShipping, title: variant.title, productTitle: variant.product?.title })) continue
      const snapshot = (line.bundleComponents ?? [])
        .map((c) => ({
          componentVariantId: c.componentVariantId || c.variantId,
          qty: c.qty,
        }))
        .filter((c) => c.componentVariantId && c.qty > 0)
      const live = variant.isBundle && variant.bundleComponents.length ? variant.bundleComponents : []
      const comps = snapshot.length ? snapshot : live
      if (comps.length) {
        for (const c of comps) {
          const need = c.qty * line.quantity
          const comp = componentById.get(c.componentVariantId)
          if (comp && !isPhysicalVariant({ requiresShipping: comp.requiresShipping, title: comp.title, productTitle: comp.product?.title })) continue
          const prev = demand.get(c.componentVariantId)
          // Bundle : Oui si produit composant OU produit parent est ON.
          const sellWithoutStock =
            this.productAllowsSellWithoutStock(comp?.product, comp ?? variant, policy) ||
            this.productAllowsSellWithoutStock(variant.product, variant, policy)
          demand.set(c.componentVariantId, {
            qty: (prev?.qty ?? 0) + need,
            title: comp?.title ?? 'Composant',
            sku: comp?.sku ?? null,
            sellWithoutStock: (prev?.sellWithoutStock ?? false) || sellWithoutStock,
          })
        }
      } else {
        const prev = demand.get(variant.id)
        const sellWithoutStock = this.productAllowsSellWithoutStock(variant.product, variant, policy)
        demand.set(variant.id, {
          qty: (prev?.qty ?? 0) + line.quantity,
          title: variant.title || line.title,
          sku: variant.sku,
          sellWithoutStock: (prev?.sellWithoutStock ?? false) || sellWithoutStock,
        })
      }
    }
    return demand
  }

  /**
   * Verrouille le niveau de l’emplacement défaut (STOCK-GENERAL) pour ce WH.
   * Totaux entrepôt = somme des emplacements (voir sumLevelsForWarehouse).
   */
  async lockLevel(
    tx: Tx,
    variantId: string,
    warehouseId: string,
  ): Promise<InventoryLevel> {
    const wh = await tx.warehouse.findFirst({ where: { id: warehouseId } })
    if (!wh) throw new NotFoundException(apiMessage('inventory.warehouseNotFound'))
    const locationId = await this.wmsLocations.defaultLocationId(wh.tenantId, warehouseId, tx)
    const rows = await tx.$queryRaw<InventoryLevel[]>`
      SELECT * FROM "InventoryLevel"
      WHERE "variantId" = ${variantId} AND "locationId" = ${locationId}
      FOR UPDATE
    `
    if (rows[0]) return rows[0]
    await tx.inventoryLevel.create({
      data: { variantId, warehouseId, locationId, onHand: 0, reserved: 0 },
    })
    const again = await tx.$queryRaw<InventoryLevel[]>`
      SELECT * FROM "InventoryLevel"
      WHERE "variantId" = ${variantId} AND "locationId" = ${locationId}
      FOR UPDATE
    `
    return again[0]!
  }

  /** Niveau agrégé (lecture) pour un entrepôt — compat APIs pré-WMS. */
  async findLevelAtWarehouse(
    variantId: string,
    warehouseId: string,
    db: Tx | PrismaService = this.prisma,
  ): Promise<InventoryLevel | null> {
    const levels = await db.inventoryLevel.findMany({ where: { variantId, warehouseId } })
    if (levels.length === 0) return null
    if (levels.length === 1) return levels[0]!
    const sum = await this.wmsLocations.sumLevelsForWarehouse(variantId, warehouseId, db)
    return { ...levels[0]!, ...sum }
  }

  /**
   * Stock position of a variant in a warehouse by THE rule (see stock-position.ts): used by every order stock
   * indicator so a bag reserved by an order is engaged and units on an open dotation are not available.
   */
  private async positionAt(
    variantId: string,
    warehouseId: string,
    channelMode: boolean,
    bag: BagEngaged | null,
  ) {
    const levels = await this.prisma.inventoryLevel.findMany({
      where: { variantId, warehouseId },
      include: LEVEL_LOCATION_SELECT,
    })
    return {
      ...positionOf(levels, { channelMode, ...bag?.opts(warehouseId, variantId) }),
      reorderPoint: levels.reduce((m, l) => Math.max(m, l.reorderPoint), 0),
      hasLevel: levels.length > 0,
    }
  }

  private async bagEngagedFor(tenantId: string, channelMode: boolean): Promise<BagEngaged | null> {
    if (channelMode) return null
    const settings = await this.getSettings(tenantId)
    return settings.reservationMode === 'PARCEL_ONLY' ? loadBagEngaged(this.prisma, tenantId) : null
  }

  /**
   * Compartiments agrégés de TOUS les emplacements d’un entrepôt pour une variante
   * (stock rangé en casiers, RECV-IN, staging… — pas seulement STOCK-GENERAL).
   */
  async warehouseTotals(
    tx: Tx,
    variantId: string,
    warehouseId: string,
  ): Promise<{ onHand: number; reserved: number; qualityControl: number; damaged: number; safetyStock: number }> {
    // Units on an open dotation (« Chez <préparateur> ») are not warehouse stock: never counted here.
    const agg = await tx.inventoryLevel.aggregate({
      where: { variantId, warehouseId, ...NOT_HELD_LEVEL },
      _sum: { onHand: true, reserved: true, qualityControl: true, damaged: true, safetyStock: true },
    })
    return {
      onHand: agg._sum.onHand ?? 0,
      reserved: agg._sum.reserved ?? 0,
      qualityControl: agg._sum.qualityControl ?? 0,
      damaged: agg._sum.damaged ?? 0,
      safetyStock: agg._sum.safetyStock ?? 0,
    }
  }

  /**
   * Plan a physical debit of `qty` units across the locations of a warehouse
   * (FIFO by layer age, see stock-allocation.ts). Locks every level of the variant
   * in the warehouse in id order (same order as applyLocationMove → no deadlock).
   * Call inside the transaction that will apply it with {@link applyDebit}.
   */
  async planDebit(
    tx: Tx,
    args: { tenantId: string; variantId: string; warehouseId: string; qty: number; issueRule?: 'FIFO' | 'FEFO' },
  ): Promise<AllocPlan & { levelIdByLocation: Map<string, string> }> {
    const levels = await tx.$queryRaw<
      Array<{
        id: string
        locationId: string
        onHand: number
        code: string
        pickable: boolean
        active: boolean
        sortOrder: number
      }>
    >`
      SELECT il.id, il."locationId", il."onHand", wl.code, wl.pickable, wl.active, wl."sortOrder"
      FROM "InventoryLevel" il
      JOIN "WarehouseLocation" wl ON wl.id = il."locationId"
      WHERE il."variantId" = ${args.variantId} AND il."warehouseId" = ${args.warehouseId}
      ORDER BY il.id
      FOR UPDATE OF il
    `
    const layers = await tx.stockLayer.findMany({
      where: {
        tenantId: args.tenantId,
        variantId: args.variantId,
        locationId: { in: levels.map((l) => l.locationId) },
        qtyRemaining: { gt: 0 },
      },
      select: { id: true, locationId: true, qtyRemaining: true, receivedAt: true, expiryDate: true },
    })
    const plan = planAllocation({
      qty: args.qty,
      levels,
      layers,
      rule: args.issueRule,
    })
    return { ...plan, levelIdByLocation: new Map(levels.map((l) => [l.locationId, l.id])) }
  }

  /**
   * Apply a {@link planDebit}: decrement each location's onHand and consume its FIFO
   * layers. What the warehouse could not give (`remainder`) goes negative on the
   * default level — never blocks a shipment, same as before multi-location.
   */
  async applyDebit(
    tx: Tx,
    args: { tenantId: string; variantId: string; qty: number; issueRule?: 'FIFO' | 'FEFO' },
    plan: AllocPlan & { levelIdByLocation: Map<string, string> },
    defaultLevel: Pick<InventoryLevel, 'id' | 'locationId'>,
  ): Promise<void> {
    const debits = new Map(plan.slices.map((s) => [s.locationId, s.qty]))
    if (plan.remainder > 0) {
      debits.set(defaultLevel.locationId, (debits.get(defaultLevel.locationId) ?? 0) + plan.remainder)
    }
    for (const [locationId, qty] of debits) {
      const levelId = locationId === defaultLevel.locationId ? defaultLevel.id : plan.levelIdByLocation.get(locationId)
      if (!levelId || qty <= 0) continue
      await tx.inventoryLevel.update({ where: { id: levelId }, data: { onHand: { decrement: qty } } })
      await this.stockLayers.consumeAtLocation(tx, {
        tenantId: args.tenantId,
        variantId: args.variantId,
        locationId,
        qty,
        issueRule: args.issueRule,
      })
    }
  }

  /** Verrouille / crée le niveau pour un emplacement précis. */
  async lockLevelAtLocation(
    tx: Tx,
    variantId: string,
    locationId: string,
    warehouseId: string,
  ): Promise<InventoryLevel> {
    const rows = await tx.$queryRaw<InventoryLevel[]>`
      SELECT * FROM "InventoryLevel"
      WHERE "variantId" = ${variantId} AND "locationId" = ${locationId}
      FOR UPDATE
    `
    if (rows[0]) return rows[0]
    // ON CONFLICT DO NOTHING — never catch P2002 inside a TX (aborts the whole TX on pooler).
    const id = `il_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
    await tx.$executeRaw`
      INSERT INTO "InventoryLevel" (
        id, "variantId", "warehouseId", "locationId",
        "onHand", "reserved", "qualityControl", "damaged", "safetyStock", "incoming",
        "reorderPoint", "updatedAt"
      ) VALUES (
        ${id}, ${variantId}, ${warehouseId}, ${locationId},
        0, 0, 0, 0, 0, 0, 0, CURRENT_TIMESTAMP
      )
      ON CONFLICT ("variantId", "locationId") DO NOTHING
    `
    const again = await tx.$queryRaw<InventoryLevel[]>`
      SELECT * FROM "InventoryLevel"
      WHERE "variantId" = ${variantId} AND "locationId" = ${locationId}
      FOR UPDATE
    `
    if (!again[0]) {
      throw new BadRequestException(apiMessage('inventory.stockShort', { available: 0 }))
    }
    return again[0]
  }

  /**
   * Several location moves in a fixed number of round-trips (lock → ensure → update).
   * Moves are applied in order; same (variant, from, to) should be pre-aggregated by the caller.
   */
  async applyLocationMovesBatch(
    tx: Tx,
    moves: Array<{
      variantId: string
      warehouseId: string
      fromLocationId: string
      toLocationId: string
      qty: number
      check?: 'available' | 'physical'
      onShort?: (available: number) => Error
    }>,
  ): Promise<void> {
    const list = moves.filter((m) => Math.trunc(m.qty) > 0)
    if (!list.length) return
    const pairs = new Map<string, { variantId: string; locationId: string; warehouseId: string }>()
    for (const m of list) {
      pairs.set(`${m.variantId}|${m.fromLocationId}`, {
        variantId: m.variantId,
        locationId: m.fromLocationId,
        warehouseId: m.warehouseId,
      })
      pairs.set(`${m.variantId}|${m.toLocationId}`, {
        variantId: m.variantId,
        locationId: m.toLocationId,
        warehouseId: m.warehouseId,
      })
    }
    const pairList = [...pairs.values()].sort((a, b) =>
      a.variantId === b.variantId
        ? a.locationId.localeCompare(b.locationId)
        : a.variantId.localeCompare(b.variantId),
    )
    const pairRows = Prisma.join(
      pairList.map((p) => Prisma.sql`(${p.variantId}::text, ${p.locationId}::text)`),
    )
    let levels = await tx.$queryRaw<InventoryLevel[]>`
      SELECT * FROM "InventoryLevel"
      WHERE ("variantId", "locationId") IN (VALUES ${pairRows})
      ORDER BY id
      FOR UPDATE
    `
    const byKey = new Map(levels.map((l) => [`${l.variantId}|${l.locationId}`, l]))
    const missing = pairList.filter((p) => !byKey.has(`${p.variantId}|${p.locationId}`))
    if (missing.length) {
      const inserts = Prisma.join(
        missing.map((p) => {
          const id = `il_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
          return Prisma.sql`(
            ${id}, ${p.variantId}, ${p.warehouseId}, ${p.locationId},
            0, 0, 0, 0, 0, 0, 0, CURRENT_TIMESTAMP
          )`
        }),
      )
      await tx.$executeRaw`
        INSERT INTO "InventoryLevel" (
          id, "variantId", "warehouseId", "locationId",
          "onHand", "reserved", "qualityControl", "damaged", "safetyStock", "incoming",
          "reorderPoint", "updatedAt"
        ) VALUES ${inserts}
        ON CONFLICT ("variantId", "locationId") DO NOTHING
      `
      levels = await tx.$queryRaw<InventoryLevel[]>`
        SELECT * FROM "InventoryLevel"
        WHERE ("variantId", "locationId") IN (VALUES ${pairRows})
        ORDER BY id
        FOR UPDATE
      `
      byKey.clear()
      for (const l of levels) byKey.set(`${l.variantId}|${l.locationId}`, l)
    }

    const deltas = new Map<string, number>()
    const bump = (id: string, d: number) => deltas.set(id, (deltas.get(id) ?? 0) + d)
    for (const m of list) {
      const qty = Math.trunc(m.qty)
      const from = byKey.get(`${m.variantId}|${m.fromLocationId}`)
      const to = byKey.get(`${m.variantId}|${m.toLocationId}`)
      if (!from?.id || !to?.id) {
        throw new BadRequestException(apiMessage('inventory.stockShort', { available: 0 }))
      }
      const available =
        m.check === 'physical'
          ? from.onHand - from.qualityControl - from.damaged
          : from.onHand - from.reserved - from.qualityControl - from.damaged - from.safetyStock
      if (available < qty) {
        throw m.onShort?.(Math.max(0, available)) ??
          new BadRequestException(apiMessage('inventory.stockShort', { available }))
      }
      from.onHand -= qty
      to.onHand += qty
      if (from.id !== to.id) {
        bump(from.id, -qty)
        bump(to.id, qty)
      }
    }
    if (deltas.size) {
      const rows = Prisma.join(
        [...deltas.entries()].map(([id, d]) => Prisma.sql`(${id}::text, ${d}::int)`),
      )
      await tx.$executeRaw`
        UPDATE "InventoryLevel" AS il
        SET "onHand" = il."onHand" + v.d, "updatedAt" = CURRENT_TIMESTAMP
        FROM (VALUES ${rows}) AS v(id, d)
        WHERE il.id = v.id
      `
    }
  }

  /**
   * Déplacement interne entre emplacements (même WH) — seul chemin onHand hors
   * receive/adjust/ship pour le WMS (garde-fou lint).
   */
  async applyLocationMove(
    tx: Tx,
    args: {
      variantId: string
      warehouseId: string
      fromLocationId: string
      toLocationId: string
      qty: number
      /** 'physical' ignores reservations (dotation : units leave for orders that hold them). */
      check?: 'available' | 'physical'
      onShort?: (available: number) => Error
    },
  ): Promise<{ fromLevelId: string; toLevelId: string }> {
    if (!args.fromLocationId || !args.toLocationId) {
      throw new BadRequestException(apiMessage('inventory.stockShort', { available: 0 }))
    }
    // Fast path: one FOR UPDATE when both levels already exist (pick/pack hot path).
    // Missing levels (e.g. first move into CHEZ-*) use lockOrCreate — createMany+IN find
    // left toLevel undefined on the pooler and 500'd handout open.
    const locationIds = [...new Set([args.fromLocationId, args.toLocationId])].sort()
    const levels = await tx.$queryRaw<InventoryLevel[]>`
      SELECT * FROM "InventoryLevel"
      WHERE "variantId" = ${args.variantId} AND "locationId" IN (${Prisma.join(locationIds)})
      ORDER BY id
      FOR UPDATE
    `
    const byLoc = new Map(levels.map((l) => [l.locationId, l]))
    for (const locationId of locationIds) {
      if (byLoc.has(locationId)) continue
      // Already know it's missing from the batch lock — skip the empty SELECT inside lockLevelAtLocation.
      const id = `il_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
      await tx.$executeRaw`
        INSERT INTO "InventoryLevel" (
          id, "variantId", "warehouseId", "locationId",
          "onHand", "reserved", "qualityControl", "damaged", "safetyStock", "incoming",
          "reorderPoint", "updatedAt"
        ) VALUES (
          ${id}, ${args.variantId}, ${args.warehouseId}, ${locationId},
          0, 0, 0, 0, 0, 0, 0, CURRENT_TIMESTAMP
        )
        ON CONFLICT ("variantId", "locationId") DO NOTHING
      `
      const created = await tx.$queryRaw<InventoryLevel[]>`
        SELECT * FROM "InventoryLevel"
        WHERE "variantId" = ${args.variantId} AND "locationId" = ${locationId}
        FOR UPDATE
      `
      if (!created[0]) {
        throw new BadRequestException(apiMessage('inventory.stockShort', { available: 0 }))
      }
      byLoc.set(locationId, created[0])
    }
    const fromLevel = byLoc.get(args.fromLocationId)
    const toLevel = byLoc.get(args.toLocationId)
    if (!fromLevel?.id || !toLevel?.id) {
      throw new BadRequestException(apiMessage('inventory.stockShort', { available: 0 }))
    }
    const available =
      args.check === 'physical'
        ? fromLevel.onHand - fromLevel.qualityControl - fromLevel.damaged
        : fromLevel.onHand -
          fromLevel.reserved -
          fromLevel.qualityControl -
          fromLevel.damaged -
          fromLevel.safetyStock
    if (available < args.qty) {
      throw args.onShort?.(Math.max(0, available)) ??
        new BadRequestException(apiMessage('inventory.stockShort', { available }))
    }
    if (fromLevel.id !== toLevel.id) {
      await tx.$executeRaw`
        UPDATE "InventoryLevel"
        SET "onHand" = "onHand" + (CASE WHEN id = ${fromLevel.id} THEN ${-args.qty}::int ELSE ${args.qty}::int END),
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE id IN (${fromLevel.id}, ${toLevel.id})
      `
    }
    return { fromLevelId: fromLevel.id, toLevelId: toLevel.id }
  }

  /** Units leave the stock for good at one location (dotation loss): onHand − qty, FIFO layers consumed. */
  async writeOffAtLocation(
    tx: Tx,
    args: { tenantId: string; variantId: string; warehouseId: string; locationId: string; qty: number },
  ) {
    const level = await this.lockLevelAtLocation(tx, args.variantId, args.locationId, args.warehouseId)
    if (level.onHand < args.qty) {
      throw new BadRequestException(apiMessage('inventory.stockShort', { available: Math.max(0, level.onHand) }))
    }
    await tx.inventoryLevel.update({ where: { id: level.id }, data: { onHand: level.onHand - args.qty } })
    await this.stockLayers.consumeAtLocation(tx, {
      tenantId: args.tenantId,
      variantId: args.variantId,
      locationId: args.locationId,
      qty: args.qty,
    })
  }

  /** Physical units already at the location move into its « Endommagé » bucket. */
  async markDamagedAtLocation(
    tx: Tx,
    args: { variantId: string; warehouseId: string; locationId: string; qty: number },
  ) {
    const level = await this.lockLevelAtLocation(tx, args.variantId, args.locationId, args.warehouseId)
    await tx.inventoryLevel.update({ where: { id: level.id }, data: { damaged: level.damaged + args.qty } })
  }

  /** Physical units already at the location move into its « Contrôle qualité » bucket. */
  async markQcAtLocation(
    tx: Tx,
    args: { variantId: string; warehouseId: string; locationId: string; qty: number },
  ) {
    const level = await this.lockLevelAtLocation(tx, args.variantId, args.locationId, args.warehouseId)
    await tx.inventoryLevel.update({
      where: { id: level.id },
      data: { qualityControl: level.qualityControl + args.qty },
    })
  }

  /** Count correction at one location: level, FIFO layers and the ADJUST ledger row. */
  async adjustAtLocation(
    tx: Tx,
    a: {
      tenantId: string
      warehouseId: string
      variantId: string
      locationId: string
      delta: number
      reason: StoredReasonFields
      actorUserId: string
      sourceRef: string
    },
  ) {
    if (!a.delta) return
    const level = await this.lockLevelAtLocation(tx, a.variantId, a.locationId, a.warehouseId)
    if (level.onHand + a.delta < 0) {
      throw new BadRequestException(apiMessage('inventory.stockShort', { available: level.onHand }))
    }
    await tx.inventoryLevel.update({ where: { id: level.id }, data: { onHand: level.onHand + a.delta } })
    if (a.delta > 0) {
      await this.stockLayers.createInbound(tx, {
        tenantId: a.tenantId,
        variantId: a.variantId,
        warehouseId: a.warehouseId,
        locationId: a.locationId,
        qty: a.delta,
        sourceType: 'ADJUST',
        sourceRef: a.sourceRef,
      })
    } else {
      await this.stockLayers.consumeAtLocation(tx, {
        tenantId: a.tenantId,
        variantId: a.variantId,
        locationId: a.locationId,
        qty: -a.delta,
      })
    }
    await tx.inventoryMovement.create({
      data: {
        tenantId: a.tenantId,
        variantId: a.variantId,
        warehouseId: a.warehouseId,
        type: InventoryMovementType.ADJUST,
        qty: a.delta,
        ...(a.delta > 0 ? { locationToId: a.locationId } : { locationFromId: a.locationId }),
        reason: a.reason.reason,
        reasonCode: a.reason.reasonCode,
        ...(a.reason.reasonParams ? { reasonParams: a.reason.reasonParams } : {}),
        actorUserId: a.actorUserId,
      },
    })
  }

  /** Available changed without a ledger movement that pushes (bag engagement released): push the shops. */
  scheduleVariantPushes(tenantId: string, variantIds: Iterable<string>) {
    for (const variantId of new Set(variantIds)) this.stockPush?.scheduleVariantPush(tenantId, variantId)
  }

  async writeMovement(
    tx: Tx,
    args: {
      tenantId: string
      variantId: string
      warehouseId: string
      type: InventoryMovementType
      qty: number
      orderId?: string | null
      reserveCycle?: number
      reason?: string | null
      actorUserId?: string | null
      fromBucket?: string | null
      toBucket?: string | null
      internalReleaseId?: string | null
    },
  ) {
    const reserveCycle = args.reserveCycle ?? 0
    // Unique (orderId, type, variantId, reserveCycle) — never catch P2002 inside a
    // Postgres TX (aborts the whole transaction → 25P02 on the next statement).
    // Prefer ON CONFLICT DO NOTHING (no SAVEPOINT) so a race cannot poison the TX
    // on the Supabase transaction pooler (:6543).
    const cycleIndexed =
      !!args.orderId &&
      args.type !== InventoryMovementType.PICK &&
      args.type !== InventoryMovementType.MOVE

    const reasonFields = reasonWithCode(args.reason)

    if (cycleIndexed) {
      const existing = await tx.inventoryMovement.findFirst({
        where: {
          orderId: args.orderId!,
          variantId: args.variantId,
          type: args.type,
          reserveCycle,
        },
        select: { id: true },
      })
      if (existing) return false

      const id = `im_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
      const inserted = await tx.$queryRaw<Array<{ id: string }>>`
        INSERT INTO "InventoryMovement" (
          id, "tenantId", "variantId", "warehouseId", type, qty, "orderId", "reserveCycle",
          reason, "reasonCode", "reasonParams", "actorUserId", "fromBucket", "toBucket", "createdAt"
        ) VALUES (
          ${id},
          ${args.tenantId},
          ${args.variantId},
          ${args.warehouseId},
          ${args.type}::"InventoryMovementType",
          ${args.qty},
          ${args.orderId!},
          ${reserveCycle},
          ${reasonFields.reason ?? null},
          ${reasonFields.reasonCode ?? null},
          ${reasonFields.reasonParams == null ? null : JSON.stringify(reasonFields.reasonParams)}::jsonb,
          ${args.actorUserId ?? null},
          ${args.fromBucket ?? null},
          ${args.toBucket ?? null},
          NOW()
        )
        ON CONFLICT ("orderId", "type", "variantId", "reserveCycle")
          WHERE "orderId" IS NOT NULL AND "type" NOT IN ('PICK', 'MOVE')
        DO NOTHING
        RETURNING id
      `
      if (!inserted.length) return false
    } else {
      await tx.inventoryMovement.create({
        data: {
          tenantId: args.tenantId,
          variantId: args.variantId,
          warehouseId: args.warehouseId,
          type: args.type,
          qty: args.qty,
          orderId: args.orderId ?? null,
          reserveCycle,
          ...reasonFields,
          actorUserId: args.actorUserId ?? null,
          fromBucket: args.fromBucket ?? null,
          toBucket: args.toBucket ?? null,
          internalReleaseId: args.internalReleaseId ?? null,
        },
      })
    }
    // Envoi débouncé vers les boutiques réceptrices (jamais bloquant).
    this.stockPush?.scheduleVariantPush(args.tenantId, args.variantId)
    return true
  }

  /**
   * Cycle RESERVE/RELEASE pour idempotence avec orderId conservé :
   * - RESERVE → cycle = count(RELEASE)  (prochain slot)
   * - RELEASE → cycle = count(RESERVE) − 1  (dernier RESERVE ; retry = même cycle → P2002)
   */
  async nextReserveCycle(
    tx: Tx,
    orderId: string,
    variantId: string,
    type: InventoryMovementType,
  ): Promise<number> {
    if (type === InventoryMovementType.RESERVE) {
      return tx.inventoryMovement.count({
        where: { orderId, variantId, type: InventoryMovementType.RELEASE },
      })
    }
    if (type === InventoryMovementType.RELEASE) {
      const reserved = await tx.inventoryMovement.count({
        where: { orderId, variantId, type: InventoryMovementType.RESERVE },
      })
      return Math.max(0, reserved - 1)
    }
    return 0
  }

  /**
   * Écrit un mouvement lié à une commande avec cycle d’idempotence.
   */
  async writeOrderStockMovement(
    tx: Tx,
    args: {
      tenantId: string
      variantId: string
      warehouseId: string
      type: InventoryMovementType
      qty: number
      orderId: string
      actorUserId?: string | null
      reason?: string | null
      fromBucket?: string | null
      toBucket?: string | null
    },
  ): Promise<boolean> {
    const reserveCycle =
      args.type === InventoryMovementType.RESERVE ||
      args.type === InventoryMovementType.RELEASE
        ? await this.nextReserveCycle(tx, args.orderId, args.variantId, args.type)
        : 0
    return this.writeMovement(tx, {
      ...args,
      orderId: args.orderId,
      reserveCycle,
    })
  }

  private blockingUnmapped(lines: StoredOrderLine[]) {
    return lines.filter(
      (l) =>
        l.lineType !== 'CUSTOM' &&
        l.mappingStatus !== 'CUSTOM' &&
        (l.mappingStatus === 'UNMAPPED' || !l.variantId),
    )
  }

  /**
   * Gate stock : shortages si la ligne n’autorise pas la vente sans stock et dispo &lt; qty.
   * Vente sans stock effective (tenant / produit / Shopify) = la ligne passe même à 0.
   * Avec `requirePhysicalStock` : ignore le flag (affichage des manques physiques).
   * Disponible = onHand − reserved dans les deux modes ; en mode Boutique,
   * onHand est le stock boutique recopié et reserved nos confirmées non expédiées.
   */
  async evaluateIngressStock(args: {
    tenantId: string
    lines: StoredOrderLine[]
    shippingGov?: string | null
    preferredWarehouseId?: string | null
    /** true = stock physique requis (confirmation / promo). */
    requirePhysicalStock?: boolean
    tx?: Tx
  }): Promise<
    | { ok: true; warehouseId: string }
    | { ok: false; shortages: StockShortage[]; message?: string }
  > {
    const settings = await this.getSettings(args.tenantId)
    const channelMode = settings.stockSourceMode === StockSourceMode.CHANNEL
    const db = args.tx ?? this.prisma
    const demand = await this.expandDemand(args.tenantId, args.lines, db)
    const pick = await this.warehouseSelection.pickForDemand({
      tenantId: args.tenantId,
      demand,
      shippingGov: args.shippingGov,
      preferredWarehouseId: args.preferredWarehouseId,
      channelMode,
      requirePhysicalStock: args.requirePhysicalStock,
      tx: args.tx,
      lockLevel: args.tx ? (tx, v, w) => this.lockLevel(tx, v, w) : undefined,
    })
    if (pick.ok) return { ok: true, warehouseId: pick.warehouseId }
    return {
      ok: false,
      shortages: pick.shortages,
      message: this.warehouseSelection.formatAwaitingMessage(pick),
    }
  }

  /** Manques physiques (ignore Vente sans stock) — UI Attente stock / inventaire. */
  async computeShortages(args: {
    tenantId: string
    lines: StoredOrderLine[]
    shippingGov?: string | null
  }): Promise<StockShortage[]> {
    const gate = await this.evaluateIngressStock({
      ...args,
      requirePhysicalStock: true,
    })
    return gate.ok ? [] : gate.shortages
  }

  /**
   * Tente RESERVE pour une commande. Les lignes dont la vente sans stock est
   * autorisée sont réservées même à 0 (disponible peut devenir négatif).
   * Sinon le stock physique est exigé. Pas de réserve partielle.
   * Si `tx` fourni : dans la transaction appelante.
   */
  /** Réservation locale active = plus de RESERVE que de RELEASE pour la commande. */
  async hasActiveReservation(orderId: string, tx?: Tx): Promise<boolean> {
    const db = tx ?? this.prisma
    const [reserves, releases] = await Promise.all([
      db.inventoryMovement.count({
        where: { orderId, type: InventoryMovementType.RESERVE },
      }),
      db.inventoryMovement.count({
        where: { orderId, type: InventoryMovementType.RELEASE },
      }),
    ])
    return reserves > releases
  }

  async tryReserveOrder(args: {
    tenantId: string
    orderId: string
    lines: StoredOrderLine[]
    actorUserId?: string
    tx?: Tx
    /** Mode Boutique (CHANNEL) : pick sur stock boutique − réservations locales. */
    skipLocalReserve?: boolean
    allowConfirmUnmapped?: boolean
    /** Force un entrepôt (changement manuel). */
    preferredWarehouseId?: string | null
  }): Promise<
    | { ok: true; warehouseId: string }
    | { ok: false; shortages: StockShortage[]; message?: string }
  > {
    const settings =
      args.allowConfirmUnmapped != null && args.skipLocalReserve != null
        ? {
            allowConfirmUnmapped: args.allowConfirmUnmapped,
            skipReserve: args.skipLocalReserve,
            channelMode: Boolean(args.skipLocalReserve),
          }
        : await this.getSettings(args.tenantId).then((s) => ({
            allowConfirmUnmapped: s.allowConfirmUnmapped,
            skipReserve: s.stockSourceMode === StockSourceMode.CHANNEL,
            channelMode: s.stockSourceMode === StockSourceMode.CHANNEL,
          }))

    const unmapped = this.blockingUnmapped(args.lines)
    if (unmapped.length && !settings.allowConfirmUnmapped) {
      throw new BadRequestException(
        apiMessage('inventory.unmappedLines'),
      )
    }

    // Probable kit without composition: stock cannot expand correctly — block confirm / prep.
    if (this.kitCandidates) {
      const vids = args.lines
        .filter((l) => l.lineType !== 'CUSTOM' && l.mappingStatus !== 'CUSTOM' && l.variantId)
        .filter((l) => !(l.isBundle && l.bundleComponents?.length))
        .map((l) => l.variantId!)
      const blocked = await this.kitCandidates.undefinedKitVariantIds(args.tenantId, vids)
      if (blocked.size) {
        const first = args.lines.find((l) => l.variantId && blocked.has(l.variantId))
        throw new BadRequestException(
          apiMessage('inventory.undefinedKit', {
            title: first?.catalogTitle || first?.title || first?.variantId || '',
          }),
        )
      }
    }

    const run = async (tx: Tx) => {
      // Idempotent re-confirm after incomplete undo/reset: open RESERVE already held.
      if (await this.hasActiveReservation(args.orderId, tx)) {
        const order = await tx.order.findFirst({
          where: { id: args.orderId, tenantId: args.tenantId },
          select: { warehouseId: true },
        })
        if (order?.warehouseId) {
          return { ok: true as const, warehouseId: order.warehouseId }
        }
      }

      const order = await tx.order.findFirst({
        where: { id: args.orderId, tenantId: args.tenantId },
        select: { shippingGov: true, warehouseId: true },
      })
      const demand = await this.expandDemand(args.tenantId, args.lines, tx)
      const pick = await this.warehouseSelection.pickForDemand({
        tenantId: args.tenantId,
        demand,
        shippingGov: order?.shippingGov,
        preferredWarehouseId: args.preferredWarehouseId ?? order?.warehouseId,
        channelMode: settings.channelMode,
        requirePhysicalStock: false,
        tx,
        lockLevel: (t, v, w) => this.lockLevel(t, v, w),
      })
      if (!pick.ok) {
        return {
          ok: false as const,
          shortages: pick.shortages,
          message: this.warehouseSelection.formatAwaitingMessage(pick),
        }
      }

      const wh = pick.warehouse
      await tx.order.update({
        where: { id: args.orderId },
        data: { warehouseId: wh.id },
      })

      // Mode Boutique : on écrit quand même la réservation locale (suivi de
      // l’engagé) — seul onHand reste géré par la boutique. Le pick ci-dessus
      // a déjà déduit ces réservations du stock boutique (availableOf).
      for (const [variantId, need] of demand) {
        const level = await this.lockLevel(tx, variantId, wh.id)
        const wrote = await this.writeOrderStockMovement(tx, {
          tenantId: args.tenantId,
          variantId,
          warehouseId: wh.id,
          type: InventoryMovementType.RESERVE,
          qty: -need.qty,
          orderId: args.orderId,
          actorUserId: args.actorUserId,
          fromBucket: 'DISPONIBLE',
          toBucket: 'ENGAGE',
        })
        if (!wrote) continue
        await tx.inventoryLevel.update({
          where: { id: level.id },
          data: { reserved: level.reserved + need.qty },
        })
      }
      return { ok: true as const, warehouseId: wh.id }
    }

    if (args.tx) return run(args.tx)
    return this.prisma.$transaction((tx) => run(tx))
  }

  async releaseOrder(args: {
    tenantId: string
    orderId: string
    lines: StoredOrderLine[]
    actorUserId?: string
    tx?: Tx
    /** Conservé pour compat : la libération ne touche que `reserved` (jamais onHand). */
    skipLocal?: boolean
    /** Already resolved by the caller (same order lines) — avoids re-reading inside the tx. */
    preloaded?: { warehouseId: string; demand: Awaited<ReturnType<StockService['expandDemand']>> }
    /** Stored reason shown on the RELEASE movement (cancel / mode change / edit). */
    reason?: string | null
  }) {
    const run = async (tx: Tx) => {
      const wh = args.preloaded
        ? { id: args.preloaded.warehouseId }
        : (await this.orderWarehouse(args.tenantId, args.orderId, tx)).warehouse
      const demand = args.preloaded?.demand ?? (await this.expandDemand(args.tenantId, args.lines, tx))
      for (const [variantId, need] of demand) {
        const level = await this.lockLevel(tx, variantId, wh.id)
        const wrote = await this.writeOrderStockMovement(tx, {
          tenantId: args.tenantId,
          variantId,
          warehouseId: wh.id,
          type: InventoryMovementType.RELEASE,
          qty: need.qty,
          orderId: args.orderId,
          actorUserId: args.actorUserId,
          reason: args.reason,
          fromBucket: 'ENGAGE',
          toBucket: 'DISPONIBLE',
        })
        if (!wrote) continue
        await tx.inventoryLevel.update({
          where: { id: level.id },
          data: { reserved: Math.max(0, level.reserved - need.qty) },
        })
      }
    }

    if (args.tx) return run(args.tx)
    return this.prisma.$transaction((tx) => run(tx))
  }

  /**
   * Set-based RELEASE for many orders (reservation-mode switch). One statement for
   * movements + one for InventoryLevel.reserved on each warehouse default location.
   */
  async releaseOrdersBatch(tenantId: string, orderIds: string[], actorUserId?: string | null) {
    if (!orderIds.length) return
    const ids = Prisma.join(orderIds)
    await this.prisma.$executeRaw`
      WITH nets AS (
        SELECT
          m."orderId",
          m."variantId",
          m."warehouseId",
          COALESCE(m."reserveCycle", 0) AS cycle,
          (
            SUM(CASE WHEN m.type = 'RESERVE'::"InventoryMovementType" THEN m.qty ELSE 0 END)
            - SUM(CASE WHEN m.type = 'RELEASE'::"InventoryMovementType" THEN m.qty ELSE 0 END)
          )::int AS net
        FROM "InventoryMovement" m
        WHERE m."tenantId" = ${tenantId}
          AND m."orderId" IN (${ids})
          AND m.type IN ('RESERVE'::"InventoryMovementType", 'RELEASE'::"InventoryMovementType")
        GROUP BY m."orderId", m."variantId", m."warehouseId", COALESCE(m."reserveCycle", 0)
        HAVING (
          SUM(CASE WHEN m.type = 'RESERVE'::"InventoryMovementType" THEN m.qty ELSE 0 END)
          - SUM(CASE WHEN m.type = 'RELEASE'::"InventoryMovementType" THEN m.qty ELSE 0 END)
        ) > 0
      ),
      ins AS (
        INSERT INTO "InventoryMovement" (
          id, "tenantId", "variantId", "warehouseId", type, qty, "orderId", "reserveCycle",
          "fromBucket", "toBucket", "actorUserId", reason, "reasonCode", "createdAt"
        )
        SELECT
          'im_' || substr(md5(random()::text || n."orderId" || n."variantId" || n.cycle::text), 1, 22),
          ${tenantId},
          n."variantId",
          n."warehouseId",
          'RELEASE'::"InventoryMovementType",
          n.net,
          n."orderId",
          n.cycle,
          'ENGAGE',
          'DISPONIBLE',
          ${actorUserId ?? null},
          ${storedReason('releaseModeChange').reason},
          'releaseModeChange',
          NOW()
        FROM nets n
        ON CONFLICT ("orderId", "type", "variantId", "reserveCycle")
          WHERE "orderId" IS NOT NULL AND "type" NOT IN ('PICK', 'MOVE')
        DO NOTHING
        RETURNING "variantId", "warehouseId", qty
      ),
      by_level AS (
        SELECT
          i."variantId",
          i."warehouseId",
          SUM(i.qty)::int AS qty,
          (
            SELECT wl.id FROM "WarehouseLocation" wl
            WHERE wl."warehouseId" = i."warehouseId" AND wl."isDefault" = true
            LIMIT 1
          ) AS "locationId"
        FROM ins i
        GROUP BY i."variantId", i."warehouseId"
      )
      UPDATE "InventoryLevel" lv
      SET reserved = GREATEST(0, lv.reserved - b.qty), "updatedAt" = NOW()
      FROM by_level b
      WHERE b."locationId" IS NOT NULL
        AND lv."variantId" = b."variantId"
        AND lv."locationId" = b."locationId"
    `
  }

  async shipOrder(args: {
    tenantId: string
    orderId: string
    lines: StoredOrderLine[]
    actorUserId?: string
    tx?: Tx
    skipLocal?: boolean
  }) {
    const skip =
      args.skipLocal ??
      (await this.inventorySettings.shouldSkipLocalReserveShip(args.tenantId))
    const settings = await this.inventorySettings.getSettings(args.tenantId)

    const run = async (tx: Tx) => {
      const { warehouse: wh } = await this.orderWarehouse(args.tenantId, args.orderId, tx)
      const demand = await this.expandDemand(args.tenantId, args.lines, tx)
      // Préparation FIFO terminée ou colis prêt utilisé → stock déjà en STAGING-OUT : on y débite.
      const [donePick, usedPrepack] = await Promise.all([
        tx.pickTask.findFirst({
          where: { tenantId: args.tenantId, orderId: args.orderId, status: 'DONE' },
          select: { id: true },
        }),
        tx.wmsPrepackAllocation.findFirst({
          where: { tenantId: args.tenantId, orderId: args.orderId, status: 'USED' },
          select: { id: true },
        }),
      ])
      const stagingLoc = donePick || usedPrepack
        ? await tx.warehouseLocation.findUnique({
            where: {
              warehouseId_code: { warehouseId: wh.id, code: 'STAGING-OUT' },
            },
          })
        : null

      for (const [variantId, need] of demand) {
        const level = await this.lockLevel(tx, variantId, wh.id)
        if (skip) {
          // Mode Boutique : l’expédition clôt la réservation locale (la
          // commande n’est plus « confirmée non expédiée ») ; onHand reste
          // géré par la boutique. Mouvement RELEASE = engagé soldé.
          const wrote = await this.writeOrderStockMovement(tx, {
            tenantId: args.tenantId,
            variantId,
            warehouseId: wh.id,
            type: InventoryMovementType.RELEASE,
            qty: need.qty,
            orderId: args.orderId,
            actorUserId: args.actorUserId,
            reason: storedReason('shopShipped').reason,
            fromBucket: 'ENGAGE',
            toBucket: 'RETIRE',
          })
          if (!wrote) continue
          await tx.inventoryLevel.update({
            where: { id: level.id },
            data: { reserved: Math.max(0, level.reserved - need.qty) },
          })
          continue
        }

        if (stagingLoc) {
          const stagingLevel = await this.lockLevelAtLocation(
            tx,
            variantId,
            stagingLoc.id,
            wh.id,
          )
          const wrote = await this.writeMovement(tx, {
            tenantId: args.tenantId,
            variantId,
            warehouseId: wh.id,
            type: InventoryMovementType.SHIP,
            qty: -need.qty,
            orderId: args.orderId,
            actorUserId: args.actorUserId,
            fromBucket: 'ENGAGE',
            toBucket: 'RETIRE',
          })
          if (!wrote) continue
          await tx.inventoryLevel.update({
            where: { id: stagingLevel.id },
            data: { onHand: stagingLevel.onHand - need.qty },
          })
          await tx.inventoryLevel.update({
            where: { id: level.id },
            data: { reserved: Math.max(0, level.reserved - need.qty) },
          })
          await this.stockLayers.consumeAtLocation(tx, {
            tenantId: args.tenantId,
            variantId,
            locationId: stagingLoc.id,
            qty: need.qty,
          })
          continue
        }

        const wrote = await this.writeMovement(tx, {
          tenantId: args.tenantId,
          variantId,
          warehouseId: wh.id,
          type: InventoryMovementType.SHIP,
          qty: -need.qty,
          orderId: args.orderId,
          actorUserId: args.actorUserId,
          fromBucket: 'ENGAGE',
          toBucket: 'RETIRE',
        })
        if (!wrote) continue
        // Expédition sans tâche de picking : les unités sortent des emplacements qui
        // les détiennent (FIFO par ancienneté de couche), pas seulement de STOCK-GENERAL.
        const issueRule = settings.wmsIssueRule === 'FEFO' ? 'FEFO' : undefined
        const plan = await this.planDebit(tx, {
          tenantId: args.tenantId,
          variantId,
          warehouseId: wh.id,
          qty: need.qty,
          issueRule,
        })
        await this.applyDebit(tx, { tenantId: args.tenantId, variantId, qty: need.qty, issueRule }, plan, level)
        // L’engagé reste porté par l’emplacement défaut (voir lockLevel).
        await tx.inventoryLevel.update({
          where: { id: level.id },
          data: { reserved: Math.max(0, level.reserved - need.qty) },
        })
      }
    }

    if (args.tx) return run(args.tx)
    return this.prisma.$transaction((tx) => run(tx))
  }

  /**
   * Seul chemin autorisé pour muter onHand hors ship/return (hors StockService).
   * Écrit toujours un InventoryMovement (RECEIVE|ADJUST) puis met à jour le niveau.
   */
  async applyOnHandDelta(args: {
    tenantId: string
    variantId: string
    delta: number
    reason: string
    actorUserId?: string
    type?: 'RECEIVE' | 'ADJUST'
    warehouseId?: string | null
    allowWhenChannelManaged?: boolean
    tx?: Tx
    skipPromote?: boolean
    /** receive() crée une seule tâche après toutes les lignes. */
    skipPutaway?: boolean
    /** Quantity-offer merge only: take the offer's own units out when it becomes an offer. */
    allowOfferStock?: boolean
    /** Shelf / bin to receive into (locations on). */
    locationId?: string | null
    unitCost?: number | null
  }): Promise<{ onHand: number; warehouseId: string } | null> {
    if (!args.delta) return null
    if (!args.allowWhenChannelManaged) {
      await this.inventorySettings.assertStockMutationsAllowed(args.tenantId)
    }
    if (!args.allowOfferStock) {
      // An offer (« 2 pièces ») has no stock of its own: receipts / counts go to the base item.
      const offer = await (args.tx ?? this.prisma).variant.findFirst({
        where: { id: args.variantId, tenantId: args.tenantId, isQuantityOffer: true },
        select: { title: true },
      })
      if (offer) throw new BadRequestException(apiMessage('inventory.offerHasNoStock', { title: offer.title || args.variantId }))
    }
    const type =
      args.type === 'RECEIVE' ? InventoryMovementType.RECEIVE : InventoryMovementType.ADJUST
    const settings = await this.inventorySettings.getSettings(args.tenantId)
    const run = async (tx: Tx) => {
      const wh = await this.resolveWarehouseId(args.tenantId, args.warehouseId, tx)
      if (wh.stockLocked && !args.allowWhenChannelManaged) {
        throw new BadRequestException(apiMessage('inventory.shipperManagedStock'))
      }
      // WMS on + réception : stock land dans RECV-IN (sinon STOCK-GENERAL).
      const useReceiving =
        !args.locationId &&
        settings.wmsEnabled &&
        type === InventoryMovementType.RECEIVE &&
        args.delta > 0 &&
        wh.kind === 'INTERNAL' &&
        !wh.stockLocked
      const level = args.locationId
        ? await this.lockLevelAtLocation(tx, args.variantId, args.locationId, wh.id)
        : useReceiving
          ? await this.lockLevelAtLocation(
              tx,
              args.variantId,
              await this.wmsLocations.receivingLocationId(args.tenantId, wh.id, tx),
              wh.id,
            )
          : await this.lockLevel(tx, args.variantId, wh.id)
      await this.writeMovement(tx, {
        tenantId: args.tenantId,
        variantId: args.variantId,
        warehouseId: wh.id,
        type,
        qty: args.delta,
        reason: args.reason,
        actorUserId: args.actorUserId,
      })
      if (args.delta < 0) {
        // Retrait : les unités partent des emplacements qui les détiennent (FIFO par
        // couche), pas seulement de STOCK-GENERAL — le stock rangé en casiers compte.
        const issueRule = settings.wmsIssueRule === 'FEFO' ? 'FEFO' : undefined
        const plan = await this.planDebit(tx, {
          tenantId: args.tenantId,
          variantId: args.variantId,
          warehouseId: wh.id,
          qty: -args.delta,
          issueRule,
        })
        if (plan.remainder > 0 && type === InventoryMovementType.ADJUST) {
          const variant = await tx.variant.findFirst({
            where: { id: args.variantId, tenantId: args.tenantId },
            include: { product: { select: { sellWithoutStock: true } } },
          })
          if (!variant?.product?.sellWithoutStock) {
            throw new BadRequestException(
              apiMessage('inventory.stockShortAt', {
                warehouse: wh.name,
                available: -args.delta - plan.remainder,
              }),
            )
          }
        }
        await this.applyDebit(
          tx,
          { tenantId: args.tenantId, variantId: args.variantId, qty: -args.delta, issueRule },
          plan,
          level,
        )
        const after = await this.warehouseTotals(tx, args.variantId, wh.id)
        return { onHand: after.onHand, warehouseId: wh.id, inboundReceiving: useReceiving }
      }
      const onHand = level.onHand + args.delta
      await tx.inventoryLevel.update({
        where: { id: level.id },
        data: { onHand },
      })
      // Couches FIFO : best-effort — ne bloque jamais le résultat stock
      // (tenants wmsEnabled=false inclus : écriture silencieuse).
      try {
        await this.stockLayers.createInbound(tx, {
          tenantId: args.tenantId,
          variantId: args.variantId,
          warehouseId: wh.id,
          locationId: level.locationId,
          qty: args.delta,
          sourceType: type === InventoryMovementType.RECEIVE ? 'RECEPTION' : 'ADJUST',
          sourceRef: args.reason,
          unitCost: args.unitCost ?? null,
        })
      } catch (e) {
        this.logger.warn(`StockLayer sync skipped: ${String(e)}`)
      }
      return { onHand, warehouseId: wh.id, inboundReceiving: useReceiving }
    }
    const result = args.tx ? await run(args.tx) : await this.prisma.$transaction((tx) => run(tx))
    if (result?.inboundReceiving && !args.skipPutaway) {
      await this.maybeCreatePutawayAfterInbound(args.tenantId, result.warehouseId, args.actorUserId)
    }
    if (!args.skipPromote && args.delta > 0) {
      await this.promoteAwaitingStockFifo(args.tenantId)
    }
    return result ? { onHand: result.onHand, warehouseId: result.warehouseId } : null
  }

  /** Crée une tâche de rangement si du stock attend en RECV-IN (WMS). */
  private async maybeCreatePutawayAfterInbound(
    tenantId: string,
    warehouseId: string,
    actorUserId?: string,
  ) {
    try {
      const { WmsPutawayService } = await import('./wms-putaway.service')
      // Résolution lazy via le conteneur Nest serait idéale ; ici on réutilise
      // le service déjà enregistré en instanciant avec les deps déjà injectées.
      const putaway = new WmsPutawayService(this.prisma, this.wmsLocations, {
        moveStock: async () => {
          throw new Error('unused')
        },
      } as never, undefined, this.wmsStructure)
      await putaway.createTask(tenantId, {
        warehouseId,
        sourceType: 'RECEPTION',
        sourceRef: 'auto',
        assignedUserId: actorUserId,
      })
    } catch (e) {
      // Rien à ranger (RECV-IN vide) ou erreur non bloquante
      const msg = e instanceof Error ? e.message : String(e)
      if (!/Rien à ranger/i.test(msg)) {
        this.logger.warn(`Auto putaway skipped: ${msg}`)
      }
    }
  }

  /**
   * Répare un écart onHand ↔ ledger : ADJUST de qty=(onHand − Σ) **sans** retoucher onHand.
   * Cas exceptionnel (corruption historique) — le mouvement seul réaligne Σ sur onHand.
   */
  async reconcileLedgerToOnHand(args: {
    tenantId: string
    variantId: string
    actorUserId?: string
    reason?: string
  }): Promise<{ onHand: number; ledgerBefore: number; adjustQty: number } | null> {
    const wh = await this.warehouses.ensureDefaultWarehouse(args.tenantId)
    const level = await this.findLevelAtWarehouse(args.variantId, wh.id)
    if (!level) return null
    const ledgerBefore = await this.onHandFromMovements(args.variantId)
    const adjustQty = level.onHand - ledgerBefore
    if (adjustQty === 0) {
      return { onHand: level.onHand, ledgerBefore, adjustQty: 0 }
    }
    await this.prisma.inventoryMovement.create({
      data: {
        tenantId: args.tenantId,
        variantId: args.variantId,
        warehouseId: wh.id,
        type: InventoryMovementType.ADJUST,
        qty: adjustQty,
        ...reasonWithCode(args.reason ?? storedReason('ledgerReconcile').reason),
        actorUserId: args.actorUserId ?? null,
      },
    })
    return { onHand: level.onHand, ledgerBefore, adjustQty }
  }

  /** onHand attendu = RECEIVE + ADJUST + RETURN_IN + SHIP + TRANSFER_IN + TRANSFER_OUT (DAMAGED = audit). */
  async onHandFromMovements(variantId: string, warehouseId?: string): Promise<number> {
    const mov = await this.prisma.inventoryMovement.groupBy({
      by: ['type'],
      where: {
        AND: [
          excludeOpeningOffsetMovementsWhere(),
          {
            variantId,
            ...(warehouseId ? { warehouseId } : {}),
          },
        ],
      },
      _sum: { qty: true },
    })
    const by = Object.fromEntries(mov.map((m) => [m.type, m._sum.qty || 0]))
    return (
      (by.RECEIVE || 0) +
      (by.ADJUST || 0) +
      (by.RETURN_IN || 0) +
      (by.SHIP || 0) +
      (by.TRANSFER_IN || 0) +
      (by.TRANSFER_OUT || 0)
    )
  }

  /** Miroir canal : ADJUST delta jusqu’à la qty cible (via applyOnHandDelta). */
  async applyChannelOnHandTarget(args: {
    tenantId: string
    variantId: string
    targetOnHand: number
    reason?: string
    actorUserId?: string
    warehouseId?: string | null
    tx?: Tx
  }): Promise<boolean> {
    const target = Math.max(0, Math.floor(args.targetOnHand))
    const wh = await this.resolveWarehouseId(args.tenantId, args.warehouseId, args.tx)
    const level = await this.findLevelAtWarehouse(args.variantId, wh.id, args.tx ?? this.prisma)
    const current = level?.onHand ?? 0
    const delta = target - current
    if (delta === 0) return false
    // Miroir positif → promo FIFO (sauf dans une tx ouverte : le caller promeut après commit).
    await this.applyOnHandDelta({
      tenantId: args.tenantId,
      variantId: args.variantId,
      delta,
      reason: args.reason ?? storedReason('channelImport').reason,
      actorUserId: args.actorUserId,
      type: 'ADJUST',
      warehouseId: wh.id,
      allowWhenChannelManaged: true,
      tx: args.tx,
      skipPromote: Boolean(args.tx) || delta <= 0,
    })
    return true
  }

  async receive(args: {
    tenantId: string
    lines: Array<{ variantId: string; qty: number; unitCost?: number | null; locationId?: string | null }>
    reason?: string
    actorUserId?: string
    type?: 'RECEIVE' | 'ADJUST'
    warehouseId?: string | null
    /** Bypass lock (bascule source / mirror canal). */
    allowWhenChannelManaged?: boolean
  }) {
    const warehouseIds = new Set<string>()
    const isReceive = args.type !== 'ADJUST'
    const t0 = Date.now()
    if (!args.allowWhenChannelManaged) {
      await this.inventorySettings.assertStockMutationsAllowed(args.tenantId)
    }
    await this.prisma.$transaction(async (tx) => {
      for (const line of args.lines) {
        if (!line.qty) continue
        const r = await this.applyOnHandDelta({
          tenantId: args.tenantId,
          variantId: line.variantId,
          delta: line.qty,
          reason: args.reason ?? storedReason(args.type === 'ADJUST' ? 'adjust' : 'receive').reason,
          actorUserId: args.actorUserId,
          type: isReceive ? 'RECEIVE' : 'ADJUST',
          warehouseId: args.warehouseId,
          allowWhenChannelManaged: args.allowWhenChannelManaged,
          skipPromote: true,
          skipPutaway: true,
          locationId: line.locationId,
          unitCost: line.unitCost,
          tx,
        })
        if (r) warehouseIds.add(r.warehouseId)
      }
    })
    if (isReceive) {
      for (const whId of warehouseIds) {
        await this.maybeCreatePutawayAfterInbound(args.tenantId, whId, args.actorUserId)
      }
    }
    for (const whId of warehouseIds) {
      this.stockEvents?.notifyChanged(args.tenantId, whId)
    }
    void this.promoteAwaitingStockFifo(args.tenantId).catch((err) =>
      this.logger.warn(`promote after receive: ${err instanceof Error ? err.message : String(err)}`),
    )
    this.logger.log(`[receive] ${args.lines.length} lines in ${Date.now() - t0}ms`)
  }

  async returnLine(args: {
    tenantId: string
    orderId: string
    variantId: string
    qty: number
    mode: 'RETURN_IN' | 'DAMAGED' | 'QC'
    actorUserId?: string
    warehouseId?: string | null
    tx?: Tx
    /** Si true, n’appelle pas promote (laisser le caller). */
    skipPromote?: boolean
  }) {
    const settings = await this.inventorySettings.getSettings(args.tenantId)
    let putawayWh: string | null = null
    const run = async (tx: Tx) => {
      const wh = args.warehouseId
        ? await this.resolveWarehouseId(args.tenantId, args.warehouseId, tx)
        : (await this.orderWarehouse(args.tenantId, args.orderId, tx)).warehouse
      const useReceiving =
        settings.wmsEnabled &&
        args.mode === 'RETURN_IN' &&
        wh.kind === 'INTERNAL' &&
        !wh.stockLocked
      const level = useReceiving
        ? await this.lockLevelAtLocation(
            tx,
            args.variantId,
            await this.wmsLocations.receivingLocationId(args.tenantId, wh.id, tx),
            wh.id,
          )
        : await this.lockLevel(tx, args.variantId, wh.id)
      if (useReceiving) putawayWh = wh.id
      const type =
        args.mode === 'DAMAGED' ? InventoryMovementType.DAMAGED : InventoryMovementType.RETURN_IN
      const wrote = await this.writeMovement(tx, {
        tenantId: args.tenantId,
        variantId: args.variantId,
        warehouseId: wh.id,
        type,
        qty: args.mode === 'DAMAGED' ? -args.qty : args.qty,
        orderId: args.orderId,
        actorUserId: args.actorUserId,
        fromBucket: 'RETIRE',
        toBucket: args.mode === 'DAMAGED' ? 'ENDOMMAGE' : args.mode === 'QC' ? 'QC' : 'DISPONIBLE',
      })
      if (!wrote) return
      if (args.mode === 'RETURN_IN') {
        await tx.inventoryLevel.update({
          where: { id: level.id },
          data: { onHand: level.onHand + args.qty },
        })
      } else if (args.mode === 'QC') {
        // Rentre physiquement, mais pas vendable tant que le contrôle dure.
        await tx.inventoryLevel.update({
          where: { id: level.id },
          data: {
            onHand: level.onHand + args.qty,
            qualityControl: level.qualityControl + args.qty,
          },
        })
      } else {
        // Endommagé : physiquement présent, invendable, en attente de rebut.
        await tx.inventoryLevel.update({
          where: { id: level.id },
          data: {
            onHand: level.onHand + args.qty,
            damaged: level.damaged + args.qty,
          },
        })
      }
      await this.stockLayers.createInbound(tx, {
        tenantId: args.tenantId,
        variantId: args.variantId,
        warehouseId: wh.id,
        locationId: level.locationId,
        qty: args.qty,
        sourceType: 'RETURN_IN',
        sourceRef: args.orderId,
      })
    }

    if (args.tx) {
      await run(args.tx)
    } else {
      await this.prisma.$transaction((tx) => run(tx))
    }
    if (putawayWh) {
      await this.maybeCreatePutawayAfterInbound(args.tenantId, putawayWh, args.actorUserId)
    }
    if (!args.skipPromote && args.mode === 'RETURN_IN') {
      await this.promoteAwaitingStockFifo(args.tenantId)
    }
  }

  /**
   * Position stock d’une commande par variante, relue depuis le registre :
   * engagé encore ouvert et quantité encore « dehors » (expédiée non rentrée).
   * Base idempotente des actions RESTOCK / TO_QC / TO_DAMAGED des règles.
   */
  async orderStockPosition(
    tx: Tx,
    orderId: string,
  ): Promise<Map<string, { engagedOpen: number; outOpen: number }>> {
    const rows = await tx.inventoryMovement.findMany({
      where: { orderId },
      select: { variantId: true, type: true, qty: true, toBucket: true },
    })
    const sums = new Map<string, { reserve: number; release: number; ship: number; back: number }>()
    for (const row of rows) {
      const cur = sums.get(row.variantId) ?? { reserve: 0, release: 0, ship: 0, back: 0 }
      if (row.type === InventoryMovementType.RESERVE) cur.reserve += row.qty
      else if (row.type === InventoryMovementType.RELEASE) cur.release += row.qty
      else if (row.type === InventoryMovementType.SHIP) cur.ship += row.qty
      else if (row.type === InventoryMovementType.RETURN_IN || row.type === InventoryMovementType.DAMAGED) {
        cur.back += Math.abs(row.qty)
      }
      sums.set(row.variantId, cur)
    }
    const out = new Map<string, { engagedOpen: number; outOpen: number }>()
    for (const [variantId, s] of sums) {
      out.set(variantId, {
        engagedOpen: Math.max(0, -s.reserve - s.release + s.ship),
        outOpen: Math.max(0, -s.ship - s.back),
      })
    }
    return out
  }

  /**
   * « Remettre en stock » : annule les mouvements précédents de la commande.
   * Libère l’engagé encore ouvert, sinon fait rentrer ce qui est encore dehors.
   * Idempotent : une seconde exécution ne trouve plus rien à annuler.
   */
  async restockOrder(args: {
    tenantId: string
    orderId: string
    lines: StoredOrderLine[]
    actorUserId?: string
    tx?: Tx
    skipLocal?: boolean
    /** RELEASE movement reason; cancel uses releaseCancel, returns keep releaseEdit. */
    reason?: string | null
  }) {
    const skip =
      args.skipLocal ??
      (await this.inventorySettings.shouldSkipLocalReserveShip(args.tenantId))
    if (skip) return

    const run = async (tx: Tx) => {
      const { warehouse: wh } = await this.orderWarehouse(args.tenantId, args.orderId, tx)
      const demand = await this.expandDemand(args.tenantId, args.lines, tx)
      const position = await this.orderStockPosition(tx, args.orderId)
      for (const [variantId, need] of demand) {
        const pos = position.get(variantId) ?? { engagedOpen: 0, outOpen: 0 }
        const level = await this.lockLevel(tx, variantId, wh.id)
        if (pos.engagedOpen > 0) {
          const qty = Math.min(pos.engagedOpen, need.qty, level.reserved)
          if (qty > 0) {
            const wrote = await this.writeOrderStockMovement(tx, {
              tenantId: args.tenantId,
              variantId,
              warehouseId: wh.id,
              type: InventoryMovementType.RELEASE,
              qty,
              orderId: args.orderId,
              actorUserId: args.actorUserId,
              reason: args.reason ?? storedReason('releaseEdit').reason,
              fromBucket: 'ENGAGE',
              toBucket: 'DISPONIBLE',
            })
            if (wrote) {
              await tx.inventoryLevel.update({
                where: { id: level.id },
                data: { reserved: Math.max(0, level.reserved - qty) },
              })
            }
          }
        } else if (pos.outOpen > 0) {
          await this.returnLine({
            tenantId: args.tenantId,
            orderId: args.orderId,
            variantId,
            qty: Math.min(pos.outOpen, need.qty),
            mode: 'RETURN_IN',
            actorUserId: args.actorUserId,
            warehouseId: wh.id,
            tx,
            skipPromote: true,
          })
        }
      }
    }

    if (args.tx) return run(args.tx)
    return this.prisma.$transaction((tx) => run(tx))
  }

  /** Règle « Envoyer en contrôle qualité » / « Marquer endommagé » sur le dehors restant. */
  async sendOrderOutToBucket(args: {
    tenantId: string
    orderId: string
    lines: StoredOrderLine[]
    bucket: 'QC' | 'ENDOMMAGE'
    actorUserId?: string
    tx?: Tx
    skipLocal?: boolean
  }) {
    const skip =
      args.skipLocal ??
      (await this.inventorySettings.shouldSkipLocalReserveShip(args.tenantId))
    if (skip) return

    const run = async (tx: Tx) => {
      const { warehouse: wh } = await this.orderWarehouse(args.tenantId, args.orderId, tx)
      const demand = await this.expandDemand(args.tenantId, args.lines, tx)
      const position = await this.orderStockPosition(tx, args.orderId)
      for (const [variantId, need] of demand) {
        const pos = position.get(variantId) ?? { engagedOpen: 0, outOpen: 0 }
        const qty = Math.min(pos.outOpen, need.qty)
        if (qty <= 0) continue
        await this.returnLine({
          tenantId: args.tenantId,
          orderId: args.orderId,
          variantId,
          qty,
          mode: args.bucket === 'QC' ? 'QC' : 'DAMAGED',
          actorUserId: args.actorUserId,
          warehouseId: wh.id,
          tx,
          skipPromote: true,
        })
      }
    }

    if (args.tx) return run(args.tx)
    return this.prisma.$transaction((tx) => run(tx))
  }

  /** Déplace q d’un compartiment à l’autre sur un niveau (borné par la source). */
  private async moveLevelBucket(
    tx: Tx,
    args: {
      tenantId: string
      variantId: string
      warehouseId: string
      from: string
      to: string
      qty: number
      orderId?: string | null
      actorUserId?: string | null
      reason?: string | null
      type?: InventoryMovementType
    },
  ): Promise<number> {
    if (args.from === args.to || args.qty <= 0) return 0
    const level = await this.lockLevel(tx, args.variantId, args.warehouseId)
    const bucketQty = (bucket: string): number => {
      switch (bucket) {
        case 'DISPONIBLE':
          return Math.max(
            0,
            level.onHand - level.reserved - level.qualityControl - level.damaged - level.safetyStock,
          )
        case 'ENGAGE':
          return level.reserved
        case 'QC':
          return level.qualityControl
        case 'ENDOMMAGE':
          return level.damaged
        case 'SECURITE':
          return level.safetyStock
        case 'ENTRANT':
          return level.incoming
        case 'RETIRE':
          return Number.POSITIVE_INFINITY
        default:
          return 0
      }
    }
    const qty = Math.min(args.qty, bucketQty(args.from))
    if (qty <= 0) return 0
    const dec = (bucket: string, data: Record<string, number>) => {
      if (bucket === 'ENGAGE') data.reserved = level.reserved - qty
      else if (bucket === 'QC') data.qualityControl = level.qualityControl - qty
      else if (bucket === 'ENDOMMAGE') data.damaged = level.damaged - qty
      else if (bucket === 'SECURITE') data.safetyStock = level.safetyStock - qty
      else if (bucket === 'ENTRANT') data.incoming = level.incoming - qty
      // Sortir du « Retiré » = réintégrer physiquement le stock.
      else if (bucket === 'RETIRE') data.onHand = level.onHand + qty
    }
    const inc = (bucket: string, data: Record<string, number>) => {
      if (bucket === 'ENGAGE') data.reserved = (data.reserved ?? level.reserved) + qty
      else if (bucket === 'QC') data.qualityControl = (data.qualityControl ?? level.qualityControl) + qty
      else if (bucket === 'ENDOMMAGE') data.damaged = (data.damaged ?? level.damaged) + qty
      else if (bucket === 'SECURITE') data.safetyStock = (data.safetyStock ?? level.safetyStock) + qty
      else if (bucket === 'ENTRANT') data.incoming = (data.incoming ?? level.incoming) + qty
      else if (bucket === 'RETIRE') data.onHand = (data.onHand ?? level.onHand) - qty
      else if (bucket === 'DISPONIBLE' && args.from === 'RETIRE') data.onHand = (data.onHand ?? level.onHand) + qty
      else if (bucket === 'DISPONIBLE' && args.from === 'ENTRANT') data.onHand = (data.onHand ?? level.onHand) + qty
    }
    const data: Record<string, number> = {}
    // Sortie du physique si la source est un compartiment physique et la cible « Retiré ».
    dec(args.from, data)
    inc(args.to, data)
    if (args.to === 'RETIRE' && args.from !== 'RETIRE' && !('onHand' in data)) {
      data.onHand = level.onHand - qty
    }
    if (args.from === 'RETIRE' && args.to !== 'DISPONIBLE' && !('onHand' in data)) {
      data.onHand = level.onHand + qty
    }
    if (args.from === 'ENTRANT' && args.to !== 'DISPONIBLE' && args.to !== 'ENTRANT' && !('onHand' in data)) {
      data.onHand = level.onHand + qty
    }
    const wrote = await this.writeMovement(tx, {
      tenantId: args.tenantId,
      variantId: args.variantId,
      warehouseId: args.warehouseId,
      type: args.type ?? InventoryMovementType.ADJUST,
      qty: args.to === 'RETIRE' ? -qty : qty,
      orderId: args.orderId ?? null,
      actorUserId: args.actorUserId,
      reason: args.reason ?? null,
      fromBucket: args.from,
      toBucket: args.to,
    })
    if (!wrote) return 0
    await tx.inventoryLevel.update({ where: { id: level.id }, data })
    const onHandDelta = data.onHand === undefined ? 0 : data.onHand - level.onHand
    if (onHandDelta < 0) {
      await this.stockLayers.consumeAtLocation(tx, {
        tenantId: args.tenantId,
        variantId: args.variantId,
        locationId: level.locationId,
        qty: -onHandDelta,
      })
    } else if (onHandDelta > 0) {
      await this.stockLayers.createInbound(tx, {
        tenantId: args.tenantId,
        variantId: args.variantId,
        warehouseId: args.warehouseId,
        locationId: level.locationId,
        qty: onHandDelta,
        sourceType: args.from === 'ENTRANT' ? 'RECEPTION' : args.from === 'RETIRE' ? 'RETURN_IN' : 'ADJUST',
        sourceRef: args.orderId ?? null,
      })
    }
    return qty
  }

  /**
   * Règle personnalisée : « Sortir de [from] » → « Mettre dans [to] » pour les
   * quantités de la commande, avec annulation préalable optionnelle.
   */
  async moveOrderBuckets(args: {
    tenantId: string
    orderId: string
    lines: StoredOrderLine[]
    fromBucket: string
    toBucket: string
    undoPrevious: boolean
    actorUserId?: string
    tx?: Tx
    skipLocal?: boolean
  }) {
    const skip =
      args.skipLocal ??
      (await this.inventorySettings.shouldSkipLocalReserveShip(args.tenantId))
    if (skip) return

    const run = async (tx: Tx) => {
      if (args.undoPrevious) {
        await this.restockOrder({
          tenantId: args.tenantId,
          orderId: args.orderId,
          lines: args.lines,
          actorUserId: args.actorUserId,
          tx,
          skipLocal: false,
        })
      }
      const { warehouse: wh } = await this.orderWarehouse(args.tenantId, args.orderId, tx)
      const demand = await this.expandDemand(args.tenantId, args.lines, tx)
      for (const [variantId, need] of demand) {
        await this.moveLevelBucket(tx, {
          tenantId: args.tenantId,
          variantId,
          warehouseId: wh.id,
          from: args.fromBucket,
          to: args.toBucket,
          qty: need.qty,
          orderId: args.orderId,
          actorUserId: args.actorUserId,
          reason: storedReason('customRule').reason,
        })
      }
    }

    if (args.tx) return run(args.tx)
    return this.prisma.$transaction((tx) => run(tx))
  }

  /**
   * Ajuste le compartiment « Entrant » (attendu, pas encore physique).
   * delta > 0 à l’envoi d’un BC ; delta < 0 à l’annulation / réception.
   */
  async adjustIncomingDelta(args: {
    tenantId: string
    variantId: string
    warehouseId?: string | null
    delta: number
    reason: string
    actorUserId?: string
    tx?: Tx
  }): Promise<{ incoming: number; warehouseId: string } | null> {
    if (!args.delta) return null
    const run = async (tx: Tx) => {
      const wh = await this.resolveWarehouseId(args.tenantId, args.warehouseId, tx)
      const level = await this.lockLevel(tx, args.variantId, wh.id)
      const next = Math.max(0, level.incoming + args.delta)
      const applied = next - level.incoming
      if (!applied) return { incoming: level.incoming, warehouseId: wh.id }
      await this.writeMovement(tx, {
        tenantId: args.tenantId,
        variantId: args.variantId,
        warehouseId: wh.id,
        type: InventoryMovementType.ADJUST,
        qty: applied,
        reason: args.reason,
        actorUserId: args.actorUserId,
        fromBucket: applied < 0 ? 'ENTRANT' : null,
        toBucket: applied > 0 ? 'ENTRANT' : null,
      })
      await tx.inventoryLevel.update({
        where: { id: level.id },
        data: { incoming: next },
      })
      return { incoming: next, warehouseId: wh.id }
    }
    return args.tx ? run(args.tx) : this.prisma.$transaction((tx) => run(tx))
  }

  /**
   * Déplacement libre entre compartiments (actions Inventaire : contrôle
   * qualité, rebut…). Écrit toujours un mouvement du registre.
   */
  async moveBucketStock(args: {
    tenantId: string
    variantId: string
    warehouseId?: string | null
    fromBucket: string
    toBucket: string
    qty: number
    actorUserId?: string
    reason?: string
  }): Promise<{ moved: number; warehouseId: string }> {
    await this.inventorySettings.assertStockMutationsAllowed(args.tenantId)
    const qty = Math.trunc(args.qty)
    if (!qty || qty <= 0) throw new BadRequestException(apiMessage('wms.invalidQuantity'))
    const wh = await this.resolveWarehouseId(args.tenantId, args.warehouseId)
    if (wh.stockLocked) {
      throw new BadRequestException(apiMessage('inventory.shipperManagedStock'))
    }
    const moved = await this.prisma.$transaction((tx) =>
      this.moveLevelBucket(tx, {
        tenantId: args.tenantId,
        variantId: args.variantId,
        warehouseId: wh.id,
        from: args.fromBucket,
        to: args.toBucket,
        qty,
        actorUserId: args.actorUserId,
        reason: args.reason ?? storedReason('bucketMove').reason,
        type:
          args.fromBucket === 'ENDOMMAGE' && args.toBucket === 'RETIRE'
            ? InventoryMovementType.DAMAGED
            : InventoryMovementType.ADJUST,
      }),
    )
    if (args.toBucket === 'DISPONIBLE' && moved > 0) {
      await this.promoteAwaitingStockFifo(args.tenantId)
    }
    return { moved, warehouseId: wh.id }
  }

  /** Transfert atomique A → B (TRANSFER_OUT / TRANSFER_IN). */
  async transfer(args: {
    tenantId: string
    fromWarehouseId: string
    toWarehouseId: string
    lines: Array<{ variantId: string; qty: number }>
    actorUserId?: string
    reason?: string
  }) {
    if (args.fromWarehouseId === args.toWarehouseId) {
      throw new BadRequestException(apiMessage('inventory.sameWarehouses'))
    }
    await this.inventorySettings.assertStockMutationsAllowed(args.tenantId)
    const lines = args.lines.filter((l) => l.qty > 0)
    if (!lines.length) throw new BadRequestException(apiMessage('common.required', { field: 'lines' }))

    const settings = await this.inventorySettings.getSettings(args.tenantId)
    await this.prisma.$transaction(async (tx) => {
      const from = await this.resolveWarehouseId(args.tenantId, args.fromWarehouseId, tx)
      const to = await this.resolveWarehouseId(args.tenantId, args.toWarehouseId, tx)
      if (from.stockLocked || to.stockLocked) {
        throw new BadRequestException(apiMessage('inventory.shipperManagedStock'))
      }
      for (const line of lines) {
        const qty = Math.trunc(line.qty)
        const fromLevel = await this.lockLevel(tx, line.variantId, from.id)
        // Disponible = tout l’entrepôt (casiers inclus), pas seulement STOCK-GENERAL.
        const totals = await this.warehouseTotals(tx, line.variantId, from.id)
        const available = availableOf(totals, false)
        if (available < qty) {
          throw new BadRequestException(
            apiMessage('inventory.stockShortTransfer', { warehouse: from.name, available, qty }),
          )
        }
        const issueRule = settings.wmsIssueRule === 'FEFO' ? 'FEFO' : undefined
        const plan = await this.planDebit(tx, {
          tenantId: args.tenantId,
          variantId: line.variantId,
          warehouseId: from.id,
          qty,
          issueRule,
        })
        if (plan.remainder > 0) {
          // Du stock existe mais pas à un emplacement transférable (staging, colis…).
          throw new BadRequestException(
            apiMessage('inventory.stockShortTransfer', { warehouse: from.name, available: qty - plan.remainder, qty }),
          )
        }
        await this.writeMovement(tx, {
          tenantId: args.tenantId,
          variantId: line.variantId,
          warehouseId: from.id,
          type: InventoryMovementType.TRANSFER_OUT,
          qty: -qty,
          reason: args.reason ?? `transfer→${to.code || to.name}`,
          actorUserId: args.actorUserId,
        })
        for (const slice of plan.slices) {
          const levelId = plan.levelIdByLocation.get(slice.locationId)
          if (levelId) {
            await tx.inventoryLevel.update({ where: { id: levelId }, data: { onHand: { decrement: slice.qty } } })
          }
        }
        const toLevel = await this.lockLevel(tx, line.variantId, to.id)
        await this.writeMovement(tx, {
          tenantId: args.tenantId,
          variantId: line.variantId,
          warehouseId: to.id,
          type: InventoryMovementType.TRANSFER_IN,
          qty,
          reason: args.reason ?? `transfer←${from.code || from.name}`,
          actorUserId: args.actorUserId,
        })
        await tx.inventoryLevel.update({
          where: { id: toLevel.id },
          data: { onHand: toLevel.onHand + qty },
        })
        for (const slice of plan.slices) {
          await this.stockLayers.splitMove(tx, {
            tenantId: args.tenantId,
            variantId: line.variantId,
            fromLocationId: slice.locationId,
            toLocationId: toLevel.locationId,
            toWarehouseId: to.id,
            qty: slice.qty,
          })
        }
      }
    })
    await this.promoteAwaitingStockFifo(args.tenantId)
    return { ok: true as const }
  }

  /** Options d’entrepôt pour le drawer commande (dispo par WH pour les lignes). */
  async listWarehouseOptionsForOrder(tenantId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
    })
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    const settings = await this.getSettings(tenantId)
    const channelMode = settings.stockSourceMode === StockSourceMode.CHANNEL
    const lines = (Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[]
    const demand = await this.expandDemand(tenantId, lines)
    const warehouses = await this.warehouses.listActiveOrdered(tenantId)
    const bag = await this.bagEngagedFor(tenantId, channelMode)
    const options = []
    for (const wh of warehouses) {
      const pick = await this.warehouseSelection.pickForDemand({
        tenantId,
        demand,
        forceWarehouseId: wh.id,
        channelMode,
      })
      let minAvailable: number | null = null
      for (const [variantId] of demand) {
        const avail = (await this.positionAt(variantId, wh.id, channelMode, bag)).available
        if (minAvailable == null || avail < minAvailable) minAvailable = avail
      }
      options.push({
        warehouseId: wh.id,
        name: wh.name,
        isDefault: wh.isDefault,
        externalLocationMissing: wh.externalLocationMissing,
        ok: pick.ok,
        available: minAvailable ?? 0,
        shortages: pick.ok ? [] : pick.shortages,
        selected: order.warehouseId === wh.id,
      })
    }
    return {
      orderId,
      currentWarehouseId: order.warehouseId,
      status: order.status,
      options,
    }
  }

  /**
   * Pré-vérification « Envoyer en préparation » : pour chaque commande,
   * entrepôt assigné (réservation), entrepôt effectif (cible forcée ou
   * assigné), stock suffisant dans l’entrepôt effectif, et routage
   * Shipper (exclu du dialogue classique). Lecture seule.
   */
  async previewOrdersWarehouse(
    tenantId: string,
    orderIds: string[],
    targetWarehouseId?: string | null,
  ) {
    // Three parallel rounds for the whole batch: orders + settings + warehouses,
    // then the variant catalog, then summed levels — no per-order queries.
    const [rows, skip, settings, candidates] = await Promise.all([
      this.prisma.order.findMany({
        where: { tenantId, id: { in: orderIds } },
        select: {
          id: true,
          externalNumber: true,
          warehouseId: true,
          lines: true,
          shippingGov: true,
          warehouse: {
            select: {
              name: true,
              kind: true,
              fulfillmentAccount: { select: { provider: true, status: true, serviceMode: true } },
            },
          },
          fulfillmentAccount: { select: { provider: true } },
        },
      }),
      this.inventorySettings.shouldSkipLocalReserveShip(tenantId),
      this.inventorySettings.getSettings(tenantId),
      this.warehouses.listActiveOrdered(tenantId),
    ])
    const byId = new Map(rows.map((r) => [r.id, r]))
    const channelMode = skip

    const routing = new Map(
      rows.map((order) => {
        const managedWarehouse =
          order.warehouse &&
          providerWarehouseRole(order.warehouse, order.warehouse.fulfillmentAccount) === 'managed'
        const fulfillmentProvider =
          order.fulfillmentAccount?.provider ??
          (managedWarehouse ? (order.warehouse?.fulfillmentAccount?.provider ?? null) : null)
        return [order.id, fulfillmentProvider] as const
      }),
    )
    const localOrders = rows.filter((o) => routing.get(o.id) === null)
    const demands = await perfStep('preview.expandDemand', () =>
      this.expandDemandMany(
        tenantId,
        localOrders.map((o) => (Array.isArray(o.lines) ? o.lines : []) as StoredOrderLine[]),
      ),
    )
    const demandByOrder = new Map(localOrders.map((o, i) => [o.id, demands[i]!]))
    const warehouseIds = new Set(candidates.map((c) => c.id))
    for (const o of localOrders) {
      const effective = targetWarehouseId ?? o.warehouseId
      if (effective) warehouseIds.add(effective)
    }
    const variantIds = new Set(demands.flatMap((d) => [...d.keys()]))
    const levels = await perfStep('preview.levels', () =>
      this.warehouseSelection.loadLevels([...warehouseIds], [...variantIds]),
    )
    const bag = settings.reservationMode === 'PARCEL_ONLY' && !channelMode ? await loadBagEngaged(this.prisma, tenantId) : null

    const orders = await mapLimit(orderIds, REQUEST_DB_CONCURRENCY, async (orderId) => {
      const order = byId.get(orderId)
      if (!order) {
        return {
          orderId,
          externalNumber: null,
          assignedWarehouseId: null,
          assignedWarehouseName: null,
          effectiveWarehouseId: targetWarehouseId ?? null,
          stockOk: false,
          reason: 'Commande introuvable',
          shortages: [] as StockShortage[],
          shipperRouted: false,
          fulfillmentProvider: null as string | null,
          missingGovernorate: false,
        }
      }
      const fulfillmentProvider = routing.get(orderId) ?? null
      const shipperRouted = fulfillmentProvider !== null
      const effectiveWarehouseId = targetWarehouseId ?? order.warehouseId
      let stockOk = true
      let reason: string | null = null
      let shortages: StockShortage[] = []
      if (!shipperRouted) {
        const demand = demandByOrder.get(orderId) ?? new Map()
        const pick = await perfStep('preview.pickForDemand', () =>
          this.warehouseSelection.pickForDemand({
            tenantId,
            demand,
            forceWarehouseId: effectiveWarehouseId ?? undefined,
            channelMode,
            preloaded: { settings, candidates, levels, bag },
          }),
        )
        stockOk = pick.ok
        if (!pick.ok) {
          shortages = pick.shortages
          reason =
            this.warehouseSelection.formatAwaitingMessage(pick) ||
            'Stock insuffisant dans l’entrepôt choisi'
        }
      }
      return {
        orderId,
        externalNumber: order.externalNumber,
        assignedWarehouseId: order.warehouseId,
        assignedWarehouseName: order.warehouse?.name ?? null,
        effectiveWarehouseId,
        stockOk,
        reason,
        shortages,
        shipperRouted,
        fulfillmentProvider,
        /** No governorate: carriers reject it and no delivery fee applies — the dialog warns. */
        missingGovernorate: !order.shippingGov?.trim(),
      }
    })
    return { orders }
  }

  /**
   * Change l’entrepôt : Confirmée / Prête → RELEASE + RESERVE ;
   * Attente stock → réassignation seule (pas encore de réserve).
   */
  async changeOrderWarehouse(args: {
    tenantId: string
    orderId: string
    warehouseId: string
    actorUserId?: string
  }) {
    // Reads and validation run before the transaction (parallel); the transaction only
    // locks levels and writes, guarded by a conditional update on the order.
    const [order, newWh, skip] = await Promise.all([
      this.prisma.order.findFirst({
        where: { id: args.orderId, tenantId: args.tenantId },
        select: { id: true, status: true, warehouseId: true, lines: true },
      }),
      this.resolveWarehouseId(args.tenantId, args.warehouseId),
      this.inventorySettings.shouldSkipLocalReserveShip(args.tenantId),
    ])
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    if (
      order.status !== OrderStatus.CONFIRMED &&
      order.status !== OrderStatus.READY_TO_SHIP &&
      order.status !== OrderStatus.AWAITING_STOCK
    ) {
      throw new BadRequestException(apiMessage('inventory.changeWarehouseStatus'))
    }
    if (order.warehouseId === args.warehouseId) {
      return { ok: true as const, warehouseId: args.warehouseId }
    }
    const lines = (Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[]
    const demand =
      order.status === OrderStatus.AWAITING_STOCK
        ? null
        : await this.expandDemand(args.tenantId, lines)

    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.order.updateMany({
        where: {
          id: args.orderId,
          tenantId: args.tenantId,
          status: order.status,
          warehouseId: order.warehouseId,
        },
        data: { warehouseId: newWh.id },
      })
      if (claimed.count !== 1) {
        throw new ConflictException(apiMessage('inventory.orderChangedRetry'))
      }

      // Attente stock : pas de réserve — on réassigne seulement l’entrepôt cible.
      if (!demand) return { ok: true as const, warehouseId: newWh.id }

      if (order.warehouseId) {
        await this.releaseOrder({
          tenantId: args.tenantId,
          orderId: args.orderId,
          lines,
          actorUserId: args.actorUserId,
          tx,
          skipLocal: false,
          preloaded: { warehouseId: order.warehouseId, demand },
          reason: storedReason('releaseEdit').reason,
        })
      }

      const pick = await this.warehouseSelection.pickForDemand({
        tenantId: args.tenantId,
        demand,
        forceWarehouseId: newWh.id,
        channelMode: skip,
        tx,
        lockLevel: (t, v, w) => this.lockLevel(t, v, w),
      })
      if (!pick.ok) {
        throw new BadRequestException(
          this.warehouseSelection.formatAwaitingMessage(pick) ||
            `Stock insuffisant sur l’entrepôt cible : ${formatStockHoldReason(pick.shortages)}`,
        )
      }

      {
        for (const [variantId, need] of demand) {
          const level = await this.lockLevel(tx, variantId, newWh.id)
          const wrote = await this.writeOrderStockMovement(tx, {
            tenantId: args.tenantId,
            variantId,
            warehouseId: newWh.id,
            type: InventoryMovementType.RESERVE,
            qty: -need.qty,
            orderId: args.orderId,
            actorUserId: args.actorUserId,
            reason: `change_warehouse:${args.warehouseId}`,
          })
          if (!wrote) continue
          await tx.inventoryLevel.update({
            where: { id: level.id },
            data: { reserved: level.reserved + need.qty },
          })
        }
      }
      return { ok: true as const, warehouseId: newWh.id }
    })
  }

  /**
   * Forcer le stock manquant (OWNER/TENANT_ADMIN) : ADJUST de la quantité
   * manquante par variante sur l’entrepôt cible, audit, puis le caller enchaîne
   * « Envoyer en préparation ».
   */
  async forceMissingStockForPrepare(args: {
    tenantId: string
    orderIds: string[]
    warehouseId: string
    reason: string
    actorUserId: string
  }): Promise<{ adjusted: Array<{ orderId: string; variantId: string; qty: number }> }> {
    const reason = args.reason.trim()
    if (reason.length < 3) {
      throw new BadRequestException(apiMessage('inventory.reasonMin3'))
    }
    const wh = await this.resolveWarehouseId(args.tenantId, args.warehouseId)
    const preview = await this.previewOrdersWarehouse(
      args.tenantId,
      args.orderIds,
      wh.id,
    )
    const adjusted: Array<{ orderId: string; variantId: string; qty: number }> = []
    const skip = await this.inventorySettings.shouldSkipLocalReserveShip(args.tenantId)

    for (const row of preview.orders) {
      if (row.shipperRouted || row.stockOk || !row.shortages?.length) continue
      for (const s of row.shortages) {
        const missing = Math.max(0, s.need - s.available)
        if (missing <= 0) continue
        await this.applyOnHandDelta({
          tenantId: args.tenantId,
          variantId: s.variantId,
          delta: missing,
          reason: `force_prepare:${reason}`,
          actorUserId: args.actorUserId,
          type: 'ADJUST',
          warehouseId: wh.id,
          allowWhenChannelManaged: skip,
          skipPromote: true,
        })
        adjusted.push({ orderId: row.orderId, variantId: s.variantId, qty: missing })
      }
    }

    if (adjusted.length) {
      await this.prisma.auditLog
        .create({
          data: {
            tenantId: args.tenantId,
            userId: args.actorUserId,
            actorUserId: args.actorUserId,
            action: 'inventory.force_prepare_adjust',
            description: `Forçage stock préparation : ${adjusted.length} ajustement(s) — ${reason}`,
            entityType: 'Order',
            entityId: args.orderIds[0] ?? null,
            metadata: {
              reason,
              warehouseId: wh.id,
              orderIds: args.orderIds,
              adjusted,
            },
          },
        })
        .catch((err) =>
          this.logger.warn(
            `audit force_prepare: ${err instanceof Error ? err.message : String(err)}`,
          ),
        )
    }
    return { adjusted }
  }

  /**
   * Promouvoir AWAITING_STOCK → PENDING via OrderTransitionService (injecté lazy
   * pour éviter les cycles Nest). La file d’appels reprend ensuite la commande.
   */
  private transition?: {
    transition: (
      orderId: string,
      toStatus: OrderStatus,
      ctx: {
        tenantId: string
        reason?: string
        source: 'system'
        actorUserId?: string | null
      },
    ) => Promise<{ appliedStatus: OrderStatus; shortages?: unknown }>
  }

  private queueEvents?: {
    notifyOrderAvailable: (
      tenantId: string,
      opts?: { orderId?: string; reason?: 'created' | 'callback_due' | 'lock_released' | 'eligible' },
    ) => void
  }

  setTransitionService(svc: NonNullable<typeof this.transition>) {
    this.transition = svc
  }

  setQueueEvents(svc: NonNullable<typeof this.queueEvents>) {
    this.queueEvents = svc
  }

  /**
   * Promouvoir AWAITING_STOCK quand le stock physique suffit.
   * Priorité : confirmées en attente (FIFO confirmedAt) → RESERVE → CONFIRMED ;
   * puis non appelées (FIFO createdAt) → PENDING.
   * Parcourt par pages pour ne pas bloquer les commandes plus récentes
   * (ex. #1047) derrière une file de 50 sans stock.
   */
  async promoteAwaitingStockFifo(tenantId: string): Promise<{ promoted: number }> {
    const select = {
      id: true,
      lines: true,
      shippingGov: true,
      warehouseId: true,
      isCod: true,
      unreachableAt: true,
      confirmedAt: true,
      externalNumber: true,
      createdAt: true,
    } as const
    const pageSize = 50
    const maxScan = 500
    let promoted = 0

    type WaitingRow = {
      id: string
      lines: unknown
      shippingGov: string | null
      warehouseId: string | null
      isCod: boolean
      unreachableAt: Date | null
      confirmedAt: Date | null
      externalNumber: string | null
      createdAt: Date
    }

    const runBucket = async (kind: 'confirmed' | 'uncalled') => {
      let scanned = 0
      let cursorAt: Date | null = null
      let cursorId: string | null = null
      while (scanned < maxScan) {
        const cursorWhere =
          cursorAt && cursorId
            ? kind === 'confirmed'
              ? {
                  OR: [
                    { confirmedAt: { gt: cursorAt } },
                    { confirmedAt: cursorAt, id: { gt: cursorId } },
                  ],
                }
              : {
                  OR: [
                    { createdAt: { gt: cursorAt } },
                    { createdAt: cursorAt, id: { gt: cursorId } },
                  ],
                }
            : {}
        const batch: WaitingRow[] = await this.prisma.order.findMany({
          where: {
            tenantId,
            status: OrderStatus.AWAITING_STOCK,
            confirmedAt: kind === 'confirmed' ? { not: null } : null,
            ...cursorWhere,
          },
          orderBy:
            kind === 'confirmed'
              ? [{ confirmedAt: 'asc' }, { id: 'asc' }]
              : [{ createdAt: 'asc' }, { id: 'asc' }],
          take: pageSize,
          select,
        })
        if (!batch.length) break

        for (const order of batch) {
          scanned += 1
          const lines = (Array.isArray(order.lines) ? order.lines : []) as StoredOrderLine[]
          // Same rule as confirmation: sell-without-stock lines may promote at 0.
          const gate = await this.evaluateIngressStock({
            tenantId,
            lines,
            shippingGov: order.shippingGov,
            preferredWarehouseId: order.warehouseId,
            requirePhysicalStock: false,
          })
          if (!gate.ok) continue

          const target = order.confirmedAt ? OrderStatus.CONFIRMED : OrderStatus.PENDING
          const targetLabel = order.confirmedAt ? 'Confirmée' : 'En attente (non appelée)'

          if (!this.transition) {
            throw new Error('OrderTransitionService requis pour promoteAwaitingStockFifo')
          }
          const result = await this.transition.transition(order.id, target, {
            tenantId,
            reason: 'auto_promote_stock',
            source: 'system',
          })
          if (result.appliedStatus !== target) continue
          promoted += 1

          if (!order.unreachableAt && target === OrderStatus.PENDING) {
            this.queueEvents?.notifyOrderAvailable(tenantId, {
              orderId: order.id,
              reason: 'eligible',
            })
          }

          await this.notifications
            .notifyTenantManagers(tenantId, {
              type: 'stock_promoted',
              title: `Commande ${order.externalNumber ?? order.id} de nouveau en file`,
              body: `Stock suffisant — sortie de « Attente stock » → ${targetLabel}.`,
              href: `/app/orders?status=${target}`,
            })
            .catch((err) =>
              this.logger.warn(
                `notify promote: ${err instanceof Error ? err.message : String(err)}`,
              ),
            )
        }

        const last = batch[batch.length - 1]!
        cursorAt =
          kind === 'confirmed' ? (last.confirmedAt ?? last.createdAt) : last.createdAt
        cursorId = last.id
        if (batch.length < pageSize) break
      }
    }

    await runBucket('confirmed')
    await runBucket('uncalled')
    return { promoted }
  }

  /** Promo FIFO pour tous les tenants ayant des commandes en attente de stock. */
  async promoteAwaitingStockFifoAllTenants(opts?: {
    jobScope?: boolean
  }): Promise<{ tenants: number; promoted: number }> {
    const all = await this.prisma.order.findMany({
      where: { status: OrderStatus.AWAITING_STOCK },
      distinct: ['tenantId'],
      select: { tenantId: true },
      take: 500,
    })
    // Cron only: dev machines restrict to JOBS_TENANT_ALLOWLIST (skips logged).
    const tenants = opts?.jobScope
      ? await scopeJobTenants(this.prisma, 'stock.promoteAwaiting', all, (r) => r.tenantId)
      : all
    let promoted = 0
    for (const row of tenants) {
      try {
        const res = await this.promoteAwaitingStockFifo(row.tenantId)
        promoted += res.promoted
      } catch (err) {
        this.logger.warn(
          `promote FIFO ${row.tenantId}: ${err instanceof Error ? err.message : String(err)}`,
        )
      }
    }
    return { tenants: tenants.length, promoted }
  }

  async levelsForVariants(
    tenantId: string,
    variantIds: string[],
    opts?: { warehouseId?: string | null },
  ) {
    type LevelView = {
      onHand: number
      reserved: number
      available: number
      reorderPoint: number
      byWarehouse: Array<{
        warehouseId: string
        warehouseName: string
        onHand: number
        reserved: number
        available: number
        reorderPoint: number
      }>
    }
    if (!variantIds.length) return new Map<string, LevelView>()
    await this.warehouses.ensureDefaultWarehouse(tenantId)
    const warehouses = await this.warehouses.list(tenantId)
    const whName = new Map(warehouses.map((w) => [w.id, w.name]))
    const settings = await this.getSettings(tenantId)
    const channelMode = settings.stockSourceMode === StockSourceMode.CHANNEL
    const levels = await this.prisma.inventoryLevel.findMany({
      where: {
        variantId: { in: variantIds },
        warehouse: { tenantId, archivedAt: null },
        ...(opts?.warehouseId ? { warehouseId: opts.warehouseId } : {}),
      },
      include: { warehouse: { select: { id: true, name: true } }, ...LEVEL_LOCATION_SELECT },
    })
    const bag = await this.bagEngagedFor(tenantId, channelMode)
    const map = new Map<string, LevelView>()
    for (const id of variantIds) {
      // One row per warehouse (its locations summed by THE stock rule).
      const perWh = new Map<string, typeof levels>()
      for (const l of levels) if (l.variantId === id) perWh.set(l.warehouseId, [...(perWh.get(l.warehouseId) ?? []), l])
      const byWarehouse = [...perWh.entries()].map(([warehouseId, rows]) => {
        const pos = positionOf(rows, { channelMode, ...bag?.opts(warehouseId, id) })
        return {
          warehouseId,
          warehouseName: rows[0]?.warehouse?.name ?? whName.get(warehouseId) ?? warehouseId,
          onHand: pos.onHand,
          reserved: channelMode ? 0 : pos.reserved,
          available: pos.available,
          reorderPoint: rows.reduce((m, r) => Math.max(m, r.reorderPoint), 0),
        }
      })
      const onHand = byWarehouse.reduce((s, r) => s + r.onHand, 0)
      const reserved = byWarehouse.reduce((s, r) => s + r.reserved, 0)
      const available = byWarehouse.reduce((s, r) => s + r.available, 0)
      const reorderPoint = byWarehouse.reduce((m, r) => Math.max(m, r.reorderPoint), 0)
      map.set(id, {
        onHand,
        reserved,
        available,
        reorderPoint,
        byWarehouse,
      })
    }
    return map
  }

  /**
   * Drawer Résumé stock strip — ≤1 DB round-trip (settings from TenantMetaCache).
   * PARCEL_ONLY: real bag preview (same math as confirmation), never shelf units as « colis prêts ».
   * SHELF: approximate inventory levels (no bundle expand); confirmation queue still uses full previewOrderLines.
   */
  async previewOrderLinesDrawer(
    tenantId: string,
    lines: StoredOrderLine[],
    _opts?: { shippingGov?: string | null },
  ) {
    const settings = await this.getSettings(tenantId)
    if (settings.reservationMode === 'PARCEL_ONLY') {
      // Drawer budget: this must stay ONE round-trip (GET /orders/:id ≤3 total).
      return this.previewParcelOrderLinesDrawerBatched(tenantId, lines, settings)
    }
    const defaultReorder = settings.defaultReorderPoint ?? 0
    const allowConfirmUnmapped = settings.allowConfirmUnmapped
    const vids = [
      ...new Set(
        lines
          .filter(
            (l) =>
              l.lineType !== 'CUSTOM' &&
              l.mappingStatus !== 'CUSTOM' &&
              l.mappingStatus !== 'UNMAPPED' &&
              Boolean(l.variantId),
          )
          .map((l) => l.variantId as string),
      ),
    ]
    const kits = vids.length
      ? await this.prisma.bundleComponent.findMany({
          where: { bundleVariantId: { in: vids } },
          select: { bundleVariantId: true, componentVariantId: true, qty: true },
        })
      : []
    const kitOf = new Map<string, Array<{ componentVariantId: string; qty: number }>>()
    for (const c of kits) {
      kitOf.set(c.bundleVariantId, [...(kitOf.get(c.bundleVariantId) ?? []), c])
    }
    const stockIds = [...new Set([...vids, ...kits.map((c) => c.componentVariantId)])]
    const levelRows = stockIds.length
      ? await this.prisma.$queryRaw<
          Array<{ variantId: string; available: number; reorderPoint: number }>
        >`
          SELECT il."variantId",
            GREATEST(0,
              COALESCE(SUM(il."onHand"), 0)
              - COALESCE(SUM(il."reserved"), 0)
              - COALESCE(SUM(il."qualityControl"), 0)
              - COALESCE(SUM(il."damaged"), 0)
              - COALESCE(SUM(il."safetyStock"), 0)
            )::int AS available,
            COALESCE(MAX(il."reorderPoint"), 0)::int AS "reorderPoint"
          FROM "InventoryLevel" il
          LEFT JOIN "WarehouseLocation" loc ON loc.id = il."locationId"
          WHERE il."variantId" = ANY(${stockIds}::text[])
            AND loc."heldByUserId" IS NULL
          GROUP BY il."variantId"
        `
      : []
    const byVariant = new Map(levelRows.map((r) => [r.variantId, r]))
    const linePreviews: Array<{
      index: number
      variantId: string | null
      mappingStatus: 'MAPPED' | 'UNMAPPED' | 'UNKNOWN'
      tone: 'green' | 'orange' | 'red'
      available: number | null
      need: number
      reorderPoint: number | null
      label: string
      warehouseId: string | null
      byWarehouse: Array<{ warehouseId: string; warehouseName: string; available: number }>
    }> = []
    let willAwaitStock = false
    const shortages: StockShortage[] = []
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index]!
      if (line.lineType === 'CUSTOM' || line.mappingStatus === 'CUSTOM') {
        linePreviews.push({
          index,
          variantId: null,
          mappingStatus: 'UNMAPPED',
          tone: 'orange',
          available: null,
          need: line.quantity,
          reorderPoint: null,
          label: 'Custom',
          warehouseId: null,
          byWarehouse: [],
        })
        continue
      }
      const mappingStatus: 'MAPPED' | 'UNMAPPED' | 'UNKNOWN' =
        line.mappingStatus === 'MAPPED'
          ? 'MAPPED'
          : line.mappingStatus === 'UNMAPPED' || !line.variantId
            ? 'UNMAPPED'
            : 'UNKNOWN'
      if (mappingStatus === 'UNMAPPED') {
        if (!allowConfirmUnmapped) willAwaitStock = true
        linePreviews.push({
          index,
          variantId: line.variantId ?? null,
          mappingStatus,
          tone: 'red',
          available: null,
          need: line.quantity,
          reorderPoint: null,
          label: 'Non lié',
          warehouseId: null,
          byWarehouse: [],
        })
        continue
      }
      const need = Math.trunc(Number(line.quantity) || 0)
      const kit = line.variantId ? kitOf.get(line.variantId) : undefined
      const pos = line.variantId ? byVariant.get(line.variantId) : undefined
      const available = kit?.length
        ? Math.min(
            ...kit.map((c) => Math.floor((byVariant.get(c.componentVariantId)?.available ?? 0) / Math.max(1, c.qty))),
          )
        : (pos?.available ?? 0)
      const reorderPoint = pos?.reorderPoint ?? defaultReorder
      let tone: 'green' | 'orange' | 'red' = 'green'
      let label = 'OK'
      if (available < need) {
        tone = 'red'
        label = 'Insuffisant'
        willAwaitStock = true
        if (line.variantId) {
          shortages.push({
            variantId: line.variantId,
            title: line.title ?? '',
            sku: null,
            need,
            available,
          })
        }
      } else if (available <= reorderPoint) {
        tone = 'orange'
        label = 'Stock bas'
      }
      linePreviews.push({
        index,
        variantId: line.variantId ?? null,
        mappingStatus: 'MAPPED',
        tone,
        available,
        need,
        reorderPoint,
        label,
        warehouseId: null,
        byWarehouse: [],
      })
    }
    return {
      lines: linePreviews,
      willAwaitStock,
      shortages,
      holdReason: shortages.length ? formatStockHoldReason(shortages) : null,
      warehouseId: null,
      warehouseName: null,
      allowConfirmUnmapped,
      reservationMode: 'SHELF' as const,
    }
  }

  /**
   * Indicateurs stock par ligne commande (vert / orange / rouge) + willAwaitStock.
   * Batched: settings + expandDemand + warehouses + levels + pick — no per-line DB RTT.
   */
  async previewOrderLines(
    tenantId: string,
    lines: StoredOrderLine[],
    opts?: { shippingGov?: string | null },
  ) {
    const settings = await this.getSettings(tenantId)
    if (settings.reservationMode === 'PARCEL_ONLY') {
      return this.previewParcelOrderLines(tenantId, lines, settings)
    }
    const channelMode = settings.stockSourceMode === StockSourceMode.CHANNEL
    // One catalog load for whole-order + per-line demand maps.
    const [demandMaps, warehouses, bag] = await Promise.all([
      this.expandDemandMany(tenantId, [lines, ...lines.map((l) => [l])]),
      this.warehouses.listActiveOrdered(tenantId),
      this.bagEngagedFor(tenantId, channelMode),
    ])
    const fullDemand = demandMaps[0]!
    const perLineDemands = demandMaps.slice(1)
    const variantIds = [...fullDemand.keys()]
    const warehouseIds = warehouses.map((w) => w.id)
    const levels = await this.warehouseSelection.loadLevels(warehouseIds, variantIds)
    const pick = await this.warehouseSelection.pickForDemand({
      tenantId,
      demand: fullDemand,
      shippingGov: opts?.shippingGov,
      channelMode,
      requirePhysicalStock: false,
      preloaded: { settings, candidates: warehouses, levels, bag },
    })
    const pickedWhId = pick.ok ? pick.warehouseId : null
    const defaultReorder = settings.defaultReorderPoint ?? 0

    const availAt = (warehouseId: string, variantId: string): number => {
      const level = levels.get(warehouseId)?.get(variantId)
      const bagUnits = bag && !channelMode ? bag.of(warehouseId, variantId) : 0
      if (channelMode) {
        return Math.max(0, (level?.onHand ?? 0) - (level?.reserved ?? 0))
      }
      return Math.max(
        0,
        (level?.onHand ?? 0) - (level?.reserved ?? 0) - bagUnits - (level?.unavailable ?? 0),
      )
    }

    const linePreviews: Array<{
      index: number
      variantId: string | null
      mappingStatus: 'MAPPED' | 'UNMAPPED' | 'UNKNOWN'
      tone: 'green' | 'orange' | 'red'
      available: number | null
      need: number
      reorderPoint: number | null
      label: string
      warehouseId: string | null
      byWarehouse: Array<{ warehouseId: string; warehouseName: string; available: number }>
    }> = []

    let willAwaitStock = false
    let hasUnmappedBlocking = false
    const shortages: StockShortage[] = pick.ok ? [] : pick.shortages

    for (let index = 0; index < lines.length; index++) {
      const line = lines[index]!
      if (line.lineType === 'CUSTOM' || line.mappingStatus === 'CUSTOM') {
        linePreviews.push({
          index,
          variantId: null,
          mappingStatus: 'UNMAPPED',
          tone: 'orange',
          available: null,
          need: line.quantity,
          reorderPoint: null,
          label: 'Custom',
          warehouseId: pickedWhId,
          byWarehouse: [],
        })
        continue
      }

      const mappingStatus: 'MAPPED' | 'UNMAPPED' | 'UNKNOWN' =
        line.mappingStatus === 'MAPPED'
          ? 'MAPPED'
          : line.mappingStatus === 'UNMAPPED' || !line.variantId
            ? 'UNMAPPED'
            : 'UNKNOWN'

      if (mappingStatus === 'UNMAPPED') {
        hasUnmappedBlocking = !settings.allowConfirmUnmapped
        linePreviews.push({
          index,
          variantId: line.variantId ?? null,
          mappingStatus,
          tone: 'red',
          available: null,
          need: line.quantity,
          reorderPoint: null,
          label: 'Non lié',
          warehouseId: pickedWhId,
          byWarehouse: [],
        })
        continue
      }

      const demand = perLineDemands[index] ?? new Map()
      let minAvail: number | null = null
      let insufficient = false
      let totalNeed = 0
      const byWarehouseAgg = new Map<string, { warehouseName: string; available: number }>()

      for (const [variantId, need] of demand) {
        totalNeed += need.qty
        for (const wh of warehouses) {
          const available = availAt(wh.id, variantId)
          const prev = byWarehouseAgg.get(wh.id)
          byWarehouseAgg.set(wh.id, {
            warehouseName: wh.name,
            available: Math.min(prev?.available ?? available, available),
          })
        }
        const available = pickedWhId ? availAt(pickedWhId, variantId) : 0
        if (minAvail == null || available < minAvail) minAvail = available
        if (available < need.qty) insufficient = true
      }

      const byWarehouse = [...byWarehouseAgg.entries()].map(([warehouseId, v]) => ({
        warehouseId,
        warehouseName: v.warehouseName,
        available: v.available,
      }))
      const maxReorder = defaultReorder

      if (!pick.ok || insufficient) {
        willAwaitStock = true
        linePreviews.push({
          index,
          variantId: line.variantId ?? null,
          mappingStatus: 'MAPPED',
          tone: 'red',
          available: minAvail,
          need: totalNeed || line.quantity,
          reorderPoint: maxReorder,
          label: 'Insuffisant',
          warehouseId: pickedWhId,
          byWarehouse,
        })
      } else if (minAvail != null && minAvail <= maxReorder) {
        linePreviews.push({
          index,
          variantId: line.variantId ?? null,
          mappingStatus: 'MAPPED',
          tone: 'orange',
          available: minAvail,
          need: totalNeed || line.quantity,
          reorderPoint: maxReorder,
          label: 'Stock bas',
          warehouseId: pickedWhId,
          byWarehouse,
        })
      } else {
        linePreviews.push({
          index,
          variantId: line.variantId ?? null,
          mappingStatus: 'MAPPED',
          tone: 'green',
          available: minAvail ?? 0,
          need: totalNeed || line.quantity,
          reorderPoint: maxReorder,
          label: 'OK',
          warehouseId: pickedWhId,
          byWarehouse,
        })
      }
    }

    if (hasUnmappedBlocking) willAwaitStock = true
    if (!pick.ok) willAwaitStock = true

    // pickForDemand already skips variants that may sell without stock. A failed pick
    // (or a blocking unmapped line) is what turns « Confirmer » into Attente stock.
    const confirmAwaitsStock = !pick.ok || hasUnmappedBlocking

    return {
      lines: linePreviews,
      willAwaitStock,
      confirmAwaitsStock,
      shortages,
      holdReason: !pick.ok
        ? this.warehouseSelection.formatAwaitingMessage(pick)
        : shortages.length
          ? formatStockHoldReason(shortages)
          : null,
      warehouseId: pickedWhId,
      warehouseName: pick.ok ? pick.warehouse.name : null,
      allowConfirmUnmapped: settings.allowConfirmUnmapped,
      reservationMode: 'SHELF' as const,
    }
  }

  /**
   * Drawer PARCEL_ONLY stock strip — ONE SQL round-trip for all lines (offers, formats, free bags, shelf).
   * Confirmation still uses {@link previewParcelOrderLines} (may fan out); never call that from getById.
   */
  private async previewParcelOrderLinesDrawerBatched(
    tenantId: string,
    lines: StoredOrderLine[],
    settings: Awaited<ReturnType<StockService['getSettings']>>,
  ) {
    type LinePreview = {
      index: number
      variantId: string | null
      mappingStatus: 'MAPPED' | 'UNMAPPED' | 'UNKNOWN'
      tone: 'green' | 'orange' | 'red'
      available: number | null
      shelfAvailable: number | null
      need: number
      units?: number
      reorderPoint: number | null
      label: string
      warehouseId: string | null
      byWarehouse: Array<{ warehouseId: string; warehouseName: string; available: number }>
    }
    const linePreviews: LinePreview[] = []
    let willAwaitStock = false
    let hasUnmappedBlocking = false
    const shortages: StockShortage[] = []
    const defaultWh = settings.defaultWarehouse?.id ?? null
    const mapped: Array<{ index: number; line: StoredOrderLine; need: number; variantId: string }> = []

    for (let index = 0; index < lines.length; index++) {
      const line = lines[index]!
      if (line.lineType === 'CUSTOM' || line.mappingStatus === 'CUSTOM') {
        linePreviews.push({
          index,
          variantId: null,
          mappingStatus: 'UNMAPPED',
          tone: 'orange',
          available: null,
          shelfAvailable: null,
          need: line.quantity,
          reorderPoint: null,
          label: 'Custom',
          warehouseId: defaultWh,
          byWarehouse: [],
        })
        continue
      }
      const mappingStatus: 'MAPPED' | 'UNMAPPED' | 'UNKNOWN' =
        line.mappingStatus === 'MAPPED'
          ? 'MAPPED'
          : line.mappingStatus === 'UNMAPPED' || !line.variantId
            ? 'UNMAPPED'
            : 'UNKNOWN'
      if (mappingStatus === 'UNMAPPED') {
        hasUnmappedBlocking = !settings.allowConfirmUnmapped
        linePreviews.push({
          index,
          variantId: line.variantId ?? null,
          mappingStatus,
          tone: 'red',
          available: null,
          shelfAvailable: null,
          need: line.quantity,
          reorderPoint: null,
          label: 'Non lié',
          warehouseId: defaultWh,
          byWarehouse: [],
        })
        continue
      }
      const need = Math.trunc(Number(line.quantity) || 0)
      mapped.push({ index, line, need, variantId: line.variantId! })
      linePreviews.push({
        index,
        variantId: line.variantId!,
        mappingStatus: 'MAPPED',
        tone: 'green',
        available: 0,
        shelfAvailable: null,
        need,
        reorderPoint: null,
        label: 'Colis prêts',
        warehouseId: defaultWh,
        byWarehouse: [],
      })
    }

    const vids = [...new Set(mapped.map((m) => m.variantId))]
    type BagRow = {
      variantId: string
      physicalId: string
      offerQty: number
      plain: boolean
      formats: Array<{ id: string; size: number }> | null
      stocks: Array<{
        warehouseId: string
        warehouseName: string
        templateId: string
        free: number
      }> | null
      shelfAvailable: number
    }
    const bagRows =
      vids.length === 0
        ? []
        : await this.prisma.$queryRaw<BagRow[]>`
            WITH input_vids AS (
              SELECT DISTINCT x FROM unnest(${vids}::text[]) AS t(x)
            ),
            offers AS (
              SELECT bc."bundleVariantId" AS vid,
                     bc."componentVariantId" AS physical_id,
                     bc.qty::int AS offer_qty
              FROM "BundleComponent" bc
              INNER JOIN "Variant" bv
                ON bv.id = bc."bundleVariantId"
               AND bv."tenantId" = ${tenantId}
               AND bv."isQuantityOffer" = true
              WHERE bc."bundleVariantId" IN (SELECT x FROM input_vids)
            ),
            base AS (
              SELECT i.x AS vid,
                     COALESCE(o.physical_id, i.x) AS physical_id,
                     COALESCE(o.offer_qty, 1) AS offer_qty
              FROM input_vids i
              LEFT JOIN offers o ON o.vid = i.x
            ),
            vmeta AS (
              SELECT
                b.vid,
                b.physical_id,
                b.offer_qty,
                COALESCE(v."isBundle", false) AS is_bundle,
                v."packTemplateId" AS pack_template_id,
                COALESCE(pt.active, false) AS pack_active,
                (
                  SELECT COUNT(*)::int FROM "BundleComponent" c
                  WHERE c."bundleVariantId" = b.physical_id
                ) AS component_count
              FROM base b
              LEFT JOIN "Variant" v ON v.id = b.physical_id AND v."tenantId" = ${tenantId}
              LEFT JOIN "WmsPackTemplate" pt ON pt.id = v."packTemplateId"
            ),
            plain_formats AS (
              SELECT m.vid, t.id AS template_id, l.qty::int AS size
              FROM vmeta m
              INNER JOIN "WmsPackTemplate" t
                ON t."tenantId" = ${tenantId} AND t.active = true
              INNER JOIN "WmsPackTemplateLine" l ON l."templateId" = t.id
              WHERE m.is_bundle = false AND m.component_count = 0
                AND NOT EXISTS (
                  SELECT 1 FROM "WmsPackTemplateLine" x
                  WHERE x."templateId" = t.id AND x."variantId" <> m.physical_id
                )
                AND EXISTS (
                  SELECT 1 FROM "WmsPackTemplateLine" y
                  WHERE y."templateId" = t.id AND y."variantId" = m.physical_id
                )
                AND (
                  SELECT COUNT(*) FROM "WmsPackTemplateLine" z WHERE z."templateId" = t.id
                ) = 1
            ),
            bundle_formats AS (
              SELECT m.vid,
                     CASE WHEN m.pack_active THEN m.pack_template_id ELSE m.pack_template_id END AS template_id,
                     1 AS size
              FROM vmeta m
              WHERE (m.is_bundle = true OR m.component_count > 0)
                AND m.pack_template_id IS NOT NULL
            ),
            formats AS (
              SELECT vid, template_id, size FROM plain_formats
              UNION ALL
              SELECT vid, template_id, size FROM bundle_formats
            ),
            stock_rows AS (
              SELECT f.vid,
                     f.template_id,
                     f.size,
                     s."warehouseId" AS warehouse_id,
                     w.name AS warehouse_name,
                     GREATEST(0, s."qtyParcels" - s."qtyReserved")::int AS free
              FROM formats f
              INNER JOIN "WmsPrepackStock" s
                ON s."templateId" = f.template_id AND s."tenantId" = ${tenantId}
              INNER JOIN "Warehouse" w ON w.id = s."warehouseId"
            ),
            shelf AS (
              SELECT b.physical_id,
                     GREATEST(
                       0,
                       COALESCE(SUM(il."onHand"), 0) - COALESCE(SUM(il."reserved"), 0)
                     )::int AS shelf_avail
              FROM base b
              LEFT JOIN "InventoryLevel" il ON il."variantId" = b.physical_id
              LEFT JOIN "Warehouse" wh ON wh.id = il."warehouseId" AND wh."tenantId" = ${tenantId}
              GROUP BY b.physical_id
            )
            SELECT
              m.vid AS "variantId",
              m.physical_id AS "physicalId",
              m.offer_qty AS "offerQty",
              (m.is_bundle = false AND m.component_count = 0) AS plain,
              COALESCE((
                SELECT json_agg(json_build_object('id', f.template_id, 'size', f.size))
                FROM (SELECT DISTINCT fx.template_id, fx.size FROM formats fx WHERE fx.vid = m.vid) f
              ), '[]'::json) AS formats,
              COALESCE((
                SELECT json_agg(json_build_object(
                  'warehouseId', sr.warehouse_id,
                  'warehouseName', sr.warehouse_name,
                  'templateId', sr.template_id,
                  'free', sr.free
                ))
                FROM stock_rows sr WHERE sr.vid = m.vid
              ), '[]'::json) AS stocks,
              COALESCE((SELECT s.shelf_avail FROM shelf s WHERE s.physical_id = m.physical_id), 0) AS "shelfAvailable"
            FROM vmeta m
          `

    const byVid = new Map(bagRows.map((r) => [r.variantId, r]))
    type Sim = {
      slot: number
      line: StoredOrderLine
      need: number
      units: number
      plain: boolean
      formats: Array<{ id: string; size: number }>
      perWh: Map<string, { name: string; free: Map<string, number> }>
      variantId: string
      physicalId: string
      shelfAvailable: number
    }
    const parcelSims: Sim[] = []

    for (const m of mapped) {
      const row = byVid.get(m.variantId)
      const preview = linePreviews.find((p) => p.index === m.index)!
      if (!row) {
        willAwaitStock = true
        preview.tone = 'red'
        preview.label = 'Sans modèle'
        shortages.push({
          variantId: m.variantId,
          title: m.line.title || m.variantId,
          sku: null,
          need: m.need,
          available: 0,
        })
        continue
      }
      const formats = (row.formats ?? []).filter((f) => f?.id)
      const units = m.need * (row.offerQty || 1)
      preview.units = units
      preview.shelfAvailable = row.shelfAvailable ?? 0
      if (!formats.length) {
        willAwaitStock = true
        preview.tone = 'red'
        preview.label = 'Sans modèle'
        shortages.push({
          variantId: m.variantId,
          title: m.line.title || m.variantId,
          sku: null,
          need: m.need,
          available: 0,
        })
        continue
      }
      const perWh = new Map<string, { name: string; free: Map<string, number> }>()
      for (const st of row.stocks ?? []) {
        const cur =
          perWh.get(st.warehouseId) ?? {
            name: st.warehouseName ?? st.warehouseId,
            free: new Map<string, number>(),
          }
        cur.free.set(st.templateId, Math.max(0, st.free))
        perWh.set(st.warehouseId, cur)
      }
      parcelSims.push({
        slot: linePreviews.indexOf(preview),
        line: m.line,
        need: m.need,
        units,
        plain: Boolean(row.plain),
        formats,
        perWh,
        variantId: m.variantId,
        physicalId: row.physicalId,
        shelfAvailable: row.shelfAvailable ?? 0,
      })
    }

    if (parcelSims.length) {
      const whIds = [...new Set(parcelSims.flatMap((p) => [...p.perWh.keys()]))]
      const runs = whIds.map((warehouseId) => {
        const used = new Map<string, number>()
        const freeOf = (p: Sim, f: { id: string }) =>
          (p.perWh.get(warehouseId)?.free.get(f.id) ?? 0) - (used.get(f.id) ?? 0)
        const lineRuns = parcelSims.map((p) => {
          const supply = p.formats.map((f) => ({
            key: f.id,
            size: f.size,
            free: Math.max(0, freeOf(p, f)),
          }))
          const plan = p.plain
            ? planBags(p.units, supply)
            : (supply[0]?.free ?? 0) >= p.need
              ? [{ key: supply[0]!.key, count: p.need }]
              : null
          if (plan) for (const pick of plan) used.set(pick.key, (used.get(pick.key) ?? 0) + pick.count)
          return { ok: plan !== null, available: supply.reduce((n, f) => n + f.free, 0) }
        })
        return { warehouseId, lineRuns, okCount: lineRuns.filter((r) => r.ok).length }
      })
      const best =
        runs.find((r) => r.warehouseId === defaultWh && r.okCount === parcelSims.length) ??
        runs.find((r) => r.okCount === parcelSims.length) ??
        [...runs].sort(
          (a, b) =>
            b.okCount - a.okCount ||
            Number(b.warehouseId === defaultWh) - Number(a.warehouseId === defaultWh),
        )[0]
      parcelSims.forEach((p, i) => {
        const run = best?.lineRuns[i]
        const ok = run?.ok ?? false
        const preview = linePreviews[p.slot]!
        preview.tone = ok ? 'green' : 'red'
        preview.available = run?.available ?? 0
        preview.warehouseId = best?.warehouseId ?? defaultWh
        preview.shelfAvailable = p.shelfAvailable
        preview.byWarehouse = [...p.perWh].map(([warehouseId, w]) => ({
          warehouseId,
          warehouseName: w.name,
          available: [...w.free.values()].reduce((n, v) => n + v, 0),
        }))
        if (!ok) {
          willAwaitStock = true
          shortages.push({
            variantId: p.variantId,
            title: p.line.title || p.variantId,
            sku: null,
            need: p.need,
            available: run?.available ?? 0,
          })
        }
      })
    }

    if (hasUnmappedBlocking) willAwaitStock = true
    return {
      lines: linePreviews,
      willAwaitStock,
      shortages,
      holdReason: shortages.length ? formatStockHoldReason(shortages) : null,
      warehouseId: defaultWh,
      warehouseName: settings.defaultWarehouse?.name ?? null,
      allowConfirmUnmapped: settings.allowConfirmUnmapped,
      allowConfirmWithoutParcel: settings.allowConfirmWithoutParcel,
      reservationMode: 'PARCEL_ONLY' as const,
    }
  }

  /** PARCEL_ONLY confirmation preview: free packed bags, not shelf qty. */
  private async previewParcelOrderLines(
    tenantId: string,
    lines: StoredOrderLine[],
    settings: Awaited<ReturnType<StockService['getSettings']>>,
  ) {
    const linePreviews: Array<{
      index: number
      variantId: string | null
      mappingStatus: 'MAPPED' | 'UNMAPPED' | 'UNKNOWN'
      tone: 'green' | 'orange' | 'red'
      available: number | null
      /** Shelf units available (onHand − reserved) for the physical variant — shown next to colis prêts. */
      shelfAvailable: number | null
      need: number
      /** Units of the product the line asks for (× offer size): « Aucun colis prêt (x2) ». */
      units?: number
      reorderPoint: number | null
      label: string
      warehouseId: string | null
      byWarehouse: Array<{ warehouseId: string; warehouseName: string; available: number }>
    }> = []
    let willAwaitStock = false
    let hasUnmappedBlocking = false
    const shortages: StockShortage[] = []
    const defaultWh = settings.defaultWarehouse?.id ?? null

    const parcelSims: Array<{
      slot: { index: number }
      line: StoredOrderLine
      need: number
      units: number
      plain: boolean
      formats: Array<{ id: string; size: number }>
      perWh: Map<string, { name: string; free: Map<string, number> }>
      variantId: string
      physicalId: string
    }> = []

    for (let index = 0; index < lines.length; index++) {
      const line = lines[index]!
      if (line.lineType === 'CUSTOM' || line.mappingStatus === 'CUSTOM') {
        linePreviews.push({
          index,
          variantId: null,
          mappingStatus: 'UNMAPPED',
          tone: 'orange',
          available: null,
          shelfAvailable: null,
          need: line.quantity,
          reorderPoint: null,
          label: 'Custom',
          warehouseId: defaultWh,
          byWarehouse: [],
        })
        continue
      }
      const mappingStatus: 'MAPPED' | 'UNMAPPED' | 'UNKNOWN' =
        line.mappingStatus === 'MAPPED'
          ? 'MAPPED'
          : line.mappingStatus === 'UNMAPPED' || !line.variantId
            ? 'UNMAPPED'
            : 'UNKNOWN'
      if (mappingStatus === 'UNMAPPED') {
        hasUnmappedBlocking = !settings.allowConfirmUnmapped
        linePreviews.push({
          index,
          variantId: line.variantId ?? null,
          mappingStatus,
          tone: 'red',
          available: null,
          shelfAvailable: null,
          need: line.quantity,
          reorderPoint: null,
          label: 'Non lié',
          warehouseId: defaultWh,
          byWarehouse: [],
        })
        continue
      }
      const need = Math.trunc(Number(line.quantity) || 0)
      const variantId = line.variantId!
      // « N pièces » (and quantity offers) are served from the product's pack formats: the exact Pack ×N, else the
      // fewest free bags that add up to N (same rule as the reservation).
      const offer = (await loadOfferInfo(this.prisma, [variantId])).get(variantId)
      const physicalId = offer?.baseVariantId ?? variantId
      const units = need * (offer?.qty ?? 1)
      const variant = await this.prisma.variant.findFirst({
        where: { id: physicalId, tenantId },
        select: {
          id: true,
          isBundle: true,
          packTemplateId: true,
          packTemplate: { select: { id: true, active: true } },
          bundleComponents: { select: { componentVariantId: true }, take: 1 },
        },
      })
      const plain = Boolean(variant) && !variant!.isBundle && variant!.bundleComponents.length === 0
      let formats: Array<{ id: string; size: number }> = []
      if (plain) {
        const templates = await this.prisma.wmsPackTemplate.findMany({
          where: {
            tenantId,
            active: true,
            lines: { every: { variantId: physicalId }, some: { variantId: physicalId } },
          },
          select: { id: true, lines: { select: { qty: true } } },
        })
        formats = templates.filter((t) => t.lines.length === 1).map((t) => ({ id: t.id, size: t.lines[0]!.qty }))
      } else {
        const templateId = variant?.packTemplate?.active ? variant.packTemplate.id : variant?.packTemplateId ?? null
        if (templateId) formats = [{ id: templateId, size: 1 }]
      }
      if (!formats.length) {
        willAwaitStock = true
        shortages.push({
          variantId,
          title: line.title || variantId,
          sku: null,
          need,
          available: 0,
        })
        linePreviews.push({
          index,
          variantId,
          mappingStatus: 'MAPPED',
          tone: 'red',
          available: 0,
          shelfAvailable: null,
          need,
          units,
          reorderPoint: null,
          label: 'Sans modèle',
          warehouseId: defaultWh,
          byWarehouse: [],
        })
        continue
      }
      const stocks = await this.prisma.wmsPrepackStock.findMany({
        where: { tenantId, templateId: { in: formats.map((f) => f.id) } },
        select: {
          warehouseId: true,
          templateId: true,
          qtyParcels: true,
          qtyReserved: true,
          warehouse: { select: { name: true } },
        },
      })
      const perWh = new Map<string, { name: string; free: Map<string, number> }>()
      for (const st of stocks) {
        const cur = perWh.get(st.warehouseId) ?? { name: st.warehouse?.name ?? st.warehouseId, free: new Map<string, number>() }
        cur.free.set(st.templateId, Math.max(0, st.qtyParcels - st.qtyReserved))
        perWh.set(st.warehouseId, cur)
      }
      // Lines are simulated in order AFTER the loop: each line takes its own bags, so a later line only sees what the
      // earlier ones left (same as the real reservation).
      const slot = { index: linePreviews.length }
      linePreviews.push({
        index,
        variantId,
        mappingStatus: 'MAPPED',
        tone: 'green',
        available: 0,
        shelfAvailable: null,
        need,
        units,
        reorderPoint: null,
        label: 'Colis prêts',
        warehouseId: defaultWh,
        byWarehouse: [],
      })
      parcelSims.push({ slot, line, need, units, plain, formats, perWh, variantId, physicalId })
    }
    if (parcelSims.length) {
      // For each warehouse: walk the lines in order; a line that fits takes its bags, one that doesn't takes nothing.
      const whIds = [...new Set(parcelSims.flatMap((p) => [...p.perWh.keys()]))]
      const runs = whIds.map((warehouseId) => {
        const used = new Map<string, number>()
        const freeOf = (p: (typeof parcelSims)[number], f: { id: string }) =>
          (p.perWh.get(warehouseId)?.free.get(f.id) ?? 0) - (used.get(f.id) ?? 0)
        const lineRuns = parcelSims.map((p) => {
          const supply = p.formats.map((f) => ({ key: f.id, size: f.size, free: Math.max(0, freeOf(p, f)) }))
          const plan = p.plain ? planBags(p.units, supply) : (supply[0]?.free ?? 0) >= p.need ? [{ key: supply[0]!.key, count: p.need }] : null
          if (plan) for (const pick of plan) used.set(pick.key, (used.get(pick.key) ?? 0) + pick.count)
          return { ok: plan !== null, available: supply.reduce((n, f) => n + f.free, 0) }
        })
        return { warehouseId, lineRuns, okCount: lineRuns.filter((r) => r.ok).length }
      })
      // The order is reserved in ONE warehouse: the default one when it takes every line, else the first that does,
      // else the one that takes the most lines.
      const best =
        runs.find((r) => r.warehouseId === defaultWh && r.okCount === parcelSims.length) ??
        runs.find((r) => r.okCount === parcelSims.length) ??
        [...runs].sort((a, b) => b.okCount - a.okCount || Number(b.warehouseId === defaultWh) - Number(a.warehouseId === defaultWh))[0]
      parcelSims.forEach((p, i) => {
        const run = best?.lineRuns[i]
        const ok = run?.ok ?? false
        const preview = linePreviews[p.slot.index]!
        preview.tone = ok ? 'green' : 'red'
        preview.available = run?.available ?? 0
        preview.warehouseId = best?.warehouseId ?? defaultWh
        preview.byWarehouse = [...p.perWh].map(([warehouseId, w]) => ({
          warehouseId,
          warehouseName: w.name,
          available: [...w.free.values()].reduce((n, v) => n + v, 0),
        }))
        if (!ok) {
          willAwaitStock = true
          shortages.push({
            variantId: p.variantId,
            title: p.line.title || p.variantId,
            sku: null,
            need: p.need,
            available: run?.available ?? 0,
          })
        }
      })
      // Shelf Disponible (onHand − reserved) alongside colis prêts free count.
      const physicalIds = [...new Set(parcelSims.map((p) => p.physicalId))]
      if (physicalIds.length) {
        const shelfRows = await this.prisma.inventoryLevel.groupBy({
          by: ['variantId'],
          where: {
            variantId: { in: physicalIds },
            warehouse: { tenantId },
          },
          _sum: { onHand: true, reserved: true },
        })
        const shelfByVariant = new Map(
          shelfRows.map((r) => {
            const onHand = r._sum?.onHand ?? 0
            const reserved = r._sum?.reserved ?? 0
            return [r.variantId, Math.max(0, onHand - reserved)] as const
          }),
        )
        for (const p of parcelSims) {
          const preview = linePreviews[p.slot.index]!
          preview.shelfAvailable = shelfByVariant.get(p.physicalId) ?? 0
        }
      }
    }
    if (hasUnmappedBlocking) willAwaitStock = true
    return {
      lines: linePreviews,
      willAwaitStock,
      shortages,
      holdReason: shortages.length ? formatStockHoldReason(shortages) : null,
      warehouseId: defaultWh,
      warehouseName: settings.defaultWarehouse?.name ?? null,
      allowConfirmUnmapped: settings.allowConfirmUnmapped,
      /** Confirmer sans colis prêt (réglage) : OFF = la confirmation est bloquée quand un colis manque. */
      allowConfirmWithoutParcel: settings.allowConfirmWithoutParcel,
      reservationMode: 'PARCEL_ONLY' as const,
    }
  }

  async importCsvBySku(args: {
    tenantId: string
    rows: Array<{ sku: string; qty: number; warehouseCode?: string | null }>
    actorUserId?: string
    reason?: string
    warehouseId?: string | null
  }) {
    await this.inventorySettings.assertStockMutationsAllowed(args.tenantId)
    const defaultWh = await this.resolveWarehouseId(args.tenantId, args.warehouseId)
    const byWh = new Map<string, Array<{ variantId: string; qty: number }>>()
    const errors: string[] = []
    for (const row of args.rows) {
      const sku = row.sku.trim()
      if (!sku || !row.qty) continue
      // Stock is only ever counted on physical items; a SKU shared by several of them is ambiguous.
      const owners = await this.prisma.variant.findMany({
        where: {
          tenantId: args.tenantId,
          sku: { equals: sku, mode: 'insensitive' },
          isBundle: false,
          requiresShipping: true,
        },
        take: 2,
      })
      const variant = owners[0]
      if (!variant) {
        errors.push(`SKU inconnu: ${sku}`)
        continue
      }
      if (owners.length > 1) {
        errors.push(`SKU en conflit (plusieurs articles): ${sku}`)
        continue
      }
      let whId = defaultWh.id
      if (row.warehouseCode?.trim()) {
        const name = row.warehouseCode.trim()
        const wh = await this.prisma.warehouse.findFirst({
          where: {
            tenantId: args.tenantId,
            archivedAt: null,
            name: { equals: name, mode: 'insensitive' },
          },
        })
        if (!wh) {
          errors.push(`Entrepôt inconnu: ${name} (SKU ${sku})`)
          continue
        }
        whId = wh.id
      }
      const list = byWh.get(whId) ?? []
      list.push({ variantId: variant.id, qty: Math.trunc(row.qty) })
      byWh.set(whId, list)
    }
    if (![...byWh.values()].some((l) => l.length)) {
      throw new BadRequestException(errors.length ? errors.join('; ') : 'Aucune ligne valide')
    }
    let imported = 0
    for (const [warehouseId, lines] of byWh) {
      await this.receive({
        tenantId: args.tenantId,
        lines,
        reason: args.reason ?? 'import_csv',
        actorUserId: args.actorUserId,
        type: 'RECEIVE',
        warehouseId,
      })
      imported += lines.length
    }
    return { imported, errors }
  }

  private internalReleaseLines(
    lines: Array<{ variantId: string; quantity: number; title: string }>,
  ): StoredOrderLine[] {
    return lines.map((l) => ({
      title: l.title,
      quantity: l.quantity,
      variantId: l.variantId,
      unitPrice: 0,
    }))
  }

  /** Reserve component stock for an approved internal release (no Order row). */
  async reserveInternalRelease(args: {
    tenantId: string
    releaseId: string
    warehouseId: string
    lines: Array<{ variantId: string; quantity: number; title: string }>
    reason: string
    actorUserId?: string | null
    tx?: Tx
  }): Promise<{ ok: true } | { ok: false; shortages: StockShortage[] }> {
    const run = async (tx: Tx) => {
      const demand = await this.expandDemand(args.tenantId, this.internalReleaseLines(args.lines), tx)
      const shortages: StockShortage[] = []
      for (const [variantId, need] of demand) {
        const level = await this.lockLevel(tx, variantId, args.warehouseId)
        const available = Math.max(0, level.onHand - level.reserved)
        if (available < need.qty) {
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
        const level = await this.lockLevel(tx, variantId, args.warehouseId)
        await this.writeMovement(tx, {
          tenantId: args.tenantId,
          variantId,
          warehouseId: args.warehouseId,
          type: InventoryMovementType.RESERVE,
          qty: -need.qty,
          actorUserId: args.actorUserId,
          reason: args.reason,
          fromBucket: 'DISPONIBLE',
          toBucket: 'ENGAGE',
          internalReleaseId: args.releaseId,
        })
        await tx.inventoryLevel.update({
          where: { id: level.id },
          data: { reserved: level.reserved + need.qty },
        })
      }
      return { ok: true as const }
    }
    if (args.tx) return run(args.tx)
    return this.prisma.$transaction((tx) => run(tx))
  }

  /** Drop the reservation of an approved internal release that is cancelled. */
  async releaseInternalRelease(args: {
    tenantId: string
    releaseId: string
    warehouseId: string
    lines: Array<{ variantId: string; quantity: number; title: string }>
    reason: string
    actorUserId?: string | null
    tx?: Tx
  }) {
    const run = async (tx: Tx) => {
      const demand = await this.expandDemand(args.tenantId, this.internalReleaseLines(args.lines), tx)
      for (const [variantId, need] of demand) {
        const level = await this.lockLevel(tx, variantId, args.warehouseId)
        await this.writeMovement(tx, {
          tenantId: args.tenantId,
          variantId,
          warehouseId: args.warehouseId,
          type: InventoryMovementType.RELEASE,
          qty: need.qty,
          actorUserId: args.actorUserId,
          reason: args.reason,
          fromBucket: 'ENGAGE',
          toBucket: 'DISPONIBLE',
          internalReleaseId: args.releaseId,
        })
        await tx.inventoryLevel.update({
          where: { id: level.id },
          data: { reserved: Math.max(0, level.reserved - need.qty) },
        })
      }
    }
    if (args.tx) return run(args.tx)
    return this.prisma.$transaction((tx) => run(tx))
  }

  /** Take reserved units out of stock (pickup handover or carrier ship). Returns COGS in TND. */
  async shipInternalRelease(args: {
    tenantId: string
    releaseId: string
    warehouseId: string
    lines: Array<{ variantId: string; quantity: number; title: string }>
    reason: string
    actorUserId?: string | null
    tx?: Tx
  }): Promise<{ cogs: number }> {
    const skip = await this.inventorySettings.shouldSkipLocalReserveShip(args.tenantId)
    const settings = await this.inventorySettings.getSettings(args.tenantId)
    const run = async (tx: Tx) => {
      const demand = await this.expandDemand(args.tenantId, this.internalReleaseLines(args.lines), tx)
      const variantIds = [...demand.keys()]
      const variants = variantIds.length
        ? await tx.variant.findMany({
            where: { id: { in: variantIds }, tenantId: args.tenantId },
            select: { id: true, costPrice: true },
          })
        : []
      const costById = new Map(variants.map((v) => [v.id, Number(v.costPrice ?? 0)]))
      let cogs = 0
      const issueRule = settings.wmsIssueRule === 'FEFO' ? 'FEFO' : undefined
      for (const [variantId, need] of demand) {
        const level = await this.lockLevel(tx, variantId, args.warehouseId)
        await this.writeMovement(tx, {
          tenantId: args.tenantId,
          variantId,
          warehouseId: args.warehouseId,
          type: skip ? InventoryMovementType.RELEASE : InventoryMovementType.INTERNAL_RELEASE,
          qty: skip ? need.qty : -need.qty,
          actorUserId: args.actorUserId,
          reason: args.reason,
          fromBucket: 'ENGAGE',
          toBucket: 'RETIRE',
          internalReleaseId: args.releaseId,
        })
        if (!skip) {
          const plan = await this.planDebit(tx, {
            tenantId: args.tenantId,
            variantId,
            warehouseId: args.warehouseId,
            qty: need.qty,
            issueRule,
          })
          await this.applyDebit(tx, { tenantId: args.tenantId, variantId, qty: need.qty, issueRule }, plan, level)
        }
        await tx.inventoryLevel.update({
          where: { id: level.id },
          data: { reserved: Math.max(0, level.reserved - need.qty) },
        })
        cogs += (costById.get(variantId) ?? 0) * need.qty
      }
      return { cogs: Math.round(cogs * 1000) / 1000 }
    }
    if (args.tx) return run(args.tx)
    return this.prisma.$transaction((tx) => run(tx))
  }

  /** Loan return: restock available units, or move them to damaged. */
  async returnInternalRelease(args: {
    tenantId: string
    releaseId: string
    warehouseId: string
    lines: Array<{ variantId: string; quantity: number; title: string; unitCost?: number | null }>
    condition: 'RESTOCK' | 'DAMAGED'
    reason: string
    actorUserId?: string | null
    tx?: Tx
  }) {
    const run = async (tx: Tx) => {
      const demand = await this.expandDemand(args.tenantId, this.internalReleaseLines(args.lines), tx)
      const costByLine = new Map(args.lines.map((l) => [l.variantId, l.unitCost ?? null]))
      for (const [variantId, need] of demand) {
        const level = await this.lockLevel(tx, variantId, args.warehouseId)
        if (args.condition === 'DAMAGED') {
          await this.writeMovement(tx, {
            tenantId: args.tenantId,
            variantId,
            warehouseId: args.warehouseId,
            type: InventoryMovementType.DAMAGED,
            qty: need.qty,
            actorUserId: args.actorUserId,
            reason: args.reason,
            fromBucket: 'RETIRE',
            toBucket: 'ENDOMMAGE',
            internalReleaseId: args.releaseId,
          })
          await tx.inventoryLevel.update({
            where: { id: level.id },
            data: { damaged: level.damaged + need.qty },
          })
          continue
        }
        await this.writeMovement(tx, {
          tenantId: args.tenantId,
          variantId,
          warehouseId: args.warehouseId,
          type: InventoryMovementType.INTERNAL_RETURN,
          qty: need.qty,
          actorUserId: args.actorUserId,
          reason: args.reason,
          fromBucket: 'RETIRE',
          toBucket: 'DISPONIBLE',
          internalReleaseId: args.releaseId,
        })
        await tx.inventoryLevel.update({
          where: { id: level.id },
          data: { onHand: level.onHand + need.qty },
        })
        const locationId =
          level.locationId ??
          (await this.wmsLocations.defaultLocationId(args.tenantId, args.warehouseId, tx))
        await this.stockLayers.createInbound(tx, {
          tenantId: args.tenantId,
          variantId,
          warehouseId: args.warehouseId,
          locationId,
          qty: need.qty,
          sourceType: 'RETURN_IN',
          sourceRef: args.releaseId,
          unitCost: costByLine.get(variantId) ?? null,
        })
      }
    }
    if (args.tx) return run(args.tx)
    return this.prisma.$transaction((tx) => run(tx))
  }
}
