import { backgroundJobsEnabled } from './background-jobs'
import { withJobSlot } from './job-concurrency'
import { noteJobsScope } from './jobs-scope'
import { dbTrafficMeter } from '../prisma/db-traffic-meter'

/**
 * Wrap scheduled job bodies: skip when background jobs are off, meter queries in
 * dev, and never take more than JOB_MAX_CONCURRENCY (1–2) slots so user requests
 * keep Prisma pool headroom. Overlapping ticks are skipped, not queued.
 * In allowlist mode the job body still runs, but must scope itself to the
 * allowlisted tenants (see jobs-scope.ts) — a throttled line logs the restriction.
 */
export async function runScheduledJob(
  label: string,
  fn: () => Promise<void>,
): Promise<void> {
  if (!backgroundJobsEnabled()) return
  noteJobsScope(label)
  await withJobSlot(label, () => dbTrafficMeter.runWithJob(label, fn))
}
