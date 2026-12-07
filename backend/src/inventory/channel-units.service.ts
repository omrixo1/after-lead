import { BadRequestException, Injectable, Optional } from '@nestjs/common'
import { OrderStatus, Prisma } from '@prisma/client'

import { apiMessage, apiReasonFromError, type ApiReasonFields } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import {
  detectSameSkuGroup,
  type CandidateReason,
  type CandidateSource,
  type CandidateStatus,
  type CandidateVariant,
} from './quantity-offer-candidates'
import { applyUnitsPerItem, normalizeUnitsPerItem } from './mapping-units'
import { MAX_OFFER_QUANTITY } from './quantity-offer-parse'
import { OFFER_BLOCKING_STATUSES } from './quantity-offers.service'
import { normalizeShopifyGidOrId } from './shopify-id'
import { StockPushService } from './stock-push.service'
import { WmsPrepackService } from './wms-prepack.service'

/** Orders that still carry no stock: their lines are rewritten in physical units when a multiplier is confirmed. */
const REWRITE_STATUSES: OrderStatus[] = [OrderStatus.PENDING, OrderStatus.POSTPONED, OrderStatus.UNREACHABLE]
/** Orders that hold (or may hold) stock sized with the old quantities: the multiplier waits until they are processed. */
const BLOCKING_STATUSES: string[] = [...OFFER_BLOCKING_STATUSES, OrderStatus.ON_HOLD]

export type ChannelCandidateItemDto = {
  mappingId: string
  connectionName: string
  channelTitle: string
  channelPrice: number | null
  baseMappingId: string
  baseTitle: string
  basePrice: number | null
  n: number
  source: CandidateSource
  status: CandidateStatus
  reason: CandidateReason | null
  ratio: number | null
  /** Open orders hold stock for this channel variant: confirming is refused until they are processed. */
  blocked: boolean
}

export type ChannelCandidateRowDto = {
  /** ERP item the channel variants collapsed into. */
  variantId: string
  productId: string
  productTitle: string
  variantTitle: string
  sku: string | null
  imageUrl: string | null
  status: CandidateStatus
  items: ChannelCandidateItemDto[]
}

export type ChannelCandidatesDto = {
  rows: ChannelCandidateRowDto[]
  ready: number
  review: number
  ignored: number
  /** Channel variants whose title/price are not stored yet (next catalog sync fills them): not analysed. */
  awaitingSync: number
}

export type ConfirmChannelRow = { mappingId: string; n: number }

export type ConfirmChannelResult = {
  converted: Array<{ mappingId: string; n: number; ordersRewritten: number }>
  failed: Array<{ mappingId: string; title: string } & ApiReasonFields>
}

const MAX_ROWS_PER_CONFIRM = 300

/**
 * Channel variants that share ONE ERP item ("1 pièce" / "2 pièces" with the same SKU collapse into a single ERP
 * variant). The deterministic rules of the offers page read their stored channel title / price and propose a
 * multiplier N per channel variant (ProductMapping.unitsPerItem). Nothing changes until the merchant confirms;
 * "Ignorer" is remembered (unitsPerItemIgnoredAt). No variant is split or converted.
 */
