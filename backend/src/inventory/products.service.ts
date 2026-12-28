import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  forwardRef,
} from '@nestjs/common'
import { MembershipRole, OrderStatus, Prisma, ProductStatus, StockSourceMode } from '@prisma/client'
import { usableLogoUrl } from '@afterlead/shared'

import { apiMessage } from '../common/api-text'
import { OrderLineBackfillService } from '../orders/order-line-backfill.service'
import { PrismaService } from '../prisma/prisma.service'
import {
  availableOf,
  isInventoryDisplayTracked,
  type StoredOrderLine,
} from './inventory.types'
import { isPhysicalVariant, physicalVariantWhere } from './gift-card'
import { NOT_QUANTITY_OFFER, loadOfferInfo, loadOffersOfBases } from './quantity-offers'
import { withUniqueSkus } from './sku-uniqueness'
import {
  BagEngaged,
  LEVEL_LOCATION_SELECT,
  loadBagEngaged,
  positionOf,
  type PositionOpts,
} from './stock-position'
import { WarehouseService } from './warehouse.service'
import { PREPACK_LOCATION_CODE, STAGING_LOCATION_CODE, WmsPrepackService } from './wms-prepack.service'
import { storedReason } from '../common/stored-reason'
import { excludeOpeningOffsetMovementsWhere } from './movement-opening-offset'
import {
  classifyMovementDisplayKind,
  warehouseAvailableScopeDelta,
  type MovementDisplayKind,
} from './movement-scope'
import { OffersService } from './offers.service'
import { kitAvailability } from './kit-availability'
import { kitComponentDisplayTitle } from './kit-component-title'
import { loadKitReservedMap, maxKitPossible } from './kit-reserved'
import { loadBundleFreeMap, writeBundleFreeFlags } from './kit-component-free'
import {
  readProductSellWithoutStockOverride,
  writeProductSellWithoutStockOverride,
  type SellWithoutStockOverride,
} from './sell-without-stock'
import { loadComponentAvailableMap } from './kit-component-stock'

const STATS_CACHE_MS = 60_000
const SEARCH_SETTINGS_TTL_MS = 30_000

