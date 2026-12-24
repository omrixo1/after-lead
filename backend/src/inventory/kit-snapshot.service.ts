import { ConflictException, Injectable, Optional } from '@nestjs/common'
import { ModuleRef } from '@nestjs/core'
import { OrderStatus, Prisma } from '@prisma/client'

import { ActivityLogService } from '../activity/activity-log.service'
import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import { loadBundleFreeMap } from './kit-component-free'
import { kitComponentDisplayTitle } from './kit-component-title'
import {
  KIT_OPEN_ORDER_STATUSES,
  lineKitComponents,
  snapshotFromCatalog,
  type KitSnapshotComponent,
} from './kit-snapshot'
import type { StoredOrderLine } from './inventory.types'

type Tx = Prisma.TransactionClient

@Injectable()
export class KitSnapshotService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly moduleRef: ModuleRef,
    @Optional() private readonly activity?: ActivityLogService,
  ) {}

  async catalogSnapshot(tenantId: string, variantId: string, db: Tx | PrismaService = this.prisma) {
    const kit = await db.variant.findFirst({
      where: { id: variantId, tenantId, isBundle: true },
      select: {
        id: true,
        isQuantityOffer: true,
        bundleComponents: {
          select: {
            componentVariantId: true,
            qty: true,
            componentVariant: {
              select: { title: true, costPrice: true, product: { select: { title: true } } },
            },
          },
        },
      },
    })
    if (!kit?.bundleComponents.length) return [] as KitSnapshotComponent[]
    const freeMap = await loadBundleFreeMap(db, [kit.id])
    return snapshotFromCatalog(
      kit.bundleComponents.map((c) => ({
        componentVariantId: c.componentVariantId,
        qty: c.qty,
        title: kitComponentDisplayTitle(c.componentVariant.product.title, c.componentVariant.title),
        unitCost: c.componentVariant.costPrice != null ? Number(c.componentVariant.costPrice) : null,
        free: freeMap.get(`${kit.id}:${c.componentVariantId}`) ?? false,
      })),
    )
  }

  /**
   * Freeze kit / offer components onto lines.
   * `refreshFromCatalog`: first confirmation — take the composition as of confirm.
   * Otherwise keep an existing snapshot (later catalog edits never rewrite it).
   */
  async freezeLines(
    tenantId: string,
    lines: StoredOrderLine[],
    db: Tx | PrismaService,
    opts: { refreshFromCatalog: boolean },
  ): Promise<{ lines: StoredOrderLine[]; changed: boolean }> {
    const variantIds = [
      ...new Set(lines.map((l) => l.variantId).filter((id): id is string => Boolean(id))),
    ]
    if (!variantIds.length) return { lines, changed: false }
    const variants = await db.variant.findMany({
      where: { tenantId, id: { in: variantIds }, isBundle: true },
      select: { id: true },
    })
    const bundleIds = new Set(variants.map((v) => v.id))
    if (!bundleIds.size) return { lines, changed: false }

    const snapshots = new Map<string, KitSnapshotComponent[]>()
    for (const id of bundleIds) {
      snapshots.set(id, await this.catalogSnapshot(tenantId, id, db))
    }

    let changed = false
    const next = lines.map((line) => {
      if (!line.variantId || !bundleIds.has(line.variantId)) return line
      const existing = lineKitComponents(line)
      if (!opts.refreshFromCatalog && existing.length) return line
      const snap = snapshots.get(line.variantId) ?? []
      if (!snap.length) return line
      changed = true
      return { ...line, isBundle: true, bundleComponents: snap }
    })
    return { lines: next, changed }
  }

  async countOpenOrders(tenantId: string, variantId: string): Promise<number> {
    const rows = await this.prisma.$queryRaw<Array<{ n: number }>>(Prisma.sql`
      SELECT COUNT(DISTINCT o.id)::int AS n
      FROM "Order" o, jsonb_array_elements(o."lines") l
      WHERE o."tenantId" = ${tenantId}
        AND o."status"::text IN (${Prisma.join([...KIT_OPEN_ORDER_STATUSES])})
        AND l->>'variantId' = ${variantId}
    `)
    return Number(rows[0]?.n) || 0
  }

  async assertApplyChoice(tenantId: string, variantId: string, applyToOpenOrders: boolean | undefined) {
    const openOrderCount = await this.countOpenOrders(tenantId, variantId)
    if (openOrderCount > 0 && applyToOpenOrders === undefined) {
      throw new ConflictException({
        ...apiMessage('inventory.kitOpenOrders', { count: openOrderCount }),
        openOrderCount,
      })
    }
    return openOrderCount
  }

  /** Re-write snapshots on open orders that use this kit, then re-reserve if needed. */
  async resnapshotOpenOrders(args: {
    tenantId: string
    variantId: string
    actorUserId?: string | null
  }) {
    const snap = await this.catalogSnapshot(args.tenantId, args.variantId)
    if (!snap.length) return { updated: 0 }
    const orders = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT o.id
      FROM "Order" o, jsonb_array_elements(o."lines") l
      WHERE o."tenantId" = ${args.tenantId}
        AND o."status"::text IN (${Prisma.join([...KIT_OPEN_ORDER_STATUSES])})
        AND l->>'variantId' = ${args.variantId}
      LIMIT 500
    `)
    let updated = 0
    const reservedLike = new Set<OrderStatus>([
      OrderStatus.CONFIRMED,
      OrderStatus.AWAITING_PARCEL,
      OrderStatus.AWAITING_STOCK,
      OrderStatus.PACKING,
      OrderStatus.READY_TO_SHIP,
    ])
    for (const o of orders) {
      const row = await this.prisma.order.findFirst({
        where: { id: o.id, tenantId: args.tenantId },
        select: { id: true, status: true, lines: true },
      })
      if (!row) continue
      const lines = (Array.isArray(row.lines) ? row.lines : []) as StoredOrderLine[]
      let changed = false
      const next = lines.map((line) => {
        if (line.variantId !== args.variantId) return line
        changed = true
        return { ...line, isBundle: true, bundleComponents: snap }
      })
      if (!changed) continue
      await this.prisma.order.update({
        where: { id: row.id },
        data: { lines: next as unknown as Prisma.InputJsonValue },
      })
      updated += 1
      if (reservedLike.has(row.status)) {
        const { OrderTransitionService } = await import('../orders/order-transition.service')
        const transitions = this.moduleRef.get(OrderTransitionService, { strict: false })
        await transitions?.reReserveAfterLineChange({
          tenantId: args.tenantId,
          orderId: row.id,
          actorUserId: args.actorUserId ?? undefined,
        })
      }
    }
    return { updated }
  }

  /** Stamp composition on open lines that still have no snapshot (kit just defined). */
  async stampMissingSnapshots(tenantId: string, variantId: string) {
    const snap = await this.catalogSnapshot(tenantId, variantId)
    if (!snap.length) return
    const orders = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT o.id
      FROM "Order" o, jsonb_array_elements(o."lines") l
      WHERE o."tenantId" = ${tenantId}
        AND o."status"::text IN (${Prisma.join([...KIT_OPEN_ORDER_STATUSES])})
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
        if (lineKitComponents(line).length) return line
        changed = true
        return { ...line, isBundle: true, bundleComponents: snap }
      })
      if (!changed) continue
      await this.prisma.order.update({
        where: { id: row.id },
        data: { lines: next as unknown as Prisma.InputJsonValue },
      })
    }
  }

  async auditComposition(args: {
    tenantId: string
    actorUserId?: string | null
    variantId: string
    title?: string | null
    openOrderCount: number
    applyToOpenOrders: boolean
    components: Array<{ componentVariantId: string; qty: number; free?: boolean }>
  }) {
    if (!this.activity) return
    await this.activity.record({
      tenantId: args.tenantId,
      action: 'inventory.kit.composition_updated',
      actorUserId: args.actorUserId ?? null,
      entityType: 'Variant',
      entityId: args.variantId,
      entityRef: args.title ?? args.variantId,
      metadata: {
        openOrderCount: args.openOrderCount,
        applyToOpenOrders: args.applyToOpenOrders,
        components: args.components,
      },
    })
  }
}
