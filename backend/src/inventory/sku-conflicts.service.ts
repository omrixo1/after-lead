import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common'

import type { Prisma } from '@prisma/client'

import { AppRegistry } from '../apps/core/app-registry'
import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import { pushScopeState } from './stock-sync.service'
import { QuantityOfferCandidatesService } from './quantity-offer-candidates.service'
import type { SkuConflictKind } from './quantity-offer-candidates'
import { MAX_OFFER_QUANTITY } from './quantity-offer-parse'
import { QuantityOffersService } from './quantity-offers.service'
import { assertSkusFree, lockSkus } from './sku-uniqueness'
import { NOT_HELD_LEVEL } from './stock-position'

export type SkuConflictVariantDto = {
  variantId: string
  productId: string
  productTitle: string
  variantTitle: string
  sku: string
  price: number | null
  imageUrl: string | null
  onHand: number
  available: number
  channels: Array<{ connectionId: string; connectionName: string; provider: string; externalVariantId: string; canPushSku: boolean }>
}

export type SkuConflictDto = {
  /** Normalised SKU (lower-case): identifies the conflict. */
  key: string
  sku: string
  kind: SkuConflictKind
  variants: SkuConflictVariantDto[]
}

export type ResolveSameInput = {
  /** Every variant but the base: "this one is the base × N". */
  offers: Array<{ variantId: string; baseVariantId: string; qty: number }>
  mergeStock?: boolean
  multiplyByQuantity?: boolean
}

export type ResolveDifferentInput = {
  items: Array<{ variantId: string; sku: string }>
  /** Also rename the SKU on the sales channel (Shopify write_inventory). */
  pushToChannel?: boolean
}

export type ResolveDifferentResult = {
  updated: number
  /** Channel renames that went through / failed (the ERP SKU is changed either way). */
  pushed: number
  pushFailed: Array<{ variantId: string; connectionName: string; message: string }>
}

const norm = (sku: string | null | undefined) => (sku ?? '').trim().toLowerCase()

/**
 * « Conflits SKU »: the same SKU on several physical items that are not a consistent quantity offer.
 * The sync never merges them; the merchant decides — « Même article » (base × N, through the usual quantity-offer
 * conversion) or « Articles différents » (a unique SKU for each, optionally pushed to the channel).
 */
@Injectable()
export class SkuConflictsService {
  private readonly logger = new Logger(SkuConflictsService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly candidates: QuantityOfferCandidatesService,
    private readonly offers: QuantityOffersService,
    @Optional() private readonly registry?: AppRegistry,
  ) {}

  async count(tenantId: string): Promise<{ total: number }> {
    const { conflicts } = await this.candidates.analyse(tenantId)
    return { total: conflicts.length }
  }

