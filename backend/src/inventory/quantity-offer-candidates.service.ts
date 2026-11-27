import { BadRequestException, Injectable } from '@nestjs/common'
import { Prisma, StockSourceMode } from '@prisma/client'

import { apiMessage, apiReasonFromError, type ApiReasonFields } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import {
  analyseSkuDuplicates,
  type CandidateProduct,
  type CandidateReason,
  type SkuConflictGroup,
  type CandidateSource,
  type CandidateStatus,
  type CandidateVariant,
} from './quantity-offer-candidates'
import {
  ChannelUnitsService,
  type ChannelCandidatesDto,
  type ConfirmChannelResult,
  type ConfirmChannelRow,
} from './channel-units.service'
import { MAX_OFFER_QUANTITY } from './quantity-offer-parse'
import { OFFER_BLOCKING_STATUSES, QuantityOffersService } from './quantity-offers.service'
import { NOT_HELD_LEVEL } from './stock-position'

export type CandidateItemDto = {
  variantId: string
  variantTitle: string
  sku: string | null
  price: number | null
  baseVariantId: string
  baseTitle: string
  baseSku: string | null
  baseProductId: string
  baseProductTitle: string
  n: number
  source: CandidateSource
  status: CandidateStatus
  reason: CandidateReason | null
  ratio: number | null
  /** Sellable units on the offer variant today: they are merged into the base on confirmation. */
  offerUnits: number
  /** Open orders use this variant: converting it would be refused until they are processed. */
  blocked: boolean
}

export type CandidateRowDto = {
  productId: string
  productTitle: string
  imageUrl: string | null
  /** "review" as soon as one variant is "à vérifier". */
  status: CandidateStatus
  items: CandidateItemDto[]
  /** Variants of the product that can serve as a base (to change the pre-filled one). */
  baseOptions: Array<{ id: string; title: string; sku: string | null }>
}

export type ConfirmCandidateRow = {
  productId: string
  offers: Array<{ variantId: string; baseVariantId: string; n: number }>
}

export type ConfirmCandidatesResult = {
  converted: Array<{ productId: string; offers: number; mergedUnits: number }>
  failed: Array<{ productId: string; productTitle: string } & ApiReasonFields>
  /** The store is the stock master: offers were created but their stock was not moved. */
  mergeSkipped: boolean
}

const MAX_ROWS_PER_CONFIRM = 300

/**
 * Candidate quantity offers for the "Offres de quantité" review page. Nothing is converted without the merchant:
 * candidates are computed on demand from the SKU rules (see quantity-offer-candidates.ts); "Ignorer" is remembered
 * per variant; "Confirmer" converts through the same QuantityOffersService.apply as the manual dialog (stock merged
 * into the base, with a stock-history entry).
 */
