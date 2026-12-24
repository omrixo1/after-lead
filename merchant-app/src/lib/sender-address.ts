// i18n-ignore-file — completeness + dismiss helpers, no UI copy.
import { isSenderAddressComplete } from '@afterlead/shared'
import type { QueryClient } from '@tanstack/react-query'

import type { WarehouseRow } from '@/lib/inventory-api'
import { queryKeys, type QueryScope } from '@/lib/query-keys'
import { storageGet, storageSet } from '@/lib/storage'

export { isSenderAddressComplete }

export const SENDER_ADDRESS_BANNER_MS = 24 * 60 * 60 * 1000

export function defaultSenderWarehouse(list: WarehouseRow[]): WarehouseRow | undefined {
  return list.find((w) => w.isDefault && !w.archivedAt) ?? list.find((w) => !w.archivedAt) ?? list[0]
}

export function isSenderAddressBannerDismissed(now = Date.now()): boolean {
  const at = storageGet<number>('senderAddressBannerDismissedAt')
  if (at == null) return false
  return now - at < SENDER_ADDRESS_BANNER_MS
}

export function dismissSenderAddressBanner(now = Date.now()): void {
  storageSet('senderAddressBannerDismissedAt', now)
}

export function senderAddressQueryKey(scope: QueryScope | null) {
  return scope ? queryKeys.config.senderAddress(scope) : (['config', 'sender-address', 'off'] as const)
}

export async function invalidateSenderAddressQueries(
  qc: QueryClient,
  scope: QueryScope | null,
): Promise<void> {
  if (!scope) return
  await Promise.all([
    qc.invalidateQueries({ queryKey: queryKeys.config.senderAddress(scope) }),
    qc.invalidateQueries({ queryKey: queryKeys.config.warehouses(scope) }),
  ])
}
