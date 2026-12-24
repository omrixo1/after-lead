import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import {
  BUILTIN_OFFER_DISCOUNTS,
  DEFAULT_OFFER_UNITS,
  computeOffer,
  type ComputedOffer,
  type OfferSpec,
} from '@afterlead/shared'

import { apiMessage } from '../common/api-text'
import { availableOf } from './inventory.types'
import { PrismaService } from '../prisma/prisma.service'
import { MAX_OFFER_UNITS, offerSizesOf } from './offer-sizes'
import { NOT_HELD_LEVEL } from './stock-position'

export type OfferSource = 'override' | 'default' | 'base'

export type VariantOfferSpec = OfferSpec & {
  /** override = set on the product; default = workspace default %; base = ×1 / no discount configured. */
  source: OfferSource
  /** true = a size every product has (Unité, workspace default offers): it cannot be removed per product. */
  workspaceDefault: boolean
}

/** Can the product be sold in N units right now, and which bag formats are ready (« Colis prêts »). */
export type VariantAvailabilityView = {
  variantId: string
  /** false = stock is not tracked / product sells without stock: no offer is ever blocked. */
  tracked: boolean
  /** Free units (null when not tracked). In parcel mode, units locked in reserved bags are already deducted. */
  available: number | null
  /** Sizes N for which a free ready bag « Pack ×N » exists. */
  readyBags: number[]
}

/** One cross-sell product of « + Ajouter »: the variant that gets sold, ready to show its own offer chips. */
export type CrossSellProduct = {
  productId: string
  variantId: string
  title: string
  variantTitle: string | null
  imageUrl: string | null
  sku: string | null
  /** Catalog unit price of the variant. */
  price: number
}

/** One row of the « Tous les produits » section of « + Ajouter »: a variant of the active catalogue, ready for its chips. */
export type CatalogRow = {
  productId: string
  variantId: string
  title: string
  variantTitle: string | null
  imageUrl: string | null
  sku: string | null
  /** Catalog unit price of the variant. */
  price: number
  /** Stock side (free units, ready bags): null `available` = never blocked (untracked, pack, sold without stock). */
  availability: VariantAvailabilityView
  /** Offer sizes of the variant; null for a pack (bundle): it is sold as one unit. */
  offers: VariantOffersView | null
  isBundle?: boolean
  kitComponentCount?: number
}

export type VariantOffersView = {
  variantId: string
  /** Catalog unit price of the variant. */
  unitPrice: number
  offers: VariantOfferSpec[]
}

/** A pack the shop already sells (« Détecté : 2 unités à 89,900 TND (12 commandes) »). */
export type DetectedPack = { variantId: string; units: number; price: number; orders: number }

const MAX_UNITS = MAX_OFFER_UNITS
/** Same variant + quantity + total seen on at least this many Shopify orders = a pack worth suggesting. */
export const DETECTED_MIN_ORDERS = 3
/** Variants listed in « Tous les produits » (the active physical catalogue; the picker filters them locally). */
export const CATALOG_MAX_ROWS = 1000
const DEFAULT_VARIANT_TITLE = /^(default(\s*title)?|d[ée]faut)$/i
/** Cross-sell suggestions shown at once. */
export const MAX_SUGGESTIONS = 3
const TOP_SELLERS_DAYS = 30
const TOP_SELLERS_TTL_MS = 10 * 60 * 1000

const num = (v: Prisma.Decimal | number | null | undefined): number | null =>
  v == null ? null : Number(v)

/**
 * Quantity offers of products (EasySell: 1 / 2 / 3 units at a fixed price).
 * Sizes = the variant's active pack formats (×1 / ×2 / ×3 by default); price = product override, else the workspace
 * default discount of that size (×2 −20 %, ×3 −30 % until edited), else full price.
 */
