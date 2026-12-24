import { forwardRef, Inject, Injectable, Logger, Optional } from '@nestjs/common'
import {
  Prisma,
  ProductStatus,
  type AppConnection,
  type ProductMapping,
  type Variant,
} from '@prisma/client'

import { ConnectionsService } from '../apps/core/connections.service'
import { storedReason } from '../common/stored-reason'
import { PrismaService } from '../prisma/prisma.service'
import { mapChannelProductStatus, type CatalogVariantInput } from './inventory.types'
import { writeShopifyContinueForVariant } from './sell-without-stock'
import { applyUnitsPerItem, normalizeUnitsPerItem } from './mapping-units'
import { normalizeShopifyGidOrId } from './shopify-id'
import { StockService } from './stock.service'
import { WarehouseService } from './warehouse.service'
import { brandListingTitle, normalizeCatalogTitle } from './brand-listing.util'
import {
  excludeKitMarkerBarcodes,
  isKitMarkerBarcode,
} from './kit-shopify-marker'
import { ProductsService } from './products.service'
import { kitComponentDisplayTitle } from './kit-component-title'
import { KitCandidatesService } from './kit-candidates.service'

type Db = Prisma.TransactionClient | PrismaService

type WorkspaceMatch =
  | { kind: 'none' }
  | { kind: 'unique'; variantId: string; productId: string; by: 'sku' | 'barcode' | null }
  | { kind: 'ambiguous'; candidateIds: string[] }

export type CatalogUpsertResult = {
  /** null = several workspace articles match: the mapping waits in « À lier ». */
  variant: Variant | null
  mapping: ProductMapping
  stockImported: boolean
  /** Set when the channel variant just joined an existing workspace article (another store, manual, POS). */
  linkedBy: 'sku' | 'barcode' | null
  needsLink: boolean
}

@Injectable()
export class CatalogSyncService {
  private readonly logger = new Logger(CatalogSyncService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly connections: ConnectionsService,
    private readonly warehouses: WarehouseService,
    @Inject(forwardRef(() => StockService))
    private readonly stock: StockService,
    @Optional()
    @Inject(forwardRef(() => ProductsService))
    private readonly products?: ProductsService,
    @Optional()
    @Inject(forwardRef(() => KitCandidatesService))
    private readonly kitCandidates?: KitCandidatesService,
  ) {}

  /**
   * Apply Shopify native bundle components onto an ERP variant (kit).
   * Unresolved channel component ids are skipped until a later sync maps them.
   */
  async applyShopifyBundleComponents(args: {
    tenantId: string
    connectionId: string
    erpVariantId: string
    components: Array<{ externalVariantId: string; qty: number }>
    requiresComponents?: boolean
  }): Promise<{ applied: number; pending: number }> {
    if (!this.products) return { applied: 0, pending: args.components.length }
    const wantsBundle = Boolean(args.requiresComponents) || args.components.length > 0
    if (!wantsBundle) {
      // Channel no longer declares a bundle: clear only if we previously marked it Shopify-synced.
      const existing = await this.prisma.variant.findFirst({
        where: {
          id: args.erpVariantId,
          tenantId: args.tenantId,
          isBundle: true,
          isQuantityOffer: false,
          kitSource: 'SHOPIFY',
        },
        select: { id: true },
      })
      if (existing) {
        await this.products.setBundleComponents({
          tenantId: args.tenantId,
          bundleVariantId: args.erpVariantId,
          components: [],
          source: 'SHOPIFY',
          allowShopifyOverwrite: true,
        })
      }
      return { applied: 0, pending: 0 }
    }

    const resolved: Array<{ componentVariantId: string; qty: number }> = []
    let pending = 0
    for (const c of args.components) {
      const ext = normalizeShopifyGidOrId(c.externalVariantId)
      if (!ext || c.qty <= 0) continue
      const map = await this.prisma.productMapping.findUnique({
        where: {
          connectionId_externalVariantId: { connectionId: args.connectionId, externalVariantId: ext },
        },
        select: { variantId: true, active: true },
      })
      if (!map?.variantId || !map.active) {
        pending += 1
        continue
      }
      if (map.variantId === args.erpVariantId) continue
      resolved.push({ componentVariantId: map.variantId, qty: Math.floor(c.qty) })
    }

    if (!resolved.length && (pending > 0 || Boolean(args.requiresComponents))) {
      // Native Shopify kit whose components are not mapped yet → « À définir ».
      await this.kitCandidates?.markShopifyPending(args.tenantId, args.erpVariantId)
      return { applied: 0, pending: Math.max(pending, 1) }
    }

    try {
      await this.products.setBundleComponents({
        tenantId: args.tenantId,
        bundleVariantId: args.erpVariantId,
        components: resolved,
        source: 'SHOPIFY',
        allowShopifyOverwrite: true,
      })
      await this.kitCandidates?.clearShopifyPending(args.tenantId, args.erpVariantId)
    } catch (err) {
      this.logger.warn(
        `Shopify kit sync ${args.erpVariantId}: ${err instanceof Error ? err.message : String(err)}`,
      )
      await this.kitCandidates?.markShopifyPending(args.tenantId, args.erpVariantId)
      return { applied: 0, pending: pending + resolved.length }
    }
    return { applied: resolved.length, pending }
  }

