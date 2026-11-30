import { BadRequestException, Injectable } from '@nestjs/common'
import { FulfillmentServiceMode, Prisma } from '@prisma/client'

import { apiMessage } from '../../common/api-text'
import { PrismaService } from '../../prisma/prisma.service'
import {
  planShipperItems,
  variantLabel,
  type ShipperItemProblem,
  type ShipperItemsPlan,
  type ShipperOrderLine,
  type ShipperVariantInfo,
} from './shipper-items'

export type ShipperLinkStatus = 'linked' | 'not_created' | 'sku_missing' | 'duplicate'

export type ShipperLinkRow = {
  variantId: string
  productTitle: string
  variantTitle: string
  sku: string | null
  imageUrl: string | null
  status: ShipperLinkStatus
  /** The Shipper product it is linked to. */
  shipper: { mappingId: string; name: string | null; sku: string | null; manual: boolean } | null
}

export type ShipperLinkOption = {
  mappingId: string
  name: string | null
  sku: string | null
  /** Already linked to another After Lead variant (it cannot be picked twice). */
  linkedVariantId: string | null
}

const PAGE_SIZE = 50

function orderLines(raw: unknown): ShipperOrderLine[] {
  return Array.isArray(raw) ? (raw as ShipperOrderLine[]) : []
}

/** Where a physical, sellable After Lead variant is (not a pack: packs are sent as their components). */
function physicalVariants(tenantId: string): Prisma.VariantWhereInput {
  return { tenantId, isBundle: false, requiresShipping: true, product: { status: 'ACTIVE' } }
}

/**
 * Links between After Lead variants and the products created BY HAND on Shipper. The link is the SKU (= Shipper
 * « Référence »), written by « Synchroniser les produits Shipper », or chosen manually for exceptions.
 */
@Injectable()
export class ShipperProductLinkService {
  constructor(private readonly prisma: PrismaService) {}

  /** The Shipper account that sends the REAL products (delivery only, generic parcel off); null = no check applies. */
  async realProductsAccount(tenantId: string): Promise<{ id: string } | null> {
    return this.prisma.fulfillmentAccount.findFirst({
      where: {
        tenantId,
        provider: 'shipper',
        status: 'CONNECTED',
        serviceMode: FulfillmentServiceMode.DELIVERY_ONLY,
        genericParcel: false,
      },
      select: { id: true },
    })
  }

  private async variantInfos(
    tenantId: string,
    variantIds: string[],
  ): Promise<Map<string, ShipperVariantInfo>> {
    const out = new Map<string, ShipperVariantInfo>()
    let pending = [...new Set(variantIds)]
    // Packs hold components (a component can itself be listed in another line): two rounds are enough.
    for (let round = 0; round < 3 && pending.length; round += 1) {
      const rows = await this.prisma.variant.findMany({
        where: { tenantId, id: { in: pending } },
        select: {
          id: true,
          sku: true,
          title: true,
          price: true,
          requiresShipping: true,
          isBundle: true,
          product: { select: { title: true } },
          bundleComponents: { select: { componentVariantId: true, qty: true } },
        },
      })
      const next: string[] = []
      for (const v of rows) {
        out.set(v.id, {
          id: v.id,
          sku: v.sku,
          title: v.title,
          productTitle: v.product.title,
          price: Number(v.price),
          requiresShipping: v.requiresShipping,
          isBundle: v.isBundle,
          components: v.bundleComponents.map((c) => ({ variantId: c.componentVariantId, qty: c.qty })),
        })
        for (const c of v.bundleComponents) if (!out.has(c.componentVariantId)) next.push(c.componentVariantId)
      }
      pending = [...new Set(next)]
    }
    return out
  }

  private async links(accountId: string, variantIds: string[]): Promise<Map<string, string>> {
    if (!variantIds.length) return new Map()
    const rows = await this.prisma.fulfillmentProductMapping.findMany({
      where: { accountId, active: true, variantId: { in: variantIds } },
      orderBy: [{ manualLink: 'desc' }, { updatedAt: 'desc' }],
      select: { variantId: true, externalVariantId: true },
    })
    const out = new Map<string, string>()
    for (const r of rows) if (r.variantId && !out.has(r.variantId)) out.set(r.variantId, r.externalVariantId)
    return out
  }

