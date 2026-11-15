/**
 * Global API reachability: circuit breaker + health probe.
 * While down, idempotent GETs are rate-limited (≤1 attempt / 30s per path)
 * and SSE/polling should pause until /api/health recovers.
 */

type Listener = () => void

const HEALTH_PATH = '/health'
const PER_QUERY_COOLDOWN_MS = 30_000
const MAX_BACKOFF_MS = 60_000

let down = false
let since: number | null = null
let attempt = 0
let probeTimer: number | null = null
let probing = false
const listeners = new Set<Listener>()
const lastAttemptByKey = new Map<string, number>()

function notify() {
  for (const cb of listeners) {
    try {
      cb()
    } catch {
      /* ignore listener errors */
    }
  }
}

function backoffMs(n: number) {
  return Math.min(MAX_BACKOFF_MS, 1_500 * 2 ** Math.min(n, 5))
}

export function isApiDown(): boolean {
  return down
}

export function apiDownSince(): number | null {
  return since
}

export function subscribeApiReachability(cb: Listener): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

/** True when this query key should skip the network (still within cooldown). */
export function shouldThrottleQuery(method: string, path: string): boolean {
  if (!down) return false
  const m = method.toUpperCase()
  if (m !== 'GET' && m !== 'HEAD' && m !== 'OPTIONS') return false
  if (path === HEALTH_PATH || path.startsWith(`${HEALTH_PATH}?`)) return false
  const key = `${m}:${path}`
  const last = lastAttemptByKey.get(key) ?? 0
  return Date.now() - last < PER_QUERY_COOLDOWN_MS
}

export function recordQueryAttempt(method: string, path: string) {
  const m = method.toUpperCase()
  if (m !== 'GET' && m !== 'HEAD' && m !== 'OPTIONS') return
  lastAttemptByKey.set(`${m}:${path}`, Date.now())
}

export function markApiUnreachable() {
  if (!down) {
    down = true
    since = Date.now()
    attempt = 0
    lastAttemptByKey.clear()
    notify()
  }
  scheduleProbe()
}

export function markApiReachable() {
  if (!down && probeTimer == null) return
  const wasDown = down
  down = false
  since = null
  attempt = 0
  lastAttemptByKey.clear()
  if (probeTimer != null) {
    window.clearTimeout(probeTimer)
    probeTimer = null
  }
  probing = false
  if (wasDown) notify()
}

function scheduleProbe() {
  if (typeof window === 'undefined') return
  if (probeTimer != null || probing) return
  const delay = backoffMs(attempt)
  probeTimer = window.setTimeout(() => {
    probeTimer = null
    void runProbe()
  }, delay)
}

async function runProbe() {
  if (probing) return
  probing = true
  attempt += 1
  try {
    const ok = await probeApiHealth()
    if (ok) {
      markApiReachable()
      return
    }
  } finally {
    probing = false
  }
  if (down) scheduleProbe()
}

/** Hit /api/health (rewritten to /health by Vite) without going through apiFetch circuit. */
export async function probeApiHealth(): Promise<boolean> {
  try {
    const ctrl = new AbortController()
    const t = window.setTimeout(() => ctrl.abort(), 4_000)
    const res = await fetch('/api/health', {
      method: 'GET',
      credentials: 'same-origin',
      signal: ctrl.signal,
      headers: { Accept: 'application/json' },
    })
    window.clearTimeout(t)
    if (!res.ok) return false
    const body = (await res.json().catch(() => null)) as { ok?: boolean } | null
    return body?.ok === true || res.status === 200
  } catch {
    return false
  }
}

export function isUnreachableStatus(status: number): boolean {
  return status === 0 || status === 502 || status === 503 || status === 504
}
