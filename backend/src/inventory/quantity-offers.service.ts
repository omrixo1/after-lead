import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { storedReason } from '../common/stored-reason'
import { PrismaService } from '../prisma/prisma.service'
import { MAX_OFFER_QUANTITY, loadOfferInfo, proposeQuantityOffers } from './quantity-offers'
import { StockPushService } from './stock-push.service'
import { StockService } from './stock.service'
import { normalizePrepackLines, prepackSignature } from './wms-prepack-match'
import { WmsPrepackService } from './wms-prepack.service'

/** Orders in these statuses hold (or are about to hold) stock computed from the current catalog. */
export const OFFER_BLOCKING_STATUSES = [
  'CONFIRMED',
  'AWAITING_PARCEL',
  'AWAITING_STOCK',
  'PACKING',
  'READY_TO_SHIP',
  'STORE_PICKUP',
] as const

export type ApplyOffersInput = {
  offers: Array<{ variantId: string; baseVariantId: string; qty: number; dedicatedPack?: boolean }>
  /** Move the offers' existing sellable stock into their base (only on explicit confirmation). */
  mergeStock?: boolean
  /** With mergeStock: 10 × "2 pièces" become 20 base units (default). false = add the figures as-is. */
  multiplyByQuantity?: boolean
}

type StockFact = { warehouseId: string; warehouseName: string; sellable: number; reserved: number }

/**
 * Quantity offers ("1 pièce / 2 pièces / 3 pièces" sold as variants of ONE physical item).
 * An offer is a bundle (Variant.isBundle) with exactly one component (base × N) flagged isQuantityOffer:
 * reservation, picking, shipping debit and returns are the existing bundle expansion.
 */