  /**
   * Upsert catalogue depuis un canal.
   * Product : ChannelProduct (connectionId, externalProductId) — unique DB.
   * Variant : ProductMapping (connectionId, externalVariantId) — unique DB.
   */
  async upsertCatalogVariant(args: {
    tenantId: string
    connectionId: string
    input: CatalogVariantInput
    importChannelStock?: boolean
    db?: Prisma.TransactionClient
  }): Promise<CatalogUpsertResult> {
    const db = args.db ?? this.prisma
    const { tenantId, connectionId, input } = args
    const sku = input.sku?.trim() || null
    const externalVariantId = normalizeShopifyGidOrId(input.externalVariantId)
    const externalProductId = normalizeShopifyGidOrId(input.externalProductId)
    if (!externalVariantId) {
      throw new Error('externalVariantId requis')
    }

    const existingMap = await db.productMapping.findUnique({
      where: {
        connectionId_externalVariantId: { connectionId, externalVariantId },
      },
      include: { variant: true },
    })

    // A channel variant is first attached by its id (mapping above). A NEW one (or one still « À lier ») from
    // another store joins the existing article ONLY when the SKU matches (case-insensitive): one physical
    // article, one stock, several BrandListings. Same title / barcode but different SKUs → « À lier »
    // (manual merge), never automatic. Several SKU candidates → « À lier ». Inside one store a shared SKU
    // stays a hint only (« Conflits SKU » / « Offres de quantité »).
    if (!existingMap?.variant) {
      const match = await this.findWorkspaceMatch(
        db,
        tenantId,
        connectionId,
        sku,
        input.barcode ?? null,
        input.productTitle,
        input.variantTitle,
      )
      if (match.kind !== 'none') {
        return this.attachToWorkspaceArticle({
          db,
          tenantId,
          connectionId,
          externalVariantId,
          externalProductId,
          input,
          sku,
          match,
        })
      }
    } else {
      // Article sold by another store too: it is the workspace's, no store overwrites its title, price, SKU
      // or stock on re-sync; this store only refreshes its mapping and its listing.
      const sharedWith = await db.productMapping.findFirst({
        where: { variantId: existingMap.variant.id, active: true, connectionId: { not: connectionId } },
        select: { id: true },
      })
      if (sharedWith) {
        return this.attachToWorkspaceArticle({
          db,
          tenantId,
          connectionId,
          externalVariantId,
          externalProductId,
          input,
          sku,
          match: {
            kind: 'unique',
            variantId: existingMap.variant.id,
            productId: existingMap.variant.productId,
            by: null,
          },
          skipListing: (existingMap.unitsPerItem ?? 1) > 1,
        })
      }
    }

    const productId = externalProductId
      ? await this.ensureChannelProduct({
          db,
          tenantId,
          connectionId,
          externalProductId,
          input,
        })
      : await this.createStandaloneProduct(db, tenantId, input)

    let variant = existingMap?.variant ?? null
    // « 2 pièces » confirmé : cette variante canal ne décrit pas l’article ERP (titre, prix, stock du canal ≠ 1 unité).
    const multiplied = Boolean(existingMap?.variant && (existingMap.unitsPerItem ?? 1) > 1)

    const tracked = input.inventoryTracked !== false
    // Une carte cadeau reste non physique même si le canal la déclare expédiable.
    const giftCardTitle = /gift card|carte[- ]cadeau/i.test(input.productTitle)
    const requiresShipping = input.requiresShipping !== false && !giftCardTitle

    const costPrice =
      input.costPrice != null && Number.isFinite(input.costPrice) ? input.costPrice : null

    if (!variant) {
      variant = await db.variant.create({
        data: {
          tenantId,
          productId,
          sku,
          title: input.variantTitle || 'Default',
          barcode: input.barcode ?? null,
          price: input.price,
          costPrice,
          imageUrl: input.imageUrl ?? input.productImageUrl ?? null,
          weightGrams: input.weightGrams ?? null,
          inventoryTracked: tracked,
          requiresShipping,
        },
      })
    } else if (!multiplied) {
      // The channel SKU wins only when the channel changed it since the last sync: a SKU the merchant fixed
      // here (« Conflits SKU › Articles différents ») must not be overwritten by the unchanged duplicate.
      const channelChanged = !existingMap || (existingMap.externalSku?.trim() || null) !== sku
      const nextSku = sku == null ? variant.sku : channelChanged || !variant.sku ? sku : variant.sku
      await db.variant.update({
        where: { id: variant.id },
        data: {
          productId,
          title: input.variantTitle || variant.title,
          barcode: input.barcode ?? variant.barcode,
          price: input.price,
          ...(costPrice != null ? { costPrice } : {}),
          imageUrl: input.imageUrl ?? variant.imageUrl,
          weightGrams: input.weightGrams ?? variant.weightGrams,
          sku: nextSku,
          inventoryTracked: tracked,
          requiresShipping,
        },
      })
      variant = { ...variant, productId }
    }

    if (input.inventoryPolicy === 'CONTINUE' || input.inventoryPolicy === 'DENY') {
      await this.persistShopifyContinue(db, tenantId, variant.id, input.inventoryPolicy === 'CONTINUE')
    }

    await db.product.update({
      where: { id: productId },
      data: {
        title: input.productTitle || undefined,
        description: input.description ?? undefined,
        imageUrl: input.productImageUrl ?? undefined,
        status: mapChannelProductStatus(input.productStatus),
      },
    })

    const channelTitle = input.variantTitle?.trim() || null
    const channelPrice =
      input.price != null && Number.isFinite(Number(input.price)) ? Number(input.price) : null
    const mapping = await db.productMapping.upsert({
      where: {
        connectionId_externalVariantId: { connectionId, externalVariantId },
      },
      create: {
        connectionId,
        externalProductId: externalProductId || null,
        externalVariantId,
        externalSku: sku,
        sku,
        inventoryItemId: input.inventoryItemId
          ? normalizeShopifyGidOrId(input.inventoryItemId)
          : null,
        variantId: variant.id,
        active: true,
        externalVariantTitle: channelTitle,
        externalPrice: channelPrice,
      },
      update: {
        externalProductId: externalProductId || null,
        externalSku: sku,
        sku,
        inventoryItemId: input.inventoryItemId
          ? normalizeShopifyGidOrId(input.inventoryItemId)
          : null,
        variantId: variant.id,
        active: true,
        externalVariantTitle: channelTitle,
        externalPrice: channelPrice,
        // The mapping now points at a variant that is not the one the multiplier was confirmed for.
        ...(existingMap && existingMap.variantId !== variant.id ? { unitsPerItem: 1, unitsPerItemIgnoredAt: null } : {}),
      },
    })

    let stockImported = false
    // A multiplied channel variant ("2 pièces") never sets the stock of the ERP item: only the base variant does.
    if (args.importChannelStock && !multiplied) {
      stockImported = await this.applyChannelStockImport({
        db,
        tenantId,
        variantId: variant.id,
        tracked,
        channelOnHand: input.channelOnHand,
      })
    }

    // Commercial presentation for the connection's marque (shared physical stock).
    const channel = await db.salesChannel.findFirst({
      where: { connectionId, tenantId },
      select: { boutiqueId: true },
    })
    if (channel?.boutiqueId && !multiplied) {
      const listingTitle = brandListingTitle(input.productTitle, input.variantTitle)
      const listingImage = input.imageUrl ?? input.productImageUrl ?? null
      await db.brandListing.upsert({
        where: {
          boutiqueId_variantId: { boutiqueId: channel.boutiqueId, variantId: variant.id },
        },
        create: {
          tenantId,
          boutiqueId: channel.boutiqueId,
          variantId: variant.id,
          title: listingTitle,
          price: input.price,
          imageUrl: listingImage,
        },
        update: {
          title: listingTitle,
          price: input.price,
          ...(listingImage ? { imageUrl: listingImage } : {}),
        },
      })
    }

    return { variant, mapping, stockImported, linkedBy: null, needsLink: false }
  }

