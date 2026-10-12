import type { OrderStatus } from '@prisma/client'

/** Rang monotone : un webhook externe ne peut jamais baisser ce rang. */
const RANK: Record<OrderStatus, number> = {
  PENDING: 10,
  CONFIRMED: 20,
  READY: 30,
  SHIPPED: 40,
  DELIVERED: 50,
  PAID: 50,
  RETURNED: 60,
  CANCELLED: 100,
}

export function orderStatusRank(status: OrderStatus): number {
  return RANK[status] ?? 0
}

export function canCancelFromExternal(status: OrderStatus): boolean {
  return status === 'PENDING' || status === 'CONFIRMED'
}

export function isEditableByExternal(status: OrderStatus): boolean {
  return status === 'PENDING'
}

export function mapExternalStatusHint(external?: string | null): OrderStatus | null {
  if (!external) return null
  const s = external.toLowerCase()
  if (s.includes('cancel')) return 'CANCELLED'
  if (s.includes('fulfill') || s.includes('ship')) return 'SHIPPED'
  if (s.includes('deliver')) return 'DELIVERED'
  if (s.includes('paid')) return 'PAID'
  if (s.includes('confirm')) return 'CONFIRMED'
  return null
}
