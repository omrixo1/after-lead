import type { QueryClient } from '@tanstack/react-query'

import { resetAppearanceSync } from '@/lib/appearance-sync'
import { getAppVersion } from '@/lib/app-version'
import { clearAllOfflineQueues, clearOfflineQueueScope, setOfflineQueueScope } from '@/lib/offline-queues'
import { clearAllPosCarts, clearLegacyPosCart, clearPosCartMemory } from '@/lib/pos-cart-storage'
import { clearPersistedQueryClient, setPersistScope } from '@/lib/query-persist'
import { sessionCacheClearAll } from '@/lib/session-data-cache'
import {
  storageClearScope,
  storageGet,
  storagePlainGetEither,
  storagePlainRemoveEither,
  storagePlainWrite,
  storageRemove,
  storageSet,
  type StorageIdentity,
} from '@/lib/storage'

const SCOPE_LEGACY = 'erp_cache_active_scope'

export type CacheScope = { userId: string; tenantId: string }

function readScopeMarker(): string | null {
  return storageGet<string>('cacheActiveScope') ?? storagePlainGetEither(SCOPE_LEGACY)
}

function writeScopeMarker(next: string) {
  storageSet('cacheActiveScope', next)
  storagePlainWrite('session', SCOPE_LEGACY, next)
}

function clearScopeMarker() {
  storageRemove('cacheActiveScope')
  storagePlainRemoveEither(SCOPE_LEGACY)
}

export type WipeClientCachesOptions = {
  /** Keep IndexedDB offline queues + POS carts (other scopes stay on device). */
  retainOfflineDisk?: boolean
}

/** Clear TanStack + session memory; optionally all on-disk offline queues. */
export function wipeClientCaches(queryClient: QueryClient, opts?: WipeClientCachesOptions) {
  queryClient.clear()
  clearPersistedQueryClient()
  sessionCacheClearAll()
  if (opts?.retainOfflineDisk) {
    clearPosCartMemory()
  } else {
    clearAllPosCarts()
    clearLegacyPosCart()
    void clearAllOfflineQueues().catch(() => undefined)
  }
  setOfflineQueueScope(null)
  resetAppearanceSync()
  clearScopeMarker()
}

/** Call on logout — full wipe. */
export function onLogoutWipe(queryClient: QueryClient, identity?: StorageIdentity) {
  wipeClientCaches(queryClient)
  storageClearScope('all', identity)
}

/**
 * When tenant or user changes, wipe so no cross-tenant/user data remains (memory AND disk).
 * The last scope is kept in localStorage so a different user logging in after a browser
 * restart still triggers the wipe of the previous user's persisted cache.
 * Returns true if a wipe ran.
 */
export function ensureCacheScope(queryClient: QueryClient, scope: CacheScope): boolean {
  const next = `${scope.tenantId}:${scope.userId}`
  const prev = readScopeMarker()
  const wiped = Boolean(prev && prev !== next)
  if (wiped) wipeClientCaches(queryClient, { retainOfflineDisk: true })
  writeScopeMarker(next)
  setPersistScope({ tenantId: scope.tenantId, userId: scope.userId })
  setOfflineQueueScope({ tenantId: scope.tenantId, userId: scope.userId })
  return wiped
}

/** Drop offline queues for one workspace user (logout of that scope only). */
export function wipeOfflineQueuesForScope(scope: CacheScope) {
  void clearOfflineQueueScope(scope).catch(() => undefined)
}

/** Wipe persisted/config caches when the app version changes (deploy). */
export function ensureCacheAppVersion(queryClient: QueryClient): boolean {
  const version = getAppVersion()
  const prev = storageGet<string>('cacheAppVersion')
  if (prev && prev !== version) {
    wipeClientCaches(queryClient)
    storageSet('cacheAppVersion', version)
    return true
  }
  storageSet('cacheAppVersion', version)
  return false
}