  /**
   * Same SKU (case-insensitive) → unique attach. Title / barcode soft matches with a different (or
   * missing) SKU → « À lier » only. Never auto-merge on title/barcode alone.
   */
  private async findWorkspaceMatch(
    db: Db,
    tenantId: string,
    connectionId: string,
    sku: string | null,
    rawBarcode: string | null,
    productTitle: string,
    variantTitle: string,
  ): Promise<WorkspaceMatch> {
    const baseWhere: Prisma.VariantWhereInput = {
      tenantId,
      isQuantityOffer: false,
      product: { status: { not: ProductStatus.ARCHIVED } },
      mappings: { none: { connectionId, active: true } },
    }

    if (sku) {
      const bySku = await db.variant.findMany({
        where: { ...baseWhere, sku: { equals: sku, mode: 'insensitive' } },
        select: { id: true, productId: true, sku: true },
        take: 3,
      })
      if (bySku.length === 1) {
        return { kind: 'unique', variantId: bySku[0]!.id, productId: bySku[0]!.productId, by: 'sku' }
      }
      if (bySku.length > 1) {
        return { kind: 'ambiguous', candidateIds: bySku.map((c) => c.id) }
      }
    }

    // Soft hints (barcode / title) with a different or missing SKU → « À lier » only.
    const softOr: Prisma.VariantWhereInput[] = []
    const barcode = rawBarcode?.trim() || null
    // Soft barcode match never uses al:kit: markers (fake kit-state barcodes).
    if (barcode && !isKitMarkerBarcode(barcode)) {
      softOr.push(
        { barcode },
        { barcodes: { some: excludeKitMarkerBarcodes({ tenantId, value: barcode }) } },
      )
    }
    const productTrim = productTitle?.trim() || ''
    const variantTrim = variantTitle?.trim() || ''
    const listingTitle = brandListingTitle(productTitle, variantTitle)
    if (productTrim) {
      softOr.push({ product: { title: { equals: productTrim, mode: 'insensitive' } } })
    }
    if (variantTrim && !/^default( title)?$/i.test(variantTrim)) {
      softOr.push({ title: { equals: variantTrim, mode: 'insensitive' } })
    }
    if (listingTitle && normalizeCatalogTitle(listingTitle)) {
      softOr.push({ brandListings: { some: { title: { equals: listingTitle, mode: 'insensitive' } } } })
    }
    if (!softOr.length) return { kind: 'none' }

    const soft = await db.variant.findMany({
      where: {
        ...baseWhere,
        OR: softOr,
        ...(sku ? { NOT: { sku: { equals: sku, mode: 'insensitive' } } } : {}),
      },
      select: { id: true },
      take: 5,
    })
    if (!soft.length) return { kind: 'none' }
    return { kind: 'ambiguous', candidateIds: soft.map((c) => c.id) }
  }