@Injectable()
export class QuantityOffersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
    private readonly prepack: WmsPrepackService,
    @Optional() private readonly stockPush?: StockPushService,
  ) {}

  // ——— Read ———

  /** Variants of a product with their offer config, stock facts, a name-based proposal and blockers. */
  async overview(tenantId: string, productId: string) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, tenantId },
      select: {
        id: true,
        title: true,
        variants: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            title: true,
            sku: true,
            isBundle: true,
            isQuantityOffer: true,
            offerDedicatedPack: true,
            bundleComponents: { select: { componentVariantId: true, qty: true } },
          },
        },
      },
    })
    if (!product) throw new NotFoundException(apiMessage('inventory.productNotFound'))
    const ids = product.variants.map((v) => v.id)
    const facts = await this.stockFacts(ids)
    const settings = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId },
      select: { reservationMode: true },
    })
    const proposal = proposeQuantityOffers(
      product.variants.filter((v) => !v.isBundle || v.isQuantityOffer).map((v) => ({ id: v.id, title: v.title })),
    )
    // Bases living in another product (SKU rule "BASE-x2"): listed so the dialog can show them.
    const inProduct = new Set(ids)
    const outsideIds = [
      ...new Set(
        product.variants.flatMap((v) => (v.isQuantityOffer ? v.bundleComponents.map((c) => c.componentVariantId) : [])),
      ),
    ].filter((id) => !inProduct.has(id))
    const externalBases = outsideIds.length
      ? (
          await this.prisma.variant.findMany({
            where: { tenantId, id: { in: outsideIds } },
            select: { id: true, title: true, sku: true, product: { select: { id: true, title: true } } },
          })
        ).map((b) => ({ id: b.id, title: b.title, sku: b.sku, productId: b.product.id, productTitle: b.product.title }))
      : []
    return {
      productId: product.id,
      productTitle: product.title,
      externalBases,
      parcelOnly: settings?.reservationMode === 'PARCEL_ONLY',
      maxQuantity: MAX_OFFER_QUANTITY,
      variants: product.variants.map((v) => {
        const comp = v.isQuantityOffer ? v.bundleComponents[0] : undefined
        const warehouses = facts.get(v.id) ?? []
        return {
          id: v.id,
          title: v.title,
          sku: v.sku,
          isPack: v.isBundle && !v.isQuantityOffer,
          isQuantityOffer: v.isQuantityOffer,
          offerDedicatedPack: v.offerDedicatedPack,
          baseVariantId: comp?.componentVariantId ?? null,
          qty: comp?.qty ?? null,
          sellable: warehouses.reduce((s, w) => s + w.sellable, 0),
          warehouses,
        }
      }),
      proposal,
      openOrders: await this.openOrders(tenantId, ids),
    }
  }

  private async stockFacts(variantIds: string[]): Promise<Map<string, StockFact[]>> {
    const out = new Map<string, StockFact[]>()
    if (!variantIds.length) return out
    const levels = await this.prisma.inventoryLevel.findMany({
      where: { variantId: { in: variantIds }, warehouse: { archivedAt: null } },
      select: {
        variantId: true,
        warehouseId: true,
        onHand: true,
        reserved: true,
        qualityControl: true,
        damaged: true,
        safetyStock: true,
        warehouse: { select: { name: true } },
      },
    })
    const byKey = new Map<string, StockFact & { variantId: string }>()
    for (const l of levels) {
      const key = `${l.variantId}:${l.warehouseId}`
      const row = byKey.get(key) ?? {
        variantId: l.variantId,
        warehouseId: l.warehouseId,
        warehouseName: l.warehouse?.name ?? l.warehouseId,
        sellable: 0,
        reserved: 0,
      }
      row.sellable += Math.max(0, l.onHand - l.reserved - l.qualityControl - l.damaged - l.safetyStock)
      row.reserved += l.reserved
      byKey.set(key, row)
    }
    for (const row of byKey.values()) {
      const { variantId, ...fact } = row
      out.set(variantId, [...(out.get(variantId) ?? []), fact])
    }
    return out
  }

  /** Open orders whose lines use any of these variants (their reservation was sized with the old catalog). */
  async openOrders(tenantId: string, variantIds: string[]) {
    if (!variantIds.length) return []
    return this.prisma.$queryRaw<Array<{ id: string; externalNumber: string | null; status: string }>>(Prisma.sql`
      SELECT o."id", o."externalNumber", o."status"::text AS "status"
      FROM "Order" o
      WHERE o."tenantId" = ${tenantId}
        AND o."status"::text IN (${Prisma.join([...OFFER_BLOCKING_STATUSES])})
        AND EXISTS (
          SELECT 1 FROM jsonb_array_elements(o."lines") l
          WHERE l->>'variantId' IN (${Prisma.join(variantIds)})
        )
      ORDER BY o."createdAt" DESC
      LIMIT 50
    `)
  }

  private async assertNoOpenOrders(tenantId: string, variantIds: string[]) {
    const open = await this.openOrders(tenantId, variantIds)
    if (!open.length) return
    throw new BadRequestException(
      apiMessage('inventory.offerOpenOrders', {
        count: open.length,
        numbers: open
          .slice(0, 5)
          .map((o) => o.externalNumber ?? o.id.slice(-6))
          .join(', '),
      }),
    )
  }

  // ——— Write ———

  /**
   * Make the given variants quantity offers of their base (or change N). One transaction:
   * flags + single bundle component + (optionally) stock merge with ledger entries.
   */
  async apply(tenantId: string, actorUserId: string | null, productId: string, input: ApplyOffersInput) {
    const offers = Array.isArray(input?.offers) ? input.offers : []
    if (!offers.length) throw new BadRequestException(apiMessage('common.required', { field: 'offers' }))

    const variants = await this.prisma.variant.findMany({
      where: { tenantId, productId },
      select: {
        id: true,
        title: true,
        isBundle: true,
        isQuantityOffer: true,
        packTemplateId: true,
        bundleComponents: { select: { componentVariantId: true, qty: true } },
      },
    })
    const byId = new Map(variants.map((v) => [v.id, v]))
    // The base is usually a variant of the same product, but may live in another product of the tenant
    // (SKU rule "BASE-x2": the 2-pack is its own product, its base is the single item).
    const outsideBaseIds = [...new Set(offers.map((o) => o.baseVariantId))].filter((id) => id && !byId.has(id))
    const outsideBases = outsideBaseIds.length
      ? await this.prisma.variant.findMany({
          where: { tenantId, id: { in: outsideBaseIds } },
          select: {
            id: true,
            title: true,
            isBundle: true,
            isQuantityOffer: true,
            packTemplateId: true,
            bundleComponents: { select: { componentVariantId: true, qty: true } },
          },
        })
      : []
    const baseById = new Map([...variants, ...outsideBases].map((v) => [v.id, v]))
    const offerIds = new Set(offers.map((o) => o.variantId))
    if (offerIds.size !== offers.length) throw new BadRequestException(apiMessage('common.invalid', { field: 'offers' }))

    for (const o of offers) {
      const offer = byId.get(o.variantId)
      const base = baseById.get(o.baseVariantId)
      if (!offer) throw new NotFoundException(apiMessage('inventory.variantNotFound'))
      if (offer.isBundle && !offer.isQuantityOffer) throw new BadRequestException(apiMessage('inventory.offerIsPack'))
      const n = Math.trunc(Number(o.qty))
      if (!Number.isFinite(n) || n < 1 || n > MAX_OFFER_QUANTITY) {
        throw new BadRequestException(apiMessage('inventory.offerQuantityInvalid', { max: MAX_OFFER_QUANTITY }))
      }
      // The base is a real stock item of the tenant: not itself, not a pack, not another offer.
      if (!base || base.id === offer.id || base.isBundle || offerIds.has(base.id)) {
        throw new BadRequestException(apiMessage('inventory.offerBaseInvalid'))
      }
    }

    // Only variants whose expansion changes need the "no open order" guarantee.
    const changing = offers.filter((o) => {
      const cur = byId.get(o.variantId)!
      const comp = cur.isQuantityOffer ? cur.bundleComponents[0] : undefined
      return !(comp && comp.componentVariantId === o.baseVariantId && comp.qty === Math.trunc(Number(o.qty)))
    })
    if (changing.length) await this.assertNoOpenOrders(tenantId, changing.map((o) => o.variantId))

    // Ready parcels of a variant that stops being a stock item would be orphaned.
    for (const o of changing) {
      const cur = byId.get(o.variantId)!
      if (cur.isQuantityOffer) continue
      const tpl = await this.prisma.wmsPackTemplate.findFirst({
        where: { tenantId, signature: prepackSignature([{ variantId: o.variantId, qty: 1 }]) },
        select: { id: true, code: true, stocks: { select: { qtyParcels: true } } },
      })
      if (tpl && tpl.stocks.some((s) => s.qtyParcels > 0)) {
        throw new BadRequestException(apiMessage('inventory.offerPrepackStock', { code: tpl.code }))
      }
    }

    const merged: Array<{
      variantId: string
      baseVariantId: string
      units: number
      baseUnitsAdded: number
      warehouses: Array<{ warehouseId: string; warehouseName: string; units: number }>
    }> = []
    const multiply = input.multiplyByQuantity !== false
    const facts = input.mergeStock ? await this.stockFacts(offers.map((o) => o.variantId)) : new Map<string, StockFact[]>()

    await this.prisma.$transaction(
      async (tx) => {
        for (const o of offers) {
          const n = Math.trunc(Number(o.qty))
          const cur = byId.get(o.variantId)!
          await tx.bundleComponent.deleteMany({ where: { bundleVariantId: o.variantId } })
          await tx.bundleComponent.create({
            data: { bundleVariantId: o.variantId, componentVariantId: o.baseVariantId, qty: n },
          })
          await tx.variant.update({
            where: { id: o.variantId },
            data: {
              isBundle: true,
              isQuantityOffer: true,
              offerDedicatedPack: Boolean(o.dedicatedPack),
              // Offers never own a ready-parcel model: the base's 1× bag (or the dedicated N× model) is used.
              packTemplateId: null,
            },
          })
          if (cur.packTemplateId) {
            await tx.wmsPackTemplate.updateMany({
              where: { id: cur.packTemplateId, tenantId, signature: prepackSignature([{ variantId: o.variantId, qty: 1 }]) },
              data: { active: false },
            })
          }

          if (!input.mergeStock) continue
          const perWarehouse = (facts.get(o.variantId) ?? []).filter((w) => w.sellable > 0)
          if (!perWarehouse.length) continue
          const base = baseById.get(o.baseVariantId)!
          const detail = `${cur.title || o.variantId} ×${n} → ${base.title || o.baseVariantId}`
          const row = { variantId: o.variantId, baseVariantId: o.baseVariantId, units: 0, baseUnitsAdded: 0, warehouses: [] as Array<{ warehouseId: string; warehouseName: string; units: number }> }
          for (const w of perWarehouse) {
            const added = multiply ? w.sellable * n : w.sellable
            const reason = storedReason('quantityOfferMerge', { detail }).reason
            await this.stock.applyOnHandDelta({
              tenantId,
              variantId: o.variantId,
              delta: -w.sellable,
              reason,
              actorUserId: actorUserId ?? undefined,
              type: 'ADJUST',
              warehouseId: w.warehouseId,
              tx,
              skipPromote: true,
              allowOfferStock: true,
            })
            await this.stock.applyOnHandDelta({
              tenantId,
              variantId: o.baseVariantId,
              delta: added,
              reason,
              actorUserId: actorUserId ?? undefined,
              type: 'ADJUST',
              warehouseId: w.warehouseId,
              tx,
              skipPromote: true,
            })
            row.units += w.sellable
            row.baseUnitsAdded += added
            row.warehouses.push({ warehouseId: w.warehouseId, warehouseName: w.warehouseName, units: w.sellable })
          }
          merged.push(row)
        }
      },
      { timeout: 120_000, maxWait: 15_000 },
    )

    // Dedicated N× models are matched by signature at reservation time; create them up front.
    for (const o of offers) {
      if (o.dedicatedPack) await this.ensureDedicatedTemplate(tenantId, actorUserId, o.variantId)
    }
    if (merged.length) await this.stock.promoteAwaitingStockFifo(tenantId).catch(() => undefined)
    this.refreshChannelStock(tenantId, offers.map((o) => o.baseVariantId))

    return {
      applied: offers.map((o) => ({ variantId: o.variantId, baseVariantId: o.baseVariantId, qty: Math.trunc(Number(o.qty)) })),
      merged,
    }
  }

  /** Back to a normal variant (no own stock yet: receive or re-sync it). */
  async remove(tenantId: string, variantId: string) {
    const v = await this.prisma.variant.findFirst({
      where: { id: variantId, tenantId },
      select: { id: true, isQuantityOffer: true, bundleComponents: { select: { componentVariantId: true } } },
    })
    if (!v) throw new NotFoundException(apiMessage('inventory.variantNotFound'))
    if (!v.isQuantityOffer) throw new BadRequestException(apiMessage('inventory.offerNotAnOffer'))
    await this.assertNoOpenOrders(tenantId, [variantId])
    await this.prisma.$transaction([
      this.prisma.bundleComponent.deleteMany({ where: { bundleVariantId: variantId } }),
      this.prisma.variant.update({
        where: { id: variantId },
        data: { isBundle: false, isQuantityOffer: false, offerDedicatedPack: false },
      }),
    ])
    this.refreshChannelStock(
      tenantId,
      v.bundleComponents.map((c) => c.componentVariantId),
    )
    return { ok: true as const }
  }

  /** Parcel mode: use a dedicated "N× base" bag first when free ones exist. */
  async setDedicatedPack(tenantId: string, actorUserId: string | null, variantId: string, on: boolean) {
    const v = await this.prisma.variant.findFirst({
      where: { id: variantId, tenantId },
      select: { id: true, isQuantityOffer: true },
    })
    if (!v) throw new NotFoundException(apiMessage('inventory.variantNotFound'))
    if (!v.isQuantityOffer) throw new BadRequestException(apiMessage('inventory.offerNotAnOffer'))
    await this.prisma.variant.update({ where: { id: variantId }, data: { offerDedicatedPack: on } })
    const template = on ? await this.ensureDedicatedTemplate(tenantId, actorUserId, variantId) : null
    return { ok: true as const, template }
  }

  /** WmsPackTemplate "N× base", found/created by signature (never linked through Variant.packTemplateId). */
  async ensureDedicatedTemplate(tenantId: string, actorUserId: string | null, offerVariantId: string) {
    const info = (await loadOfferInfo(this.prisma, [offerVariantId])).get(offerVariantId)
    if (!info) return null
    const lines = normalizePrepackLines([{ variantId: info.baseVariantId, qty: info.qty }])
    const signature = prepackSignature(lines)
    const existing = await this.prisma.wmsPackTemplate.findUnique({
      where: { tenantId_signature: { tenantId, signature } },
      select: { id: true, code: true, name: true, active: true },
    })
    if (existing) {
      if (!existing.active) {
        await this.prisma.wmsPackTemplate.update({ where: { id: existing.id }, data: { active: true } })
      }
      return { id: existing.id, code: existing.code, name: existing.name }
    }
    const offer = await this.prisma.variant.findFirst({
      where: { id: offerVariantId, tenantId },
      select: { title: true, product: { select: { title: true } } },
    })
    const created = await this.prepack.createTemplate(tenantId, actorUserId, {
      name: [offer?.product.title, offer?.title].filter(Boolean).join(' · ').slice(0, 120) || 'Offre',
      lines,
    })
    return { id: created.id, code: created.code, name: created.name }
  }

  private refreshChannelStock(tenantId: string, baseVariantIds: string[]) {
    for (const id of new Set(baseVariantIds)) this.stockPush?.scheduleVariantPush(tenantId, id)
  }
}
