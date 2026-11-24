import { backgroundJobsEnabled } from './background-jobs'
import { noteJobsScope } from './jobs-scope'
import { dbTrafficMeter } from '../prisma/db-traffic-meter'

/**
 * Wrap scheduled job bodies: skip when background jobs are off, meter queries in dev.
 * In allowlist mode the job body still runs, but must scope itself to the
 * allowlisted tenants (see jobs-scope.ts) — a throttled line logs the restriction.
 */
export async function runScheduledJob(
  label: string,
  fn: () => Promise<void>,
): Promise<void> {
  if (!backgroundJobsEnabled()) return
  noteJobsScope(label)
  await dbTrafficMeter.runWithJob(label, fn)
}