  /** The items Shipper receives for this order, or what is missing on Shipper. */
  async plan(
    tenantId: string,
    accountId: string,
    order: { lines: unknown; total: unknown; shippingFee: unknown },
  ): Promise<ShipperItemsPlan> {
    const lines = orderLines(order.lines)
    const ids = lines.map((l) => (typeof l.variantId === 'string' ? l.variantId : '')).filter(Boolean)
    const variants = await this.variantInfos(tenantId, ids)
    const needed = new Set<string>()
    for (const v of variants.values()) {
      if (v.isBundle) for (const c of v.components) needed.add(c.variantId)
      else needed.add(v.id)
    }
    const links = await this.links(accountId, [...needed])
    return planShipperItems({
      lines,
      variants,
      links,
      total: Number(order.total ?? 0) - Number(order.shippingFee ?? 0),
    })
  }

  /** Scan time: orders whose products are not all on Shipper, with what is missing. Empty when no check applies. */
  async problemsForOrders(
    tenantId: string,
    orders: Array<{ id: string; lines: unknown }>,
  ): Promise<Map<string, ShipperItemProblem[]>> {
    const out = new Map<string, ShipperItemProblem[]>()
    if (!orders.length) return out
    const account = await this.realProductsAccount(tenantId)
    if (!account) return out
    const allLines = orders.map((o) => orderLines(o.lines))
    const ids = allLines.flat().map((l) => (typeof l.variantId === 'string' ? l.variantId : '')).filter(Boolean)
    const variants = await this.variantInfos(tenantId, ids)
    const needed = new Set<string>()
    for (const v of variants.values()) {
      if (v.isBundle) for (const c of v.components) needed.add(c.variantId)
      else needed.add(v.id)
    }
    const links = await this.links(account.id, [...needed])
    orders.forEach((o, i) => {
      const { problems } = planShipperItems({ lines: allLines[i]!, variants, links, total: 0 })
      if (problems.length) out.set(o.id, problems)
    })
    return out
  }

  async options(tenantId: string): Promise<{ options: ShipperLinkOption[] }> {
    const account = await this.requireAccount(tenantId)
    const rows = await this.prisma.fulfillmentProductMapping.findMany({
      where: { accountId: account.id, active: true },
      orderBy: [{ name: 'asc' }],
      select: { id: true, name: true, externalSku: true, variantId: true },
    })
    return {
      options: rows.map((r) => ({
        mappingId: r.id,
        name: r.name,
        sku: r.externalSku,
        linkedVariantId: r.variantId,
      })),
    }
  }

  private async requireAccount(tenantId: string) {
    const account = await this.prisma.fulfillmentAccount.findFirst({
      where: { tenantId, provider: 'shipper', status: 'CONNECTED' },
      select: { id: true, lastProductSyncAt: true },
    })
    if (!account) throw new BadRequestException(apiMessage('apps.shipperProductNotFound'))
    return account
  }

