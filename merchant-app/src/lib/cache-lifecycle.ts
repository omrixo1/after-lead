import type { QueryClient } from '@tanstack/react-query'

import { resetAppearanceSync } from '@/lib/appearance-sync'
import { getAppVersion } from '@/lib/app-version'
import { clearAllPosCarts, clearLegacyPosCart } from '@/lib/pos-cart-storage'
import { clearPersistedQueryClient } from '@/lib/query-persist'
import { sessionCacheClearAll } from '@/lib/session-data-cache'

const VERSION_KEY = 'erp_cache_app_version'
const SCOPE_KEY = 'erp_cache_active_scope'

export type CacheScope = { userId: string; tenantId: string }

/** Clear TanStack + session memory + POS carts (all scopes). */
export function wipeClientCaches(queryClient: QueryClient) {
  queryClient.clear()
  clearPersistedQueryClient()
  sessionCacheClearAll()
  clearAllPosCarts()
  clearLegacyPosCart()
  resetAppearanceSync()
  try {
    sessionStorage.removeItem(SCOPE_KEY)
  } catch {
    /* ignore */
  }
}

/** Call on logout — full wipe. */
export function onLogoutWipe(queryClient: QueryClient) {
  wipeClientCaches(queryClient)
}

/**
 * When tenant or user changes, wipe so no cross-tenant/user data remains.
 * Returns true if a wipe ran.
 */
export function ensureCacheScope(queryClient: QueryClient, scope: CacheScope): boolean {
  const next = `${scope.tenantId}:${scope.userId}`
  let prev: string | null = null
  try {
    prev = sessionStorage.getItem(SCOPE_KEY)
  } catch {
    prev = null
  }
  if (prev && prev !== next) {
    wipeClientCaches(queryClient)
    try {
      sessionStorage.setItem(SCOPE_KEY, next)
    } catch {
      /* ignore */
    }
    return true
  }
  try {
    sessionStorage.setItem(SCOPE_KEY, next)
  } catch {
    /* ignore */
  }
  return false
}

/** Wipe persisted/config caches when the app version changes (deploy). */
export function ensureCacheAppVersion(queryClient: QueryClient): boolean {
  const version = getAppVersion()
  let prev: string | null = null
  try {
    prev = localStorage.getItem(VERSION_KEY)
  } catch {
    prev = null
  }
  if (prev && prev !== version) {
    wipeClientCaches(queryClient)
    try {
      localStorage.setItem(VERSION_KEY, version)
    } catch {
      /* ignore */
    }
    return true
  }
  try {
    localStorage.setItem(VERSION_KEY, version)
  } catch {
    /* ignore */
  }
  return false
}
