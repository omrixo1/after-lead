import { Injectable, NotFoundException } from '@nestjs/common'
import { OrderStatus, Prisma, ProductStatus } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import { loadBundleFreeMap } from './kit-component-free'
import { kitComponentDisplayTitle } from './kit-component-title'
import { titleLooksLikeKit } from './kit-shopify-marker'
import type { StoredOrderLine } from './inventory.types'

export type KitCandidateDto = {
  variantId: string
  productId: string
  title: string
  variantTitle: string
  sku: string | null
  imageUrl: string | null
  price: number
  /** Why it was flagged. */
  reason: 'title' | 'shopify_pending'
  boutique: { id: string; name: string } | null
  /** Orders (non-cancelled) that already contain this variant. */
  orderCount: number
}

const OPEN_FOR_RELEASE: OrderStatus[] = [
  OrderStatus.PENDING,
  OrderStatus.CONFIRMED,
  OrderStatus.AWAITING_STOCK,
  OrderStatus.AWAITING_PARCEL,
  OrderStatus.PACKING,
]

/**
 * « Kits à définir » — same review loop as quantity-offer candidates.
 * Detection is on-demand (title heuristics + kitPendingShopify). Ignore uses kitIgnoredAt.
 */
@Injectable()
export class KitCandidatesService {
  constructor(private readonly prisma: PrismaService) {}

  async count(tenantId: string): Promise<{ total: number }> {
    const items = await this.list(tenantId)
    return { total: items.items.length }
  }

  async list(tenantId: string): Promise<{ items: KitCandidateDto[] }> {
    const ignored = await this.ignoredIds(tenantId)
    const pendingIds = await this.pendingShopifyIds(tenantId)

    const rows = await this.prisma.variant.findMany({
      where: {
        tenantId,
        isQuantityOffer: false,
        // Already a defined commercial kit → not a candidate.
        NOT: {
          AND: [{ isBundle: true }, { bundleComponents: { some: {} } }],
        },
        product: { status: { not: ProductStatus.ARCHIVED } },
        requiresShipping: true,
      },
      take: 500,
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        productId: true,
        title: true,
        sku: true,
        price: true,
        imageUrl: true,
        product: { select: { title: true, imageUrl: true } },
        brandListings: {
          take: 1,
          select: { boutique: { select: { id: true, name: true } } },
        },
        mappings: {
          where: { active: true },
          take: 1,
          select: {
            connection: {
              select: {
                id: true,
                name: true,
                salesChannel: { select: { boutique: { select: { id: true, name: true } } } },
              },
            },
          },
        },
      },
    })

    const candidates: Array<Omit<KitCandidateDto, 'orderCount'> & { orderCount?: number }> = []
    for (const r of rows) {
      if (ignored.has(r.id)) continue
      const fromShopify = pendingIds.has(r.id)
      const fromTitle = titleLooksLikeKit(r.product.title, r.title)
      if (!fromShopify && !fromTitle) continue
      const listingBoutique = r.brandListings[0]?.boutique ?? null
      const channelBoutique = r.mappings[0]?.connection?.salesChannel?.boutique ?? null
      const boutique = listingBoutique ?? channelBoutique
      candidates.push({
        variantId: r.id,
        productId: r.productId,
        title: r.product.title,
        variantTitle: r.title || '',
        sku: r.sku,
        imageUrl: r.imageUrl || r.product.imageUrl,
        price: Number(r.price),
        reason: fromShopify ? 'shopify_pending' : 'title',
        boutique: boutique ? { id: boutique.id, name: boutique.name } : null,
      })
    }