  /**
   * Links the channel variant to the existing article (unique match) or leaves it « À lier » (ambiguous).
   * The shared article keeps its own title, price, SKU and stock: the store only adds its listing.
   */
  private async attachToWorkspaceArticle(args: {
    db: Db
    tenantId: string
    connectionId: string
    externalVariantId: string
    externalProductId: string | null
    input: CatalogVariantInput
    sku: string | null
    match: Exclude<WorkspaceMatch, { kind: 'none' }>
    /** « 2 pièces » channel variant: its title / price never describe the base article. */
    skipListing?: boolean
  }): Promise<CatalogUpsertResult> {
    const { db, tenantId, connectionId, externalVariantId, externalProductId, input, sku, match } = args
    const linked = match.kind === 'unique' ? match : null

    if (linked && externalProductId) {
      await db.channelProduct.upsert({
        where: { connectionId_externalProductId: { connectionId, externalProductId } },
        create: { connectionId, externalProductId, productId: linked.productId },
        update: {},
      })
    }

    const channelTitle = input.variantTitle?.trim() || null
    const channelPrice =
      input.price != null && Number.isFinite(Number(input.price)) ? Number(input.price) : null
    const inventoryItemId = input.inventoryItemId ? normalizeShopifyGidOrId(input.inventoryItemId) : null
    const fields = {
      externalProductId: externalProductId || null,
      externalSku: sku,
      sku,
      inventoryItemId,
      variantId: linked?.variantId ?? null,
      active: true,
      externalVariantTitle: channelTitle,
      externalPrice: channelPrice,
    }
    const mapping = await db.productMapping.upsert({
      where: { connectionId_externalVariantId: { connectionId, externalVariantId } },
      create: { connectionId, externalVariantId, ...fields },
      update: fields,
    })

    let variant: Variant | null = null
    if (linked) {
      variant = await db.variant.findUniqueOrThrow({ where: { id: linked.variantId } })
      const channel = await db.salesChannel.findFirst({
        where: { connectionId, tenantId },
        select: { boutiqueId: true },
      })
      if (channel?.boutiqueId && !args.skipListing) {
        const listingTitle = brandListingTitle(input.productTitle, input.variantTitle)
        const listingImage = input.imageUrl ?? input.productImageUrl ?? null
        await db.brandListing.upsert({
          where: { boutiqueId_variantId: { boutiqueId: channel.boutiqueId, variantId: linked.variantId } },
          create: {
            tenantId,
            boutiqueId: channel.boutiqueId,
            variantId: linked.variantId,
            title: listingTitle,
            price: input.price,
            imageUrl: listingImage,
          },
          update: {
            title: listingTitle,
            price: input.price,
            ...(listingImage ? { imageUrl: listingImage } : {}),
          },
        })
      }
    } else if (match.kind === 'ambiguous') {
      this.logger.log(
        `catalog: ${externalVariantId} on connection ${connectionId} matches ${match.candidateIds.length}+ articles → À lier`,
      )
    }

    return {
      variant,
      mapping,
      stockImported: false,
      linkedBy: linked?.by ?? null,
      needsLink: !linked,
    }
  }

