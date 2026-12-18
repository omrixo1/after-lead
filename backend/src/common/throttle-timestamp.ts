/** Shared throttle for job watermark columns (lastSyncAt, lastStockSyncAt, …). */
export const JOB_TIMESTAMP_THROTTLE_MS = 5 * 60 * 1000

/** True when `stored` is missing or older than `throttleMs` before `now`. */
export function isTimestampStale(
  stored: Date | null | undefined,
  throttleMs: number = JOB_TIMESTAMP_THROTTLE_MS,
  now: Date = new Date(),
): boolean {
  if (stored == null) return true
  return stored.getTime() < now.getTime() - throttleMs
}

/** Cutoff for Prisma `lt` filters: write only when column is null or older than this. */
export function timestampStaleBefore(
  throttleMs: number = JOB_TIMESTAMP_THROTTLE_MS,
  now: Date = new Date(),
): Date {
  return new Date(now.getTime() - throttleMs)
}
