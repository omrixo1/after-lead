import { ApiError, NETWORK_ERROR_STATUS } from '@/lib/api'
import { isUnreachableStatus } from '@/lib/api-reachability'
import type { PendingOutcomeItem } from '@/lib/confirmation-api'

/**
 * Call results waiting to reach the server (« En attente de synchronisation »).
 *  - network: the request never got an answer → stays pending, retried on demand;
 *  - rejected: the server answered 4xx (noReadyParcel, validation…) → failed, never retried by itself;
 *  - server: 5xx / unknown → stays pending with its error, retried on demand.
 */
export type OutcomeErrorKind = 'network' | 'rejected' | 'server'

export function classifyOutcomeError(err: unknown): OutcomeErrorKind {
  if (err instanceof ApiError) {
    if (err.status === NETWORK_ERROR_STATUS || isUnreachableStatus(err.status)) return 'network'
    if (err.status === 408 || err.status === 429) return 'network'
    if (err.status >= 400 && err.status < 500) return 'rejected'
    return 'server'
  }
  const msg = err instanceof Error ? err.message : ''
  return /Failed to fetch|NETWORK|Proxy Vite|timeout|AbortError/i.test(msg) ? 'network' : 'server'
}

export const isFailedOutcome = (item: PendingOutcomeItem) => item.status === 'failed'

export const isExpiredOutcome = (item: PendingOutcomeItem) => item.status === 'expired'

/** The next item a sync may send: failed / expired wait for explicit action or discard. */
export function nextPendingOutcome(items: PendingOutcomeItem[]): PendingOutcomeItem | undefined {
  return items.find((i) => !isFailedOutcome(i) && !isExpiredOutcome(i))
}

/** One more unsuccessful attempt: a 4xx marks the item failed with the server's reason. */
export function recordOutcomeAttemptError(
  items: PendingOutcomeItem[],
  id: string,
  kind: OutcomeErrorKind,
  message: string,
): PendingOutcomeItem[] {
  return items.map((i) =>
    i.id === id
      ? {
          ...i,
          retryCount: (i.retryCount ?? 0) + 1,
          lastError: message,
          status: kind === 'rejected' ? ('failed' as const) : ('pending' as const),
        }
      : i,
  )
}

/** « Réessayer » on a failed item: it goes back to pending for one more attempt. */
export function retryPendingOutcome(items: PendingOutcomeItem[], id: string): PendingOutcomeItem[] {
  return items.map((i) => (i.id === id ? { ...i, status: 'pending' as const } : i))
}

export function abandonPendingOutcome(items: PendingOutcomeItem[], id: string): PendingOutcomeItem[] {
  return items.filter((i) => i.id !== id)
}
