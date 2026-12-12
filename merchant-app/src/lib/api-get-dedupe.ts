/* i18n-ignore-file — dev-only console diagnostics, never rendered in UI */
/** In-flight coalescing for idempotent API reads (parallel callers share one network GET). */
const inflight = new Map<string, Promise<unknown>>()

/** DEV: last time a GET for this key started (duplicate detection). */
const recentGetStart = new Map<string, number>()

const DUPLICATE_GET_WARN_MS = 500

export function idempotentGetKey(method: string, urlPath: string): string {
  return `${method}:${urlPath}`
}

export function warnDuplicateGet(key: string) {
  if (!import.meta.env.DEV) return
  const now = Date.now()
  const prev = recentGetStart.get(key)
  if (prev != null && now - prev < DUPLICATE_GET_WARN_MS) {
    console.warn(
      `[api] duplicate GET within ${DUPLICATE_GET_WARN_MS}ms — check query keys, effects, or remount:`,
      key,
    )
  }
  recentGetStart.set(key, now)
}

export function coalesceIdempotentGet<T>(key: string, run: () => Promise<T>): Promise<T> {
  warnDuplicateGet(key)
  const existing = inflight.get(key)
  if (existing) return existing as Promise<T>
  const pending = run().finally(() => {
    inflight.delete(key)
  })
  inflight.set(key, pending)
  return pending
}