    const orderCounts = await this.orderCounts(
      tenantId,
      candidates.map((c) => c.variantId),
    )
    return {
      items: candidates.map((c) => ({
        ...c,
        orderCount: orderCounts.get(c.variantId) ?? 0,
      })),
    }
  }

  async ignore(tenantId: string, variantIds: string[]) {
    const ids = [...new Set(variantIds.map((id) => id?.trim()).filter(Boolean))]
    if (!ids.length) return { ignored: 0 }
    const result = await this.prisma.variant.updateMany({
      where: { tenantId, id: { in: ids } },
      data: {
        kitIgnoredAt: new Date(),
        kitPendingShopify: false,
      },
    })
    return { ignored: result.count }
  }

  /** After composition is defined: clear pending/ignore noise and stamp open order lines. */
  async afterKitDefined(tenantId: string, variantId: string) {
    const current = await this.prisma.variant.findFirst({
      where: { id: variantId, tenantId },
      select: { kitSource: true },
    })
    if (current) {
      await this.prisma.variant.update({
        where: { id: variantId },
        data: {
          kitPendingShopify: false,
          kitIgnoredAt: null,
          ...(current.kitSource === 'NONE' ? { kitSource: 'MANUAL' as const } : {}),
        },
      })
    }
    // Snapshot missing compositions on open lines so confirmation / UI see the kit.
    // Existing snapshots stay frozen until the merchant re-applies an edit.
    await this.releaseOrdersWithVariant(tenantId, variantId)
  }

  /**
   * Mark Shopify native kits whose components could not be resolved yet.
   * Cleared when components apply or the merchant defines/ignores the kit.
   */
  async markShopifyPending(tenantId: string, variantId: string) {
    await this.prisma.variant.updateMany({
      where: { id: variantId, tenantId },
      data: { kitPendingShopify: true },
    })
  }

  async clearShopifyPending(tenantId: string, variantId: string) {
    await this.prisma.variant.updateMany({
      where: { id: variantId, tenantId },
      data: { kitPendingShopify: false },
    })
  }

  /**
   * Variant ids among `variantIds` that are undefined probable kits (block stock / prep).
   */
  async undefinedKitVariantIds(tenantId: string, variantIds: string[]): Promise<Set<string>> {
    const ids = [...new Set(variantIds.filter(Boolean))]
    if (!ids.length) return new Set()
    const rows = await this.prisma.variant.findMany({
      where: {
        tenantId,
        id: { in: ids },
        isQuantityOffer: false,
      },
      select: {
        id: true,
        title: true,
        isBundle: true,
        kitIgnoredAt: true,
        kitPendingShopify: true,
        product: { select: { title: true } },
        bundleComponents: { select: { id: true }, take: 1 },
      },
    })
    const out = new Set<string>()
    for (const r of rows) {
      if (r.kitIgnoredAt) continue
      if (r.isBundle && r.bundleComponents.length > 0) continue
      // A catalogue kit with no composition is « À définir », whatever the title.
      if (r.isBundle && r.bundleComponents.length === 0) {
        out.add(r.id)
        continue
      }
      if (r.kitPendingShopify || titleLooksLikeKit(r.product.title, r.title)) {
        out.add(r.id)
      }
    }
    return out
  }

  /** Stamp bundleComponents on open order lines that still reference the bare kit variant. */
  private async releaseOrdersWithVariant(tenantId: string, variantId: string) {
    const kit = await this.prisma.variant.findFirst({
      where: { id: variantId, tenantId, isBundle: true, isQuantityOffer: false },
      include: {
        bundleComponents: {
          select: {
            componentVariantId: true,
            qty: true,
            componentVariant: {
              select: { title: true, costPrice: true, product: { select: { title: true } } },
            },
          },
        },
        product: { select: { title: true } },
      },
    })
    if (!kit?.bundleComponents.length) return

    const freeMap = await loadBundleFreeMap(this.prisma, [kit.id])
    const components = kit.bundleComponents.map((c) => ({
      variantId: c.componentVariantId,
      componentVariantId: c.componentVariantId,
      qty: c.qty,
      title: kitComponentDisplayTitle(c.componentVariant.product.title, c.componentVariant.title) || undefined,
      unitCost: c.componentVariant.costPrice != null ? Number(c.componentVariant.costPrice) : null,
      free: freeMap.get(`${kit.id}:${c.componentVariantId}`) ?? false,
    }))

    const orders = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT o.id
      FROM "Order" o, jsonb_array_elements(o."lines") l
      WHERE o."tenantId" = ${tenantId}
        AND o."status"::text IN (${Prisma.join(OPEN_FOR_RELEASE.map((s) => s))})
        AND l->>'variantId' = ${variantId}
      LIMIT 500
    `)

    for (const o of orders) {
      const row = await this.prisma.order.findFirst({
        where: { id: o.id, tenantId },
        select: { id: true, lines: true },
      })
      if (!row) continue
      const lines = (Array.isArray(row.lines) ? row.lines : []) as StoredOrderLine[]
      let changed = false
      const next = lines.map((line) => {
        if (line.variantId !== variantId) return line
        if (line.isBundle && line.bundleComponents?.length) return line
        changed = true
        return {
          ...line,
          isBundle: true,
          bundleComponents: components,
        }
      })
      if (!changed) continue
      await this.prisma.order.update({
        where: { id: row.id },
        data: { lines: next as unknown as Prisma.InputJsonValue },
      })
    }
  }

  private async ignoredIds(tenantId: string): Promise<Set<string>> {
    const rows = await this.prisma.variant.findMany({
      where: { tenantId, kitIgnoredAt: { not: null } },
      select: { id: true },
    })
    return new Set(rows.map((r) => r.id))
  }

  private async pendingShopifyIds(tenantId: string): Promise<Set<string>> {
    const rows = await this.prisma.variant.findMany({
      where: { tenantId, kitPendingShopify: true },
      select: { id: true },
    })
    return new Set(rows.map((r) => r.id))
  }

  private async orderCounts(tenantId: string, variantIds: string[]): Promise<Map<string, number>> {
    const out = new Map<string, number>()
    const ids = [...new Set(variantIds.filter(Boolean))]
    if (!ids.length) return out
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100)
      const rows = await this.prisma.$queryRaw<Array<{ variantId: string; n: number }>>(Prisma.sql`
        SELECT l->>'variantId' AS "variantId", COUNT(DISTINCT o.id)::int AS n
        FROM "Order" o, jsonb_array_elements(o."lines") l
        WHERE o."tenantId" = ${tenantId}
          AND o."status"::text <> ${OrderStatus.CANCELLED}
          AND l->>'variantId' IN (${Prisma.join(chunk)})
        GROUP BY 1
      `)
      for (const r of rows) if (r.variantId) out.set(r.variantId, Number(r.n) || 0)
    }
    return out
  }

  /** Resolve a candidate for the define editor (preselect). */
  async getOne(tenantId: string, variantId: string) {
    const list = await this.list(tenantId)
    const item = list.items.find((i) => i.variantId === variantId)
    if (!item) throw new NotFoundException(apiMessage('inventory.variantNotFound'))
    return item
  }
}
