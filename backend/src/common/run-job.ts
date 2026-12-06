import { Logger } from '@nestjs/common'

import { backgroundJobsEnabled } from './background-jobs'
import { withJobSlot } from './job-concurrency'
import { noteJobsScope } from './jobs-scope'
import { dbTrafficMeter } from '../prisma/db-traffic-meter'
import { runWithJobsPrisma } from '../prisma/jobs-prisma.context'

const logger = new Logger('RunScheduledJob')

/** Per-label last start time — enforces JOBS_MIN_INTERVAL_MS between runs. */
const lastStartedAt = new Map<string, number>()

/**
 * Minimum gap between starts of the same job label. Default 0 (cron intervals alone).
 * Local remote-DB: set JOBS_MIN_INTERVAL_MS=60000 so 20–30s crons cannot stampede
 * the shared Supabase pool.
 */
export function jobsMinIntervalMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(env.JOBS_MIN_INTERVAL_MS ?? 0)
  if (!Number.isFinite(raw) || raw <= 0) return 0
  return Math.min(Math.floor(raw), 10 * 60_000)
}

/** Test helper. */
export function resetJobsMinIntervalForTests() {
  lastStartedAt.clear()
}

/**
 * Wrap scheduled job bodies: skip when background jobs are off, meter queries in
 * dev, enforce JOBS_MIN_INTERVAL_MS, route Prisma to the jobs pool (limit 2), and
 * never take more than JOB_MAX_CONCURRENCY (1–2) slots so user requests keep
 * headroom. Overlapping ticks are skipped, not queued.
 */
export async function runScheduledJob(
  label: string,
  fn: () => Promise<void>,
): Promise<void> {
  if (!backgroundJobsEnabled()) return

  const minMs = jobsMinIntervalMs()
  if (minMs > 0) {
    const last = lastStartedAt.get(label) ?? 0
    const wait = minMs - (Date.now() - last)
    if (wait > 0) {
      logger.debug(`job=${label} skipped — min interval ${minMs}ms (${wait}ms left)`)
      return
    }
  }

  noteJobsScope(label)
  await withJobSlot(label, async () => {
    lastStartedAt.set(label, Date.now())
    await runWithJobsPrisma(() => dbTrafficMeter.runWithJob(label, fn))
  })
}
