import {
  createInitialStore,
  isCurrentMockStoreVersion,
} from '@/dashboard/data/seed'
import {
  getStoreSnapshot,
  replaceStore,
} from '@/dashboard/mock-api/server-store'
import type { DashboardMockStore } from '@/dashboard/data/types'

let syncTimer: ReturnType<typeof setTimeout> | null = null
let hydratePromise: Promise<void> | null = null

/** Pousse le store navigateur vers la mock API Vite (builder sur autre port). */
export function flushMockStoreSync(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  const snapshot = getStoreSnapshot()
  return fetch('/mock-api/store', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(snapshot),
  })
    .then(() => undefined)
    .catch(() => undefined)
}

export function scheduleMockStoreSync() {
  if (typeof window === 'undefined') return
  if (syncTimer) clearTimeout(syncTimer)
  syncTimer = setTimeout(() => {
    const snapshot = getStoreSnapshot()
    void fetch('/mock-api/store', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(snapshot),
    }).catch(() => {
      /* mock API indisponible (preview prod, vieux serveur) — store local suffit */
    })
  }, 250)
}

/** Hydrate le store navigateur depuis la mock API si disponible. */
export function hydrateMockStoreFromServer(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  if (hydratePromise) return hydratePromise

  hydratePromise = (async () => {
    try {
      const res = await fetch('/mock-api/store')
      if (!res.ok) return
      const snapshot = (await res.json()) as DashboardMockStore
      if (!Array.isArray(snapshot?.products) || !Array.isArray(snapshot?.websites)) return
      if (!isCurrentMockStoreVersion(snapshot)) {
        replaceStore(createInitialStore())
        scheduleMockStoreSync()
        return
      }
      replaceStore(snapshot)
    } catch {
      /* store seed local */
    }
  })()

  return hydratePromise
}