  async list(tenantId: string): Promise<{ total: number; rows: SkuConflictDto[] }> {
    const { conflicts, byId } = await this.candidates.analyse(tenantId)
    const ids = conflicts.flatMap((c) => c.variantIds)
    if (!ids.length) return { total: 0, rows: [] }

    const [levels, mappings] = await Promise.all([
      this.prisma.inventoryLevel.findMany({
        where: { variantId: { in: ids }, warehouse: { archivedAt: null }, ...NOT_HELD_LEVEL },
        select: { variantId: true, onHand: true, reserved: true, qualityControl: true, damaged: true, safetyStock: true },
      }),
      this.prisma.productMapping.findMany({
        where: { variantId: { in: ids }, active: true, connection: { tenantId } },
        select: {
          variantId: true,
          externalVariantId: true,
          inventoryItemId: true,
          connection: { select: { id: true, name: true, provider: true } },
        },
      }),
    ])
    const stock = new Map<string, { onHand: number; available: number }>()
    for (const l of levels) {
      const cur = stock.get(l.variantId) ?? { onHand: 0, available: 0 }
      cur.onHand += l.onHand
      cur.available += Math.max(0, l.onHand - l.reserved - l.qualityControl - l.damaged - l.safetyStock)
      stock.set(l.variantId, cur)
    }
    const channels = new Map<string, SkuConflictVariantDto['channels']>()
    for (const m of mappings) {
      if (!m.variantId) continue
      const list = channels.get(m.variantId) ?? []
      const adapter = this.registry?.tryGet?.(m.connection.provider)
      list.push({
        connectionId: m.connection.id,
        connectionName: m.connection.name,
        provider: m.connection.provider,
        externalVariantId: m.externalVariantId,
        canPushSku: Boolean(adapter?.writeVariantSku && m.inventoryItemId),
      })
      channels.set(m.variantId, list)
    }

    const rows = conflicts.map((c): SkuConflictDto => {
      const variants = c.variantIds
        .map((id) => byId.get(id))
        .filter((l): l is NonNullable<typeof l> => Boolean(l))
        .map((l): SkuConflictVariantDto => {
          const s = stock.get(l.candidate.id)
          return {
            variantId: l.candidate.id,
            productId: l.candidate.productId,
            productTitle: l.candidate.productTitle,
            variantTitle: l.candidate.title ?? '',
            sku: l.candidate.sku ?? '',
            price: l.candidate.price,
            imageUrl: l.imageUrl,
            onHand: s?.onHand ?? 0,
            available: s?.available ?? 0,
            channels: channels.get(l.candidate.id) ?? [],
          }
        })
        .sort((a, b) => a.productTitle.localeCompare(b.productTitle) || a.variantTitle.localeCompare(b.variantTitle))
      return { key: c.key, sku: variants[0]?.sku ?? c.key, kind: c.kind, variants }
    })
    rows.sort((a, b) => a.sku.localeCompare(b.sku))
    return { total: rows.length, rows }
  }