@Injectable()
export class QuantityOfferCandidatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly offers: QuantityOffersService,
    private readonly channelUnits: ChannelUnitsService,
  ) {}

  private async loadVariants(tenantId: string) {
    const rows = await this.prisma.variant.findMany({
      // Stockable items only: packs / offers (isBundle) and non-physical lines never take part.
      where: {
        tenantId,
        isBundle: false,
        requiresShipping: true,
        sku: { not: null },
        product: { status: { not: 'ARCHIVED' } },
      },
      select: {
        id: true,
        productId: true,
        title: true,
        sku: true,
        price: true,
        imageUrl: true,
        product: { select: { title: true, imageUrl: true } },
      },
    })
    return rows.map((r) => ({
      candidate: {
        id: r.id,
        productId: r.productId,
        productTitle: r.product.title,
        title: r.title,
        sku: r.sku,
        price: r.price == null ? null : Number(r.price.toString()),
      } satisfies CandidateVariant,
      imageUrl: r.imageUrl ?? r.product.imageUrl,
    }))
  }

  private async ignoredIds(tenantId: string): Promise<Set<string>> {
    const rows = await this.prisma.quantityOfferIgnore.findMany({ where: { tenantId }, select: { variantId: true } })
    return new Set(rows.map((r) => r.variantId))
  }

  private async sellableByVariant(variantIds: string[]): Promise<Map<string, number>> {
    const out = new Map<string, number>()
    const ids = [...new Set(variantIds)]
    if (!ids.length) return out
    const levels = await this.prisma.inventoryLevel.findMany({
      where: { variantId: { in: ids }, warehouse: { archivedAt: null }, ...NOT_HELD_LEVEL },
      select: { variantId: true, onHand: true, reserved: true, qualityControl: true, damaged: true, safetyStock: true },
    })
    for (const l of levels) {
      const sellable = Math.max(0, l.onHand - l.reserved - l.qualityControl - l.damaged - l.safetyStock)
      out.set(l.variantId, (out.get(l.variantId) ?? 0) + sellable)
    }
    return out
  }

  /** Offer variants (among these) that appear on open orders: their reservation was sized with today's catalog. */
  private async variantsWithOpenOrders(tenantId: string, variantIds: string[]): Promise<Set<string>> {
    const out = new Set<string>()
    const ids = [...new Set(variantIds.filter(Boolean))]
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200)
      const rows = await this.prisma.$queryRaw<Array<{ variantId: string }>>(Prisma.sql`
        SELECT DISTINCT l->>'variantId' AS "variantId"
        FROM "Order" o, jsonb_array_elements(o."lines") l
        WHERE o."tenantId" = ${tenantId}
          AND o."status"::text IN (${Prisma.join([...OFFER_BLOCKING_STATUSES])})
          AND l->>'variantId' IN (${Prisma.join(chunk)})
      `)
      for (const r of rows) if (r.variantId) out.add(r.variantId)
    }
    return out
  }

  /**
   * One pass over the tenant's stockable variants: candidate offers AND SKU conflicts (same SKU that is not a
   * consistent quantity offer). A candidate the merchant ignored counts as a conflict again.
   */
  async analyse(tenantId: string): Promise<{
    loaded: Awaited<ReturnType<QuantityOfferCandidatesService['loadVariants']>>
    ignored: Set<string>
    byId: Map<string, Awaited<ReturnType<QuantityOfferCandidatesService['loadVariants']>>[number]>
    products: CandidateProduct[]
    conflicts: SkuConflictGroup[]
  }> {
    const loaded = await this.loadVariants(tenantId)
    const ignored = await this.ignoredIds(tenantId)
    const byId = new Map(loaded.map((l) => [l.candidate.id, l]))
    const { products, conflicts } = analyseSkuDuplicates(
      loaded.map((l) => l.candidate),
      { ignored },
    )
    return { loaded, ignored, byId, products, conflicts }
  }

  /** Candidate products (not ignored, not already converted) with everything the review table shows. */
  async list(tenantId: string): Promise<{
    items: CandidateRowDto[]
    /** Channel variants that collapsed into one ERP item: a multiplier per channel variant (no conversion). */
    channel: ChannelCandidatesDto
    ready: number
    review: number
    ignored: number
  }> {
    const { loaded, ignored, byId, products: found } = await this.analyse(tenantId)

    const rows = found
      .map((p) => ({ ...p, items: p.items.filter((i) => !ignored.has(i.variantId)) }))
      .filter((p) => p.items.length > 0)
    const offerIds = rows.flatMap((p) => p.items.map((i) => i.variantId))
    const [units, withOrders] = await Promise.all([
      this.sellableByVariant(offerIds),
      this.variantsWithOpenOrders(tenantId, offerIds),
    ])

    const productIds = rows.map((p) => p.productId)
    const siblings = productIds.length
      ? await this.prisma.variant.findMany({
          where: { tenantId, productId: { in: productIds }, isBundle: false },
          orderBy: { createdAt: 'asc' },
          select: { id: true, productId: true, title: true, sku: true },
        })
      : []

    const out: CandidateRowDto[] = rows.map((p) => {
      const first = byId.get(p.items[0]!.variantId)!
      const items: CandidateItemDto[] = p.items.map((i) => {
        const offer = byId.get(i.variantId)!.candidate
        const base = byId.get(i.baseVariantId)!.candidate
        return {
          variantId: i.variantId,
          variantTitle: offer.title,
          sku: offer.sku,
          price: offer.price,
          baseVariantId: i.baseVariantId,
          baseTitle: base.title,
          baseSku: base.sku,
          baseProductId: base.productId,
          baseProductTitle: base.productTitle,
          n: i.n,
          source: i.source,
          status: i.status,
          reason: i.reason,
          ratio: i.ratio,
          offerUnits: units.get(i.variantId) ?? 0,
          blocked: withOrders.has(i.variantId),
        }
      })
      const offerSet = new Set(items.map((i) => i.variantId))
      const baseOptions = siblings
        .filter((s) => s.productId === p.productId && !offerSet.has(s.id))
        .map((s) => ({ id: s.id, title: s.title, sku: s.sku }))
      // A base living in another product is offered too, so the pre-filled choice is always selectable.
      for (const i of items) {
        if (!baseOptions.some((o) => o.id === i.baseVariantId)) {
          baseOptions.push({ id: i.baseVariantId, title: `${i.baseTitle} · ${i.baseProductTitle}`, sku: i.baseSku })
        }
      }
      return {
        productId: p.productId,
        productTitle: p.productTitle,
        imageUrl: first.imageUrl,
        status: items.some((i) => i.status === 'review') ? 'review' : 'ready',
        items,
        baseOptions,
      }
    })

    const channel = await this.channelUnits.list(tenantId)
    return {
      items: out,
      channel,
      ready: out.filter((r) => r.status === 'ready').length + channel.ready,
      review: out.filter((r) => r.status === 'review').length + channel.review,
      ignored: ignored.size + channel.ignored,
    }
  }

  /** Number of candidate products (badge on the tab, banner after a sync). */
  async count(tenantId: string): Promise<{
    total: number
    ready: number
    review: number
    /** Candidates the merchant ignored (the tab stays reachable to reset them). */
    ignored: number
    /** Variants already converted to quantity offers (their tab/link stay visible). */
    existing: number
    /** Products that have at least one detected candidate (product page link). */
    productIds: string[]
  }> {
    const { items, channel, ready, review, ignored } = await this.list(tenantId)
    const existing = await this.prisma.variant.count({ where: { tenantId, isQuantityOffer: true } })
    const productIds = [...new Set([...items.map((p) => p.productId), ...channel.rows.map((r) => r.productId)])]
    return { total: items.length + channel.rows.length, ready, review, ignored, existing, productIds }
  }

  private async channelIsMaster(tenantId: string): Promise<boolean> {
    const row = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId },
      select: { stockSourceMode: true },
    })
    return row?.stockSourceMode === StockSourceMode.CHANNEL
  }

  /**
   * Convert the confirmed rows: offers + stock merged into the base (history entry). A row that cannot be converted
   * (open orders, ready parcels in stock…) is reported and stays a normal product; the others go through.
   */
  async confirm(tenantId: string, actorUserId: string | null, rows: ConfirmCandidateRow[]): Promise<ConfirmCandidatesResult> {
    if (!Array.isArray(rows) || rows.length === 0) throw new BadRequestException(apiMessage('common.required', { field: 'rows' }))
    if (rows.length > MAX_ROWS_PER_CONFIRM) throw new BadRequestException(apiMessage('common.invalid', { field: 'rows' }))
    // Shopify as the stock master: units are not ours to move (the next sync would overwrite a merge).
    const mergeStock = !(await this.channelIsMaster(tenantId))
    const result: ConfirmCandidatesResult = { converted: [], failed: [], mergeSkipped: !mergeStock }

    for (const row of rows) {
      const offers = Array.isArray(row?.offers) ? row.offers : []
      try {
        const clean = offers.map((o) => {
          const n = Math.trunc(Number(o?.n))
          if (!o?.variantId || !o?.baseVariantId || !Number.isFinite(n) || n < 1 || n > MAX_OFFER_QUANTITY) {
            throw new BadRequestException(apiMessage('inventory.offerQuantityInvalid', { max: MAX_OFFER_QUANTITY }))
          }
          return { variantId: o.variantId, baseVariantId: o.baseVariantId, qty: n }
        })
        const res = await this.offers.apply(tenantId, actorUserId, String(row?.productId ?? ''), {
          offers: clean,
          mergeStock,
          multiplyByQuantity: true,
        })
        // A confirmed variant is no longer "ignored".
        await this.prisma.quantityOfferIgnore.deleteMany({ where: { tenantId, variantId: { in: clean.map((o) => o.variantId) } } })
        result.converted.push({
          productId: row.productId,
          offers: res.applied.length,
          mergedUnits: res.merged.reduce((sum, m) => sum + m.baseUnitsAdded, 0),
        })
      } catch (err) {
        const product = await this.prisma.product
          .findFirst({ where: { id: String(row?.productId ?? ''), tenantId }, select: { title: true } })
          .catch(() => null)
        result.failed.push({ productId: String(row?.productId ?? ''), productTitle: product?.title ?? '', ...apiReasonFromError(err) })
      }
    }
    return result
  }

  /** Multipliers for channel variants that collapsed into one ERP item (no variant is converted). */
  confirmChannel(tenantId: string, rows: ConfirmChannelRow[]): Promise<ConfirmChannelResult> {
    return this.channelUnits.confirm(tenantId, rows)
  }

  ignoreChannel(tenantId: string, mappingIds: string[]): Promise<{ ignored: number }> {
    return this.channelUnits.ignore(tenantId, mappingIds)
  }

  /** « Ignorer »: these variants are not proposed again. */
  async ignore(tenantId: string, variantIds: string[]): Promise<{ ignored: number }> {
    const ids = [...new Set((Array.isArray(variantIds) ? variantIds : []).filter((id) => typeof id === 'string' && id))]
    if (!ids.length) throw new BadRequestException(apiMessage('common.required', { field: 'variantIds' }))
    const owned = await this.prisma.variant.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true } })
    if (!owned.length) return { ignored: 0 }
    const res = await this.prisma.quantityOfferIgnore.createMany({
      data: owned.map((v) => ({ tenantId, variantId: v.id })),
      skipDuplicates: true,
    })
    return { ignored: res.count }
  }

  /** Bring every ignored variant back into the candidate list. */
  async resetIgnored(tenantId: string): Promise<{ restored: number }> {
    const res = await this.prisma.quantityOfferIgnore.deleteMany({ where: { tenantId } })
    const channel = await this.channelUnits.resetIgnored(tenantId)
    return { restored: res.count + channel.restored }
  }
}
