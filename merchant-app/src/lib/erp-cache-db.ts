// i18n-ignore-file — IndexedDB names / store keys, never rendered.
export const ERP_CACHE_DB_NAME = 'erp-query-cache'
export const ERP_CACHE_DB_VERSION = 2

export const ERP_CACHE_STORE = {
  client: 'client',
  confirmationOutcomes: 'confirmationOutcomes',
  wmsOfflineScans: 'wmsOfflineScans',
  posCarts: 'posCarts',
} as const

export type ErpCacheStoreName = (typeof ERP_CACHE_STORE)[keyof typeof ERP_CACHE_STORE]

export type ErpCacheBackend = {
  get(store: ErpCacheStoreName, key: IDBValidKey): Promise<unknown>
  getAll<T>(store: ErpCacheStoreName): Promise<T[]>
  put(store: ErpCacheStoreName, value: unknown, key?: IDBValidKey): Promise<void>
  putMany(store: ErpCacheStoreName, values: unknown[]): Promise<void>
  del(store: ErpCacheStoreName, key: IDBValidKey): Promise<void>
  clear(store: ErpCacheStoreName): Promise<void>
}

let openPromise: Promise<IDBDatabase> | null = null
let backendOverride: ErpCacheBackend | null = null

export function setErpCacheBackendForTests(backend: ErpCacheBackend | null): void {
  backendOverride = backend
  openPromise = null
}

export function resetErpCacheDbForTests(): void {
  backendOverride = null
  openPromise = null
}

function ensureStores(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains(ERP_CACHE_STORE.client)) {
    db.createObjectStore(ERP_CACHE_STORE.client)
  }
  if (!db.objectStoreNames.contains(ERP_CACHE_STORE.confirmationOutcomes)) {
    db.createObjectStore(ERP_CACHE_STORE.confirmationOutcomes, { keyPath: 'id' })
  }
  if (!db.objectStoreNames.contains(ERP_CACHE_STORE.wmsOfflineScans)) {
    db.createObjectStore(ERP_CACHE_STORE.wmsOfflineScans, { keyPath: 'id' })
  }
  if (!db.objectStoreNames.contains(ERP_CACHE_STORE.posCarts)) {
    db.createObjectStore(ERP_CACHE_STORE.posCarts, { keyPath: 'key' })
  }
}

/** Single shared open so query-persist and offline queues share the same DB version. */
export function openErpCacheDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('indexedDB unavailable'))
  }
  if (!openPromise) {
    openPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(ERP_CACHE_DB_NAME, ERP_CACHE_DB_VERSION)
      req.onupgradeneeded = () => ensureStores(req.result)
      req.onsuccess = () => {
        const db = req.result
        db.onversionchange = () => {
          db.close()
          openPromise = null
        }
        resolve(db)
      }
      req.onerror = () => {
        openPromise = null
        reject(req.error ?? new Error('indexedDB open failed'))
      }
    })
  }
  return openPromise
}

function idbBackend(): ErpCacheBackend {
  return {
    async get(store, key) {
      const db = await openErpCacheDb()
      return new Promise((resolve, reject) => {
        const tx = db.transaction(store, 'readonly')
        const req = tx.objectStore(store).get(key)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    },
    async getAll(store) {
      const db = await openErpCacheDb()
      return new Promise((resolve, reject) => {
        const tx = db.transaction(store, 'readonly')
        const req = tx.objectStore(store).getAll()
        req.onsuccess = () => resolve(req.result as never[])
        req.onerror = () => reject(req.error)
      })
    },
    async put(store, value, key) {
      const db = await openErpCacheDb()
      return new Promise((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite')
        const os = tx.objectStore(store)
        const req = key !== undefined ? os.put(value, key) : os.put(value)
        req.onsuccess = () => resolve()
        req.onerror = () => reject(req.error)
      })
    },
    async putMany(store, values) {
      if (!values.length) return
      const db = await openErpCacheDb()
      return new Promise((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite')
        const os = tx.objectStore(store)
        for (const v of values) os.put(v)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
    },
    async del(store, key) {
      const db = await openErpCacheDb()
      return new Promise((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite')
        const req = tx.objectStore(store).delete(key)
        req.onsuccess = () => resolve()
        req.onerror = () => reject(req.error)
      })
    },
    async clear(store) {
      const db = await openErpCacheDb()
      return new Promise((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite')
        const req = tx.objectStore(store).clear()
        req.onsuccess = () => resolve()
        req.onerror = () => reject(req.error)
      })
    },
  }
}

function cacheBackend(): ErpCacheBackend {
  return backendOverride ?? idbBackend()
}

async function withIdbFallback<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof Error && /indexedDB unavailable/i.test(e.message)) return fallback
    throw e
  }
}

export async function erpCacheGet(store: ErpCacheStoreName, key: IDBValidKey): Promise<unknown> {
  return withIdbFallback(() => cacheBackend().get(store, key), undefined)
}

export async function erpCacheGetAll<T>(store: ErpCacheStoreName): Promise<T[]> {
  return withIdbFallback(() => cacheBackend().getAll<T>(store), [])
}

export async function erpCachePut(store: ErpCacheStoreName, value: unknown, key?: IDBValidKey): Promise<void> {
  return withIdbFallback(() => cacheBackend().put(store, value, key), undefined)
}

export async function erpCachePutMany(store: ErpCacheStoreName, values: unknown[]): Promise<void> {
  return withIdbFallback(() => cacheBackend().putMany(store, values), undefined)
}

export async function erpCacheDel(store: ErpCacheStoreName, key: IDBValidKey): Promise<void> {
  return withIdbFallback(() => cacheBackend().del(store, key), undefined)
}

export async function erpCacheClear(store: ErpCacheStoreName): Promise<void> {
  return withIdbFallback(() => cacheBackend().clear(store), undefined)
}

/** In-memory backend for unit tests. */
export function createMemoryErpCacheBackend(): ErpCacheBackend {
  const data = new Map<ErpCacheStoreName, Map<string, unknown>>()
  const bucket = (store: ErpCacheStoreName) => {
    let b = data.get(store)
    if (!b) {
      b = new Map()
      data.set(store, b)
    }
    return b
  }
  const recordKey = (value: unknown, keyPath: string): string => {
    const rec = value as Record<string, unknown>
    const k = rec[keyPath]
    return typeof k === 'string' || typeof k === 'number' ? String(k) : JSON.stringify(value)
  }
  const keyPaths: Record<ErpCacheStoreName, string | null> = {
    client: null,
    confirmationOutcomes: 'id',
    wmsOfflineScans: 'id',
    posCarts: 'key',
  }
  return {
    async get(store, key) {
      return bucket(store).get(String(key))
    },
    async getAll(store) {
      return [...bucket(store).values()] as never[]
    },
    async put(store, value, key) {
      const kp = keyPaths[store]
      if (!kp) {
        bucket(store).set(key !== undefined ? String(key) : '__single__', value)
        return
      }
      bucket(store).set(recordKey(value, kp), value)
    },
    async putMany(store, values) {
      for (const v of values) await this.put(store, v)
    },
    async del(store, key) {
      bucket(store).delete(String(key))
    },
    async clear(store) {
      bucket(store).clear()
    },
  }
}