  /** ADJUST vers la qty Shopify — délègue à StockService (seul writer onHand). */
  async applyChannelStockImport(args: {
    db: Db
    tenantId: string
    variantId: string
    tracked: boolean
    channelOnHand: number | null | undefined
    reason?: string
    actorUserId?: string
    warehouseId?: string | null
  }): Promise<boolean> {
    const { db, tenantId, variantId, tracked } = args
    // A quantity offer has no stock of its own: the channel's figure for it is ours to push, never to import.
    const isOffer = await db.variant.findFirst({
      where: { id: variantId, tenantId, isQuantityOffer: true },
      select: { id: true },
    })
    if (isOffer) return false
    if (!tracked) {
      await db.variant.update({
        where: { id: variantId },
        data: { inventoryTracked: false },
      })
      return false
    }

    if (args.channelOnHand == null || !Number.isFinite(args.channelOnHand)) {
      return false
    }

    const tx = db === this.prisma ? undefined : (db as Prisma.TransactionClient)
    return this.stock.applyChannelOnHandTarget({
      tenantId,
      variantId,
      targetOnHand: args.channelOnHand,
      reason: args.reason ?? storedReason('channelImport').reason,
      actorUserId: args.actorUserId,
      warehouseId: args.warehouseId,
      tx,
    })
  }

