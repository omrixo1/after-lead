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

export async function memberNamesByIds(
  prisma: PrismaService,
  tenantId: string,
  userIds: string[],
): Promise<Map<string, string | null>> {
  const nameById = new Map<string, string | null>()
  if (!userIds.length) return nameById
  const members = await prisma.membership.findMany({
    where: { tenantId, userId: { in: userIds } },
    select: { userId: true, user: { select: { fullName: true, email: true } } },
  })
  for (const member of members) {
    nameById.set(member.userId, memberDisplayName(member.user))
  }
  return nameById
}

export function originFromLoaded(
  order: OriginOrder,
  created: { actorUserId: string | null; createdAt: Date | string } | null,
  nameById: Map<string, string | null>,
): OrderOrigin {
  const shopName = order.boutique?.name?.trim() || order.connection?.name?.trim() || null
  if (order.leadImportBatchId) {
    const batch = order.leadImportBatch
    const actorId = batch?.createdBy ?? null
    return {
      kind: 'lead',
      actorName: actorId ? (nameById.get(actorId) ?? null) : null,
      campaignId: batch?.id ?? order.leadImportBatchId,
      campaignLabel: batch?.label ?? null,
      at: iso(batch?.createdAt ?? order.createdAt),
      shopName,
    }
  }
  if (isShopify(order)) {
    return {
      kind: 'shopify',
      actorName: null,
      campaignId: null,
      campaignLabel: null,
      at: iso(order.createdAt),
      shopName,
    }
  }
  if (isManual(order)) {
    const actorId = created?.actorUserId ?? null
    return {
      kind: 'manual',
      actorName: actorId ? (nameById.get(actorId) ?? null) : null,
      campaignId: null,
      campaignLabel: null,
      at: iso(created?.createdAt ?? order.createdAt),
      shopName,
    }
  }
  return {
    kind: 'channel',
    actorName: null,
    campaignId: null,
    campaignLabel: null,
    at: iso(order.createdAt),
    shopName,
  }
}

export async function originsForOrders(
  prisma: PrismaService,
  tenantId: string,
  orders: OriginOrder[],
): Promise<Map<string, OrderOrigin>> {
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
  const nameById = await memberNamesByIds(prisma, tenantId, userIds)

  for (const order of orders) {
    out.set(order.id, originFromLoaded(order, histByOrder.get(order.id) ?? null, nameById))
  }
  return out
}
