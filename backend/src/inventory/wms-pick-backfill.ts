import { OrderStatus, PickTaskStatus, type PrismaClient } from '@prisma/client'

type Reader = Pick<PrismaClient, 'tenantInventorySettings' | 'order' | 'pickTask' | 'wmsPrepackAllocation'>

export type PackingWithoutPickTask = {
  id: string
  tenantId: string
  externalNumber: string | null
  warehouseId: string | null
  updatedAt: Date
}

/** PACKING orders of WMS tenants with no pick task (cancelled tasks aside) and no ready parcel. Read-only. */
export async function findPackingWithoutPickTask(
  prisma: Reader,
  tenantId?: string | null,
): Promise<PackingWithoutPickTask[]> {
  const wmsTenants = await prisma.tenantInventorySettings.findMany({
    where: { wmsEnabled: true, ...(tenantId ? { tenantId } : {}) },
    select: { tenantId: true },
  })
  if (!wmsTenants.length) return []
  const orders = await prisma.order.findMany({
    where: {
      tenantId: { in: wmsTenants.map((t) => t.tenantId) },
      status: OrderStatus.PACKING,
      cancelled: false,
    },
    select: { id: true, tenantId: true, externalNumber: true, warehouseId: true, updatedAt: true },
    orderBy: { updatedAt: 'asc' },
  })
  if (!orders.length) return []
  const withTask = await prisma.pickTask.findMany({
    where: { orderId: { in: orders.map((o) => o.id) }, status: { not: PickTaskStatus.CANCELLED } },
    select: { orderId: true },
    distinct: ['orderId'],
  })
  const withParcel = await prisma.wmsPrepackAllocation.findMany({
    where: { orderId: { in: orders.map((o) => o.id) }, status: { in: ['RESERVED', 'USED'] } },
    select: { orderId: true },
  })
  const has = new Set([...withTask.map((t) => t.orderId), ...withParcel.map((a) => a.orderId)])
  return orders.filter((o) => !has.has(o.id))
}