@Injectable()
export class ChannelUnitsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly stockPush?: StockPushService,
    @Optional() private readonly prepack?: WmsPrepackService,
  ) {}

  private num(value: { toString(): string } | null | undefined): number | null {
    return value == null ? null : Number(value.toString())
  }

  /** Open (stock-holding) orders per mapping: channel variants whose order lines would be sized with N = 1. */
  private async openOrderCount(
    tenantId: string,
    mappings: Array<{ id: string; connectionId: string; externalVariantId: string }>,
    statuses: string[],
  ): Promise<Map<string, { count: number; numbers: string[] }>> {
    const out = new Map<string, { count: number; numbers: string[] }>()
    if (!mappings.length) return out
    const byConnection = new Map<string, Map<string, string>>()
    for (const m of mappings) {
      const ids = byConnection.get(m.connectionId) ?? new Map<string, string>()
      ids.set(normalizeShopifyGidOrId(m.externalVariantId), m.id)
      byConnection.set(m.connectionId, ids)
    }
    const orders = await this.prisma.order.findMany({
      where: {
        tenantId,
        connectionId: { in: [...byConnection.keys()] },
        status: { in: statuses as OrderStatus[] },
      },
      select: { id: true, connectionId: true, externalNumber: true, lines: true },
    })
    for (const o of orders) {
      const ids = o.connectionId ? byConnection.get(o.connectionId) : undefined
      if (!ids || !Array.isArray(o.lines)) continue
      const hit = new Set<string>()
      for (const l of o.lines as Array<Record<string, unknown>>) {
        if (l?.unitsPerItem != null) continue // already in physical units
        const ext = normalizeShopifyGidOrId(l?.externalVariantId != null ? String(l.externalVariantId) : '')
        const mappingId = ext ? ids.get(ext) : undefined
        if (mappingId) hit.add(mappingId)
      }
      for (const mappingId of hit) {
        const cur = out.get(mappingId) ?? { count: 0, numbers: [] }
        cur.count += 1
        if (cur.numbers.length < 5) cur.numbers.push(o.externalNumber ?? o.id.slice(-6))
        out.set(mappingId, cur)
      }
    }
    return out
  }

  async list(tenantId: string): Promise<ChannelCandidatesDto> {
    const mappings = await this.prisma.productMapping.findMany({
      where: {
        connection: { tenantId },
        active: true,
        variantId: { not: null },
        variant: { isBundle: false, isQuantityOffer: false, product: { status: { not: 'ARCHIVED' } } },
      },
      select: {
        id: true,
        connectionId: true,
        externalVariantId: true,
        externalVariantTitle: true,
        externalPrice: true,
        unitsPerItem: true,
        unitsPerItemIgnoredAt: true,
        variantId: true,
        connection: { select: { name: true } },
        variant: {
          select: {
            id: true,
            title: true,
            sku: true,
            productId: true,
            imageUrl: true,
            product: { select: { title: true, imageUrl: true } },
          },
        },
      },
    })

    const groups = new Map<string, typeof mappings>()
    for (const m of mappings) {
      const key = `${m.variantId}\u0000${m.connectionId}`
      groups.set(key, [...(groups.get(key) ?? []), m])
    }

    type Found = { mapping: (typeof mappings)[number]; item: ReturnType<typeof detectSameSkuGroup>[number] }
    const found: Found[] = []
    let ignored = 0
    let awaitingSync = 0
    for (const group of groups.values()) {
      if (group.length < 2) continue
      if (group.some((m) => !m.externalVariantTitle)) {
        awaitingSync += group.filter((m) => !m.externalVariantTitle).length
        continue
      }
      const v = group[0]!.variant!
      const candidates: CandidateVariant[] = group.map((m) => ({
        id: m.id,
        productId: v.productId,
        productTitle: v.product.title,
        title: m.externalVariantTitle ?? '',
        sku: v.sku ?? 'x',
        price: this.num(m.externalPrice),
      }))
      const byId = new Map(group.map((m) => [m.id, m]))
      for (const item of detectSameSkuGroup(candidates)) {
        const mapping = byId.get(item.variantId)!
        if (mapping.unitsPerItem > 1) continue // already confirmed
        if (mapping.unitsPerItemIgnoredAt) {
          ignored += 1
          continue
        }
        found.push({ mapping, item })
      }
    }

    const blocked = await this.openOrderCount(
      tenantId,
      found.map((f) => f.mapping),
      BLOCKING_STATUSES,
    )
    const byMappingId = new Map(mappings.map((m) => [m.id, m]))

    const rows = new Map<string, ChannelCandidateRowDto>()
    for (const { mapping, item } of found) {
      const v = mapping.variant!
      const base = byMappingId.get(item.baseVariantId)!
      const row =
        rows.get(v.id) ??
        ({
          variantId: v.id,
          productId: v.productId,
          productTitle: v.product.title,
          variantTitle: v.title,
          sku: v.sku,
          imageUrl: v.imageUrl ?? v.product.imageUrl ?? null,
          status: 'ready',
          items: [],
        } satisfies ChannelCandidateRowDto)
      row.items.push({
        mappingId: mapping.id,
        connectionName: mapping.connection.name,
        channelTitle: mapping.externalVariantTitle ?? '',
        channelPrice: this.num(mapping.externalPrice),
        baseMappingId: base.id,
        baseTitle: base.externalVariantTitle ?? '',
        basePrice: this.num(base.externalPrice),
        n: item.n,
        source: item.source,
        status: item.status,
        reason: item.reason,
        ratio: item.ratio,
        blocked: blocked.has(mapping.id),
      })
      if (item.status === 'review') row.status = 'review'
      rows.set(v.id, row)
    }
    const list = [...rows.values()].sort((a, b) => a.productTitle.localeCompare(b.productTitle))
    return {
      rows: list,
      ready: list.filter((r) => r.status === 'ready').length,
      review: list.filter((r) => r.status === 'review').length,
      ignored,
      awaitingSync,
    }
  }

  /**
   * Confirm multipliers. A mapping whose open orders already hold stock is refused (reported, left untouched);
   * orders that hold no stock yet (En attente, Reportée, Injoignable) are rewritten in physical units.
   */
  async confirm(tenantId: string, rows: ConfirmChannelRow[]): Promise<ConfirmChannelResult> {
    if (!Array.isArray(rows) || rows.length === 0) throw new BadRequestException(apiMessage('common.required', { field: 'rows' }))
    if (rows.length > MAX_ROWS_PER_CONFIRM) throw new BadRequestException(apiMessage('common.invalid', { field: 'rows' }))
    const result: ConfirmChannelResult = { converted: [], failed: [] }
    const pushVariants = new Set<string>()

    for (const row of rows) {
      const mappingId = String(row?.mappingId ?? '')
      const mapping = await this.prisma.productMapping.findFirst({
        where: { id: mappingId, connection: { tenantId } },
        select: {
          id: true,
          connectionId: true,
          externalVariantId: true,
          externalVariantTitle: true,
          unitsPerItem: true,
          variantId: true,
          active: true,
        },
      })
      try {
        const n = Math.trunc(Number(row?.n))
        if (!mapping?.variantId || !mapping.active) throw new BadRequestException(apiMessage('inventory.mappingNotFound'))
        if (!Number.isFinite(n) || n < 2 || n > MAX_OFFER_QUANTITY) {
          throw new BadRequestException(apiMessage('inventory.offerQuantityInvalid', { max: MAX_OFFER_QUANTITY }))
        }
        const current = normalizeUnitsPerItem(mapping.unitsPerItem)
        if (current === n) {
          result.converted.push({ mappingId, n, ordersRewritten: 0 })
          continue
        }
        // Orders edited by hand lose the multiplier metadata: a confirmed multiplier is never rewritten silently.
        if (current > 1) throw new BadRequestException(apiMessage('inventory.unitsAlreadySet', { n: current }))
        const open = (await this.openOrderCount(tenantId, [mapping], BLOCKING_STATUSES)).get(mapping.id)
        if (open) {
          throw new BadRequestException(
            apiMessage('inventory.unitsOpenOrders', { count: open.count, numbers: open.numbers.join(', ') }),
          )
        }
        const ordersRewritten = await this.prisma.$transaction(async (tx) => {
          await tx.productMapping.update({
            where: { id: mapping.id },
            data: { unitsPerItem: n, unitsPerItemIgnoredAt: null },
          })
          return this.rewritePendingOrders(tx, tenantId, mapping, n)
        })
        pushVariants.add(mapping.variantId)
        result.converted.push({ mappingId, n, ordersRewritten })
      } catch (err) {
        result.failed.push({
          mappingId,
          title: mapping?.externalVariantTitle ?? '',
          ...apiReasonFromError(err),
        })
      }
    }
    // Shop stock for the converted variants is now floor(available / N).
    for (const id of pushVariants) this.stockPush?.scheduleVariantPush(tenantId, id)
    // A confirmed multiplier is an offer size: the ×N bag format exists from now on.
    if (pushVariants.size) await this.prepack?.syncFormats(tenantId, [...pushVariants], null, { replan: true })
    return result
  }

  /** Orders without stock yet that contain this channel variant: lines stored in physical units from now on. */
  private async rewritePendingOrders(
    tx: Prisma.TransactionClient,
    tenantId: string,
    mapping: { id: string; connectionId: string; externalVariantId: string },
    n: number,
  ): Promise<number> {
    const target = normalizeShopifyGidOrId(mapping.externalVariantId)
    const orders = await tx.order.findMany({
      where: { tenantId, connectionId: mapping.connectionId, status: { in: REWRITE_STATUSES } },
      select: { id: true, lines: true },
    })
    let rewritten = 0
    for (const o of orders) {
      if (!Array.isArray(o.lines)) continue
      let changed = false
      const next = (o.lines as Array<Record<string, unknown>>).map((l) => {
        const ext = normalizeShopifyGidOrId(l?.externalVariantId != null ? String(l.externalVariantId) : '')
        if (ext !== target || l.unitsPerItem != null || l.mappingStatus !== 'MAPPED') return l
        const out = applyUnitsPerItem(l, n)
        if (out !== l) changed = true
        return out
      })
      if (!changed) continue
      await tx.order.update({ where: { id: o.id }, data: { lines: next as unknown as Prisma.InputJsonValue } })
      rewritten += 1
    }
    return rewritten
  }

  /** « Ignorer » : ces variantes canal ne sont plus proposées. */
  async ignore(tenantId: string, mappingIds: string[]): Promise<{ ignored: number }> {
    const ids = [...new Set((Array.isArray(mappingIds) ? mappingIds : []).filter((id) => typeof id === 'string' && id))]
    if (!ids.length) throw new BadRequestException(apiMessage('common.required', { field: 'mappingIds' }))
    const res = await this.prisma.productMapping.updateMany({
      where: { id: { in: ids }, connection: { tenantId } },
      data: { unitsPerItemIgnoredAt: new Date() },
    })
    return { ignored: res.count }
  }

  async resetIgnored(tenantId: string): Promise<{ restored: number }> {
    const res = await this.prisma.productMapping.updateMany({
      where: { connection: { tenantId }, unitsPerItemIgnoredAt: { not: null } },
      data: { unitsPerItemIgnoredAt: null },
    })
    return { restored: res.count }
  }
}
