import { Logger } from '@nestjs/common'

/**
 * Global cap on concurrent scheduled/background job bodies.
 * Keeps 3–4 of a 5-connection Prisma pool free for user HTTP requests.
 *
 * Overlapping cron ticks are skipped (not queued) so a slow drain cannot
 * pile up and starve /health.
 */
const logger = new Logger('JobConcurrency')

let inflight = 0

/** 1–2 only. Default 1 on small pools. */
export function jobMaxConcurrency(env: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(env.JOB_MAX_CONCURRENCY ?? 1)
  if (!Number.isFinite(raw)) return 1
  return Math.max(1, Math.min(2, Math.floor(raw)))
}

export function jobInflightCount(): number {
  return inflight
}

/** Test helper. */
export function resetJobConcurrencyForTests() {
  inflight = 0
}

/**
 * Run `fn` under the job slot. If the cap is already reached, skip and return
 * `undefined` (cron-safe: the next tick will try again).
 */
export async function withJobSlot<T>(
  label: string,
  fn: () => Promise<T>,
  env: NodeJS.ProcessEnv = process.env,
): Promise<T | undefined> {
  const max = jobMaxConcurrency(env)
  if (inflight >= max) {
    logger.warn(`job=${label} skipped — concurrency ${inflight}/${max}`)
    return undefined
  }
  inflight += 1
  const t0 = Date.now()
  try {
    return await fn()
  } finally {
    inflight -= 1
    const durationMs = Date.now() - t0
    logger.log(`job=${label} durationMs=${durationMs} inflight=${inflight}/${max}`)
  }
}

/** Per-key in-process lock so two crons never touch the same account at once. */
const keyedLocks = new Set<string>()

/**
 * Skip when another body already holds `key` (e.g. `shipper.stock:accId`).
 * Combine with `withJobSlot` / `runScheduledJob` for the global concurrency cap.
 */
export async function withKeyedJobSlot<T>(
  key: string,
  fn: () => Promise<T>,
): Promise<T | undefined> {
  if (keyedLocks.has(key)) {
    logger.warn(`job key=${key} skipped — already running`)
    return undefined
  }
  keyedLocks.add(key)
  try {
    return await fn()
  } finally {
    keyedLocks.delete(key)
  }
}

/** Test helper. */
export function resetKeyedJobSlotsForTests() {
  keyedLocks.clear()
}
