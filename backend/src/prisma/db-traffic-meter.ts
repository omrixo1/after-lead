import { AsyncLocalStorage } from 'async_hooks'

import { Logger } from '@nestjs/common'

type Bucket = { queries: number; bytes: number }
type Store = {
  route?: string
  job?: string
  requestQueries?: number
  requestQueryMs?: number
  queryTimings?: Array<{ ms: number; sql: string }>
  /** When true, further queries are background work — do not count on the request. */
  frozen?: boolean
}

/**
 * Lightweight query counter (per route + per job).
 * Opt-in only: DB_TRAFFIC_METER=1|true. Off by default in every environment
 * (including production) so prod never logs/meters unless explicitly enabled.
 */
class DbTrafficMeter {
  private readonly logger = new Logger('DbTrafficMeter')
  private readonly als = new AsyncLocalStorage<Store>()
  private readonly byEndpoint = new Map<string, Bucket>()
  private readonly byJob = new Map<string, Bucket>()
  private totalQueries = 0
  private totalBytes = 0
  private windowStarted = Date.now()
  private timer: ReturnType<typeof setInterval> | null = null

  enabled(): boolean {
    const v = (process.env.DB_TRAFFIC_METER ?? '').trim().toLowerCase()
    return v === '1' || v === 'true' || v === 'yes'
  }

  /** LOG_REQ_TIMING=1 — Nest RequestTimingInterceptor + per-request DB counts (never in Jest). */
  reqTimingEnabled(): boolean {
    if (process.env.JEST_WORKER_ID) return false
    const v = (process.env.LOG_REQ_TIMING ?? '').trim().toLowerCase()
    return v === '1' || v === 'true' || v === 'yes'
  }

  /**
   * Production logs requests slower than 800 ms (route + query count).
   * LOG_SLOW_REQ=0 disables. Jest stays off.
   */
  slowRequestLogEnabled(): boolean {
    if (process.env.JEST_WORKER_ID) return false
    const v = (process.env.LOG_SLOW_REQ ?? '').trim().toLowerCase()
    if (v === '0' || v === 'false' || v === 'no') return false
    if (v === '1' || v === 'true' || v === 'yes') return true
    return (process.env.NODE_ENV || 'development') === 'production'
  }

  /** Prisma $extends query wrap — needed for per-request counts and slow-request logs. */
  queryMeterEnabled(): boolean {
    const inJest = process.env.JEST_WORKER_ID != null && process.env.JEST_WORKER_ID !== ''
    if (inJest && !this.enabled()) return false
    return (
      this.enabled() ||
      this.perRequestLogEnabled() ||
      this.reqTimingEnabled() ||
      this.slowRequestLogEnabled()
    )
  }

  /** Per-request query log. On in non-production unless DB_QUERY_LOG=0; on with LOG_REQ_TIMING. */
  perRequestLogEnabled(): boolean {
    if (this.reqTimingEnabled()) return true
    const v = (process.env.DB_QUERY_LOG ?? '').trim().toLowerCase()
    if (v === '1' || v === 'true' || v === 'yes') return true
    if (v === '0' || v === 'false' || v === 'no') return false
    return (process.env.NODE_ENV || 'development') !== 'production'
  }

