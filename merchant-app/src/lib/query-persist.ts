import type { PersistedClient, Persister } from '@tanstack/react-query-persist-client'

import { getAppVersion } from '@/lib/app-version'
import { ERP_CACHE_STORE, erpCacheDel, erpCacheGet, erpCachePut, openErpCacheDb } from '@/lib/erp-cache-db'
import { isPersistableQueryKey, isQueryKeyInScope, type QueryScope } from '@/lib/query-keys'
import { storagePlainRemove } from '@/lib/storage'

const STORE = ERP_CACHE_STORE.client
const RECORD_KEY = 'rq'

export { openErpCacheDb } from '@/lib/erp-cache-db'
/** Pre-IndexedDB blob (config only). Removed on first start. */
const LEGACY_LOCALSTORAGE_KEY = 'erp_rq_persist_v1'

export const PERSIST_MAX_BYTES = 5 * 1024 * 1024
const WRITE_THROTTLE_MS = 1_000

/** Minimal async key/value store so the persister can be tested without IndexedDB. */
export type PersistStore = {
  get(): Promise<string | undefined>
  set(value: string): Promise<void>
  del(): Promise<void>
}

type PersistedBlob = { scope: string; client: PersistedClient }

let activeScope: QueryScope | null = null

/** Only queries built for this tenant + user are written to disk; null (logged out) writes nothing. */
export function setPersistScope(scope: QueryScope | null) {
  activeScope = scope
}

const PAGE_LOADED_AT = Date.now()

/**
 * `refetchOnMount` for queries that skip remount refetches: data restored from disk (older than
 * this page load) is shown at once, then refreshed in place on first mount, however recent it is.
 */
export function refetchIfRestored(query: { state: { dataUpdatedAt: number } }): 'always' | false {
  const at = query.state.dataUpdatedAt
  return at > 0 && at < PAGE_LOADED_AT ? 'always' : false
}

export function persistScopeKey(scope: QueryScope) {
  return `${scope.tenantId}:${scope.userId}`
}

export function shouldPersistQuery(query: { queryKey: readonly unknown[] }): boolean {
  return Boolean(
    activeScope && isPersistableQueryKey(query.queryKey) && isQueryKeyInScope(query.queryKey, activeScope),
  )
}

/**
 * Drop queries until the serialized client fits `maxBytes`: lists/dashboard first (largest first),
 * small config entries last.
 */
export function capPersistedClient(client: PersistedClient, maxBytes: number): PersistedClient {
  const sized = client.clientState.queries.map((query) => ({
    query,
    size: JSON.stringify(query).length,
    config: query.queryKey[0] === 'config',
  }))
  let total = sized.reduce((sum, q) => sum + q.size, 0)
  if (total <= maxBytes) return client
  const dropOrder = [...sized].sort((a, b) => Number(a.config) - Number(b.config) || b.size - a.size)
  const dropped = new Set<unknown>()
  for (const entry of dropOrder) {
    if (total <= maxBytes) break
    dropped.add(entry.query)
    total -= entry.size
  }
  return {
    ...client,
    clientState: {
      ...client.clientState,
      queries: client.clientState.queries.filter((q) => !dropped.has(q)),
    },
  }
}

function idbStore(): PersistStore | null {
  if (typeof indexedDB === 'undefined') return null
  return {
    get: () =>
      erpCacheGet(STORE, RECORD_KEY).then((v) => (typeof v === 'string' ? v : undefined)),
    set: async (value) => {
      await openErpCacheDb()
      await erpCachePut(STORE, value, RECORD_KEY)
    },
    del: async () => {
      await erpCacheDel(STORE, RECORD_KEY)
    },
  }
}

let currentStore: PersistStore | null = null
let pendingTimer: ReturnType<typeof setTimeout> | null = null

function cancelPendingWrite() {
  if (pendingTimer) clearTimeout(pendingTimer)
  pendingTimer = null
}

/**
 * IndexedDB persister (async, no localStorage quota limits). The blob remembers the
 * tenant:user it belongs to; a different user/tenant never reads it (see `ensureCacheScope`).
 */
export function createAppQueryPersister(store: PersistStore | null = idbStore()): Persister | null {
  storagePlainRemove('local', LEGACY_LOCALSTORAGE_KEY)
  if (!store) return null
  currentStore = store
  return {
    persistClient: (client) => {
      if (!activeScope || client.clientState.queries.length === 0) return
      const scope = persistScopeKey(activeScope)
      cancelPendingWrite()
      pendingTimer = setTimeout(() => {
        pendingTimer = null
        // Re-check at write time: the user may have logged out during the throttle window.
        if (!activeScope || persistScopeKey(activeScope) !== scope) return
        const blob: PersistedBlob = { scope, client: capPersistedClient(client, PERSIST_MAX_BYTES) }
        void store.set(JSON.stringify(blob)).catch(() => undefined)
      }, WRITE_THROTTLE_MS)
    },
    restoreClient: async () => {
      try {
        const raw = await store.get()
        if (!raw) return undefined
        const blob = JSON.parse(raw) as PersistedBlob
        return blob?.client
      } catch {
        return undefined
      }
    },
    removeClient: async () => {
      cancelPendingWrite()
      await store.del().catch(() => undefined)
    },
  }
}

export const persistOptions = {
  /** Bust the persisted blob when the app version changes. */
  buster: getAppVersion(),
  maxAge: 24 * 60 * 60_000,
  dehydrateOptions: {
    shouldDehydrateQuery: shouldPersistQuery,
  },
} as const

/** Drop the on-disk blob (logout / tenant / version wipe). */
export function clearPersistedQueryClient() {
  cancelPendingWrite()
  setPersistScope(null)
  void currentStore?.del().catch(() => undefined)
  storagePlainRemove('local', LEGACY_LOCALSTORAGE_KEY)
}

export type { PersistedClient }
