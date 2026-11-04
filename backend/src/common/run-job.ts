import { backgroundJobsEnabled } from './background-jobs'
import { dbTrafficMeter } from '../prisma/db-traffic-meter'

/**
 * Wrap scheduled job bodies: skip when DISABLE_BACKGROUND_JOBS, meter queries in dev.
 */
export async function runScheduledJob(
  label: string,
  fn: () => Promise<void>,
): Promise<void> {
  if (!backgroundJobsEnabled()) return
  await dbTrafficMeter.runWithJob(label, fn)
}