  private async ensureChannelProduct(args: {
    db: Db
    tenantId: string
    connectionId: string
    externalProductId: string
    input: CatalogVariantInput
  }): Promise<string> {
    const { db, tenantId, connectionId, externalProductId, input } = args
    const existing = await db.channelProduct.findUnique({
      where: {
        connectionId_externalProductId: { connectionId, externalProductId },
      },
    })
    if (existing) {
      await db.product.update({
        where: { id: existing.productId },
        data: {
          title: input.productTitle || undefined,
          description: input.description ?? undefined,
          imageUrl: input.productImageUrl ?? input.imageUrl ?? undefined,
          status: mapChannelProductStatus(input.productStatus),
        },
      })
      return existing.productId
    }

    try {
      const product = await db.product.create({
        data: {
          tenantId,
          title: input.productTitle || 'Produit',
          description: input.description ?? null,
          imageUrl: input.productImageUrl ?? input.imageUrl ?? null,
          status: mapChannelProductStatus(input.productStatus),
        },
      })
      await db.channelProduct.create({
        data: {
          connectionId,
          externalProductId,
          productId: product.id,
        },
      })
      return product.id
    } catch (err) {
      // Course: un autre upsert a créé le ChannelProduct
      const raced = await db.channelProduct.findUnique({
        where: {
          connectionId_externalProductId: { connectionId, externalProductId },
        },
      })
      if (raced) return raced.productId
      throw err
    }
  }

  private async createStandaloneProduct(
    db: Db,
    tenantId: string,
    input: CatalogVariantInput,
  ): Promise<string> {
    const product = await db.product.create({
      data: {
        tenantId,
        title: input.productTitle || 'Produit',
        description: input.description ?? null,
        imageUrl: input.productImageUrl ?? input.imageUrl ?? null,
        status: mapChannelProductStatus(input.productStatus),
      },
    })
    return product.id
  }

  async deactivateMapping(args: {
    tenantId: string
    connectionId: string
    externalVariantId: string
    db?: Prisma.TransactionClient
  }) {
    const db = args.db ?? this.prisma
    const externalVariantId = normalizeShopifyGidOrId(args.externalVariantId)
    const mapping = await db.productMapping.findUnique({
      where: {
        connectionId_externalVariantId: {
          connectionId: args.connectionId,
          externalVariantId,
        },
      },
      include: { variant: true },
    })
    if (!mapping) return null
    await db.productMapping.update({
      where: { id: mapping.id },
      data: { active: false },
    })
    if (mapping.variantId) {
      const otherActive = await db.productMapping.count({
        where: { variantId: mapping.variantId, active: true, id: { not: mapping.id } },
      })
      if (otherActive === 0 && mapping.variant) {
        await db.product.updateMany({
          where: { id: mapping.variant.productId, tenantId: args.tenantId },
          data: { status: ProductStatus.ARCHIVED },
        })
      }
    }
    return mapping
  }

  async deactivateProductMappings(args: {
    tenantId: string
    connectionId: string
    externalProductId: string
    db?: Prisma.TransactionClient
  }) {
    const db = args.db ?? this.prisma
    const externalProductId = normalizeShopifyGidOrId(args.externalProductId)
    const maps = await db.productMapping.findMany({
      where: { connectionId: args.connectionId, externalProductId },
    })
    for (const m of maps) {
      await this.deactivateMapping({
        tenantId: args.tenantId,
        connectionId: args.connectionId,
        externalVariantId: m.externalVariantId,
        db,
      })
    }
  }

