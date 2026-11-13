import { AsyncLocalStorage } from 'async_hooks'

import { Logger } from '@nestjs/common'

type StepStat = { calls: number; ms: number; queries: number; external: boolean }
type Trace = { label: string; t0: number; q0: number; dbMs0: number; overlapped: boolean; steps: Map<string, StepStat> }

const als = new AsyncLocalStorage<Trace>()
const logger = new Logger('Perf')
const inFlight = new Set<Trace>()
let queryCount = 0
let queryMs = 0

/** Request timing traces. Opt-in only: DEBUG_PERF=1. */
export function perfEnabled(): boolean {
  const v = (process.env.DEBUG_PERF ?? '').trim().toLowerCase()
  return v === '1' || v === 'true' || v === 'yes'
}

/**
 * Prisma query events carry no async context, so queries are counted globally and
 * attributed by difference; a request that overlapped another one is marked `~`.
 */
export function perfRecordQuery(durationMs: number): void {
  queryCount += 1
  queryMs += durationMs
}

/** Binds a trace to the rest of the async request (Express middleware). */
export function perfEnterRequest(label: string): Trace | null {
  if (!perfEnabled()) return null
  const trace: Trace = { label, t0: performance.now(), q0: queryCount, dbMs0: queryMs, overlapped: inFlight.size > 0, steps: new Map() }
  for (const other of inFlight) other.overlapped = true
  inFlight.add(trace)
  als.enterWith(trace)
  return trace
}

/** Times `fn` under `name` (summed across calls). `external` marks carrier / Shipper / PDF calls. */
export async function perfStep<T>(
  name: string,
  fn: () => Promise<T>,
  opts?: { external?: boolean },
): Promise<T> {
  const trace = als.getStore()
  if (!trace) return fn()
  const stat = trace.steps.get(name) ?? { calls: 0, ms: 0, queries: 0, external: Boolean(opts?.external) }
  trace.steps.set(name, stat)
  const t0 = performance.now()
  const q0 = queryCount
  try {
    return await fn()
  } finally {
    stat.calls += 1
    stat.ms += performance.now() - t0
    stat.queries += queryCount - q0
  }
}

export function perfLogRequest(trace: Trace, status: number): void {
  inFlight.delete(trace)
  const total = performance.now() - trace.t0
  const approx = trace.overlapped ? '~' : ''
  const steps = [...trace.steps.entries()]
    .sort((a, b) => b[1].ms - a[1].ms)
    .map(
      ([name, s]) =>
        `${s.external ? 'ext:' : ''}${name}=${Math.round(s.ms)}ms/${s.calls}x/${approx}${s.queries}q`,
    )
    .join(' ')
  logger.log(
    `${trace.label} ${status} total=${Math.round(total)}ms queries=${approx}${queryCount - trace.q0} db=${approx}${Math.round(queryMs - trace.dbMs0)}ms` +
      (steps ? ` | ${steps}` : ''),
  )
}
