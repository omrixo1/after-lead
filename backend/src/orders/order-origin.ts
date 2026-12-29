import type { PrismaService } from '../prisma/prisma.service'

export type OrderOriginKind = 'lead' | 'manual' | 'shopify' | 'channel'

export type OrderOrigin = {
  kind: OrderOriginKind
  actorName: string | null
  campaignId: string | null
  campaignLabel: string | null
  at: string
  shopName: string | null
}

type OriginOrder = {
  id: string
  source: string
  isLead?: boolean | null
  leadImportBatchId?: string | null
  createdAt: Date | string
  boutique?: { name?: string | null } | null
  connection?: { name?: string | null; provider?: string | null } | null
  leadImportBatch?: {
    id: string
    label: string
    createdBy?: string | null
    createdAt?: Date | string | null
  } | null
}

export function memberDisplayName(user: { fullName?: string | null; email?: string | null } | null | undefined): string | null {
  const name = user?.fullName?.trim() || user?.email?.trim()
  return name || null
}

function iso(value: Date | string): string {
  return typeof value === 'string' ? value : value.toISOString()
}

function isShopify(order: OriginOrder): boolean {
  const source = (order.source ?? '').toLowerCase()
  const provider = (order.connection?.provider ?? '').toLowerCase()
  return source === 'shopify' || provider === 'shopify'
}

function isManual(order: OriginOrder): boolean {
  const source = (order.source ?? '').toLowerCase()
  return source === 'manual' || source === 'manual_cod' || source === 'test'
}

export async function originsForOrders(prisma: PrismaService, orders: OriginOrder[]): Promise<Map<string, OrderOrigin>> {
  const out = new Map<string, OrderOrigin>()
  if (!orders.length) return out

  const manualIds = orders.filter((o) => !o.leadImportBatchId && isManual(o)).map((o) => o.id)
  const firstHist = manualIds.length
    ? await prisma.orderStatusHistory.findMany({
        where: { orderId: { in: manualIds }, fromStatus: null },
        orderBy: { createdAt: 'asc' },
        select: { orderId: true, actorUserId: true, createdAt: true },
      })
    : []
  const histByOrder = new Map<string, { actorUserId: string | null; createdAt: Date }>()
  for (const row of firstHist) {
    if (!histByOrder.has(row.orderId)) histByOrder.set(row.orderId, row)
  }

  const userIds = [
    ...new Set(
      [
        ...orders.map((o) => o.leadImportBatch?.createdBy).filter((id): id is string => Boolean(id)),
        ...[...histByOrder.values()].map((h) => h.actorUserId).filter((id): id is string => Boolean(id)),
      ],
    ),
  ]
  const users = userIds.length
    ? await prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, fullName: true, email: true },
      })
    : []
  const nameById = new Map(users.map((u) => [u.id, memberDisplayName(u)]))

  for (const order of orders) {
    const shopName = order.boutique?.name?.trim() || order.connection?.name?.trim() || null
    if (order.leadImportBatchId) {
      const batch = order.leadImportBatch
      const actorId = batch?.createdBy ?? null
      out.set(order.id, {
        kind: 'lead',
        actorName: actorId ? (nameById.get(actorId) ?? null) : null,
        campaignId: batch?.id ?? order.leadImportBatchId,
        campaignLabel: batch?.label ?? null,
        at: iso(batch?.createdAt ?? order.createdAt),
        shopName,
      })
      continue
    }
    if (isShopify(order)) {
      out.set(order.id, {
        kind: 'shopify',
        actorName: null,
        campaignId: null,
        campaignLabel: null,
        at: iso(order.createdAt),
        shopName,
      })
      continue
    }
    if (isManual(order)) {
      const hist = histByOrder.get(order.id)
      const actorId = hist?.actorUserId ?? null
      out.set(order.id, {
        kind: 'manual',
        actorName: actorId ? (nameById.get(actorId) ?? null) : null,
        campaignId: null,
        campaignLabel: null,
        at: iso(hist?.createdAt ?? order.createdAt),
        shopName,
      })
      continue
    }
    out.set(order.id, {
      kind: 'channel',
      actorName: null,
      campaignId: null,
      campaignLabel: null,
      at: iso(order.createdAt),
      shopName,
    })
  }
  return out
}
