import type { OrderStatus } from '@prisma/client'

export function mapExternalApiStatusToErp(
  status: string | null | undefined,
): OrderStatus {
  const s = (status ?? '').trim().toLowerCase()
  switch (s) {
    case 'confirmed':
    case 'confirm':
    case 'processing':
      return 'CONFIRMED'
    case 'shipped':
    case 'delivered':
    case 'fulfilled':
      return 'SHIPPED'
    case 'cancelled':
    case 'canceled':
      return 'CANCELLED'
    case 'returned':
    case 'refunded':
      return 'RETURNED'
    case 'open':
    case 'pending':
    default:
      return 'OPEN'
  }
}

export function normalizeExternalStoreId(raw: string | null | undefined): string {
  const s = (raw ?? '').trim().toLowerCase()
  if (!s) return 'default'
  return s.replace(/[^a-z0-9._-]/g, '-').slice(0, 64) || 'default'
}

export function fieldStr(value: unknown): string {
  if (value == null) return ''
  if (typeof value === 'object') return ''
  return String(value).trim()
}

export function fieldNumber(value: unknown): number {
  const n = Number.parseFloat(fieldStr(value).replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}
