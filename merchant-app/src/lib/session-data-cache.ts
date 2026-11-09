/**
 * Cache session en mémoire (onglet) pour éviter de rappeler l’API au retour sur une page.
 * TTL par défaut : 3 minutes. Bouton « Actualiser » doit passer `force: true` côté page.
 */

export const SESSION_DATA_CACHE_TTL_MS = 3 * 60 * 1000

type Cell = { value: unknown; fetchedAt: number }

const namespaces = new Map<string, Map<string, Cell>>()

function nsMap(namespace: string): Map<string, Cell> {
  let m = namespaces.get(namespace)
  if (!m) {
    m = new Map()
    namespaces.set(namespace, m)
  }
  return m
}

export function sessionCacheGet<T>(
  namespace: string,
  key: string,
  ttlMs: number = SESSION_DATA_CACHE_TTL_MS,
): T | null {
  const m = nsMap(namespace)
  const e = m.get(key)
  if (!e) return null
  if (ttlMs > 0 && Date.now() - e.fetchedAt > ttlMs) {
    m.delete(key)
    return null
  }
  return e.value as T
}

export function sessionCacheSet<T>(namespace: string, key: string, value: T): void {
  nsMap(namespace).set(key, { value, fetchedAt: Date.now() })
}

export function sessionCacheUpdate<T>(
  namespace: string,
  key: string,
  updater: (prev: T) => T | undefined,
): void {
  const m = nsMap(namespace)
  const e = m.get(key)
  if (!e) return
  const next = updater(e.value as T)
  if (next === undefined) {
    m.delete(key)
    return
  }
  m.set(key, { value: next, fetchedAt: e.fetchedAt })
}

export function sessionCacheInvalidatePrefix(namespace: string, prefix: string): void {
  const m = namespaces.get(namespace)
  if (!m) return
  for (const k of [...m.keys()]) {
    if (k.startsWith(prefix)) m.delete(k)
  }
}

export function sessionCacheClearNamespace(namespace: string): void {
  namespaces.delete(namespace)
}

/** Full wipe of all in-tab session namespaces (logout / tenant switch). */
export function sessionCacheClearAll(): void {
  namespaces.clear()
}
