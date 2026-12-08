/** WMS scan queue (IndexedDB via offline-queues). */

import {
  clearWmsOfflineScansForScope,
  enqueueWmsOfflineScan as enqueueScoped,
  flushWmsOfflineQueueScoped,
  getOfflineQueueScope,
  listWmsOfflineScans,
  type OfflineQueueScope,
  type WmsOfflineScanItem,
} from '@/lib/offline-queues'

export type WmsOfflineScan = {
  id: string
  path: string
  body: unknown
  createdAt: number
}

function toLegacy(item: WmsOfflineScanItem): WmsOfflineScan {
  return { id: item.id, path: item.path, body: item.body, createdAt: item.savedAt }
}

function scopeOrThrow(scope?: OfflineQueueScope | null): OfflineQueueScope {
  const s = scope ?? getOfflineQueueScope()
  if (!s) throw new Error('offline queue scope required')
  return s
}

export async function loadWmsOfflineQueue(scope?: OfflineQueueScope | null): Promise<WmsOfflineScan[]> {
  const items = await listWmsOfflineScans(scopeOrThrow(scope))
  return items.map(toLegacy)
}

export function enqueueWmsOfflineScan(path: string, body: unknown, scope?: OfflineQueueScope | null): Promise<number> {
  return enqueueScoped(scopeOrThrow(scope), path, body)
}

export function clearWmsOfflineQueue(scope?: OfflineQueueScope | null): Promise<void> {
  return clearWmsOfflineScansForScope(scopeOrThrow(scope))
}

export async function flushWmsOfflineQueue(
  _token: string,
  post: (path: string, body: unknown) => Promise<unknown>,
  scope?: OfflineQueueScope | null,
) {
  const s = scopeOrThrow(scope)
  return flushWmsOfflineQueueScoped(s, (item) => post(item.path, item.body))
}