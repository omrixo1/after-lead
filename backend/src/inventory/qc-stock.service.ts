import { Injectable } from '@nestjs/common'

import { PrismaService } from '../prisma/prisma.service'

export type QcMovementLike = {
  qty: number
  fromBucket: string | null
  toBucket: string | null
  orderId: string | null
  createdAt: Date
}

export type QcLot = { qty: number; enteredAt: Date; orderId: string | null }

/**
 * Rejoue les mouvements d’un compartiment QC en FIFO : la date d’entrée
 * et les commandes liées des articles encore présents sont celles des
 * plus anciens lots non soldés.
 */
export function computeQcLots(movements: QcMovementLike[], currentQty: number): QcLot[] {
  const lots: QcLot[] = []
  const sorted = [...movements].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
  for (const m of sorted) {
    if (m.toBucket === 'QC' && m.qty > 0) {
      lots.push({ qty: m.qty, enteredAt: m.createdAt, orderId: m.orderId })
    } else if (m.fromBucket === 'QC') {
      let remaining = Math.abs(m.qty)
      while (remaining > 0 && lots.length) {
        const head = lots[0]
        const take = Math.min(head.qty, remaining)
        head.qty -= take
        remaining -= take
        if (head.qty <= 0) lots.shift()
      }
    }
  }
  // Aligne sur le solde réel du niveau (mouvements anciens sans buckets, etc.).
  let total = lots.reduce((sum, lot) => sum + lot.qty, 0)
  while (total > currentQty && lots.length) {
    const head = lots[0]
    const take = Math.min(head.qty, total - currentQty)
    head.qty -= take
    total -= take
    if (head.qty <= 0) lots.shift()
  }
  return lots
}

export type QcItemView = {
  variantId: string
  warehouseId: string
  warehouseName: string
  productTitle: string
  variantTitle: string
  sku: string | null
  qty: number
  /** Entrée du plus ancien article encore en QC. */
  enteredAt: string
  ageHours: number
  overdue: boolean
  orders: Array<{ id: string; externalNumber: string | null }>
}

/** Articles bloqués en contrôle qualité, par variante × entrepôt. */
@Injectable()
export class QcStockService {
  constructor(private readonly prisma: PrismaService) {}

  async listQcItems(tenantId: string) {
    const settings = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId },
      select: { qcAlertHours: true },
    })
    const thresholdHours = settings?.qcAlertHours ?? 48

    const levels = await this.prisma.inventoryLevel.findMany({
      where: { qualityControl: { gt: 0 }, variant: { tenantId } },
      include: {
        variant: {
          select: {
            id: true,
            title: true,
            sku: true,
            product: { select: { title: true } },
          },
        },
        warehouse: { select: { id: true, name: true } },
      },
    })
    if (!levels.length) {
      return { items: [] as QcItemView[], thresholdHours, totalQty: 0, overdueCount: 0 }
    }

    const variantIds = [...new Set(levels.map((l) => l.variantId))]
    const warehouseIds = [...new Set(levels.map((l) => l.warehouseId))]
    const movements = await this.prisma.inventoryMovement.findMany({
      where: {
        tenantId,
        variantId: { in: variantIds },
        warehouseId: { in: warehouseIds },
        OR: [{ toBucket: 'QC' }, { fromBucket: 'QC' }],
      },
      orderBy: { createdAt: 'asc' },
      select: { variantId: true, warehouseId: true, qty: true, fromBucket: true, toBucket: true, orderId: true, createdAt: true },
    })
    const movementsByKey = new Map<string, QcMovementLike[]>()
    for (const m of movements) {
      const key = `${m.variantId}|${m.warehouseId}`
      const list = movementsByKey.get(key) ?? []
      list.push(m)
      movementsByKey.set(key, list)
    }

    const now = Date.now()
    type Internal = { view: QcItemView; orderIds: string[] }
    const internal: Internal[] = []
    for (const level of levels) {
      const lots = computeQcLots(
        movementsByKey.get(`${level.variantId}|${level.warehouseId}`) ?? [],
        level.qualityControl,
      )
      const enteredAt = lots[0]?.enteredAt ?? level.updatedAt
      const ageHours = Math.max(0, (now - enteredAt.getTime()) / 3_600_000)
      const orderIds = [...new Set(lots.map((lot) => lot.orderId).filter((id): id is string => Boolean(id)))]
      internal.push({
        orderIds,
        view: {
          variantId: level.variantId,
          warehouseId: level.warehouseId,
          warehouseName: level.warehouse.name,
          productTitle: level.variant.product.title,
          variantTitle: level.variant.title,
          sku: level.variant.sku,
          qty: level.qualityControl,
          enteredAt: enteredAt.toISOString(),
          ageHours: Math.round(ageHours * 10) / 10,
          overdue: ageHours > thresholdHours,
          orders: [],
        },
      })
    }

    // Résout les numéros de commandes liées (lots FIFO encore présents).
    const allOrderIds = [...new Set(internal.flatMap((i) => i.orderIds))]
    if (allOrderIds.length) {
      const orders = await this.prisma.order.findMany({
        where: { tenantId, id: { in: allOrderIds } },
        select: { id: true, externalNumber: true },
      })
      const byId = new Map(orders.map((o) => [o.id, o.externalNumber]))
      for (const entry of internal) {
        entry.view.orders = entry.orderIds.map((id) => ({ id, externalNumber: byId.get(id) ?? null }))
      }
    }
    const items = internal.map((i) => i.view)

    items.sort((a, b) => {
      if (a.overdue !== b.overdue) return a.overdue ? -1 : 1
      return b.ageHours - a.ageHours
    })
    return {
      items,
      thresholdHours,
      totalQty: items.reduce((sum, i) => sum + i.qty, 0),
      overdueCount: items.filter((i) => i.overdue).length,
    }
  }
}
