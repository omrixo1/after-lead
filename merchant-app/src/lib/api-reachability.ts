/**
 * Global API / database reachability: circuit breaker + health probe.
 * While down, pause all app traffic (heartbeat, badges, polls) except /health,
 * and retry with exponential backoff until the DB answers again.
 */

type Listener = () => void

const HEALTH_PATH = '/health'
const MAX_BACKOFF_MS = 60_000

let down = false
let since: number | null = null
let attempt = 0
let probeTimer: number | null = null
let probing = false
const listeners = new Set<Listener>()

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
  // 1.5s → 3 → 6 → 12 → 24 → 48 → cap 60s
  return Math.min(MAX_BACKOFF_MS, 1_500 * 2 ** Math.min(n, 5))
}

export function isApiDown(): boolean {
  return down
}

export function apiDownSince(): number | null {
  return since
}

/** Next probe delay (ms) while the circuit is open — for UI / tests. */
export function apiDownBackoffMs(): number {
  return backoffMs(attempt)
}

export function subscribeApiReachability(cb: Listener): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

/**
 * While the DB/API is down, block every request except the health probe.
 * Callers must not keep polling — only {@link probeApiHealth} retries.
 */
export function shouldThrottleQuery(method: string, path: string): boolean {
  if (!down) return false
  if (path === HEALTH_PATH || path.startsWith(`${HEALTH_PATH}?`)) return false
  void method
  return true
}

/** @deprecated Attempts are no longer per-path; kept for call-site compatibility. */
export function recordQueryAttempt(_method: string, _path: string) {
  /* no-op — circuit is all-or-nothing while down */
}

export function markApiUnreachable() {
  if (!down) {
    down = true
    since = Date.now()
    attempt = 0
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
    const body = (await res.json().catch(() => null)) as {
      ok?: boolean
      db?: string
      database?: string
    } | null
    // Require an explicit DB-ok signal — Nest returns 503 when Prisma cannot reach Postgres.
    if (body && typeof body === 'object') {
      return body.db === 'ok' || body.database === 'ok' || body.database === 'up'
    }
    return false
  } catch {
    return false
  }
}

export function isUnreachableStatus(status: number): boolean {
  return status === 0 || status === 502 || status === 503 || status === 504
}

/**
 * Use as `refetchInterval` on badge/count polls so they stop while the DB circuit is open.
 * Re-evaluates each tick; recovery resumes via invalidate on markApiReachable.
 */
export function pollWhileApiUp(ms: number): () => number | false {
  return () => (isApiDown() ? false : ms)
}