  /** Settings table: every After Lead variant that can be sent, and whether it exists on Shipper. */
  async table(
    tenantId: string,
    q: { search?: string; status?: string; page?: number },
  ): Promise<{
    rows: ShipperLinkRow[]
    page: number
    pageSize: number
    total: number
    counts: { all: number; linked: number; notCreated: number; skuMissing: number }
    lastProductSyncAt: string | null
  }> {
    const account = await this.requireAccount(tenantId)
    const linkedWhere: Prisma.VariantWhereInput = {
      fulfillmentMappings: { some: { accountId: account.id, active: true } },
    }
    const noSku: Prisma.VariantWhereInput = { OR: [{ sku: null }, { sku: '' }] }
    const base = physicalVariants(tenantId)
    const search = q.search?.trim()
    const searchWhere: Prisma.VariantWhereInput = search
      ? {
          OR: [
            { sku: { contains: search, mode: 'insensitive' } },
            { title: { contains: search, mode: 'insensitive' } },
            { product: { title: { contains: search, mode: 'insensitive' } } },
          ],
        }
      : {}
    const byStatus: Record<string, Prisma.VariantWhereInput> = {
      linked: linkedWhere,
      not_created: { NOT: [linkedWhere, noSku] },
      sku_missing: { AND: [noSku, { NOT: linkedWhere }] },
    }
    const where: Prisma.VariantWhereInput = {
      AND: [base, searchWhere, q.status && byStatus[q.status] ? byStatus[q.status]! : {}],
    }
    const page = Math.max(1, Math.trunc(q.page ?? 1))
    const [total, all, linked, skuMissing, rows] = await Promise.all([
      this.prisma.variant.count({ where }),
      this.prisma.variant.count({ where: base }),
      this.prisma.variant.count({ where: { tenantId, AND: [base, linkedWhere] } }),
      this.prisma.variant.count({ where: { tenantId, AND: [base, byStatus.sku_missing!] } }),
      this.prisma.variant.findMany({
        where,
        orderBy: [{ product: { title: 'asc' } }, { title: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          id: true,
          sku: true,
          title: true,
          imageUrl: true,
          product: { select: { title: true, imageUrl: true } },
          fulfillmentMappings: {
            where: { accountId: account.id, active: true },
            orderBy: [{ manualLink: 'desc' }, { updatedAt: 'desc' }],
            take: 1,
            select: { id: true, name: true, externalSku: true, manualLink: true },
          },
        },
      }),
    ])
    // Several Shipper products sharing one Référence cannot be linked by SKU: say so instead of « not created ».
    const skus = rows.map((r) => (r.sku ?? '').trim().toLowerCase()).filter(Boolean)
    const sameSku = skus.length
      ? await this.prisma.fulfillmentProductMapping.findMany({
          where: { accountId: account.id, active: true, variantId: null, externalSku: { not: null } },
          select: { externalSku: true },
        })
      : []
    const dupes = new Map<string, number>()
    for (const m of sameSku) {
      const key = (m.externalSku ?? '').trim().toLowerCase()
      if (skus.includes(key)) dupes.set(key, (dupes.get(key) ?? 0) + 1)
    }
    return {
      rows: rows.map((r) => {
        const mapping = r.fulfillmentMappings[0] ?? null
        const sku = (r.sku ?? '').trim()
        const status: ShipperLinkStatus = mapping
          ? 'linked'
          : !sku
            ? 'sku_missing'
            : (dupes.get(sku.toLowerCase()) ?? 0) > 1
              ? 'duplicate'
              : 'not_created'
        return {
          variantId: r.id,
          productTitle: r.product.title,
          variantTitle: r.title.trim().toLowerCase() === r.product.title.trim().toLowerCase() ? '' : r.title,
          sku: r.sku,
          imageUrl: r.imageUrl ?? r.product.imageUrl,
          status,
          shipper: mapping
            ? { mappingId: mapping.id, name: mapping.name, sku: mapping.externalSku, manual: mapping.manualLink }
            : null,
        }
      }),
      page,
      pageSize: PAGE_SIZE,
      total,
      counts: { all, linked, notCreated: all - linked - skuMissing, skuMissing },
      lastProductSyncAt: account.lastProductSyncAt?.toISOString() ?? null,
    }
  }

  /** Manual link (an exception to the SKU match); `mappingId` null removes the link. */
  async link(tenantId: string, variantId: string, mappingId: string | null) {
    const account = await this.requireAccount(tenantId)
    const variant = await this.prisma.variant.findFirst({
      where: { id: variantId, ...physicalVariants(tenantId) },
      select: { id: true },
    })
    if (!variant) throw new BadRequestException(apiMessage('apps.shipperProductNotFound'))
    if (mappingId) {
      const mapping = await this.prisma.fulfillmentProductMapping.findFirst({
        where: { id: mappingId, accountId: account.id, active: true },
        select: { id: true, variantId: true },
      })
      if (!mapping) throw new BadRequestException(apiMessage('apps.shipperProductNotFound'))
      if (mapping.variantId && mapping.variantId !== variantId) {
        throw new BadRequestException(apiMessage('apps.shipperProductAlreadyLinked'))
      }
    }
    await this.prisma.$transaction([
      this.prisma.fulfillmentProductMapping.updateMany({
        where: { accountId: account.id, variantId },
        data: { variantId: null, manualLink: false },
      }),
      ...(mappingId
        ? [
            this.prisma.fulfillmentProductMapping.updateMany({
              where: { id: mappingId, accountId: account.id },
              data: { variantId, manualLink: true },
            }),
          ]
        : []),
    ])
    return { ok: true as const }
  }
}
