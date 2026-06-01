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