function shopifyAdminProductUrl(
  provider: string | null | undefined,
  shopDomain: string | null | undefined,
  externalProductId: string | null | undefined,
): string | null {
  if ((provider ?? '').toLowerCase() !== 'shopify') return null
  if (!shopDomain || !externalProductId) return null
  const handle = shopDomain.replace(/\.myshopify\.com$/i, '').replace(/^https?:\/\//, '')
  const id = String(externalProductId).replace(/^gid:\/\/shopify\/Product\//i, '')
  if (!handle || !id) return null
  return `https://admin.shopify.com/store/${handle}/products/${id}`
}

type SearchInvSettings = {
  stockSourceMode: StockSourceMode
  reservationMode: string
  masterConnectionId: string | null
}
const searchInvSettingsCache = new Map<string, { at: number; value: SearchInvSettings | null }>()

async function loadSearchInvSettings(
  prisma: PrismaService,
  tenantId: string,
): Promise<SearchInvSettings | null> {
  const hit = searchInvSettingsCache.get(tenantId)
  if (hit && Date.now() - hit.at < SEARCH_SETTINGS_TTL_MS) return hit.value
  const row = await prisma.tenantInventorySettings.findUnique({
    where: { tenantId },
    select: { stockSourceMode: true, reservationMode: true, masterConnectionId: true },
  })
  const value = row
    ? {
        stockSourceMode: row.stockSourceMode,
        reservationMode: String(row.reservationMode),
        masterConnectionId: row.masterConnectionId,
      }
    : null
  searchInvSettingsCache.set(tenantId, { at: Date.now(), value })
  return value
}

export type ProductStats = {
  activeProducts: number
  /** Present after ProductStatus.DRAFT is migrated; omitted/0 until then. */
  draftProducts?: number
  archivedProducts: number
  stockValue: number | null
  stockValueMissingCosts: boolean
  lowStock: number
  outOfStock: number
  unmapped: number
  categoriesCount: number
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly warehouses: WarehouseService,
    @Optional()
    @Inject(forwardRef(() => OrderLineBackfillService))
    private readonly backfill?: OrderLineBackfillService,
    @Optional()
    @Inject(forwardRef(() => WmsPrepackService))
    private readonly prepack?: WmsPrepackService,
    @Optional() private readonly offers?: OffersService,
  ) {}

  /**
   * Stock of one variant from its location levels, ONE rule (see stock-position.ts): En main = warehouse
   * units (loose + in bags, without open dotations), Engagé = loose reservations + reserved bags,
   * Disponible = En main − Engagé − QC − Endommagé − Sécurité. `byWarehouse` has ONE row per warehouse.
   */
  private sumLevels(
    levels: Array<{
      onHand: number
      reserved: number
      qualityControl?: number
      damaged?: number
      safetyStock?: number
      incoming?: number
      reorderPoint: number
      warehouseId?: string
      warehouse?: { id: string; name: string } | null
      location?: { code: string; heldByUserId: string | null } | null
    }>,
    channelMode = false,
    bagOf?: (warehouseId: string) => Pick<PositionOpts, 'bagEngaged' | 'bagStaged'>,
  ) {
    const groups = new Map<string, { name: string; levels: typeof levels; reorderPoint: number }>()
    for (const l of levels) {
      const id = l.warehouseId ?? l.warehouse?.id ?? ''
      const g = groups.get(id) ?? { name: l.warehouse?.name ?? 'Entrepôt', levels: [], reorderPoint: 0 }
      g.levels.push(l)
      g.reorderPoint = Math.max(g.reorderPoint, l.reorderPoint)
      groups.set(id, g)
    }
    const byWarehouse = [...groups.entries()].map(([warehouseId, g]) => {
      const pos = positionOf(g.levels, { channelMode, ...bagOf?.(warehouseId) })
      return {
        warehouseId,
        warehouseName: g.name,
        onHand: pos.onHand,
        inBags: pos.inBags,
        inExpedition: pos.inExpedition,
        withPacker: pos.withPacker,
        reserved: channelMode ? 0 : pos.reserved,
        reservedBags: pos.reservedBags,
        qualityControl: pos.qualityControl,
        damaged: pos.damaged,
        safetyStock: pos.safetyStock,
        incoming: pos.incoming,
        available: pos.available,
        reorderPoint: g.reorderPoint,
      }
    })
    const sum = (f: (r: (typeof byWarehouse)[number]) => number) => byWarehouse.reduce((n, r) => n + f(r), 0)
    return {
      onHand: sum((r) => r.onHand),
      inBags: sum((r) => r.inBags),
      inExpedition: sum((r) => r.inExpedition),
      withPacker: sum((r) => r.withPacker),
      reserved: sum((r) => r.reserved),
      reservedBags: sum((r) => r.reservedBags),
      qualityControl: sum((r) => r.qualityControl),
      damaged: sum((r) => r.damaged),
      safetyStock: sum((r) => r.safetyStock),
      incoming: sum((r) => r.incoming),
      available: sum((r) => r.available),
      reorderPoint: byWarehouse.reduce((m, r) => Math.max(m, r.reorderPoint), 0),
      byWarehouse: byWarehouse.filter((r) => r.warehouseId),
    }
  }

  async list(args: {
    tenantId: string
    q?: string
    lowStock?: boolean
    outOfStock?: boolean
    unmapped?: boolean
    missingSku?: boolean
    connectionId?: string
    boutiqueId?: string
    categoryId?: string
    status?: ProductStatus
    page?: number
    pageSize?: number
    /** Reuse an already-loaded bag engagement map (combined /page). */
    bag?: Awaited<ReturnType<typeof loadBagEngaged>>
  }) {
    const page = Math.max(1, args.page ?? 1)
    const pageSize = Math.min(100, Math.max(1, args.pageSize ?? 25))
    const invSettings = await loadSearchInvSettings(this.prisma, args.tenantId)
    const channelMode = invSettings?.stockSourceMode === StockSourceMode.CHANNEL
    const masterConnectionId = channelMode ? invSettings?.masterConnectionId ?? null : null

    const q = args.q?.trim()
    const where: Prisma.ProductWhereInput = {
      tenantId: args.tenantId,
      ...(args.status != null ? { status: args.status } : {}),
      ...(args.categoryId ? { categoryId: args.categoryId } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: 'insensitive' } },
              { variants: { some: { sku: { contains: q, mode: 'insensitive' } } } },
              { variants: { some: { barcode: { contains: q, mode: 'insensitive' } } } },
            ],
          }
        : {}),
      ...(args.connectionId
        ? {
            variants: {
              some: { mappings: { some: { connectionId: args.connectionId, active: true } } },
            },
          }
        : {}),
      ...(args.boutiqueId
        ? {
            variants: {
              some: { brandListings: { some: { boutiqueId: args.boutiqueId } } },
            },
          }
        : {}),
      ...(args.unmapped
        ? {
            // Produits dont au moins une variante n’a aucun mapping actif
            OR: [
              {
                variants: {
                  some: {
                    mappings: { none: { active: true } },
                  },
                },
              },
            ],
          }
        : {}),
      ...(args.missingSku
        ? {
            AND: [
              {
                variants: {
                  some: {
                    isQuantityOffer: false,
                    OR: [{ sku: null }, { sku: '' }],
                  },
                },
              },
            ],
          }
        : {}),
    }

    const [total, rows, bag] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          category: { select: { id: true, name: true } },
          variants: {
            include: {
              levels: {
                where: { warehouse: { archivedAt: null } },
                include: { warehouse: { select: { id: true, name: true } }, ...LEVEL_LOCATION_SELECT },
              },
              mappings: {
                where: { active: true },
                include: {
                  connection: { select: { id: true, name: true, provider: true } },
                },
              },
              brandListings: {
                select: {
                  boutiqueId: true,
                  title: true,
                  price: true,
                  imageUrl: true,
                  boutique: { select: { id: true, name: true, logo: true, color: true } },
                },
              },
              bundleComponents: { select: { componentVariantId: true, qty: true } },
            },
          },
        },
      }),
      args.bag ? Promise.resolve(args.bag) : loadBagEngaged(this.prisma, args.tenantId),
    ])

    const externalBases = await this.externalBaseTitles(
      rows.flatMap((p) => {
        const own = new Set(p.variants.map((v) => v.id))
        return p.variants.flatMap((v) =>
          v.isQuantityOffer ? (v.bundleComponents ?? []).map((c) => c.componentVariantId).filter((id) => !own.has(id)) : [],
        )
      }),
    )
    const kitComponentIds = [
      ...new Set(
        rows.flatMap((p) =>
          p.variants.flatMap((v) =>
            v.isBundle && !v.isQuantityOffer
              ? (v.bundleComponents ?? []).map((c) => c.componentVariantId)
              : [],
          ),
        ),
      ),
    ]
    const { free: componentFree, titles: componentTitles } = await this.componentFreeMap(
      args.tenantId,
      kitComponentIds,
      channelMode,
      bag,
    )
    const kitVariantIds = rows.flatMap((p) =>
      p.variants.filter((v) => v.isBundle && !v.isQuantityOffer).map((v) => v.id),
    )
    const kitReserved = await loadKitReservedMap(this.prisma, args.tenantId, kitVariantIds)
    let items = rows.map((p) =>
      this.mapListItem(p, {
        channelMode,
        masterConnectionId,
        boutiqueId: args.boutiqueId,
        externalBases,
        bag,
        componentFree,
        componentTitles,
        kitReserved,
      }),
    )

    if (args.lowStock) items = items.filter((i) => i.lowStock && (i.available ?? 0) > 0)
    // Aligné sur stats : uniquement produits avec au moins une variante suivie et dispo ≤ 0.
    if (args.outOfStock) items = items.filter((i) => i.outOfStock)

    const filteredTotal = args.lowStock || args.outOfStock ? items.length : total
    return {
      items,
      total: filteredTotal,
      page,
      pageSize,
      pageCount: Math.max(1, Math.ceil(filteredTotal / pageSize)),
    }
  }

  /**
   * Catalogue index: list + KPI stats in one round-trip, one bag-engagement load.
   * Settings + bag load in parallel so list does not wait on a serial settings hop.
   */
  async page(args: Parameters<ProductsService['list']>[0]) {
    const settings = await loadSearchInvSettings(this.prisma, args.tenantId)
    const bag = await loadBagEngaged(this.prisma, args.tenantId, settings?.reservationMode ?? null)
    const [list, stats] = await Promise.all([
      this.list({ ...args, bag }),
      this.stats(args.tenantId, bag),
    ])
    return { ...list, stats }
  }

  /**
   * Product title of offer bases that live in ANOTHER product than their offer (SKU rule "BASE-x2"),
   * keyed by base variant id. Offers have no stock: only the label "Offre ×N de <produit>" is shown.
   */
  private async externalBaseTitles(baseIds: string[]) {
    const ids = [...new Set(baseIds.filter(Boolean))]
    const out = new Map<string, { productId: string; productTitle: string }>()
    if (!ids.length) return out
    const rows = await this.prisma.variant.findMany({
      where: { id: { in: ids } },
      select: { id: true, product: { select: { id: true, title: true } } },
    })
    for (const r of rows) out.set(r.id, { productId: r.product.id, productTitle: r.product.title })
    return out
  }

  /** Free sellable units per component variant (for kit « N kits possibles »). */
  private async componentFreeMap(
    tenantId: string,
    variantIds: string[],
    _channelMode: boolean,
    _bag: BagEngaged | undefined,
    warehouseId?: string | null,
  ) {
    const titles = new Map<string, string>()
    const ids = [...new Set(variantIds.filter(Boolean))]
    if (!ids.length) return { free: new Map<string, number>(), titles }
    const [variants, free] = await Promise.all([
      this.prisma.variant.findMany({
        where: { id: { in: ids }, tenantId },
        select: { id: true, title: true, sku: true, product: { select: { title: true } } },
      }),
      // Same formula as Kits tab / PacksService: Σ max(0, onHand − reserved) on non-held levels.
      loadComponentAvailableMap(this.prisma, { tenantId, variantIds: ids, warehouseId }),
    ])
    for (const v of variants) {
      titles.set(v.id, kitComponentDisplayTitle(v.product.title, v.title, v.sku || v.id))
    }
    return { free, titles }
  }

  private mapListItem(p: {
    id: string
    title: string
    imageUrl: string | null
    status: ProductStatus
    sellWithoutStock: boolean
    categoryId?: string | null
    category?: { id: string; name: string } | null
    updatedAt: Date
    variants: Array<{
      id: string
      title: string
      sku: string | null
      barcode: string | null
      price: { toString(): string } | number
      costPrice: { toString(): string } | number | null
      imageUrl: string | null
      inventoryTracked?: boolean
      requiresShipping?: boolean
      isBundle?: boolean
      isQuantityOffer?: boolean
      bundleComponents?: Array<{ componentVariantId: string; qty: number }>
      levels: Array<{
        onHand: number
        reserved: number
        qualityControl?: number
        damaged?: number
        safetyStock?: number
        incoming?: number
        reorderPoint: number
        warehouseId?: string
        warehouse?: { id: string; name: string } | null
        location?: { code: string; heldByUserId: string | null } | null
      }>
      mappings: Array<{
        connectionId?: string
        connection: { id: string; name: string; provider: string } | null
      }>
      brandListings?: Array<{
        boutiqueId: string
        title: string
        price: { toString(): string } | number
        imageUrl: string | null
        boutique: { id: string; name: string; logo: string | null; color?: string | null }
      }>
    }>
  }, opts?: {
    channelMode?: boolean
    masterConnectionId?: string | null
    boutiqueId?: string
    /** Product of bases living in another product (see externalBaseTitles). */
    externalBases?: Map<string, { productId: string; productTitle: string }>
    /** Units of ready bags reserved by orders (Colis prêts uniquement). */
    bag?: BagEngaged
    /** Free sellable units of kit components (variantId → qty). */
    componentFree?: Map<string, number>
    componentTitles?: Map<string, string>
    /** Confirmed, not-yet-packed kits per kit variant. */
    kitReserved?: Map<string, number>
  }) {
    const channelMode = Boolean(opts?.channelMode)
    const masterId = opts?.masterConnectionId ?? null
    const boutiqueId = opts?.boutiqueId
    let onHand = 0
    let reserved = 0
    let availableSum = 0
    let stockValue = 0
    const skus: string[] = []
    const channels: Array<{ id: string; name: string; provider: string }> = []
    const seenConn = new Set<string>()
    let priceMin: number | null = null
    let priceMax: number | null = null
    let outVariants = 0
    let lowVariants = 0
    let untracked = 0

    // Quantity offers have NO stock of their own (only the base product does): never shown as stock.
    let offers = 0
    const variants = p.variants.map((v) => {
      if (v.isQuantityOffer) {
        const comp = v.bundleComponents?.[0]
        const baseOwn = comp ? p.variants.some((x) => x.id === comp.componentVariantId) : false
        const external = comp && !baseOwn ? opts?.externalBases?.get(comp.componentVariantId) : undefined
        const listing = boutiqueId ? (v.brandListings ?? []).find((l) => l.boutiqueId === boutiqueId) : undefined
        const displayPrice = listing ? Number(listing.price) : Number(v.price)
        offers += 1
        if (v.sku) skus.push(v.sku)
        // Price range = real variants only: an offer's price is a bundle price, not the item's.
        for (const m of v.mappings) {
          if (m.connection && !seenConn.has(m.connection.id)) {
            seenConn.add(m.connection.id)
            channels.push(m.connection)
          }
        }
        return {
          id: v.id,
          title: listing?.title ?? v.title,
          sku: v.sku,
          barcode: v.barcode,
          price: displayPrice,
          costPrice: v.costPrice != null ? Number(v.costPrice) : null,
          imageUrl: listing?.imageUrl ?? v.imageUrl,
          inventoryTracked: true,
          isQuantityOffer: true,
          offer: comp
            ? {
                baseVariantId: comp.componentVariantId,
                qty: comp.qty,
                baseProductId: external?.productId ?? p.id,
                baseProductTitle: external?.productTitle ?? p.title,
              }
            : null,
          onHand: null,
          reserved: null,
          available: null,
          reorderPoint: 0,
          byWarehouse: [],
          lowStock: false,
          outOfStock: false,
          brands: (v.brandListings ?? []).map((l) => ({
            id: l.boutique.id,
            name: l.boutique.name,
            logo: usableLogoUrl(l.boutique.logo),
            color: l.boutique.color ?? null,
          })),
        }
      }
      const summed = this.sumLevels(v.levels, channelMode, (wh) => opts?.bag?.opts(wh, v.id) ?? {})
      const vOnHand = summed.onHand
      const vReserved = summed.reserved
      const mappedToMaster =
        !channelMode ||
        !masterId ||
        v.mappings.some((m) => (m.connection?.id ?? m.connectionId) === masterId)
      // Carte cadeau / numérique : jamais de quantité ni de « Rupture ».
      const inventoryTracked =
        isPhysicalVariant({ requiresShipping: v.requiresShipping, title: v.title, productTitle: p.title }) &&
        isInventoryDisplayTracked({
          inventoryTracked: v.inventoryTracked,
          hasLocalLevel: v.levels.length > 0,
          mappedToMaster,
          afterLeadSource: !channelMode,
        })
      // Boutique: available = onHand (pas de reserved local) ; Non suivi → pas de qty.
      // Sinon : la même règle que l'Inventaire (En main − Engagé − QC − Endommagé − Sécurité).
      const vAvailable = !inventoryTracked ? null : channelMode ? vOnHand : summed.available
      const reorderPoint = summed.reorderPoint
      const price = Number(v.price)
      const cost = v.costPrice != null ? Number(v.costPrice) : null
      const isKit = Boolean(v.isBundle && !v.isQuantityOffer)
      const kitComponents = isKit ? (v.bundleComponents?.length ?? 0) : 0
      if (!inventoryTracked && !isKit) untracked += 1
      if (v.sku) skus.push(v.sku)
      if (inventoryTracked && !isKit) {
        onHand += vOnHand
        reserved += channelMode ? 0 : vReserved
        availableSum += vAvailable ?? 0
        if (cost != null && Number.isFinite(cost) && cost > 0) {
          stockValue += cost * vOnHand
        }
        if (vAvailable != null && vAvailable <= 0) outVariants += 1
        else if (vAvailable != null && vAvailable <= reorderPoint) lowVariants += 1
      }
      for (const m of v.mappings) {
        if (m.connection && !seenConn.has(m.connection.id)) {
          seenConn.add(m.connection.id)
          channels.push(m.connection)
        }
      }
      const listings = v.brandListings ?? []
      const listing = boutiqueId
        ? listings.find((l) => l.boutiqueId === boutiqueId)
        : undefined
      const brands = listings.map((l) => ({
        id: l.boutique.id,
        name: l.boutique.name,
        logo: usableLogoUrl(l.boutique.logo),
        color: l.boutique.color ?? null,
      }))
      const displayPrice = listing ? Number(listing.price) : price
      if (priceMin == null || displayPrice < priceMin) priceMin = displayPrice
      if (priceMax == null || displayPrice > priceMax) priceMax = displayPrice
      let available = vAvailable
      let kitLimiting:
        | { variantId: string; title: string; available: number; qty: number }
        | undefined
      if (isKit) {
        const kit = kitAvailability(
          (v.bundleComponents ?? []).map((c) => ({
            variantId: c.componentVariantId,
            qty: c.qty,
            available: opts?.componentFree?.get(c.componentVariantId) ?? 0,
            title: opts?.componentTitles?.get(c.componentVariantId) ?? null,
          })),
        )
        available = kit.kitsPossible
        kitLimiting = kit.limiting ?? undefined
        // Shared components: product totals take the max after the loop, never the sum.
        if (kit.kitsPossible <= 0) outVariants += 1
        else if (kit.kitsPossible <= reorderPoint) lowVariants += 1
      }
      return {
        id: v.id,
        title: listing?.title ?? v.title,
        sku: v.sku,
        barcode: v.barcode,
        price: displayPrice,
        costPrice: cost,
        imageUrl: listing?.imageUrl ?? v.imageUrl,
        inventoryTracked: isKit ? true : inventoryTracked,
        isBundle: isKit,
        kitComponentCount: isKit ? kitComponents : undefined,
        kitComponents: isKit
          ? (v.bundleComponents ?? []).map((c) => ({
              variantId: c.componentVariantId,
              qty: c.qty,
              title: opts?.componentTitles?.get(c.componentVariantId) ?? null,
            }))
          : undefined,
        kitLimiting,
        onHand: isKit ? available : inventoryTracked ? vOnHand : null,
        reserved: isKit
          ? (opts?.kitReserved?.get(v.id) ?? 0)
          : inventoryTracked && !channelMode
            ? vReserved
            : inventoryTracked
              ? 0
              : null,
        available,
        reorderPoint,
        byWarehouse: inventoryTracked && !isKit ? summed.byWarehouse : [],
        lowStock: available != null && available > 0 && available <= reorderPoint,
        outOfStock: (isKit || inventoryTracked) && (available ?? 0) <= 0,
        brands,
      }
    })

    const kitRows = variants.filter((v) => 'isBundle' in v && Boolean((v as { isBundle?: boolean }).isBundle))
    const kitPossibleMax = maxKitPossible(kitRows.map((v) => Number(v.available) || 0))
    const kitReservedSum = kitRows.reduce((s, v) => s + (Number(v.reserved) || 0), 0)
    const bestKit = kitRows.reduce<(typeof kitRows)[number] | null>((best, v) => {
      if (!best) return v
      return (Number(v.available) || 0) > (Number(best.available) || 0) ? v : best
    }, null)

    const trackedCount = p.variants.length - untracked - offers
    // Pas de variante suivie → pas de qty produit (évite faux « Rupture » à 0).
    const available =
      trackedCount <= 0 && !kitRows.length
        ? null
        : kitRows.length && availableSum === 0 && onHand === 0
          ? kitPossibleMax
          : kitRows.length
            ? availableSum + kitPossibleMax
            : trackedCount <= 0
              ? null
              : availableSum
    if (kitRows.length) {
      onHand += kitPossibleMax
      reserved += channelMode ? 0 : kitReservedSum
    }
    const lowStock =
      trackedCount > 0 &&
      (lowVariants > 0 ||
        ((available ?? 0) > 0 &&
          outVariants < trackedCount &&
          variants.some((v) => v.lowStock)))

    const kitVariant = p.variants.find((v) => v.isBundle && !v.isQuantityOffer)
    const kitComponentCount = kitVariant?.bundleComponents?.length ?? 0

    return {
      id: p.id,
      title: p.title,
      imageUrl: p.imageUrl,
      status: p.status,
      sellWithoutStock: p.sellWithoutStock,
      categoryId: p.categoryId ?? null,
      category: p.category ?? null,
      // Quantity offers are not variants (no stock): they are counted in offerCount.
      variantsCount: p.variants.length - offers,
      skus,
      priceMin,
      priceMax,
      stockValue,
      onHand: trackedCount > 0 || kitRows.length ? onHand : null,
      reserved: trackedCount > 0 || kitRows.length ? (channelMode ? 0 : reserved) : null,
      available,
      lowStock,
      outOfStock: available != null && available <= 0,
      negativeStock: available != null && available < 0,
      untrackedCount: untracked,
      missingSku: variants.some((v) => !v.isQuantityOffer && !String(v.sku ?? '').trim()),
      /** Quantity offers of this product (catalog badge "Offres ×2 ×3"). */
      offerCount: offers,
      offerQuantities: [
        ...new Set(
          p.variants.flatMap((v) => (v.isQuantityOffer && v.bundleComponents?.[0] ? [v.bundleComponents[0].qty] : [])),
        ),
      ].sort((a, b) => a - b),
      /** Commercial kit (mixed parcel) — badge « Kit · N produits ». */
      isKit: Boolean(kitVariant),
      kitComponentCount: kitVariant ? kitComponentCount : undefined,
      kitComponents: kitVariant
        ? (variants.find((v) => v.id === kitVariant.id)?.kitComponents ??
          (kitVariant.bundleComponents ?? []).map((c) => ({
            variantId: c.componentVariantId,
            qty: c.qty,
            title: null as string | null,
          })))
        : undefined,
      kitLimiting: (bestKit && 'kitLimiting' in bestKit ? bestKit.kitLimiting : null) ?? null,
      kitVariantPossibles: kitRows.length
        ? kitRows.map((v) => ({
            id: v.id,
            title: v.title,
            kitsPossible: Number(v.available) || 0,
          }))
        : undefined,
      channels,
      brands: [
        ...new Map(
          variants.flatMap((v) => ('brands' in v ? (v as { brands: Array<{ id: string }> }).brands : []).map((b) => [b.id, b])),
        ).values(),
      ],
      variants,
      updatedAt: p.updatedAt.toISOString(),
    }
  }

  private readonly statsCache = new Map<string, { at: number; data: ProductStats }>()

  /** Header KPIs of Produits. One SQL round trip; cached 60 s per tenant. */
  async stats(
    tenantId: string,
    bag?: Awaited<ReturnType<typeof loadBagEngaged>>,
  ): Promise<ProductStats> {
    if (!bag) {
      const hit = this.statsCache.get(tenantId)
      if (hit && Date.now() - hit.at < STATS_CACHE_MS) return hit.data
    }
    const data = await this.computeStats(tenantId, bag)
    if (!bag) this.statsCache.set(tenantId, { at: Date.now(), data })
    return data
  }

  /** Sidebar « À lier » badge: one COUNT, cached 60 s per tenant. */
  async unmappedCount(tenantId: string): Promise<{ unmapped: number }> {
    const hit = this.unmappedCache.get(tenantId)
    if (hit && Date.now() - hit.at < STATS_CACHE_MS) return { unmapped: hit.value }
    const value = await this.prisma.productMapping.count({
      where: { connection: { tenantId }, active: true, variantId: null },
    })
    this.unmappedCache.set(tenantId, { at: Date.now(), value })
    return { unmapped: value }
  }
  private readonly unmappedCache = new Map<string, { at: number; value: number }>()

  private async computeStats(
    tenantId: string,
    bagIn?: Awaited<ReturnType<typeof loadBagEngaged>>,
  ): Promise<ProductStats> {
    type Row = {
      productId: string
      productTitle: string
      variantId: string | null
      title: string | null
      requiresShipping: boolean | null
      inventoryTracked: boolean | null
      isQuantityOffer: boolean | null
      isBundle: boolean | null
      costPrice: number | null
      onHand: number
      reserved: number
      unavailable: number
      reorderPoint: number
      levels: number
      mappedToMaster: boolean
    }
    type Payload = {
      mode: string | null
      master: string | null
      activeProducts: number
      archivedProducts: number
      unmapped: number
      categories: number
      rows: Row[]
    }
    const [{ data }] = await this.prisma.$queryRaw<Array<{ data: Payload }>>`
      WITH s AS (
        SELECT "stockSourceMode"::text AS mode, "masterConnectionId" AS master
        FROM "TenantInventorySettings" WHERE "tenantId" = ${tenantId}
      ),
      lv AS (
        SELECT il."variantId",
               SUM(il."onHand")::int AS "onHand",
               SUM(il."reserved")::int AS "reserved",
               SUM(il."qualityControl" + il."damaged" + il."safetyStock")::int AS "unavailable",
               GREATEST(MAX(il."reorderPoint"), 0)::int AS "reorderPoint",
               COUNT(*)::int AS "levels"
        FROM "InventoryLevel" il
        JOIN "Warehouse" w ON w.id = il."warehouseId"
        JOIN "WarehouseLocation" wl ON wl.id = il."locationId"
        WHERE w."tenantId" = ${tenantId} AND w."archivedAt" IS NULL
          AND wl."heldByUserId" IS NULL
        GROUP BY il."variantId"
      ),
      r AS (
        SELECT p.id AS "productId", p.title AS "productTitle",
               v.id AS "variantId", v.title, v."requiresShipping", v."inventoryTracked", v."isQuantityOffer", v."isBundle",
               v."costPrice"::float8 AS "costPrice",
               COALESCE(lv."onHand", 0) AS "onHand",
               COALESCE(lv."reserved", 0) AS "reserved",
               COALESCE(lv."unavailable", 0) AS "unavailable",
               COALESCE(lv."reorderPoint", 0) AS "reorderPoint",
               COALESCE(lv."levels", 0) AS "levels",
               (v.id IS NOT NULL AND EXISTS (
                 SELECT 1 FROM "ProductMapping" m
                 WHERE m."variantId" = v.id AND m.active AND m."connectionId" = (SELECT master FROM s)
               )) AS "mappedToMaster"
        FROM "Product" p
        LEFT JOIN "Variant" v ON v."productId" = p.id
        LEFT JOIN lv ON lv."variantId" = v.id
        WHERE p."tenantId" = ${tenantId} AND p.status = 'ACTIVE'
      )
      SELECT json_build_object(
        'mode', (SELECT mode FROM s),
        'master', (SELECT master FROM s),
        'activeProducts', (SELECT COUNT(*) FROM "Product" WHERE "tenantId" = ${tenantId} AND status = 'ACTIVE'),
        'archivedProducts', (SELECT COUNT(*) FROM "Product" WHERE "tenantId" = ${tenantId} AND status = 'ARCHIVED'),
        'unmapped', (
          SELECT COUNT(*) FROM "ProductMapping" m
          JOIN "AppConnection" c ON c.id = m."connectionId"
          WHERE c."tenantId" = ${tenantId} AND m.active AND m."variantId" IS NULL
        ),
        'categories', (SELECT COUNT(*) FROM "ProductCategory" WHERE "tenantId" = ${tenantId} AND "archivedAt" IS NULL),
        'rows', COALESCE((SELECT json_agg(r) FROM r), '[]'::json)
      ) AS data
    `
    const channelMode = data.mode === StockSourceMode.CHANNEL
    const masterConnectionId = channelMode ? data.master : null
    const bag = bagIn ?? (await loadBagEngaged(this.prisma, tenantId))

    const byProduct = new Map<string, { title: string; variants: Row[] }>()
    for (const row of data.rows) {
      const entry = byProduct.get(row.productId) ?? { title: row.productTitle, variants: [] }
      if (row.variantId) entry.variants.push(row)
      byProduct.set(row.productId, entry)
    }

    let stockValue = 0
    let stockValueMissingCosts = false
    let lowStock = 0
    let outOfStock = 0
    for (const p of byProduct.values()) {
      let onHand = 0
      let reserved = 0
      let availableSum = 0
      let low = false
      let trackedAny = false
      for (const v of p.variants) {
        if (v.isQuantityOffer) continue
        if (v.isBundle) continue
        if (!isPhysicalVariant({ requiresShipping: v.requiresShipping, title: v.title, productTitle: p.title })) continue
        const mappedToMaster = !channelMode || !masterConnectionId || v.mappedToMaster
        const inventoryTracked = isInventoryDisplayTracked({
          inventoryTracked: v.inventoryTracked,
          hasLocalLevel: v.levels > 0,
          mappedToMaster,
          afterLeadSource: !channelMode,
        })
        if (!inventoryTracked) continue
        trackedAny = true
        const oh = v.onHand
        const rs = channelMode ? 0 : v.reserved + bag.ofAny(v.variantId ?? '')
        const unavailable = channelMode ? 0 : v.unavailable
        onHand += oh
        reserved += rs
        const cost = v.costPrice
        if (oh > 0) {
          if (cost != null && Number.isFinite(cost) && cost > 0) stockValue += cost * oh
          else stockValueMissingCosts = true
        }
        const avail = oh - rs - unavailable
        availableSum += avail
        if (avail > 0 && avail <= v.reorderPoint) low = true
      }
      if (!trackedAny && p.variants.length > 0) {
        // Produits non suivis : exclus des KPIs stock
        continue
      }
      const available = availableSum
      if (available <= 0) outOfStock += 1
      else if (low) lowStock += 1
    }

    return {
      activeProducts: Number(data.activeProducts),
      archivedProducts: Number(data.archivedProducts ?? 0),
      stockValue: stockValueMissingCosts ? null : stockValue,
      stockValueMissingCosts,
      lowStock,
      outOfStock,
      unmapped: Number(data.unmapped),
      categoriesCount: Number(data.categories),
    }
  }

  async archiveProduct(tenantId: string, id: string, role?: MembershipRole) {
    if (role === MembershipRole.AGENT) {
      throw new ForbiddenException(apiMessage('inventory.agentsCannotArchive'))
    }
    const product = await this.prisma.product.findFirst({
      where: { id, tenantId },
      include: {
        variants: {
          select: {
            id: true,
            title: true,
            usedInBundles: {
              where: { bundleVariant: { isQuantityOffer: false, isBundle: true } },
              take: 1,
              include: {
                bundleVariant: {
                  select: { id: true, title: true, product: { select: { title: true } } },
                },
              },
            },
          },
        },
      },
    })
    if (!product) throw new NotFoundException(apiMessage('inventory.productNotFound'))
    for (const v of product.variants) {
      const use = v.usedInBundles[0]
      if (use) {
        const kitTitle = use.bundleVariant.title || use.bundleVariant.product.title || use.bundleVariant.id
        throw new BadRequestException(
          apiMessage('inventory.componentInKit', {
            title: v.title || product.title,
            kit: kitTitle,
          }),
        )
      }
    }
    return this.prisma.product.update({
      where: { id },
      data: { status: ProductStatus.ARCHIVED },
    })
  }

  async patchProduct(
    tenantId: string,
    id: string,
    patch: {
      sellWithoutStock?: boolean
      sellWithoutStockOverride?: 'INHERIT' | 'YES' | 'NO'
      status?: ProductStatus
      title?: string
      description?: string | null
      categoryId?: string | null
      /** « Produits suggérés » (cross-sell dans « + Ajouter ») : 3 produits actifs au maximum, jamais le produit lui-même. */
      suggestedProductIds?: string[]
    },
    role?: MembershipRole,
  ) {
    if (role === MembershipRole.AGENT) {
      throw new ForbiddenException(apiMessage('inventory.agentsCannotEditProducts'))
    }
    const product = await this.prisma.product.findFirst({ where: { id, tenantId } })
    if (!product) throw new NotFoundException(apiMessage('inventory.productNotFound'))
    let suggested: string[] | undefined
    if (patch.suggestedProductIds !== undefined) {
      suggested = [...new Set(patch.suggestedProductIds.map((s) => String(s)).filter((s) => s && s !== id))]
      if (suggested.length > 3) throw new BadRequestException(apiMessage('inventory.suggestedTooMany'))
      if (suggested.length) {
        const found = await this.prisma.product.count({
          where: { tenantId, id: { in: suggested }, status: ProductStatus.ACTIVE },
        })
        if (found !== suggested.length) throw new BadRequestException(apiMessage('inventory.suggestedInvalid'))
      }
    }
    if (patch.categoryId != null) {
      const category = await this.prisma.productCategory.findFirst({
        where: { id: patch.categoryId, tenantId },
      })
      if (!category) throw new BadRequestException(apiMessage('inventory.categoryNotFound'))
      if (category.archivedAt) throw new BadRequestException(apiMessage('inventory.categoryArchived'))
    }
    const title = patch.title?.trim()
    const override: SellWithoutStockOverride | undefined =
      patch.sellWithoutStockOverride ??
      (patch.sellWithoutStock === true ? 'YES' : patch.sellWithoutStock === false ? 'INHERIT' : undefined)
    if (override) {
      const settings = await this.prisma.tenantInventorySettings.findUnique({
        where: { tenantId },
        select: { stockRules: true },
      })
      await this.prisma.tenantInventorySettings.upsert({
        where: { tenantId },
        create: {
          tenantId,
          stockRules: writeProductSellWithoutStockOverride({}, id, override) as Prisma.InputJsonValue,
        },
        update: {
          stockRules: writeProductSellWithoutStockOverride(settings?.stockRules, id, override) as Prisma.InputJsonValue,
        },
      })
    }
    const sellWithoutStock =
      override === 'YES' ? true : override === 'NO' || override === 'INHERIT' ? false : undefined
    return this.prisma.product.update({
      where: { id },
      data: {
        ...(sellWithoutStock !== undefined ? { sellWithoutStock } : {}),
        ...(patch.status != null ? { status: patch.status } : {}),
        ...(title ? { title } : {}),
        ...(patch.description !== undefined
          ? { description: patch.description?.trim() || null }
          : {}),
        ...(patch.categoryId !== undefined ? { categoryId: patch.categoryId } : {}),
        ...(suggested !== undefined ? { suggestedProductIds: suggested } : {}),
      },
      select: {
        id: true,
        title: true,
        description: true,
        imageUrl: true,
        status: true,
        sellWithoutStock: true,
        categoryId: true,
        suggestedProductIds: true,
        updatedAt: true,
      },
    }).then(async (row) => {
      const settings = await this.prisma.tenantInventorySettings.findUnique({
        where: { tenantId },
        select: { stockRules: true },
      })
      return {
        ...row,
        sellWithoutStockOverride: readProductSellWithoutStockOverride(
          settings?.stockRules,
          row.id,
          row.sellWithoutStock,
        ),
      }
    })
  }

  /** Liste légère pour réglages inventaire (toggles par produit). */
  async listForStockPolicies(tenantId: string, q?: string) {
    const needle = q?.trim()
    return this.prisma.product.findMany({
      where: {
        tenantId,
        status: ProductStatus.ACTIVE,
        ...(needle
          ? {
              OR: [
                { title: { contains: needle, mode: 'insensitive' } },
                { variants: { some: { sku: { contains: needle, mode: 'insensitive' } } } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        title: true,
        imageUrl: true,
        sellWithoutStock: true,
        _count: { select: { variants: true } },
      },
      orderBy: { title: 'asc' },
      take: 100,
    })
  }

  async getOne(tenantId: string, id: string) {
    const invSettings = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId },
    })
    const channelMode = invSettings?.stockSourceMode === StockSourceMode.CHANNEL
    const product = await this.prisma.product.findFirst({
      where: { id, tenantId },
      include: {
        channelLinks: {
          include: {
            connection: {
              select: {
                id: true,
                name: true,
                provider: true,
                externalAccountId: true,
                lastSyncAt: true,
              },
            },
          },
        },
        variants: {
          include: {
            levels: {
              where: { warehouse: { archivedAt: null } },
              include: { warehouse: { select: { id: true, name: true, code: true } }, ...LEVEL_LOCATION_SELECT },
            },
            mappings: {
              include: {
                connection: {
                  select: {
                    id: true,
                    name: true,
                    provider: true,
                    status: true,
                    externalAccountId: true,
                    lastSyncAt: true,
                    salesChannel: { select: { boutiqueId: true } },
                  },
                },
              },
            },
            brandListings: {
              include: {
                boutique: { select: { id: true, name: true, logo: true, color: true } },
              },
              orderBy: { boutique: { name: 'asc' } },
            },
            bundleComponents: {
              include: {
                componentVariant: {
                  select: { id: true, title: true, sku: true, product: { select: { title: true } } },
                },
              },
            },
          },
        },
      },
    })
    if (!product) throw new NotFoundException(apiMessage('inventory.productNotFound'))

    const variantIds = product.variants.map((v) => v.id)
    const ordersSection = await this.ordersForVariants(tenantId, variantIds)
    const bag = await loadBagEngaged(this.prisma, tenantId)
    const summedById = new Map(
      product.variants.map((v) => [v.id, this.sumLevels(v.levels, channelMode, (wh) => bag.opts(wh, v.id))] as const),
    )
    const offerInfo = await loadOfferInfo(this.prisma, variantIds)
    const externalBases = await this.externalBaseTitles(
      [...offerInfo.values()].map((o) => o.baseVariantId).filter((id) => !summedById.has(id)),
    )
    const kitComponentIds = [
      ...new Set(
        product.variants.flatMap((v) =>
          v.isBundle && !v.isQuantityOffer
            ? v.bundleComponents.map((c) => c.componentVariantId)
            : [],
        ),
      ),
    ]
    const { free: componentFree, titles: componentTitles } = await this.componentFreeMap(
      tenantId,
      kitComponentIds,
      channelMode,
      bag,
    )
    const kitReserved = await loadKitReservedMap(
      this.prisma,
      tenantId,
      product.variants.filter((v) => v.isBundle && !v.isQuantityOffer).map((v) => v.id),
    )
    const variants = product.variants.map((v) => {
      const summed = summedById.get(v.id)!
      const offer = offerInfo.get(v.id)
      if (offer) {
        // Quantity offer: no stock at all, only a pointer to its base product (never its own levels).
        const ext = externalBases.get(offer.baseVariantId)
        // Units still sitting on the offer itself (converted without merging) are orphaned: they are
        // never counted in totals and never sellable. Reported separately so the UI can offer the merge.
        const ownStock = v.levels.reduce(
          (acc, l) => ({
            onHand: acc.onHand + Math.max(0, l.onHand),
            sellable:
              acc.sellable + Math.max(0, l.onHand - l.reserved - l.qualityControl - l.damaged - l.safetyStock),
          }),
          { onHand: 0, sellable: 0 },
        )
        return {
          ...v,
          levels: [],
          offer: {
            baseVariantId: offer.baseVariantId,
            qty: offer.qty,
            baseProductId: ext?.productId ?? product.id,
            baseProductTitle: ext?.productTitle ?? product.title,
          },
          ownStock,
          onHand: null,
          reserved: null,
          available: null,
          reorderPoint: 0,
          byWarehouse: [],
        }
      }
      if (v.isBundle && !v.isQuantityOffer) {
        const kit = kitAvailability(
          v.bundleComponents.map((c) => ({
            variantId: c.componentVariantId,
            qty: c.qty,
            available: componentFree.get(c.componentVariantId) ?? 0,
            title:
              componentTitles.get(c.componentVariantId) ||
              kitComponentDisplayTitle(
                c.componentVariant?.product?.title,
                c.componentVariant?.title,
                c.componentVariant?.sku || '',
              ) ||
              null,
          })),
        )
        return {
          ...v,
          bundleComponents: v.bundleComponents.map((c) => ({
            ...c,
            componentVariant: c.componentVariant
              ? {
                  ...c.componentVariant,
                  title: kitComponentDisplayTitle(
                    c.componentVariant.product?.title,
                    c.componentVariant.title,
                    c.componentVariant.sku || c.componentVariant.id,
                  ),
                }
              : c.componentVariant,
          })),
          onHand: kit.kitsPossible,
          reserved: kitReserved.get(v.id) ?? 0,
          available: kit.kitsPossible,
          reorderPoint: summed.reorderPoint,
          byWarehouse: [],
          kitLimiting: kit.limiting,
          kitComponentCount: v.bundleComponents.length,
          isBundle: true,
        }
      }
      return {
        ...v,
        onHand: summed.onHand,
        reserved: summed.reserved,
        available: summed.available,
        reorderPoint: summed.reorderPoint,
        byWarehouse: summed.byWarehouse,
      }
    })
    const kitFreeFlags = await loadBundleFreeMap(
      this.prisma,
      variants.filter((v) => v.isBundle && !v.isQuantityOffer).map((v) => v.id),
    )
    const variantsWithKitFlags = variants.map((v) => {
      if (!v.isBundle || v.isQuantityOffer || !v.bundleComponents?.length) return v
      return {
        ...v,
        bundleComponents: v.bundleComponents.map((c) => ({
          ...c,
          free: kitFreeFlags.get(`${v.id}:${c.componentVariantId}`) ?? false,
        })),
      }
    })
    // « Produits suggérés » with their names (kept in the admin's order; archived / deleted ones drop out).
    const suggestedRows = product.suggestedProductIds.length
      ? await this.prisma.product.findMany({
          where: { tenantId, id: { in: product.suggestedProductIds }, status: ProductStatus.ACTIVE },
          select: { id: true, title: true, imageUrl: true },
        })
      : []
    const suggestedById = new Map(suggestedRows.map((p) => [p.id, p] as const))
    const suggestedProducts = product.suggestedProductIds.flatMap((sid) => {
      const row = suggestedById.get(sid)
      return row ? [row] : []
    })
    const brandSales = this.mapBrandSales(variantsWithKitFlags)
    return {
      ...product,
      variants: variantsWithKitFlags,
      ordersSection,
      suggestedProducts,
      brandSales,
      sellWithoutStockOverride: readProductSellWithoutStockOverride(
        invSettings?.stockRules,
        product.id,
        product.sellWithoutStock,
      ),
    }
  }

  /** Commercial presentation per marque (BrandListing) for the product detail card. */
  private mapBrandSales(
    variants: Array<{
      id: string
      title: string
      isQuantityOffer?: boolean
      brandListings?: Array<{
        id: string
        title: string
        price: Prisma.Decimal | number
        compareAtPrice: Prisma.Decimal | number | null
        imageUrl: string | null
        boutique: { id: string; name: string; logo: string | null; color: string | null }
      }>
      mappings?: Array<{
        id: string
        active: boolean
        externalProductId: string | null
        connection?: {
          provider?: string | null
          externalAccountId?: string | null
          salesChannel?: { boutiqueId: string } | null
        } | null
      }>
    }>,
  ) {
    const rows: Array<{
      id: string
      variantId: string
      variantTitle: string
      boutique: { id: string; name: string; logo: string | null; color: string | null }
      title: string
      price: number
      compareAtPrice: number | null
      active: boolean
      mappingId: string | null
      shopifyUrl: string | null
    }> = []
    for (const v of variants) {
      if (v.isQuantityOffer) continue
      for (const listing of v.brandListings ?? []) {
        const mapping =
          (v.mappings ?? []).find(
            (m) => m.connection?.salesChannel?.boutiqueId === listing.boutique.id,
          ) ?? null
        rows.push({
          id: listing.id,
          variantId: v.id,
          variantTitle: v.title,
          boutique: listing.boutique,
          title: listing.title,
          price: Number(listing.price),
          compareAtPrice: listing.compareAtPrice != null ? Number(listing.compareAtPrice) : null,
          active: mapping ? Boolean(mapping.active) : true,
          mappingId: mapping?.id ?? null,
          shopifyUrl: shopifyAdminProductUrl(
            mapping?.connection?.provider,
            mapping?.connection?.externalAccountId,
            mapping?.externalProductId,
          ),
        })
      }
    }
    return rows
  }

  async patchBrandListing(
    tenantId: string,
    listingId: string,
    patch: {
      title?: string
      price?: number
      compareAtPrice?: number | null
      active?: boolean
    },
    role?: MembershipRole,
  ) {
    if (role === MembershipRole.AGENT) {
      throw new ForbiddenException(apiMessage('inventory.agentsCannotEditVariants'))
    }
    const listing = await this.prisma.brandListing.findFirst({
      where: { id: listingId, tenantId },
      include: {
        boutique: {
          select: {
            id: true,
            channels: { select: { connectionId: true }, take: 1 },
          },
        },
      },
    })
    if (!listing) throw new NotFoundException(apiMessage('inventory.productNotFound'))

    const data: Prisma.BrandListingUpdateInput = {}
    if (patch.title !== undefined) {
      const title = patch.title.trim()
      if (!title) throw new BadRequestException(apiMessage('common.required', { field: 'title' }))
      data.title = title
    }
    if (patch.price !== undefined) {
      if (!Number.isFinite(patch.price) || patch.price < 0) {
        throw new BadRequestException(apiMessage('inventory.invalidPrice'))
      }
      data.price = new Prisma.Decimal(patch.price)
    }
    if (patch.compareAtPrice !== undefined) {
      if (patch.compareAtPrice == null) data.compareAtPrice = null
      else if (!Number.isFinite(patch.compareAtPrice) || patch.compareAtPrice < 0) {
        throw new BadRequestException(apiMessage('inventory.invalidPrice'))
      } else data.compareAtPrice = new Prisma.Decimal(patch.compareAtPrice)
    }
    if (Object.keys(data).length) {
      await this.prisma.brandListing.update({ where: { id: listingId }, data })
    }

    if (patch.active !== undefined) {
      const connectionId = listing.boutique.channels[0]?.connectionId
      if (connectionId) {
        await this.prisma.productMapping.updateMany({
          where: { connectionId, variantId: listing.variantId },
          data: { active: Boolean(patch.active) },
        })
      }
    }

    const refreshed = await this.prisma.brandListing.findFirstOrThrow({
      where: { id: listingId, tenantId },
      include: { boutique: { select: { id: true, name: true, logo: true, color: true } } },
    })
    const mapping = await this.prisma.productMapping.findFirst({
      where: {
        variantId: listing.variantId,
        connection: { salesChannel: { boutiqueId: listing.boutiqueId } },
      },
      select: {
        id: true,
        active: true,
        externalProductId: true,
        connection: { select: { provider: true, externalAccountId: true } },
      },
    })
    return {
      id: refreshed.id,
      variantId: listing.variantId,
      boutique: refreshed.boutique,
      title: refreshed.title,
      price: Number(refreshed.price),
      compareAtPrice: refreshed.compareAtPrice != null ? Number(refreshed.compareAtPrice) : null,
      active: mapping ? Boolean(mapping.active) : true,
      mappingId: mapping?.id ?? null,
      shopifyUrl: shopifyAdminProductUrl(
        mapping?.connection?.provider,
        mapping?.connection?.externalAccountId,
        mapping?.externalProductId,
      ),
    }
  }

  async patchVariant(
    tenantId: string,
    variantId: string,
    patch: { sku?: string | null; costPrice?: number | null; price?: number },
    role?: MembershipRole,
  ) {
    if (role === MembershipRole.AGENT) {
      throw new ForbiddenException(apiMessage('inventory.agentsCannotEditVariants'))
    }
    const variant = await this.prisma.variant.findFirst({ where: { id: variantId, tenantId } })
    if (!variant) throw new NotFoundException(apiMessage('inventory.variantNotFound'))
    const data: Prisma.VariantUpdateInput = {}
    // Only a physical item owns its SKU (offers / packs / non-physical lines may share it).
    let guardedSku: string | null = null
    if (patch.sku !== undefined) {
      const sku = patch.sku?.trim() || null
      data.sku = sku
      guardedSku = sku && !variant.isBundle && variant.requiresShipping ? sku : null
    }
    if (patch.costPrice !== undefined) {
      data.costPrice =
        patch.costPrice == null || !Number.isFinite(patch.costPrice)
          ? null
          : new Prisma.Decimal(patch.costPrice)
    }
    if (patch.price !== undefined) {
      if (!Number.isFinite(patch.price) || patch.price < 0) {
        throw new BadRequestException(apiMessage('inventory.invalidPrice'))
      }
      data.price = new Prisma.Decimal(patch.price)
    }
    const write = (db: Prisma.TransactionClient | PrismaService) =>
      db.variant.update({
        where: { id: variantId },
        data,
        select: {
          id: true,
          title: true,
          sku: true,
          price: true,
          costPrice: true,
          updatedAt: true,
        },
      })
    // Check + write in one transaction under a per-tenant advisory lock on lower(sku): two simultaneous saves
    // of the same SKU cannot both pass the uniqueness check.
    if (guardedSku) {
      return withUniqueSkus(this.prisma, { tenantId, skus: [guardedSku], exclude: variantId }, (tx) => write(tx))
    }
    return write(this.prisma)
  }

  /** Commandes ouvertes réservant + récentes, + badge mismatch reserved. */
  async ordersForVariants(tenantId: string, variantIds: string[]) {
    if (!variantIds.length) {
      return { openReservations: [], recent: [], reservedMismatch: [] as Array<{
        variantId: string
        levelReserved: number
        sumOpen: number
      }> }
    }
    const openStatuses: OrderStatus[] = [OrderStatus.CONFIRMED, OrderStatus.READY_TO_SHIP]
    const candidates = await this.prisma.order.findMany({
      where: {
        tenantId,
        OR: [
          { status: { in: openStatuses } },
          { updatedAt: { gte: new Date(Date.now() - 30 * 24 * 3600 * 1000) } },
        ],
      },
      select: {
        id: true,
        externalNumber: true,
        status: true,
        customerName: true,
        lines: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { updatedAt: 'desc' },
      take: 500,
    })

    const openReservations: Array<{
      orderId: string
      externalNumber: string | null
      status: OrderStatus
      customerName: string
      variantId: string
      qty: number
      createdAt: string
    }> = []
    const recent: typeof openReservations = []
    const seenRecent = new Set<string>()
    const sumByVariant = new Map<string, number>()

    for (const o of candidates) {
      const lines = (Array.isArray(o.lines) ? o.lines : []) as StoredOrderLine[]
      for (const line of lines) {
        if (!line.variantId || !variantIds.includes(line.variantId)) continue
        if (line.mappingStatus === 'CUSTOM' || line.lineType === 'CUSTOM') continue
        const row = {
          orderId: o.id,
          externalNumber: o.externalNumber,
          status: o.status,
          customerName: o.customerName,
          variantId: line.variantId,
          qty: line.quantity,
          createdAt: o.createdAt.toISOString(),
        }
        if (openStatuses.includes(o.status)) {
          openReservations.push(row)
          sumByVariant.set(line.variantId, (sumByVariant.get(line.variantId) ?? 0) + line.quantity)
        }
        if (!seenRecent.has(o.id) && recent.length < 20) {
          seenRecent.add(o.id)
          recent.push(row)
        }
      }
    }

    const wh = await this.warehouses.getDefaultWarehouse(tenantId)
    const levels = wh
      ? await this.prisma.inventoryLevel.findMany({
          where: { warehouseId: wh.id, variantId: { in: variantIds } },
        })
      : []
    const reservedMismatch = levels
      .map((l) => ({
        variantId: l.variantId,
        levelReserved: l.reserved,
        sumOpen: sumByVariant.get(l.variantId) ?? 0,
      }))
      .filter((r) => r.levelReserved !== r.sumOpen)

    return { openReservations, recent, reservedMismatch }
  }

  async listMovements(tenantId: string, variantId: string, type?: string) {
    const variant = await this.prisma.variant.findFirst({ where: { id: variantId, tenantId } })
    if (!variant) throw new NotFoundException(apiMessage('inventory.variantNotFound'))
    const rows = await this.prisma.inventoryMovement.findMany({
      where: {
        AND: [
          excludeOpeningOffsetMovementsWhere(),
          {
            tenantId,
            variantId,
            ...(type ? { type: type as never } : {}),
          },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    })

    const actorIds = [...new Set(rows.map((r) => r.actorUserId).filter(Boolean))] as string[]
    const orderIds = [...new Set(rows.map((r) => r.orderId).filter(Boolean))] as string[]
    const [actors, orders] = await Promise.all([
      actorIds.length
        ? this.prisma.user.findMany({
            where: { id: { in: actorIds } },
            select: { id: true, fullName: true, email: true },
          })
        : [],
      orderIds.length
        ? this.prisma.order.findMany({
            where: { id: { in: orderIds }, tenantId },
            select: { id: true, externalNumber: true },
          })
        : [],
    ])
    const actorMap = new Map(actors.map((a) => [a.id, a.fullName || a.email || a.id]))
    const orderMap = new Map(orders.map((o) => [o.id, o.externalNumber ?? o.id]))

    // balanceAfter lives on InventoryMovement after migrations_pending/20261215180000…
    // Until applied, never invent stockAfter by walking current onHand backwards.
    return rows.map((r) => ({
      id: r.id,
      type: r.type,
      qty: r.qty,
      reason: r.reason,
      reasonCode: r.reasonCode,
      reasonParams: r.reasonParams,
      createdAt: r.createdAt.toISOString(),
      orderId: r.orderId,
      orderRef: r.orderId ? orderMap.get(r.orderId) ?? null : null,
      actorUserId: r.actorUserId,
      actorName: r.actorUserId ? actorMap.get(r.actorUserId) ?? null : null,
      stockAfter: null as number | null,
      balanceAfter: null as number | null,
    }))
  }

  async setReorderPoint(tenantId: string, variantId: string, reorderPoint: number) {
    const variant = await this.prisma.variant.findFirst({ where: { id: variantId, tenantId } })
    if (!variant) throw new NotFoundException(apiMessage('inventory.variantNotFound'))
    const wh = await this.warehouses.ensureDefaultWarehouse(tenantId)
    const location = await this.prisma.warehouseLocation.findUnique({
      where: { warehouseId_code: { warehouseId: wh.id, code: 'STOCK-GENERAL' } },
    })
    if (!location) {
      throw new NotFoundException(apiMessage('inventory.stockGeneralMissing'))
    }
    return this.prisma.inventoryLevel.upsert({
      where: { variantId_locationId: { variantId, locationId: location.id } },
      create: { variantId, warehouseId: wh.id, locationId: location.id, reorderPoint },
      update: { reorderPoint },
    })
  }

  /** Inventaire : une ligne par variante (stock-focused). */
  async listStockVariants(args: {
    tenantId: string
    q?: string
    stock?: 'all' | 'in' | 'low' | 'out'
    connectionId?: string
    boutiqueId?: string
    warehouseId?: string
    sort?: 'available' | 'name' | 'lastMovement'
    page?: number
    pageSize?: number
    includeNonPhysical?: boolean
  }) {
    const page = Math.max(1, args.page ?? 1)
    const pageSize = Math.min(100, Math.max(1, args.pageSize ?? 50))
    const q = args.q?.trim()
    const whFilter = args.warehouseId

    // Parallel first wave: settings, variants, awaiting orders, bag engagement.
    const [invSettings, variants, awaitingOrders, bag] = await Promise.all([
      this.prisma.tenantInventorySettings.findUnique({
        where: { tenantId: args.tenantId },
      }),
      this.prisma.variant.findMany({
        where: {
          tenantId: args.tenantId,
          product: { status: ProductStatus.ACTIVE },
          ...NOT_QUANTITY_OFFER,
          ...(args.includeNonPhysical ? {} : physicalVariantWhere()),
          ...(args.connectionId
            ? { mappings: { some: { active: true, connectionId: args.connectionId } } }
            : {}),
          ...(args.boutiqueId
            ? { brandListings: { some: { boutiqueId: args.boutiqueId } } }
            : {}),
          ...(q
            ? {
                OR: [
                  { title: { contains: q, mode: 'insensitive' } },
                  { sku: { contains: q, mode: 'insensitive' } },
                  { barcode: { contains: q, mode: 'insensitive' } },
                  { product: { title: { contains: q, mode: 'insensitive' } } },
                  // Kits stay loaded so component rows can show « Utilisé dans ».
                  { isBundle: true, isQuantityOffer: false },
                ],
              }
            : {}),
        },
        include: {
          product: {
            select: {
              id: true,
              title: true,
              imageUrl: true,
              sellWithoutStock: true,
            },
          },
          levels: {
            where: {
              warehouse: { archivedAt: null },
              ...(whFilter ? { warehouseId: whFilter } : {}),
            },
            include: { warehouse: { select: { id: true, name: true } }, ...LEVEL_LOCATION_SELECT },
          },
          mappings: {
            where: { active: true },
            select: { connectionId: true },
          },
          brandListings: {
            select: {
              boutiqueId: true,
              title: true,
              price: true,
              imageUrl: true,
              boutique: { select: { id: true, name: true, logo: true, color: true } },
            },
          },
          bundleComponents: {
            select: { componentVariantId: true, qty: true },
          },
        },
        take: 5000,
      }),
      // Qty demandée par commandes confirmées en attente de stock (pas les non appelées).
      this.prisma.order.findMany({
        where: {
          tenantId: args.tenantId,
          status: OrderStatus.AWAITING_STOCK,
          confirmedAt: { not: null },
        },
        select: { id: true, lines: true },
        take: 5000,
      }),
      loadBagEngaged(this.prisma, args.tenantId),
    ])
    const channelMode = invSettings?.stockSourceMode === StockSourceMode.CHANNEL
    const masterConnectionId = channelMode ? invSettings?.masterConnectionId ?? null : null

    const awaitingByVariant = new Map<string, number>()
    for (const o of awaitingOrders) {
      const lines = Array.isArray(o.lines) ? (o.lines as StoredOrderLine[]) : []
      for (const line of lines) {
        const vid = line.variantId
        if (!vid || line.mappingStatus === 'UNMAPPED' || line.lineType === 'CUSTOM') continue
        const qty = Number(line.quantity) || 0
        if (qty <= 0) continue
        awaitingByVariant.set(vid, (awaitingByVariant.get(vid) ?? 0) + qty)
      }
    }

    const kitComponentIds = variants.flatMap((v) =>
      v.isBundle && !v.isQuantityOffer
        ? v.bundleComponents.map((c) => c.componentVariantId)
        : [],
    )
    const ids = variants.map((v) => v.id)
    const [kitFree, lastMoves] = await Promise.all([
      this.componentFreeMap(args.tenantId, kitComponentIds, channelMode, bag, args.warehouseId),
      ids.length === 0
        ? Promise.resolve([] as Array<{ variantId: string; _max: { createdAt: Date | null } }>)
        : this.prisma.inventoryMovement.groupBy({
            by: ['variantId'],
            where: {
              AND: [
                excludeOpeningOffsetMovementsWhere(),
                { tenantId: args.tenantId, variantId: { in: ids } },
              ],
            },
            _max: { createdAt: true },
          }),
    ])
    const { free: componentFree, titles: componentTitles } = kitFree
    const kitReserved = await loadKitReservedMap(
      this.prisma,
      args.tenantId,
      variants.filter((v) => v.isBundle && !v.isQuantityOffer).map((v) => v.id),
    )
    const lastMoveMap = new Map(lastMoves.map((m) => [m.variantId, m._max.createdAt]))

    type Row = {
      variantId: string
      productId: string
      productTitle: string
      variantTitle: string
      imageUrl: string | null
      sku: string | null
      barcode: string | null
      costPrice: number | null
      available: number | null
      reserved: number
      onHand: number
      /** Of En main: units in « Colis prêts » (COLIS-PRETS only). */
      inBags: number
      /** Of En main: units of bags staged for a send (STAGING-OUT), not labelled as bags. */
      inExpedition: number
      /** Units with a packer (open dotation): not in En main, not disponible. */
      withPacker: number
      /** Of Engagé: units of ready bags reserved by orders. */
      reservedBags: number
      qualityControl: number
      damaged: number
      reorderPoint: number
      awaitingOrdersCount: number
      lastMovementAt: string | null
      inventoryTracked: boolean
      sellWithoutStock: boolean
      negativeStock: boolean
      isBundle?: boolean
      kitComponentCount?: number
      kitComponents?: Array<{ variantId: string; qty: number; title: string | null }>
      kitLimiting?: { variantId: string; title: string; available: number; qty: number } | null
      usedInKits?: Array<{ variantId: string; productTitle: string; variantTitle: string; qty: number }>
      brands: Array<{ id: string; name: string; logo: string | null }>
      byWarehouse: Array<{
        warehouseId: string
        warehouseName: string
        onHand: number
        inBags: number
        inExpedition: number
        withPacker: number
        reserved: number
        qualityControl: number
        damaged: number
        available: number
        reorderPoint: number
      }>
    }

    let rows: Row[] = variants.map((v) => {
      const mappedToMaster =
        !channelMode ||
        !masterConnectionId ||
        v.mappings.some((m) => m.connectionId === masterConnectionId)
      const isKit = Boolean(v.isBundle && !v.isQuantityOffer)
      const physical = isPhysicalVariant({
        requiresShipping: v.requiresShipping,
        title: v.title,
        productTitle: v.product.title,
      })
      const inventoryTracked =
        isKit ||
        (physical &&
          isInventoryDisplayTracked({
            inventoryTracked: v.inventoryTracked,
            hasLocalLevel: v.levels.length > 0,
            mappedToMaster,
            afterLeadSource: !channelMode,
          }))
      const summed = this.sumLevels(v.levels, channelMode, (wh) => bag.opts(wh, v.id))
      const onHand = summed.onHand
      const reserved = channelMode ? 0 : summed.reserved
      const reorderPoint = summed.reorderPoint
      let available = inventoryTracked ? summed.available : null
      let kitLimiting: Row['kitLimiting'] = null
      if (isKit) {
        const kit = kitAvailability(
          v.bundleComponents.map((c) => ({
            variantId: c.componentVariantId,
            qty: c.qty,
            available: componentFree.get(c.componentVariantId) ?? 0,
            title: componentTitles.get(c.componentVariantId) ?? null,
          })),
        )
        available = kit.kitsPossible
        kitLimiting = kit.limiting
      }
      const cost =
        v.costPrice != null && Number.isFinite(Number(v.costPrice)) ? Number(v.costPrice) : null
      const listings = v.brandListings ?? []
      const listing = args.boutiqueId
        ? listings.find((l) => l.boutiqueId === args.boutiqueId)
        : undefined
      const brands = listings.map((l) => ({
        id: l.boutique.id,
        name: l.boutique.name,
        logo: usableLogoUrl(l.boutique.logo),
        color: l.boutique.color ?? null,
      }))
      return {
        variantId: v.id,
        productId: v.product.id,
        productTitle: listing?.title ?? v.product.title,
        variantTitle: listing ? '' : v.title,
        imageUrl: listing?.imageUrl ?? v.imageUrl ?? v.product.imageUrl,
        sku: v.sku,
        barcode: v.barcode,
        costPrice: cost,
        available,
        reserved: isKit ? (kitReserved.get(v.id) ?? 0) : reserved,
        onHand: isKit ? (available ?? 0) : onHand,
        inBags: isKit ? 0 : summed.inBags,
        inExpedition: isKit ? 0 : summed.inExpedition,
        withPacker: isKit ? 0 : summed.withPacker,
        reservedBags: isKit ? 0 : summed.reservedBags,
        qualityControl: isKit ? 0 : summed.qualityControl,
        damaged: isKit ? 0 : summed.damaged,
        reorderPoint,
        awaitingOrdersCount: awaitingByVariant.get(v.id) ?? 0,
        lastMovementAt: lastMoveMap.get(v.id)?.toISOString() ?? null,
        inventoryTracked,
        sellWithoutStock: v.product.sellWithoutStock,
        negativeStock: available != null && available < 0,
        isBundle: isKit || undefined,
        kitComponentCount: isKit ? v.bundleComponents.length : undefined,
        kitComponents: isKit
          ? v.bundleComponents.map((c) => ({
              variantId: c.componentVariantId,
              qty: c.qty,
              title: componentTitles.get(c.componentVariantId) ?? null,
            }))
          : undefined,
        kitLimiting,
        brands,
        byWarehouse: isKit ? [] : summed.byWarehouse,
      }
    })

    const usedIn = new Map<string, Array<{ variantId: string; productTitle: string; variantTitle: string; qty: number }>>()
    for (const v of variants) {
      if (!v.isBundle || v.isQuantityOffer) continue
      for (const c of v.bundleComponents) {
        const list = usedIn.get(c.componentVariantId) ?? []
        list.push({
          variantId: v.id,
          productTitle: v.product.title,
          variantTitle: v.title,
          qty: c.qty,
        })
        usedIn.set(c.componentVariantId, list)
      }
    }
    for (const list of usedIn.values()) {
      list.sort((a, b) => `${a.productTitle} ${a.variantTitle}`.localeCompare(`${b.productTitle} ${b.variantTitle}`, 'fr'))
    }
    for (const r of rows) {
      if (!r.isBundle) r.usedInKits = usedIn.get(r.variantId)
    }

    const kitRows = rows.filter((r) => r.isBundle)
    rows = rows.filter((r) => !r.isBundle)
    const needle = q?.toLocaleLowerCase()
    const matches = (r: Row) =>
      `${r.productTitle} ${r.variantTitle} ${r.sku ?? ''} ${r.barcode ?? ''}`.toLocaleLowerCase().includes(needle ?? '')
    if (q) rows = rows.filter(matches)
    const matchedComponentIds = new Set(rows.map((r) => r.variantId))

    const stock = args.stock ?? 'all'
    if (stock === 'in') {
      rows = rows.filter((r) => r.inventoryTracked && (r.available ?? 0) > (r.reorderPoint ?? 0))
    } else if (stock === 'low') {
      rows = rows.filter(
        (r) =>
          r.inventoryTracked &&
          (r.available ?? 0) > 0 &&
          (r.available ?? 0) <= (r.reorderPoint ?? 0),
      )
    } else if (stock === 'out') {
      rows = rows.filter((r) => r.inventoryTracked && (r.available ?? 0) <= 0)
    }

    const sort = args.sort ?? 'name'
    rows.sort((a, b) => {
      if (sort === 'available') {
        return (a.available ?? -999999) - (b.available ?? -999999)
      }
      if (sort === 'lastMovement') {
        const ta = a.lastMovementAt ? Date.parse(a.lastMovementAt) : 0
        const tb = b.lastMovementAt ? Date.parse(b.lastMovementAt) : 0
        return tb - ta
      }
      const na = `${a.productTitle} ${a.variantTitle}`.toLocaleLowerCase()
      const nb = `${b.productTitle} ${b.variantTitle}`.toLocaleLowerCase()
      return na.localeCompare(nb, 'fr')
    })

    const total = rows.length
    const slice = rows.slice((page - 1) * pageSize, page * pageSize)
    const kits = kitRows
      .filter((r) => {
        if (!q) return true
        if (matches(r)) return true
        return (r.kitComponents ?? []).some((c) => matchedComponentIds.has(c.variantId))
      })
      .sort((a, b) =>
        `${a.productTitle} ${a.variantTitle}`.localeCompare(`${b.productTitle} ${b.variantTitle}`, 'fr'),
      )
      .map((r) => ({
        variantId: r.variantId,
        productId: r.productId,
        productTitle: r.productTitle,
        variantTitle: r.variantTitle,
        sku: r.sku,
        kitsPossible: r.available ?? 0,
        kitComponents: r.kitComponents ?? [],
        kitLimiting: r.kitLimiting ?? null,
      }))
    return { items: slice, total, page, pageSize, kits }
  }

  async stockInventoryStats(
    tenantId: string,
    warehouseId?: string,
    opts?: { includeNonPhysical?: boolean },
  ) {
        const invSettings = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId },
    })
    const channelMode = invSettings?.stockSourceMode === StockSourceMode.CHANNEL
    const masterConnectionId = channelMode ? invSettings?.masterConnectionId ?? null : null

    const variants = await this.prisma.variant.findMany({
      where: {
        tenantId,
        product: { status: ProductStatus.ACTIVE },
        ...NOT_QUANTITY_OFFER,
        ...(opts?.includeNonPhysical ? {} : physicalVariantWhere()),
      },
      include: {
        levels: {
          where: {
            warehouse: { archivedAt: null },
            ...(warehouseId ? { warehouseId } : {}),
          },
          include: { warehouse: { select: { id: true, name: true } }, ...LEVEL_LOCATION_SELECT },
        },
        mappings: { where: { active: true }, select: { connectionId: true } },
        bundleComponents: { select: { componentVariantId: true, qty: true } },
        product: { select: { title: true } },
      },
    })
    const bag = await loadBagEngaged(this.prisma, tenantId)

    let unitsOnHand = 0
    let stockValue = 0
    let stockValueMissingCosts = false
    let lowStock = 0
    let outOfStock = 0
    let inStock = 0
    let untracked = 0
    const productIds = new Set<string>()
    const freeByVariant = new Map<string, number>()
    const kits = variants.filter((v) => v.isBundle && !v.isQuantityOffer)
    for (const v of variants) {
      if (v.isBundle && !v.isQuantityOffer) continue
      if (
        !isPhysicalVariant({
          requiresShipping: v.requiresShipping,
          title: v.title,
          productTitle: v.product.title,
        })
      ) {
        continue
      }
      const mappedToMaster =
        !channelMode ||
        !masterConnectionId ||
        v.mappings.some((m) => m.connectionId === masterConnectionId)
      const inventoryTracked = isInventoryDisplayTracked({
        inventoryTracked: v.inventoryTracked,
        hasLocalLevel: v.levels.length > 0,
        mappedToMaster,
        afterLeadSource: !channelMode,
      })
      if (!inventoryTracked) {
        untracked += 1
        continue
      }
      productIds.add(v.productId)
      const summed = this.sumLevels(v.levels, channelMode, (wh) => bag.opts(wh, v.id))
      const onHand = summed.onHand
      const available = summed.available
      freeByVariant.set(v.id, Math.max(0, available))
      unitsOnHand += onHand
      const cost = v.costPrice != null ? Number(v.costPrice) : null
      if (onHand > 0) {
        if (cost != null && Number.isFinite(cost) && cost > 0) stockValue += cost * onHand
        else stockValueMissingCosts = true
      }
      if (available <= 0) outOfStock += 1
      else {
        inStock += 1
        if (available <= summed.reorderPoint) lowStock += 1
      }
    }
    const kitsByProduct = new Map<string, number[]>()
    for (const v of kits) {
      const n = kitAvailability(
        v.bundleComponents.map((c) => ({
          variantId: c.componentVariantId,
          qty: c.qty,
          available: freeByVariant.get(c.componentVariantId) ?? 0,
        })),
      ).kitsPossible
      const list = kitsByProduct.get(v.productId) ?? []
      list.push(n)
      kitsByProduct.set(v.productId, list)
    }
    let kitsPossible = 0
    for (const counts of kitsByProduct.values()) kitsPossible += maxKitPossible(counts)

    const awaitingStockOrders = await this.prisma.order.count({
      where: { tenantId, status: OrderStatus.AWAITING_STOCK },
    })

    return {
      unitsOnHand,
      stockValue: stockValueMissingCosts ? null : stockValue,
      stockValueMissingCosts,
      lowStock,
      outOfStock,
      inStock,
      trackedProducts: productIds.size,
      untracked,
      awaitingStockOrders,
      kits: kits.length,
      kitsPossible,
    }
  }

  async listTenantMovements(args: {
    tenantId: string
    type?: string
    /** Comma-separated MovementDisplayKind values. */
    kinds?: string
    q?: string
    from?: string
    to?: string
    actorUserId?: string
    warehouseId?: string
    categoryId?: string
    variantId?: string
    handoutId?: string
    page?: number
    pageSize?: number
  }) {
    const page = Math.max(1, args.page ?? 1)
    const pageSize = Math.min(200, Math.max(1, args.pageSize ?? 50))
    const q = args.q?.trim()
    const from = args.from ? new Date(args.from) : null
    const to = args.to ? new Date(args.to) : null
    const kinds = (args.kinds ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean) as MovementDisplayKind[]

    const empty = {
      items: [] as never[],
      total: 0,
      page,
      pageSize,
      balanceAfterAvailable: false,
      summary: { inbound: 0, outbound: 0, adjustments: 0 },
    }

    let variantIds: string[] | undefined
    if (q) {
      const matched = await this.prisma.variant.findMany({
        where: {
          tenantId: args.tenantId,
          OR: [
            { title: { contains: q, mode: 'insensitive' } },
            { sku: { contains: q, mode: 'insensitive' } },
            { product: { title: { contains: q, mode: 'insensitive' } } },
          ],
        },
        select: { id: true },
        take: 500,
      })
      variantIds = matched.map((v) => v.id)
      if (!variantIds.length) return empty
    }
    if (args.categoryId) {
      const inCategory = await this.prisma.variant.findMany({
        where: { tenantId: args.tenantId, product: { categoryId: args.categoryId } },
        select: { id: true },
        take: 5000,
      })
      const categoryIds = inCategory.map((v) => v.id)
      variantIds = variantIds
        ? variantIds.filter((id) => categoryIds.includes(id))
        : categoryIds
      if (!variantIds.length) return empty
    }
    if (args.variantId) {
      variantIds = variantIds
        ? variantIds.filter((id) => id === args.variantId)
        : [args.variantId]
      if (!variantIds.length) return empty
    }

    const kindWhere = kinds.length ? this.movementKindWhere(kinds) : null
    if (kinds.length && !kindWhere) return empty

    const where: Prisma.InventoryMovementWhereInput = {
      AND: [
        excludeOpeningOffsetMovementsWhere(),
        {
          tenantId: args.tenantId,
          ...(args.type ? { type: args.type as never } : {}),
          ...(kindWhere ? kindWhere : {}),
          ...(args.actorUserId ? { actorUserId: args.actorUserId } : {}),
          ...(args.warehouseId ? { warehouseId: args.warehouseId } : {}),
          ...(variantIds ? { variantId: { in: variantIds } } : {}),
          ...(args.handoutId ? { handoutId: args.handoutId } : {}),
          ...(from || to
            ? {
                createdAt: {
                  ...(from && !Number.isNaN(from.getTime()) ? { gte: from } : {}),
                  ...(to && !Number.isNaN(to.getTime()) ? { lte: to } : {}),
                },
              }
            : {}),
        },
      ],
    }

    const locSelect = {
      id: true,
      code: true,
      heldByUserId: true,
    } as const

    const bagEvents = await this.listBagReservationEvents({
      tenantId: args.tenantId,
      type: args.type,
      kinds,
      warehouseId: args.warehouseId,
      variantIds,
      actorUserId: args.actorUserId,
      handoutId: args.handoutId,
      from,
      to,
    })
    const mergeBags = bagEvents.length > 0
    const movementSkip = mergeBags ? 0 : (page - 1) * pageSize
    const movementTake = mergeBags ? page * pageSize : pageSize

    const [total, rows, summaryRows] = await Promise.all([
      this.prisma.inventoryMovement.count({ where }),
      this.prisma.inventoryMovement.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: movementSkip,
        take: movementTake,
        include: {
          warehouse: { select: { id: true, name: true, code: true } },
          locationFrom: { select: locSelect },
          locationTo: { select: locSelect },
          variant: {
            select: {
              id: true,
              title: true,
              sku: true,
              product: { select: { id: true, title: true, imageUrl: true } },
            },
          },
        },
      }),
      this.prisma.inventoryMovement.findMany({
        where,
        select: {
          type: true,
          qty: true,
          handoutId: true,
          locationFrom: { select: locSelect },
          locationTo: { select: locSelect },
        },
        take: 20_000,
      }),
    ])

    const actorIds = new Set<string>()
    const orderIds = new Set<string>()
    const handoutIds = new Set<string>()
    const holderIds = new Set<string>()
    for (const r of rows) {
      if (r.actorUserId) actorIds.add(r.actorUserId)
      if (r.orderId) orderIds.add(r.orderId)
      if (r.handoutId) handoutIds.add(r.handoutId)
      if (r.locationFrom?.heldByUserId) holderIds.add(r.locationFrom.heldByUserId)
      if (r.locationTo?.heldByUserId) holderIds.add(r.locationTo.heldByUserId)
    }
    for (const e of bagEvents) {
      if (e.orderId) orderIds.add(e.orderId)
    }
    const userIds = [...new Set([...actorIds, ...holderIds])]
    const [actors, orders, handouts] = await Promise.all([
      userIds.length
        ? this.prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, fullName: true, email: true },
          })
        : [],
      orderIds.size
        ? this.prisma.order.findMany({
            where: { id: { in: [...orderIds] }, tenantId: args.tenantId },
            select: { id: true, externalNumber: true },
          })
        : [],
      handoutIds.size
        ? this.prisma.wmsHandout.findMany({
            where: { id: { in: [...handoutIds] }, tenantId: args.tenantId },
            select: {
              id: true,
              workerUserId: true,
              openedAt: true,
              shiftDate: true,
            },
          })
        : [],
    ])
    const nameOf = (u: { fullName: string | null; email: string | null; id: string }) =>
      u.fullName || u.email || u.id
    const firstNameOf = (name: string) => {
      const part = name.trim().split(/\s+/)[0]
      return part || name
    }
    const actorMap = new Map(actors.map((a) => [a.id, nameOf(a)]))
    const orderMap = new Map(orders.map((o) => [o.id, o.externalNumber ?? o.id]))
    const handoutMap = new Map(handouts.map((h) => [h.id, h]))
    const missingWorkerIds = [
      ...new Set(
        handouts
          .map((h) => h.workerUserId)
          .filter((id): id is string => Boolean(id) && !actorMap.has(id)),
      ),
    ]
    if (missingWorkerIds.length) {
      const extra = await this.prisma.user.findMany({
        where: { id: { in: missingWorkerIds } },
        select: { id: true, fullName: true, email: true },
      })
      for (const u of extra) actorMap.set(u.id, nameOf(u))
    }

    const labelLoc = (
      loc: { id: string; code: string; heldByUserId: string | null } | null,
      warehouseName: string | null,
    ): {
      id: string
      code: string
      label: string
      heldByUserId: string | null
      heldByFirstName: string | null
      kind: 'preparer' | 'prepack' | 'staging' | 'warehouse' | 'bin'
    } | null => {
      if (!loc) return null
      if (loc.heldByUserId) {
        const n = actorMap.get(loc.heldByUserId)
        const first = n ? firstNameOf(n) : null
        return {
          id: loc.id,
          code: loc.code,
          label: first ? `Chez ${first}` : loc.code,
          heldByUserId: loc.heldByUserId,
          heldByFirstName: first,
          kind: 'preparer',
        }
      }
      if (loc.code === PREPACK_LOCATION_CODE) {
        return {
          id: loc.id,
          code: loc.code,
          label: 'Colis prêts',
          heldByUserId: null,
          heldByFirstName: null,
          kind: 'prepack',
        }
      }
      if (loc.code === STAGING_LOCATION_CODE) {
        return {
          id: loc.id,
          code: loc.code,
          label: 'Staging sortie',
          heldByUserId: null,
          heldByFirstName: null,
          kind: 'staging',
        }
      }
      if (loc.code === 'STOCK-GENERAL' || loc.code === 'RECV-IN') {
        return {
          id: loc.id,
          code: loc.code,
          label: warehouseName || loc.code,
          heldByUserId: null,
          heldByFirstName: null,
          kind: 'warehouse',
        }
      }
      return {
        id: loc.id,
        code: loc.code,
        label: loc.code,
        heldByUserId: null,
        heldByFirstName: null,
        kind: 'bin',
      }
    }

    let inbound = 0
    let outbound = 0
    let adjustments = 0
    for (const r of summaryRows) {
      const scopeQty = warehouseAvailableScopeDelta({
        type: r.type,
        qty: r.qty,
        locationFrom: r.locationFrom,
        locationTo: r.locationTo,
        handoutId: r.handoutId,
      })
      if (r.type === 'ADJUST' || r.type === 'DAMAGED') {
        adjustments += scopeQty
      } else if (scopeQty > 0) {
        inbound += scopeQty
      } else if (scopeQty < 0) {
        outbound += scopeQty
      }
    }

    const items = rows.map((r) => {
      const from = labelLoc(r.locationFrom, r.warehouse?.name ?? null)
      const to = labelLoc(r.locationTo, r.warehouse?.name ?? null)
      const scopeQty = warehouseAvailableScopeDelta({
        type: r.type,
        qty: r.qty,
        locationFrom: r.locationFrom,
        locationTo: r.locationTo,
        handoutId: r.handoutId,
      })
      const displayKind = classifyMovementDisplayKind({
        type: r.type,
        handoutId: r.handoutId,
        locationFrom: r.locationFrom,
        locationTo: r.locationTo,
        scopeQty,
      })
      const handout = r.handoutId ? handoutMap.get(r.handoutId) : null
      const handoutWorkerName = handout?.workerUserId
        ? actorMap.get(handout.workerUserId) ?? null
        : null
      // Short id for i18n « Dotation #{id} » — not a pre-localized string.
      const handoutRef = handout ? handout.id.slice(-4).toUpperCase() : null

      return {
        id: r.id,
        type: r.type,
        displayKind,
        qty: r.qty,
        scopeQty,
        reason: r.reason,
        reasonCode: r.reasonCode,
        reasonParams: r.reasonParams,
        createdAt: r.createdAt.toISOString(),
        orderId: r.orderId,
        orderRef: r.orderId ? orderMap.get(r.orderId) ?? null : null,
        handoutId: r.handoutId,
        handoutRef,
        handoutWorkerName,
        actorUserId: r.actorUserId,
        actorName: r.actorUserId ? actorMap.get(r.actorUserId) ?? null : null,
        // Hidden until balanceAfter migration is applied (do not approx).
        stockAfter: null as number | null,
        balanceAfter: null as number | null,
        warehouseId: r.warehouseId,
        warehouseName: r.warehouse?.name ?? null,
        warehouseCode: r.warehouse?.code ?? null,
        locationFrom: from,
        locationTo: to,
        variantId: r.variant.id,
        variantTitle: r.variant.title,
        sku: r.variant.sku,
        productId: r.variant.product.id,
        productTitle: r.variant.product.title,
        imageUrl: r.variant.product.imageUrl,
      }
    })

    const bagRows = bagEvents.map((e) => ({
      ...e,
      orderRef: e.orderId ? orderMap.get(e.orderId) ?? e.orderRef : e.orderRef,
    }))
    const merged = mergeBags
      ? [...items, ...bagRows].sort((a, b) => {
          const dt = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          return dt !== 0 ? dt : String(b.id).localeCompare(String(a.id))
        })
      : items
    const pageItems = mergeBags ? merged.slice((page - 1) * pageSize, page * pageSize) : merged

    return {
      items: pageItems,
      total: total + bagRows.length,
      page,
      pageSize,
      balanceAfterAvailable: false,
      summary: { inbound, outbound, adjustments },
    }
  }

  /** Ready-bag reserve / release events, shown next to shelf RESERVE / RELEASE rows. */
  private async listBagReservationEvents(args: {
    tenantId: string
    type?: string
    kinds: MovementDisplayKind[]
    warehouseId?: string
    variantIds?: string[]
    actorUserId?: string
    handoutId?: string
    from: Date | null
    to: Date | null
  }) {
    if (args.handoutId || args.actorUserId) return []
    if (args.type && args.type !== 'RESERVE' && args.type !== 'RELEASE') return []
    const wantReserve =
      (!args.kinds.length || args.kinds.includes('ORDER_RESERVATION')) && args.type !== 'RELEASE'
    const wantRelease =
      (!args.kinds.length || args.kinds.includes('ORDER_RELEASE')) && args.type !== 'RESERVE'
    if (!wantReserve && !wantRelease) return []

    const dateOr: Prisma.WmsPrepackAllocationWhereInput[] = []
    const reservedAt =
      args.from || args.to
        ? {
            ...(args.from && !Number.isNaN(args.from.getTime()) ? { gte: args.from } : {}),
            ...(args.to && !Number.isNaN(args.to.getTime()) ? { lte: args.to } : {}),
          }
        : undefined
    if (wantReserve) dateOr.push(reservedAt ? { reservedAt } : {})
    if (wantRelease) {
      dateOr.push({
        releasedAt: reservedAt ?? { not: null },
      })
    }

    const rows = await this.prisma.wmsPrepackAllocation.findMany({
      where: {
        tenantId: args.tenantId,
        ...(args.warehouseId ? { warehouseId: args.warehouseId } : {}),
        ...(args.variantIds
          ? { template: { lines: { some: { variantId: { in: args.variantIds } } } } }
          : {}),
        OR: dateOr,
      },
      orderBy: { reservedAt: 'desc' },
      take: 2000,
      include: {
        order: { select: { id: true, externalNumber: true, status: true } },
        template: {
          select: {
            id: true,
            name: true,
            lines: {
              take: 1,
              select: {
                variantId: true,
                variant: {
                  select: {
                    id: true,
                    title: true,
                    sku: true,
                    product: { select: { id: true, title: true, imageUrl: true } },
                  },
                },
              },
            },
          },
        },
      },
    })

    const inRange = (d: Date | null) => {
      if (!d) return false
      if (args.from && !Number.isNaN(args.from.getTime()) && d < args.from) return false
      if (args.to && !Number.isNaN(args.to.getTime()) && d > args.to) return false
      return true
    }

    const warehouseIds = [...new Set(rows.map((r) => r.warehouseId))]
    const warehouses = warehouseIds.length
      ? await this.prisma.warehouse.findMany({
          where: { id: { in: warehouseIds }, tenantId: args.tenantId },
          select: { id: true, name: true, code: true },
        })
      : []
    const warehouseMap = new Map(warehouses.map((w) => [w.id, w]))

    const out: Array<{
      id: string
      type: 'RESERVE' | 'RELEASE'
      displayKind: MovementDisplayKind
      qty: number
      scopeQty: number
      reason: string | null
      reasonCode: string | null
      reasonParams: null
      createdAt: string
      orderId: string | null
      orderRef: string | null
      handoutId: null
      handoutRef: null
      handoutWorkerName: null
      actorUserId: null
      actorName: null
      stockAfter: null
      balanceAfter: null
      warehouseId: string
      warehouseName: string | null
      warehouseCode: string | null
      locationFrom: null
      locationTo: null
      variantId: string
      variantTitle: string
      sku: string | null
      productId: string
      productTitle: string
      imageUrl: string | null
    }> = []

    for (const r of rows) {
      const line = r.template.lines[0]
      const variant = line?.variant
      if (!variant) continue
      const base = {
        scopeQty: 0,
        reasonParams: null as null,
        orderId: r.orderId,
        orderRef: r.order.externalNumber ?? r.order.id,
        handoutId: null as null,
        handoutRef: null as null,
        handoutWorkerName: null as null,
        actorUserId: null as null,
        actorName: null as null,
        stockAfter: null as null,
        balanceAfter: null as null,
        warehouseId: r.warehouseId,
        warehouseName: warehouseMap.get(r.warehouseId)?.name ?? null,
        warehouseCode: warehouseMap.get(r.warehouseId)?.code ?? null,
        locationFrom: null as null,
        locationTo: null as null,
        variantId: variant.id,
        variantTitle: variant.title,
        sku: variant.sku,
        productId: variant.product.id,
        productTitle: r.template.name || variant.product.title,
        imageUrl: variant.product.imageUrl,
      }
      if (wantReserve && inRange(r.reservedAt)) {
        out.push({
          ...base,
          id: `bag-res-${r.id}`,
          type: 'RESERVE',
          displayKind: 'ORDER_RESERVATION',
          qty: -1,
          reason: null,
          reasonCode: null,
          createdAt: r.reservedAt.toISOString(),
        })
      }
      if (wantRelease && r.releasedAt && inRange(r.releasedAt)) {
        const cancelled = r.order.status === 'CANCELLED'
        const reason = storedReason(cancelled ? 'releaseCancel' : 'releaseEdit')
        out.push({
          ...base,
          id: `bag-rel-${r.id}`,
          type: 'RELEASE',
          displayKind: 'ORDER_RELEASE',
          qty: 1,
          reason: reason.reason,
          reasonCode: reason.reasonCode,
          createdAt: r.releasedAt.toISOString(),
        })
      }
    }
    return out
  }

  /** Prisma where fragment for UI display kinds (approximate; refined client-side if needed). */
  private movementKindWhere(
    kinds: MovementDisplayKind[],
  ): Prisma.InventoryMovementWhereInput | null {
    const or: Prisma.InventoryMovementWhereInput[] = []
    const prepackCodes = [PREPACK_LOCATION_CODE, STAGING_LOCATION_CODE]
    for (const k of kinds) {
      switch (k) {
        case 'RECEIVE_SUPPLIER':
          or.push({ type: 'RECEIVE' })
          break
        case 'SHIP_SALE':
          or.push({ type: 'SHIP' })
          break
        case 'INTERNAL_RELEASE':
          or.push({ type: 'INTERNAL_RELEASE' })
          break
        case 'RETURN_CUSTOMER':
          or.push({ type: 'RETURN_IN' })
          break
        case 'INTERNAL_RETURN':
          or.push({ type: 'INTERNAL_RETURN' })
          break
        case 'ADJUST':
          or.push({ type: 'ADJUST' })
          break
        case 'DAMAGE_LOSS':
          or.push({ type: 'DAMAGED' })
          or.push({
            type: 'ADJUST',
            handoutId: { not: null },
            locationFrom: { heldByUserId: { not: null } },
            locationToId: null,
          })
          break
        case 'HANDOUT_OUT':
          or.push({
            type: 'MOVE',
            handoutId: { not: null },
            locationTo: { heldByUserId: { not: null } },
          })
          break
        case 'HANDOUT_RETURN':
          or.push({
            type: 'MOVE',
            handoutId: { not: null },
            locationFrom: { heldByUserId: { not: null } },
            locationTo: { heldByUserId: null, code: { notIn: prepackCodes } },
          })
          break
        case 'PREPACK':
          or.push({
            type: { in: ['MOVE', 'PICK', 'PUTAWAY'] },
            OR: [
              { locationTo: { code: { in: prepackCodes } } },
              { locationFrom: { code: { in: prepackCodes } } },
            ],
          })
          break
        case 'INTERNAL_TRANSFER':
          or.push({
            type: { in: ['MOVE', 'PICK', 'PUTAWAY', 'TRANSFER', 'TRANSFER_IN', 'TRANSFER_OUT'] },
            handoutId: null,
            locationFrom: { heldByUserId: null, code: { notIn: prepackCodes } },
            locationTo: { heldByUserId: null, code: { notIn: prepackCodes } },
          })
          or.push({
            type: 'MOVE',
            handoutId: { not: null },
            OR: [
              { locationTo: { heldByUserId: { not: null } } },
              {
                locationFrom: { heldByUserId: { not: null } },
                locationTo: { heldByUserId: null, code: { notIn: prepackCodes } },
              },
            ],
          })
          break
        case 'ORDER_RESERVATION':
          or.push({ type: 'RESERVE' })
          break
        case 'ORDER_RELEASE':
          or.push({ type: 'RELEASE' })
          break
        case 'OTHER':
          or.push({
            type: {
              notIn: [
                'RECEIVE',
                'SHIP',
                'RETURN_IN',
                'DAMAGED',
                'ADJUST',
                'RESERVE',
                'RELEASE',
                'MOVE',
                'PICK',
                'PUTAWAY',
                'TRANSFER',
                'TRANSFER_IN',
                'TRANSFER_OUT',
                'INTERNAL_RELEASE',
                'INTERNAL_RETURN',
              ],
            },
          })
          break
        default:
          break
      }
    }
    if (!or.length) return null
    return { OR: or }
  }

  /**
   * Produits à lier = mappings canal sans variante + lignes commande UNMAPPED/CUSTOM groupées.
   */
  async listUnmapped(tenantId: string) {
    const mappings = await this.prisma.productMapping.findMany({
      where: {
        connection: { tenantId },
        active: true,
        variantId: null,
      },
      include: {
        connection: { select: { id: true, name: true, provider: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 200,
    })

    const orders = await this.prisma.order.findMany({
      where: { tenantId },
      select: { id: true, connectionId: true, lines: true, externalNumber: true },
      take: 2000,
      orderBy: { createdAt: 'desc' },
    })

    type Group = {
      key: string
      kind: 'order_line' | 'custom'
      externalVariantId: string | null
      sku: string | null
      title: string
      connectionId: string | null
      orderCount: number
      orderIds: string[]
      mappingId: string | null
    }
    const groups = new Map<string, Group>()

    for (const o of orders) {
      const lines = (Array.isArray(o.lines) ? o.lines : []) as StoredOrderLine[]
      for (const line of lines) {
        const isCustom = line.lineType === 'CUSTOM' || line.mappingStatus === 'CUSTOM'
        const unmapped =
          isCustom || line.mappingStatus === 'UNMAPPED' || !line.variantId
        if (!unmapped) continue
        const key = [
          isCustom ? 'custom' : 'unmap',
          o.connectionId ?? 'manual',
          line.externalVariantId ?? '',
          line.sku ?? '',
          line.title,
        ].join('|')
        const prev = groups.get(key)
        if (prev) {
          prev.orderCount++
          if (prev.orderIds.length < 20) prev.orderIds.push(o.id)
        } else {
          const mapping = line.externalVariantId
            ? mappings.find(
                (m) =>
                  m.connectionId === o.connectionId &&
                  m.externalVariantId === line.externalVariantId,
              )
            : undefined
          groups.set(key, {
            key,
            kind: isCustom ? 'custom' : 'order_line',
            externalVariantId: line.externalVariantId ?? null,
            sku: line.sku ?? null,
            title: line.title,
            connectionId: o.connectionId,
            orderCount: 1,
            orderIds: [o.id],
            mappingId: mapping?.id ?? null,
          })
        }
      }
    }

    return {
      mappings,
      orderLineGroups: [...groups.values()].sort((a, b) => b.orderCount - a.orderCount).slice(0, 200),
    }
  }

  async mapToVariant(args: {
    tenantId: string
    mappingId: string
    variantId: string
    role?: MembershipRole
  }) {
    if (args.role === MembershipRole.AGENT) {
      throw new ForbiddenException(apiMessage('inventory.agentsCannotLink'))
    }
    const mapping = await this.prisma.productMapping.findFirst({
      where: { id: args.mappingId, connection: { tenantId: args.tenantId } },
    })
    if (!mapping) throw new NotFoundException(apiMessage('inventory.mappingNotFound'))
    const variant = await this.prisma.variant.findFirst({
      where: { id: args.variantId, tenantId: args.tenantId },
    })
    if (!variant) throw new NotFoundException(apiMessage('inventory.variantNotFound'))
    const updated = await this.prisma.productMapping.update({
      where: { id: mapping.id },
      data: {
        variantId: variant.id,
        active: true,
        // Re-linked by hand: a multiplier confirmed for the previous item no longer applies.
        ...(mapping.variantId !== variant.id ? { unitsPerItem: 1, unitsPerItemIgnoredAt: null } : {}),
      },
    })
    if (this.backfill) {
      await this.backfill.backfillOrderLineMappings(args.tenantId, {
        dryRun: false,
        reconcileReservations: true,
      })
    }
    return updated
  }

  /** Lie un groupe de lignes commande (éventuellement sans ProductMapping). */
  async linkOrderLineGroup(args: {
    tenantId: string
    variantId: string
    connectionId?: string | null
    externalVariantId?: string | null
    sku?: string | null
    title?: string | null
    role?: MembershipRole
  }) {
    if (args.role === MembershipRole.AGENT) {
      throw new ForbiddenException(apiMessage('inventory.agentsCannotLink'))
    }
    const variant = await this.prisma.variant.findFirst({
      where: { id: args.variantId, tenantId: args.tenantId },
    })
    if (!variant) throw new NotFoundException(apiMessage('inventory.variantNotFound'))

    if (args.connectionId && args.externalVariantId) {
      await this.prisma.productMapping.upsert({
        where: {
          connectionId_externalVariantId: {
            connectionId: args.connectionId,
            externalVariantId: args.externalVariantId,
          },
        },
        create: {
          connectionId: args.connectionId,
          externalVariantId: args.externalVariantId,
          externalSku: args.sku ?? null,
          sku: args.sku ?? null,
          variantId: variant.id,
          active: true,
        },
        update: { variantId: variant.id, active: true, externalSku: args.sku ?? undefined, unitsPerItem: 1, unitsPerItemIgnoredAt: null },
      })
    }

    if (this.backfill) {
      return this.backfill.backfillOrderLineMappings(args.tenantId, {
        dryRun: false,
        reconcileReservations: true,
      })
    }
    return { ok: true }
  }

  async searchVariants(
    tenantId: string,
    q: string,
    /** stockable: stock screens (receiving, handouts, counts) never list quantity offers. */
    opts?: { warehouseId?: string; includeNonPhysical?: boolean; stockable?: boolean },
  ) {
    const needle = q.trim()
    // Handout / stockable searches scoped to one warehouse: only load that warehouse's levels
    // (cuts a large include and removes the follow-up shelf query).
    const levelInclude = {
      where: {
        warehouse: { archivedAt: null },
        ...(opts?.warehouseId ? { warehouseId: opts.warehouseId } : {}),
      },
      include: { warehouse: { select: { id: true, name: true } }, ...LEVEL_LOCATION_SELECT },
    } as const
    const variantInclude = {
      product: { select: { id: true, title: true, imageUrl: true } },
      levels: levelInclude,
    } as const
    const baseWhere = {
      tenantId,
      // Stock screens: quantity offers and kits have no stock of their own.
      ...(opts?.stockable ? { ...NOT_QUANTITY_OFFER, isBundle: false, kitPendingShopify: false } : {}),
      requiresShipping: opts?.includeNonPhysical ? undefined : true,
    }

    // Settings (short TTL cache) + one variant search. Stockable handouts use shelfStock from
    // levels — skip bag-engaged (another RT) on that path.
    const invSettings = await loadSearchInvSettings(this.prisma, tenantId)
    const channelMode = invSettings?.stockSourceMode === StockSourceMode.CHANNEL
    const [bag, found] = await Promise.all([
      loadBagEngaged(this.prisma, tenantId, invSettings?.reservationMode ?? null),
      this.prisma.variant.findMany({
        where: {
          ...baseWhere,
          OR: [
            { sku: { equals: needle, mode: 'insensitive' } },
            { barcode: { equals: needle, mode: 'insensitive' } },
            { sku: { contains: needle, mode: 'insensitive' } },
            { barcode: { contains: needle, mode: 'insensitive' } },
            { title: { contains: needle, mode: 'insensitive' } },
            { product: { title: { contains: needle, mode: 'insensitive' } } },
          ],
        },
        take: 40,
        include: variantInclude,
      }),
    ])
    const exactIds = new Set(
      found
        .filter(
          (v) =>
            v.sku?.toLowerCase() === needle.toLowerCase() ||
            v.barcode?.toLowerCase() === needle.toLowerCase(),
        )
        .map((v) => v.id),
    )
    const rows = [
      ...found.filter((v) => exactIds.has(v.id)),
      ...found.filter((v) => !exactIds.has(v.id)),
    ].slice(0, 30)

    const offerVariantIds = opts?.stockable ? [] : rows.filter((r) => r.isQuantityOffer).map((r) => r.id)
    const plainIds = rows.filter((r) => !r.isQuantityOffer && !r.isBundle).map((r) => r.id)
    const baseIds = rows.filter((r) => !r.isQuantityOffer).map((r) => r.id)

    // Stockable (handouts): formats from offerSizesOf only — skip legacy quantity-offer join.
    // Cart search: offerInfo + pack options from quantity-offer variants in parallel.
    const [offerInfo, offersOfBases, formatsOf] = await Promise.all([
      offerVariantIds.length ? loadOfferInfo(this.prisma, offerVariantIds) : Promise.resolve(new Map()),
      opts?.stockable
        ? Promise.resolve([] as Array<{ offerVariantId: string; baseVariantId: string; qty: number }>)
        : loadOffersOfBases(this.prisma, baseIds),
      opts?.stockable && this.offers && plainIds.length
        ? this.offers.formatSizesOf(tenantId, plainIds)
        : Promise.resolve(null),
    ])
    const baseTitles =
      offerInfo.size > 0
        ? await this.externalBaseTitles([...offerInfo.values()].map((o) => o.baseVariantId))
        : new Map<string, { productId: string; productTitle: string }>()

    // Shelf stock for handouts: derive from levels already loaded (no second inventoryLevel query).
    const shelfOf = new Map<string, number>()
    if (opts?.stockable && opts.warehouseId) {
      for (const v of rows) {
        if (v.isQuantityOffer || v.isBundle) continue
        const pos = this.sumLevels(v.levels, channelMode, (wh) => bag.opts(wh, v.id))
        const scoped = pos.byWarehouse.find((w) => w.warehouseId === opts.warehouseId)
        shelfOf.set(v.id, Math.max(0, scoped?.available ?? 0))
      }
    }
    const packOptionsOf = (variantId: string) => {
      if (formatsOf) {
        return (formatsOf.get(variantId) ?? []).filter((n) => n > 1)
      }
      return [...new Set(offersOfBases.filter((o) => o.baseVariantId === variantId && o.qty > 1).map((o) => o.qty))].sort(
        (a, b) => a - b,
      )
    }
    return rows.map((v) => {
      const offer = offerInfo.get(v.id)
      const summed = offer ? null : this.sumLevels(v.levels, channelMode, (wh) => bag.opts(wh, v.id))
      const byWarehouse = (summed?.byWarehouse ?? []).map((w) => ({
        warehouseId: w.warehouseId,
        warehouseName: w.warehouseName,
        onHand: w.onHand,
        reserved: w.reserved,
        available: w.available,
      }))
      const scoped = opts?.warehouseId
        ? byWarehouse.filter((w) => w.warehouseId === opts.warehouseId)
        : byWarehouse
      const available = offer ? null : scoped.reduce((s, w) => s + w.available, 0)
      return {
        id: v.id,
        title: v.title,
        sku: v.sku,
        barcode: v.barcode,
        imageUrl: v.imageUrl ?? v.product.imageUrl,
        /** Prix de vente catalogue (ajout de ligne au panier en confirmation). */
        price: Number(v.price ?? 0),
        available,
        byWarehouse,
        exactMatch: exactIds.has(v.id),
        isBundle: v.isBundle,
        isQuantityOffer: v.isQuantityOffer,
        packOptions: packOptionsOf(v.id),
        ...(formatsOf && !v.isBundle ? { formats: formatsOf.get(v.id) ?? [] } : {}),
        ...(opts?.stockable && opts.warehouseId && !v.isBundle ? { shelfStock: shelfOf.get(v.id) ?? 0 } : {}),
        offer: offer
          ? {
              baseVariantId: offer.baseVariantId,
              qty: offer.qty,
              baseProductId: baseTitles.get(offer.baseVariantId)?.productId ?? v.product.id,
              baseProductTitle: baseTitles.get(offer.baseVariantId)?.productTitle ?? v.product.title,
            }
          : null,
        product: {
          id: v.product.id,
          title: v.product.title,
          imageUrl: v.product.imageUrl,
        },
      }
    })
  }

  async setBundleComponents(args: {
    tenantId: string
    bundleVariantId: string
    components: Array<{ componentVariantId: string; qty: number; free?: boolean }>
    /** Shopify catalog sync owns the composition (read-only in the Kits UI). */
    source?: 'MANUAL' | 'SHOPIFY'
    /** Skip the Shopify read-only guard (used by catalog sync). */
    allowShopifyOverwrite?: boolean
  }) {
    const bundle = await this.prisma.variant.findFirst({
      where: { id: args.bundleVariantId, tenantId: args.tenantId },
      select: {
        id: true,
        isQuantityOffer: true,
        kitSource: true,
        product: { select: { id: true, title: true } },
      },
    })
    if (!bundle) throw new NotFoundException(apiMessage('inventory.variantNotFound'))
    // A quantity offer is configured through its own endpoint (base + N), never as a free-form kit.
    if (bundle.isQuantityOffer) throw new BadRequestException(apiMessage('inventory.offerEditViaOffers'))

    const synced = bundle.kitSource === 'SHOPIFY'
    if (synced && args.source !== 'SHOPIFY' && !args.allowShopifyOverwrite) {
      throw new BadRequestException(apiMessage('inventory.bundleSyncedReadonly'))
    }

    for (const c of args.components) {
      if (!c.componentVariantId) {
        throw new BadRequestException(apiMessage('common.required', { field: 'componentVariantId' }))
      }
      if (!Number.isFinite(c.qty) || Math.floor(c.qty) < 1) {
        throw new BadRequestException(apiMessage('inventory.bundleZeroQty'))
      }
    }
    const merged = new Map<string, { componentVariantId: string; qty: number; free: boolean }>()
    for (const c of args.components) {
      const prev = merged.get(c.componentVariantId)
      merged.set(c.componentVariantId, {
        componentVariantId: c.componentVariantId,
        qty: Math.floor(c.qty) + (prev?.qty ?? 0),
        free: Boolean(c.free) || Boolean(prev?.free),
      })
    }
    const cleaned = [...merged.values()]

    for (const c of cleaned) {
      if (c.componentVariantId === args.bundleVariantId) {
        throw new BadRequestException(apiMessage('inventory.bundleSelf'))
      }
      const comp = await this.prisma.variant.findFirst({
        where: { id: c.componentVariantId, tenantId: args.tenantId },
        select: {
          id: true,
          title: true,
          isBundle: true,
          isQuantityOffer: true,
          productId: true,
          product: { select: { title: true } },
        },
      })
      if (!comp) throw new NotFoundException(apiMessage('inventory.componentNotFound', { id: c.componentVariantId }))
      if (comp.isQuantityOffer) {
        throw new BadRequestException(apiMessage('inventory.offerHasNoStock', { title: comp.title || comp.id }))
      }
      // Kit cannot nest another commercial kit (quantity offers already blocked above).
      if (comp.isBundle) {
        throw new BadRequestException(
          apiMessage('inventory.bundleNested', { title: comp.title || comp.product.title || comp.id }),
        )
      }
    }

    const kitSource =
      args.source === 'SHOPIFY' && cleaned.length
        ? 'SHOPIFY'
        : cleaned.length
          ? 'MANUAL'
          : 'NONE'

    await this.prisma.$transaction(async (tx) => {
      await tx.bundleComponent.deleteMany({ where: { bundleVariantId: args.bundleVariantId } })
      if (cleaned.length) {
        await tx.bundleComponent.createMany({
          data: cleaned.map((c) => ({
            bundleVariantId: args.bundleVariantId,
            componentVariantId: c.componentVariantId,
            qty: c.qty,
          })),
        })
        await writeBundleFreeFlags(tx, args.bundleVariantId, cleaned)
      }
      await tx.variant.update({
        where: { id: args.bundleVariantId },
        data: {
          isBundle: cleaned.length > 0,
          // Parent kit has no own shelf stock — components do.
          ...(cleaned.length ? { inventoryTracked: false } : {}),
          kitSource,
          kitPendingShopify: false,
          ...(cleaned.length ? { kitIgnoredAt: null } : {}),
        },
      })
    })

    if (this.prepack) {
      await this.prepack.upsertTemplateForBundle(args.tenantId, args.bundleVariantId)
    }

    return this.prisma.variant.findUnique({
      where: { id: args.bundleVariantId },
      include: {
        bundleComponents: {
          include: {
            componentVariant: { select: { id: true, title: true, sku: true } },
          },
        },
      },
    })
  }
}
