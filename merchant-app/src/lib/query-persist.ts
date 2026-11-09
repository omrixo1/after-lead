import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister'
import type { PersistedClient, Persister } from '@tanstack/react-query-persist-client'

import { getAppVersion } from '@/lib/app-version'
import { isPersistableQueryKey } from '@/lib/query-keys'

const PERSIST_KEY = 'erp_rq_persist_v1'

function safeStorage(): Storage | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

/** localStorage persister; only config roots are dehydrated (see shouldDehydrateQuery). */
export function createAppQueryPersister(): Persister | null {
  const storage = safeStorage()
  if (!storage) return null
  return createSyncStoragePersister({
    storage,
    key: PERSIST_KEY,
    throttleTime: 1_000,
  })
}

export const persistOptions = {
  /** Bust persisted blob when the app version changes. */
  buster: getAppVersion(),
  maxAge: 24 * 60 * 60_000,
  dehydrateOptions: {
    shouldDehydrateQuery: (query: { queryKey: readonly unknown[] }) =>
      isPersistableQueryKey(query.queryKey),
  },
} as const

/** Drop the on-disk RQ blob (logout / tenant / version wipe). */
export function clearPersistedQueryClient() {
  try {
    safeStorage()?.removeItem(PERSIST_KEY)
  } catch {
    /* ignore */
  }
}

export type { PersistedClient }
