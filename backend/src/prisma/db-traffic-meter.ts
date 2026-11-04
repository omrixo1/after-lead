import { AsyncLocalStorage } from 'async_hooks'

import { Logger } from '@nestjs/common'

type Bucket = { queries: number; bytes: number }
type Store = { route?: string; job?: string }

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
    return this.als.run({ ...this.als.getStore(), route: label }, fn)
  }

  /** Bind route for the rest of the async request (Express middleware). */
  enterRoute(label: string): void {
    this.als.enterWith({ ...this.als.getStore(), route: label })
  }

  async runWithJob<T>(label: string, fn: () => Promise<T>): Promise<T> {
    return this.als.run({ ...this.als.getStore(), job: label }, fn)
  }

  recordQuery(result?: unknown): void {
    if (!this.enabled()) return
    const bytes = estimateBytes(result)
    this.totalQueries += 1
    this.totalBytes += bytes
    const store = this.als.getStore()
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