  start(): void {
    if (!this.enabled() || this.timer) return
    this.windowStarted = Date.now()
    const flushMs = Math.max(
      30_000,
      Number(process.env.DB_TRAFFIC_FLUSH_MS || 5 * 60_000) || 5 * 60_000,
    )
    this.timer = setInterval(() => this.flush(), flushMs)
    this.timer.unref?.()
    this.logger.log(`DB traffic meter on — summary every ${Math.round(flushMs / 1000)}s`)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  runWithRoute<T>(label: string, fn: () => T): T {
    return this.als.run(
      {
        route: label,
        requestQueries: 0,
        requestQueryMs: 0,
        queryTimings: [],
      },
      fn,
    )
  }

  /** Bind route for the rest of the async request (Express middleware). */
  enterRoute(label: string): void {
    this.als.enterWith({
      ...this.als.getStore(),
      route: label,
      requestQueries: 0,
      requestQueryMs: 0,
      queryTimings: [],
    })
  }

  currentStore(): Store | undefined {
    return this.als.getStore()
  }

  requestQueryCount(): number {
    return this.als.getStore()?.requestQueries ?? 0
  }

  requestQueryMs(): number {
    return this.als.getStore()?.requestQueryMs ?? 0
  }

  /**
   * Dev budgets (query COUNT). Local → Supabase RTT ≈ 0.4 s, so COUNT is the lever.
   * Matched against the Express route label (`METHOD /path`).
   */
  private queryBudget(label: string): number | null {
    const path = label.replace(/^[A-Z]+\s+/, '')
    if (/^\/orders\/[^/]+$/.test(path) && !path.includes('?')) return 3 // GET /orders/:id
    if (path === '/orders' || path.startsWith('/orders?')) return 3
    if (/\/orders\/[^/]+\/timeline/.test(path)) return 3
    if (path.includes('/confirmation/nav-badge')) return 1
    if (path.includes('/dashboard') || path.includes('/analytics/hub')) return 3
    if (path.includes('/inventory/stock/variants') || path.includes('/stock/variants')) return 3
    if (path.includes('/finance/overview')) return 3
    if (path.includes('/handouts/overdue')) return 1
    return null
  }

  logRequestSummary(label: string, durationMs: number): void {
    if (!this.perRequestLogEnabled()) return
    const store = this.als.getStore()
    const n = store?.requestQueries ?? 0
    const dbMs = Math.round(store?.requestQueryMs ?? 0)
    const budget = this.queryBudget(label)
    const over =
      budget != null && n > budget
        ? ` ⚠ over budget ${n}>${budget}`
        : ''
    if (over && (process.env.NODE_ENV || 'development') !== 'production') {
      this.logger.warn(`${label} → ${n} queries (budget ${budget})${over}`)
    }
    const detailRoute =
      /\/confirmation\/(next|outcome)/i.test(label) ||
      /\/shipping\/scan-dispatch(\/page|\/missing)?$/i.test(label) ||
      /\/shipping\/accounts$/i.test(label) ||
      /\/orders\/[^/]+$/.test(label)
    if (detailRoute && store?.queryTimings?.length) {
      const detail = store.queryTimings
        .map((t, i) => `#${i + 1} ${Math.round(t.ms)}ms ${t.sql.slice(0, 80).replace(/\s+/g, ' ')}`)
        .join(' | ')
      this.logger.log(
        `${label} → ${n} queries (db=${dbMs}ms) wall=${Math.round(durationMs)}ms${over} :: ${detail}`,
      )
      return
    }
    this.logger.log(
      `${label} → ${n} queries (db=${dbMs}ms) in ${Math.round(durationMs)}ms${over}`,
    )
  }

  async runWithJob<T>(label: string, fn: () => Promise<T>): Promise<T> {
    return this.als.run({ ...this.als.getStore(), job: label }, fn)
  }

  /** Stop attributing further queries to this HTTP request (background side-effects). */
  freezeRequest(): void {
    const store = this.als.getStore()
    if (store) store.frozen = true
  }

  recordQuery(result?: unknown, durationMs?: number, sql?: string): void {
    const store = this.als.getStore()
    if (store && !store.frozen) {
      store.requestQueries = (store.requestQueries ?? 0) + 1
      if (typeof durationMs === 'number' && Number.isFinite(durationMs)) {
        store.requestQueryMs = (store.requestQueryMs ?? 0) + durationMs
        if (sql) {
          store.queryTimings = store.queryTimings ?? []
          if (store.queryTimings.length < 40) {
            store.queryTimings.push({ ms: durationMs, sql })
          }
        }
      }
    }
    if (!this.enabled()) return
    const bytes = estimateBytes(result)
    this.totalQueries += 1
    this.totalBytes += bytes
    if (store?.job) {
      bump(this.byJob, store.job, bytes)
    } else if (store?.route) {
      bump(this.byEndpoint, store.route, bytes)
    } else {
      bump(this.byEndpoint, 'other', bytes)
    }
  }

  snapshot() {
    const elapsedMs = Math.max(1, Date.now() - this.windowStarted)
    const minutes = elapsedMs / 60_000
    const rank = (m: Map<string, Bucket>) =>
      [...m.entries()]
        .map(([key, b]) => ({ key, queries: b.queries, bytes: b.bytes }))
        .sort((a, b) => b.queries - a.queries)
    return {
      elapsedMs,
      queries: this.totalQueries,
      bytes: this.totalBytes,
      queriesPerMin: this.totalQueries / minutes,
      bytesPerMin: this.totalBytes / minutes,
      endpoints: rank(this.byEndpoint),
      jobs: rank(this.byJob),
    }
  }

  flush(): void {
    if (!this.enabled()) return
    const s = this.snapshot()
    const topHttp = s.endpoints
      .slice(0, 8)
      .map((e) => `${e.key}=${e.queries}q/~${formatBytes(e.bytes)}`)
      .join(' · ')
    const topJobs = s.jobs
      .slice(0, 8)
      .map((e) => `${e.key}=${e.queries}q/~${formatBytes(e.bytes)}`)
      .join(' · ')
    this.logger.log(
      `DB traffic ${Math.round(s.elapsedMs / 1000)}s: ` +
        `${s.queries} queries (~${formatBytes(s.bytes)}), ` +
        `${s.queriesPerMin.toFixed(1)} q/min, ~${formatBytes(s.bytesPerMin)}/min` +
        (topHttp ? ` | http: ${topHttp}` : '') +
        (topJobs ? ` | jobs: ${topJobs}` : ''),
    )
    this.byEndpoint.clear()
    this.byJob.clear()
    this.totalQueries = 0
    this.totalBytes = 0
    this.windowStarted = Date.now()
  }
}

function bump(map: Map<string, Bucket>, key: string, bytes: number) {
  const b = map.get(key) ?? { queries: 0, bytes: 0 }
  b.queries += 1
  b.bytes += bytes
  map.set(key, b)
}

function estimateBytes(result: unknown): number {
  if (result == null) return 64
  if (typeof result === 'string') return result.length
  if (typeof result === 'number' || typeof result === 'boolean') return 8
  if (Array.isArray(result)) {
    if (result.length === 0) return 32
    try {
      return Math.min(2_000_000, JSON.stringify(result).length)
    } catch {
      return result.length * 256
    }
  }
  if (typeof result === 'object') {
    try {
      return Math.min(500_000, JSON.stringify(result).length)
    } catch {
      return 256
    }
  }
  return 64
}

function formatBytes(n: number): string {
  if (n < 1024) return `${Math.round(n)}B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)}KB`
  return `${(n / (1024 * 1024)).toFixed(2)}MB`
}

export const dbTrafficMeter = new DbTrafficMeter()