  /**
   * Resolve order lines → variantId + mappingStatus.
   * Sans externalVariantId : SKU → titre exact (connexion) → CUSTOM (EasySell / upsell).
   */
  async enrichOrderLines(args: {
    tenantId: string
    connectionId: string | null | undefined
    lines: Array<Record<string, unknown>>
    db?: Prisma.TransactionClient
    /**
     * Fresh channel import only: a line of a mapping with unitsPerItem N is stored in physical units (qty × N).
     * Never set when re-enriching stored orders (backfill): their quantities must not change retroactively.
     */
    applyUnitsPerItem?: boolean
  }): Promise<Array<Record<string, unknown>>> {
    const db = args.db ?? this.prisma
    const out: Array<Record<string, unknown>> = []
    for (const line of args.lines) {
      const externalVariantId = normalizeShopifyGidOrId(
        line.externalVariantId != null ? String(line.externalVariantId) : '',
      )
      const sku = line.sku != null ? String(line.sku).trim() : null
      const title = line.title != null ? String(line.title).trim() : ''
      let variantId: string | null =
        line.variantId != null && String(line.variantId) ? String(line.variantId) : null
      let mappingStatus: 'MAPPED' | 'UNMAPPED' | 'CUSTOM' =
        (line.mappingStatus as 'MAPPED' | 'UNMAPPED' | 'CUSTOM' | undefined) ?? 'UNMAPPED'
      let lineType: 'PRODUCT' | 'CUSTOM' =
        line.lineType === 'CUSTOM' ? 'CUSTOM' : 'PRODUCT'
      let catalogTitle: string | undefined =
        typeof line.catalogTitle === 'string' ? line.catalogTitle : undefined
      let catalogImageUrl: string | undefined =
        typeof line.catalogImageUrl === 'string' ? line.catalogImageUrl : undefined
      // Non physique : le drapeau du canal (carte cadeau) prime, sinon celui
      // de la variante catalogue résolue ci-dessous.
      let requiresShipping: boolean | undefined =
        line.requiresShipping === false ? false : undefined
      let unitsPerItem = 1

      if (args.connectionId && externalVariantId) {
        const mapping = await db.productMapping.findUnique({
          where: {
            connectionId_externalVariantId: {
              connectionId: args.connectionId,
              externalVariantId,
            },
          },
        })
        if (mapping?.variantId && mapping.active) {
          variantId = mapping.variantId
          mappingStatus = 'MAPPED'
          lineType = 'PRODUCT'
          unitsPerItem = normalizeUnitsPerItem(mapping.unitsPerItem)
        } else if (!mapping) {
          try {
            await db.productMapping.create({
              data: {
                connectionId: args.connectionId,
                externalProductId: line.externalProductId
                  ? normalizeShopifyGidOrId(String(line.externalProductId))
                  : null,
                externalVariantId,
                externalSku: sku,
                sku,
                externalVariantTitle:
                  typeof line.variantTitle === 'string' && line.variantTitle.trim() ? line.variantTitle.trim() : null,
                active: true,
                variantId: null,
              },
            })
          } catch (err) {
            if (
              !(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
            ) {
              throw err
            }
          }
        }
      }

      // SKU is only a hint: a line that carries its channel variant id is never linked by SKU (the catalog
      // sync maps it by id). Lines without any variant id (EasySell, POS…) fall back to the SKU only when
      // exactly one stockable item owns it.
      if (!variantId && sku && !externalVariantId) {
        const owners = await db.variant.findMany({
          where: { tenantId: args.tenantId, sku, isBundle: false, requiresShipping: true },
          select: { id: true, title: true, imageUrl: true, requiresShipping: true, product: { select: { title: true, imageUrl: true } } },
          take: 2,
        })
        const bySku = owners.length === 1 ? owners[0] : null
        if (bySku) {
          variantId = bySku.id
          if (requiresShipping === undefined) requiresShipping = bySku.requiresShipping
          mappingStatus = 'MAPPED'
          lineType = 'PRODUCT'
          catalogTitle = bySku.product.title + (bySku.title ? ` — ${bySku.title}` : '')
          catalogImageUrl = bySku.imageUrl || bySku.product.imageUrl || undefined
        }
      }

      // EasySell / custom : pas de variant_id → match titre exact sur variantes liées à la connexion
      if (!variantId && !externalVariantId && title && args.connectionId) {
        const byTitle = await db.variant.findFirst({
          where: {
            tenantId: args.tenantId,
            OR: [
              { title: { equals: title, mode: 'insensitive' } },
              { product: { title: { equals: title, mode: 'insensitive' } } },
            ],
            mappings: { some: { connectionId: args.connectionId, active: true } },
          },
          select: {
            id: true,
            title: true,
            imageUrl: true,
            requiresShipping: true,
            product: { select: { title: true, imageUrl: true } },
          },
        })
        if (byTitle) {
          variantId = byTitle.id
          if (requiresShipping === undefined) requiresShipping = byTitle.requiresShipping
          mappingStatus = 'MAPPED'
          lineType = 'PRODUCT'
          catalogTitle =
            byTitle.product.title + (byTitle.title ? ` — ${byTitle.title}` : '')
          catalogImageUrl = byTitle.imageUrl || byTitle.product.imageUrl || undefined
        }
      }

      if (!variantId && !externalVariantId) {
        mappingStatus = 'CUSTOM'
        lineType = 'CUSTOM'
      }

      let isBundle: boolean | undefined
      let bundleComponents:
        | Array<{ variantId: string; componentVariantId: string; qty: number; title?: string }>
        | undefined

      if (variantId && mappingStatus === 'MAPPED') {
        const v = await db.variant.findUnique({
          where: { id: variantId },
          select: {
            title: true,
            imageUrl: true,
            requiresShipping: true,
            isBundle: true,
            product: { select: { title: true, imageUrl: true } },
            bundleComponents: {
              select: {
                qty: true,
                componentVariantId: true,
                componentVariant: { select: { title: true, product: { select: { title: true } } } },
              },
            },
          },
        })
        if (v) {
          if (!catalogTitle) {
            catalogTitle = v.product.title + (v.title ? ` — ${v.title}` : '')
            catalogImageUrl = v.imageUrl || v.product.imageUrl || undefined
          }
          if (requiresShipping === undefined) requiresShipping = v.requiresShipping
          if (v.isBundle && v.bundleComponents.length) {
            isBundle = true
            bundleComponents = v.bundleComponents.map((c) => ({
              variantId: c.componentVariantId,
              componentVariantId: c.componentVariantId,
              qty: c.qty,
              title:
                kitComponentDisplayTitle(c.componentVariant.product.title, c.componentVariant.title) ||
                undefined,
            }))
          }
        }
      }

      const enriched = {
        ...line,
        variantId,
        mappingStatus,
        lineType,
        ...(requiresShipping !== undefined ? { requiresShipping } : {}),
        ...(catalogTitle ? { catalogTitle } : {}),
        ...(catalogImageUrl ? { catalogImageUrl } : {}),
        ...(isBundle ? { isBundle, bundleComponents } : {}),
      }
      out.push(
        args.applyUnitsPerItem && mappingStatus === 'MAPPED' && unitsPerItem > 1
          ? applyUnitsPerItem(enriched, unitsPerItem)
          : enriched,
      )
    }
    return out
  }

  async syncConnectionCatalog(
    connection: AppConnection,
    opts?: { importChannelStock?: boolean },
  ): Promise<{ upserted: number }> {
    void this.connections
    void opts
    this.logger.warn(
      `syncConnectionCatalog stub — use ShopifyCatalogSyncService for connection=${connection.id}`,
    )
    return { upserted: 0 }
  }

  private async persistShopifyContinue(
    db: Db,
    tenantId: string,
    variantId: string,
    continues: boolean,
  ) {
    const row = await db.tenantInventorySettings.findUnique({
      where: { tenantId },
      select: { stockRules: true },
    })
    const next = writeShopifyContinueForVariant(row?.stockRules, variantId, continues)
    await db.tenantInventorySettings.upsert({
      where: { tenantId },
      create: { tenantId, stockRules: next as Prisma.InputJsonValue },
      update: { stockRules: next as Prisma.InputJsonValue },
    })
  }
}