@Injectable()
export class OffersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Best-selling products of the workspace over the last 30 days (units), cached a few minutes per tenant. */
  private topSellers = new Map<string, { at: number; ids: string[] }>()

  private async topSellerProductIds(tenantId: string): Promise<string[]> {
    const hit = this.topSellers.get(tenantId)
    if (hit && Date.now() - hit.at < TOP_SELLERS_TTL_MS) return hit.ids
    const since = new Date(Date.now() - TOP_SELLERS_DAYS * 24 * 3600 * 1000)
    const rows = await this.prisma.$queryRaw<Array<{ product_id: string }>>`
      SELECT v."productId" AS product_id
      FROM "Order" o
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(o."lines") = 'array' THEN o."lines" ELSE '[]'::jsonb END
      ) AS elem
      JOIN "Variant" v ON v.id = NULLIF(elem->>'variantId', '') AND v."tenantId" = ${tenantId}
      WHERE o."tenantId" = ${tenantId}
        AND o."createdAt" >= ${since}
        AND o."status" <> 'CANCELLED'
      GROUP BY v."productId"
      ORDER BY SUM((elem->>'quantity')::numeric) DESC
      LIMIT 12
    `
    const ids = rows.map((r) => r.product_id)
    this.topSellers.set(tenantId, { at: Date.now(), ids })
    return ids
  }

  /**
   * Cross-sell products for « + Ajouter »: the « Produits suggérés » picked on the order's products (up to 3), else the
   * workspace's top 3 sellers of the last 30 days. Products already in the order and products with no free stock are left
   * out (a product that sells without stock / is not stock-tracked always qualifies).
   */
  async suggestionsFor(
    tenantId: string,
    orderProductIds: string[],
  ): Promise<{ source: 'manual' | 'topSellers'; items: CrossSellProduct[] }> {
    const inOrder = new Set(orderProductIds.filter(Boolean))
    const picked = inOrder.size
      ? await this.prisma.product.findMany({
          where: { tenantId, id: { in: [...inOrder] } },
          select: { id: true, suggestedProductIds: true },
        })
      : []
    // Admin picks first, in the order of the order's products.
    const byId = new Map(picked.map((p) => [p.id, p.suggestedProductIds] as const))
    const manual = [
      ...new Set(
        [...inOrder].flatMap((id) => byId.get(id) ?? []).filter((id) => !inOrder.has(id)),
      ),
    ]

    const resolve = async (candidateIds: string[]): Promise<CrossSellProduct[]> => {
      if (!candidateIds.length) return []
      const products = await this.prisma.product.findMany({
        where: { tenantId, id: { in: candidateIds }, status: 'ACTIVE' },
        select: {
          id: true,
          title: true,
          imageUrl: true,
          variants: {
            where: { isQuantityOffer: false },
            orderBy: { createdAt: 'asc' },
            take: 12,
            select: { id: true, title: true, sku: true, price: true, imageUrl: true },
          },
        },
      })
      const avail = await this.availabilityFor(
        tenantId,
        products.flatMap((p) => p.variants.map((v) => v.id)),
      )
      const productsById = new Map(products.map((p) => [p.id, p] as const))
      const out: CrossSellProduct[] = []
      for (const id of candidateIds) {
        const p = productsById.get(id)
        if (!p) continue
        const v = p.variants.find((x) => {
          const a = avail.get(x.id)
          return !a || !a.tracked || (a.available ?? 0) > 0
        })
        if (!v) continue // every variant is out of stock
        const variantTitle = v.title?.trim()
        out.push({
          productId: p.id,
          variantId: v.id,
          title: p.title,
          variantTitle:
            variantTitle && !/^(default(\s*title)?|d[ée]faut)$/i.test(variantTitle) ? variantTitle : null,
          imageUrl: v.imageUrl || p.imageUrl || null,
          sku: v.sku ?? null,
          price: Number(v.price),
        })
        if (out.length >= MAX_SUGGESTIONS) break
      }
      return out
    }

    const fromAdmin = await resolve(manual)
    if (fromAdmin.length) return { source: 'manual', items: fromAdmin }
    const top = (await this.topSellerProductIds(tenantId)).filter((id) => !inOrder.has(id))
    const sellers = await resolve(top)
    if (sellers.length >= MAX_SUGGESTIONS) return { source: 'topSellers', items: sellers }
    // A workspace that sells few products (a new one, a test one): complete with the in-stock catalogue.
    const taken = new Set([...inOrder, ...sellers.map((s) => s.productId)])
    const catalogue = await this.prisma.product.findMany({
      where: { tenantId, status: 'ACTIVE', id: { notIn: [...taken] } },
      orderBy: { createdAt: 'desc' },
      take: 12,
      select: { id: true },
    })
    const filler = await resolve(catalogue.map((p) => p.id))
    return { source: 'topSellers', items: [...sellers, ...filler].slice(0, MAX_SUGGESTIONS) }
  }

  /** Workspace default discount % per size ≥ 2: only what the merchant set explicitly (no built-in discounts). */
  async getDefaults(tenantId: string): Promise<Array<{ units: number; discountPct: number }>> {
    const rows = await this.prisma.tenantOfferDefault.findMany({ where: { tenantId } })
    const map = new Map<number, number>(Object.entries(BUILTIN_OFFER_DISCOUNTS).map(([u, p]) => [Number(u), p]))
    for (const r of rows) map.set(r.units, Number(r.discountPct))
    return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([units, discountPct]) => ({ units, discountPct }))
  }

  async setDefaults(tenantId: string, items: Array<{ units: number; discountPct: number }>) {
    const clean = new Map<number, number>()
    for (const it of items ?? []) {
      const units = Math.floor(Number(it?.units))
      const pct = Number(it?.discountPct)
      if (!Number.isInteger(units) || units < 2 || units > MAX_UNITS) {
        throw new BadRequestException(apiMessage('offers.invalidUnits'))
      }
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
        throw new BadRequestException(apiMessage('offers.invalidDiscount'))
      }
      clean.set(units, Math.round(pct * 10000) / 10000)
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.tenantOfferDefault.deleteMany({ where: { tenantId, units: { notIn: [...clean.keys()] } } })
      for (const [units, discountPct] of clean) {
        await tx.tenantOfferDefault.upsert({
          where: { tenantId_units: { tenantId, units } },
          create: { tenantId, units, discountPct },
          update: { discountPct },
        })
      }
    })
    return this.getDefaults(tenantId)
  }

  /**
   * Pack format sizes of variants (always including ×1) = their offers: the workspace default offers plus the product's
   * own (VariantOffer). Same list for offers (confirmation) and the handout split (packer); the bag formats follow it.
   */
  async formatSizesOf(tenantId: string, variantIds: string[]): Promise<Map<string, number[]>> {
    return offerSizesOf(this.prisma, tenantId, variantIds)
  }

  /**
   * Offers of plain product variants. Bundles and legacy quantity-offer variants have none (absent from the map): their
   * quantity is not a choice.
   */
  async specsFor(tenantId: string, variantIds: string[]): Promise<Map<string, VariantOffersView>> {
    const ids = [...new Set(variantIds.filter(Boolean))]
    const out = new Map<string, VariantOffersView>()
    if (!ids.length) return out
    const [variants, overrides, defaults, sizesOf] = await Promise.all([
      this.prisma.variant.findMany({
        where: { tenantId, id: { in: ids }, isBundle: false },
        select: { id: true, price: true },
      }),
      this.prisma.variantOffer.findMany({ where: { tenantId, variantId: { in: ids } } }),
      this.getDefaults(tenantId),
      this.formatSizesOf(tenantId, ids),
    ])
    const defaultPct = new Map(defaults.map((d) => [d.units, d.discountPct]))
    const overrideOf = new Map(overrides.map((o) => [`${o.variantId}:${o.units}`, o]))
    for (const v of variants) {
      const offers: VariantOfferSpec[] = (sizesOf.get(v.id) ?? [...DEFAULT_OFFER_UNITS])
        .map((units) => {
          const o = overrideOf.get(`${v.id}:${units}`)
          if (o) {
            return {
              units,
              price: num(o.price),
              discountPct: num(o.discountPct),
              source: 'override' as const,
              workspaceDefault: units === 1 || defaultPct.has(units),
            }
          }
          const pct = units > 1 ? defaultPct.get(units) ?? 0 : 0
          return {
            units,
            price: null,
            discountPct: pct > 0 ? pct : null,
            source: pct > 0 ? ('default' as const) : ('base' as const),
            workspaceDefault: units === 1 || defaultPct.has(units),
          }
        })
      out.set(v.id, { variantId: v.id, unitPrice: Number(v.price), offers })
    }
    return out
  }

  /** One offer of a variant computed on `unitPrice` (the line's price, else the catalog price). */
  async resolve(
    tenantId: string,
    variantId: string,
    units: number,
    unitPrice?: number | null,
  ): Promise<{ computed: ComputedOffer; spec: VariantOfferSpec; unitPrice: number }> {
    const view = (await this.specsFor(tenantId, [variantId])).get(variantId)
    if (!view) throw new BadRequestException(apiMessage('offers.notAvailable'))
    const spec = view.offers.find((o) => o.units === units)
    if (!spec) throw new BadRequestException(apiMessage('offers.unknownOffer'))
    const price = unitPrice != null && Number.isFinite(unitPrice) && unitPrice > 0 ? unitPrice : view.unitPrice
    return { computed: computeOffer(price, spec), spec, unitPrice: price }
  }

  /**
   * Packs the shop already sells for a product: Shopify order lines of the same variant, quantity and total, seen on at
   * least DETECTED_MIN_ORDERS orders (as the order arrived). Sizes the product already has at that price, and sizes with
   * the product's own price, are left out. Read-only: nothing is created until an owner adds one.
   */
  async detectedFor(tenantId: string, productId: string): Promise<DetectedPack[]> {
    const variants = await this.prisma.variant.findMany({
      where: { tenantId, productId, isBundle: false, isQuantityOffer: false },
      select: { id: true },
    })
    const ids = variants.map((v) => v.id)
    if (!ids.length) return []
    const rows = await this.prisma.$queryRaw<Array<{ variant_id: string; units: number; total: Prisma.Decimal; orders: number }>>`
      WITH line AS (
        SELECT o.id AS order_id,
               elem,
               jsonb_array_length(src.lines) AS line_count,
               o."total" - o."shippingFee" AS order_net
        FROM "Order" o
        LEFT JOIN "AppConnection" c ON c.id = o."connectionId"
        CROSS JOIN LATERAL (
          SELECT CASE WHEN jsonb_typeof(o."originalLines") = 'array' THEN o."originalLines"
                      WHEN jsonb_typeof(o."lines") = 'array' THEN o."lines"
                      ELSE '[]'::jsonb END AS lines
        ) src
        CROSS JOIN LATERAL jsonb_array_elements(src.lines) AS elem
        WHERE o."tenantId" = ${tenantId}
          AND (o."source" = 'shopify' OR c."provider" = 'shopify')
          AND elem->>'variantId' = ANY(${ids})
          AND (elem->>'quantity') ~ '^[0-9]+$'
          AND (elem->>'quantity')::int BETWEEN 2 AND ${MAX_UNITS}
          AND (elem->>'unitPrice') ~ '^[0-9]+(\\.[0-9]+)?$'
      )
      SELECT elem->>'variantId' AS variant_id,
             (elem->>'quantity')::int AS units,
             ROUND(
               CASE
                 WHEN (elem->>'channelDiscountPct') ~ '^[0-9]+(\\.[0-9]+)?$'
                   THEN (elem->>'quantity')::numeric * (elem->>'unitPrice')::numeric
                        * (1 - (elem->>'channelDiscountPct')::numeric / 100)
                 WHEN line_count = 1 THEN order_net
                 ELSE (elem->>'quantity')::numeric * (elem->>'unitPrice')::numeric
               END, 3) AS total,
             COUNT(DISTINCT order_id)::int AS orders
      FROM line
      GROUP BY 1, 2, 3
      HAVING COUNT(DISTINCT order_id) >= ${DETECTED_MIN_ORDERS}
      ORDER BY orders DESC, units ASC
      LIMIT 20
    `
    const specs = await this.specsFor(tenantId, ids)
    const out: DetectedPack[] = []
    for (const r of rows) {
      const price = Number(r.total)
      const view = specs.get(r.variant_id)
      if (!view || !(price > 0)) continue
      const spec = view.offers.find((o) => o.units === r.units)
      if (spec?.source === 'override') continue
      if (spec && Math.abs(computeOffer(view.unitPrice, spec).price - price) < 0.0015) continue
      out.push({ variantId: r.variant_id, units: r.units, price, orders: r.orders })
    }
    return out
  }

  /** Product override of offers: `reset` returns a size to the workspace default; otherwise a fixed price or a %. */
  async setVariantOffers(
    tenantId: string,
    variantId: string,
    items: Array<{ units: number; price?: number | null; discountPct?: number | null; reset?: boolean }>,
  ) {
    const variant = await this.prisma.variant.findFirst({
      where: { id: variantId, tenantId },
      select: { id: true, isBundle: true },
    })
    if (!variant) throw new NotFoundException(apiMessage('offers.variantNotFound'))
    if (variant.isBundle) throw new BadRequestException(apiMessage('offers.notAvailable'))
    await this.prisma.$transaction(async (tx) => {
      for (const it of items ?? []) {
        const units = Math.floor(Number(it?.units))
        if (!Number.isInteger(units) || units < 1 || units > MAX_UNITS) {
          throw new BadRequestException(apiMessage('offers.invalidUnits'))
        }
        if (it.reset) {
          await tx.variantOffer.deleteMany({ where: { tenantId, variantId, units } })
          continue
        }
        const hasPrice = it.price != null
        const price = hasPrice ? Math.round(Number(it.price) * 1000) / 1000 : null
        const pct = !hasPrice && it.discountPct != null ? Math.round(Number(it.discountPct) * 10000) / 10000 : null
        if (price != null && (!Number.isFinite(price) || price < 0)) {
          throw new BadRequestException(apiMessage('offers.invalidPrice'))
        }
        if (pct != null && (!Number.isFinite(pct) || pct < 0 || pct > 100)) {
          throw new BadRequestException(apiMessage('offers.invalidDiscount'))
        }
        if (price == null && pct == null) {
          throw new BadRequestException(apiMessage('offers.invalidPrice'))
        }
        await tx.variantOffer.upsert({
          where: { variantId_units: { variantId, units } },
          create: { tenantId, variantId, units, price, discountPct: pct },
          update: { price, discountPct: pct },
        })
      }
    })
    return (await this.specsFor(tenantId, [variantId])).get(variantId) ?? null
  }

  /**
   * The whole active catalogue for « + Ajouter » (« Tous les produits »): every variant of an ACTIVE product that is
   * physically shipped (never a quantity offer), one row per variant, with its offers and stock. In stock first, then
   * out of stock; by product then variant name inside each group.
   */
  async catalogFor(tenantId: string): Promise<{ items: CatalogRow[]; truncated: boolean }> {
    const variants = await this.prisma.variant.findMany({
      where: {
        tenantId,
        isQuantityOffer: false,
        requiresShipping: { not: false },
        product: { status: 'ACTIVE' },
      },
      orderBy: [{ product: { title: 'asc' } }, { createdAt: 'asc' }],
      take: CATALOG_MAX_ROWS + 1,
      select: {
        id: true,
        title: true,
        sku: true,
        price: true,
        imageUrl: true,
        isBundle: true,
        product: { select: { id: true, title: true, imageUrl: true } },
        _count: { select: { bundleComponents: true } },
      },
    })
    const truncated = variants.length > CATALOG_MAX_ROWS
    const rows = variants.slice(0, CATALOG_MAX_ROWS)
    const ids = rows.map((v) => v.id)
    const [avail, specs] = await Promise.all([this.availabilityFor(tenantId, ids), this.specsFor(tenantId, ids)])
    const items = rows.map<CatalogRow>((v) => {
      const title = v.title?.trim()
      return {
        productId: v.product.id,
        variantId: v.id,
        title: v.product.title,
        variantTitle: title && !DEFAULT_VARIANT_TITLE.test(title) ? title : null,
        imageUrl: v.imageUrl || v.product.imageUrl || null,
        sku: v.sku ?? null,
        price: Number(v.price),
        availability: avail.get(v.id) ?? { variantId: v.id, tracked: false, available: null, readyBags: [] },
        offers: specs.get(v.id) ?? null,
        isBundle: v.isBundle,
        kitComponentCount: v.isBundle ? v._count.bundleComponents : 0,
      }
    })
    const outOfStock = (r: CatalogRow) => r.availability.tracked && (r.availability.available ?? 0) <= 0
    // Stable: the order above (product name, creation) is kept inside each group.
    const inStock = items.filter((r) => !outOfStock(r))
    return { items: [...inStock, ...items.filter(outOfStock)], truncated }
  }

  /**
   * Stock side of the « + Ajouter » offers: free units per variant and the sizes with a ready bag (single-product
   * templates with at least one free parcel). Gift cards / untracked products / « sell without stock » are never blocked.
   */
  async availabilityFor(tenantId: string, variantIds: string[]): Promise<Map<string, VariantAvailabilityView>> {
    const ids = [...new Set(variantIds.filter(Boolean))]
    const out = new Map<string, VariantAvailabilityView>()
    if (!ids.length) return out
    const [settings, variants, templates] = await Promise.all([
      this.prisma.tenantInventorySettings.findUnique({
        where: { tenantId },
        select: { stockSourceMode: true, reservationMode: true },
      }),
      this.prisma.variant.findMany({
        where: { tenantId, id: { in: ids } },
        select: {
          id: true,
          inventoryTracked: true,
          requiresShipping: true,
          isBundle: true,
          isQuantityOffer: true,
          product: { select: { sellWithoutStock: true } },
          levels: {
            where: { warehouse: { archivedAt: null }, ...NOT_HELD_LEVEL },
            select: { onHand: true, reserved: true, qualityControl: true, damaged: true, safetyStock: true },
          },
        },
      }),
      this.prisma.wmsPackTemplate.findMany({
        where: { tenantId, active: true, lines: { some: { variantId: { in: ids } } } },
        select: {
          lines: { select: { variantId: true, qty: true } },
          stocks: { select: { qtyParcels: true, qtyReserved: true } },
        },
      }),
    ])
    const channelMode = settings?.stockSourceMode === 'CHANNEL'
    const parcelMode = settings?.reservationMode === 'PARCEL_ONLY'

    const readyBags = new Map<string, Set<number>>()
    const reservedBagUnits = new Map<string, number>()
    for (const t of templates) {
      if (t.lines.length !== 1) continue
      const line = t.lines[0]!
      const free = t.stocks.reduce((n, st) => n + Math.max(0, st.qtyParcels - st.qtyReserved), 0)
      const reserved = t.stocks.reduce((n, st) => n + st.qtyReserved, 0)
      if (free > 0) {
        const set = readyBags.get(line.variantId) ?? new Set<number>()
        set.add(line.qty)
        readyBags.set(line.variantId, set)
      }
      reservedBagUnits.set(line.variantId, (reservedBagUnits.get(line.variantId) ?? 0) + reserved * line.qty)
    }

    for (const v of variants) {
      // A pack / quantity offer owns no shelf stock (its components are reserved at confirmation): never blocked here.
      const tracked =
        v.inventoryTracked && v.requiresShipping !== false && !v.product.sellWithoutStock && !v.isBundle && !v.isQuantityOffer
      let available: number | null = null
      if (tracked) {
        const free = v.levels.reduce((n, l) => n + availableOf(l, channelMode), 0)
        available = Math.max(0, free - (parcelMode ? reservedBagUnits.get(v.id) ?? 0 : 0))
      }
      out.set(v.id, {
        variantId: v.id,
        tracked,
        available,
        readyBags: [...(readyBags.get(v.id) ?? [])].sort((a, b) => a - b),
      })
    }
    return out
  }
}
