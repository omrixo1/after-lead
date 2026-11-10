import type { MembershipRole } from '@/auth/types'

/** Groupement transporteur / entrepôt / gouvernorat pour « Mettre en lot ». */

/** OWNER / TENANT_ADMIN toujours ; AGENT si réglage ON. */
export function canManualLotAttach(
  role: MembershipRole | null | undefined,
  allowAgents: boolean,
): boolean {
  if (role === 'OWNER' || role === 'TENANT_ADMIN') return true
  if (role === 'AGENT' && allowAgents) return true
  return false
}

export type LotAssignableOrder = {
  internalId: string
  id: string
  carrier: string
  carrierAccountId?: string | null
  warehouseId?: string | null
  warehouseName?: string | null
  governorate?: string | null
  lotId?: string | null
}

export type LotConflictGroup = {
  key: string
  carrierAccountId: string | null
  carrierLabel: string
  warehouseId: string | null
  warehouseLabel: string
  governorate: string | null
  orderIds: string[]
  orderRefs: string[]
}

export function lotGroupKey(
  order: Pick<LotAssignableOrder, 'carrierAccountId' | 'warehouseId' | 'governorate'>,
  groupByGov: boolean,
): string {
  const carrier = order.carrierAccountId ?? '__none__'
  const wh = order.warehouseId ?? '__none__'
  const gov = groupByGov
    ? (order.governorate ?? '').trim().toLowerCase() || '__none__'
    : '_'
  return `${carrier}|${wh}|${gov}`
}

export function groupOrdersForLot(
  orders: LotAssignableOrder[],
  groupByGov: boolean,
  noCarrierLabel = '—',
): LotConflictGroup[] {
  const map = new Map<string, LotConflictGroup>()
  for (const o of orders) {
    const key = lotGroupKey(o, groupByGov)
    const existing = map.get(key)
    if (existing) {
      existing.orderIds.push(o.internalId)
      existing.orderRefs.push(o.id)
      continue
    }
    map.set(key, {
      key,
      carrierAccountId: o.carrierAccountId ?? null,
      carrierLabel: o.carrier?.trim() || noCarrierLabel,
      warehouseId: o.warehouseId ?? null,
      warehouseLabel: o.warehouseName?.trim() || '—',
      governorate: groupByGov ? o.governorate ?? null : null,
      orderIds: [o.internalId],
      orderRefs: [o.id],
    })
  }
  return [...map.values()].sort((a, b) => a.carrierLabel.localeCompare(b.carrierLabel))
}

/** Capacité atteinte si limited et orderCount + add > capacity. */
export function wouldExceedLotCapacity(
  orderCount: number,
  capacity: number | null | undefined,
  adding: number,
): boolean {
  if (capacity == null || capacity <= 0) return false
  return orderCount + adding > capacity
}