  /** « Même article »: the other variants become base × N (same conversion as Offres de quantité). */
  async resolveSame(tenantId: string, actorUserId: string | null, input: ResolveSameInput) {
    const offers = Array.isArray(input?.offers) ? input.offers : []
    if (!offers.length) throw new BadRequestException(apiMessage('common.required', { field: 'offers' }))
    const ids = [...new Set(offers.flatMap((o) => [o.variantId, o.baseVariantId]))]
    const rows = await this.prisma.variant.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, productId: true, sku: true },
    })
    const byId = new Map(rows.map((r) => [r.id, r]))
    for (const o of offers) {
      const offer = byId.get(o.variantId)
      const base = byId.get(o.baseVariantId)
      if (!offer || !base) throw new BadRequestException(apiMessage('inventory.variantNotFound'))
      // Only variants that really share a SKU can be declared « same article ».
      if (!norm(offer.sku) || norm(offer.sku) !== norm(base.sku)) {
        throw new BadRequestException(apiMessage('common.invalid', { field: 'offers' }))
      }
      const n = Math.trunc(Number(o.qty))
      if (!Number.isFinite(n) || n < 1 || n > MAX_OFFER_QUANTITY) {
        throw new BadRequestException(apiMessage('inventory.offerQuantityInvalid', { max: MAX_OFFER_QUANTITY }))
      }
    }
    const byProduct = new Map<string, ResolveSameInput['offers']>()
    for (const o of offers) {
      const productId = byId.get(o.variantId)!.productId
      byProduct.set(productId, [...(byProduct.get(productId) ?? []), o])
    }
    let converted = 0
    for (const [productId, list] of byProduct) {
      await this.offers.apply(tenantId, actorUserId, productId, {
        offers: list,
        mergeStock: input.mergeStock,
        multiplyByQuantity: input.multiplyByQuantity,
      })
      converted += list.length
    }
    return { converted }
  }

  private loadMappings(db: Prisma.TransactionClient, tenantId: string, variantId: string) {
    return db.productMapping.findMany({
      where: { variantId, active: true, connection: { tenantId } },
      include: { connection: true },
    })
  }

  /** « Articles différents »: every listed variant gets its own unique SKU (optionally pushed to its channel). */
  async resolveDifferent(tenantId: string, input: ResolveDifferentInput): Promise<ResolveDifferentResult> {
    const items = (Array.isArray(input?.items) ? input.items : []).map((i) => ({
      variantId: String(i?.variantId ?? ''),
      sku: String(i?.sku ?? '').trim(),
    }))
    if (!items.length || items.some((i) => !i.variantId || !i.sku)) {
      throw new BadRequestException(apiMessage('common.required', { field: 'sku' }))
    }
    const seen = new Set<string>()
    for (const i of items) {
      if (seen.has(i.variantId)) throw new BadRequestException(apiMessage('common.invalid', { field: 'items' }))
      seen.add(i.variantId)
    }
    const variants = await this.prisma.variant.findMany({
      where: { tenantId, id: { in: items.map((i) => i.variantId) } },
      select: { id: true, sku: true, isBundle: true, requiresShipping: true, product: { select: { title: true } } },
    })
    if (variants.length !== items.length) throw new NotFoundException(apiMessage('inventory.variantNotFound'))
    const byId = new Map(variants.map((v) => [v.id, v]))
    // Two of the renamed variants cannot take the same SKU.
    const taken = new Map<string, string>()
    for (const i of items) {
      const k = norm(i.sku)
      const other = taken.get(k)
      if (other) throw new BadRequestException(apiMessage('inventory.skuInUse', { sku: i.sku, product: other }))
      taken.set(k, byId.get(i.variantId)!.product.title)
    }
    const result: ResolveDifferentResult = { updated: 0, pushed: 0, pushFailed: [] }
    const ids = items.map((x) => x.variantId)
    // Check + write for ALL renamed variants in one transaction under per-SKU advisory locks: a concurrent save
    // of the same SKU waits, then sees it taken. The channel pushes happen after the commit.
    const mappingsByVariant = await this.prisma.$transaction(
      async (tx) => {
        await lockSkus(tx, tenantId, items.map((i) => i.sku))
        // The new SKUs must be free among every OTHER stockable item (the ones renamed together are checked above).
        const physical = items.filter((i) => {
          const v = byId.get(i.variantId)!
          return !v.isBundle && v.requiresShipping
        })
        if (physical.length) await assertSkusFree(tx, tenantId, physical.map((i) => i.sku), ids)
        const out = new Map<string, Awaited<ReturnType<typeof this.loadMappings>>>()
        for (const i of items) {
          out.set(i.variantId, await this.loadMappings(tx, tenantId, i.variantId))
          await tx.variant.update({ where: { id: i.variantId }, data: { sku: i.sku } })
          await tx.productMapping.updateMany({
            where: { variantId: i.variantId, connection: { tenantId } },
            data: { sku: i.sku },
          })
        }
        return out
      },
      { timeout: 15_000 },
    )
    result.updated = items.length
    for (const i of items) {
      const mappings = mappingsByVariant.get(i.variantId) ?? []
      if (!input.pushToChannel) continue
      for (const m of mappings) {
        const adapter = this.registry?.tryGet?.(m.connection.provider)
        const fail = (message: string) =>
          result.pushFailed.push({ variantId: i.variantId, connectionName: m.connection.name, message })
        if (!adapter?.writeVariantSku || !m.inventoryItemId) {
          fail('unsupported')
          continue
        }
        if (pushScopeState(m.connection) === 'needs_reconnect') {
          fail('scope')
          continue
        }
        try {
          await adapter.writeVariantSku(m.connection, { inventoryItemId: m.inventoryItemId, sku: i.sku })
          // The channel now carries the new SKU: remember it so the next sync keeps it as is.
          await this.prisma.productMapping.update({ where: { id: m.id }, data: { externalSku: i.sku } })
          result.pushed += 1
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          this.logger.warn(`sku push ${m.connection.provider} ${i.variantId}: ${message}`)
          fail(message)
        }
      }
    }
    return result
  }
}
