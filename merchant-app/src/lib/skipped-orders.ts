import { ApiError } from '@/lib/api'
import type { OrderStatusApi } from '@/lib/orders-api'

/** orderId → status the user saw when launching a bulk action (server skips orders that moved). */
export type ExpectedStatusMap = Record<string, OrderStatusApi>

/** Order the API did not process because its status changed meanwhile. */
export type SkippedOrder = {
  orderId: string
  externalNumber: string | null
  reason: 'STATUS_CHANGED'
  expectedStatus: OrderStatusApi
  /** `null`: the order no longer exists. */
  currentStatus: OrderStatusApi | null
}

const SKIPPED_HEADER = 'x-skipped-orders'

export function isStatusChangedError(err: unknown): err is ApiError {
  return err instanceof ApiError && err.status === 409 && err.code === 'STATUS_CHANGED'
}

/** Orders listed by a 409 `STATUS_CHANGED`; `[]` for any other error. */
export function skippedFromError(err: unknown): SkippedOrder[] {
  if (!isStatusChangedError(err)) return []
  const body = err.body as { skipped?: unknown } | undefined
  return Array.isArray(body?.skipped) ? (body.skipped as SkippedOrder[]) : []
}

/** Raw PDF responses carry the skipped orders in a header. */
export function skippedFromHeader(res: Response): SkippedOrder[] {
  const raw = res.headers.get(SKIPPED_HEADER)
  if (!raw) return []
  try {
    const parsed = JSON.parse(decodeURIComponent(raw)) as { items?: unknown }
    return Array.isArray(parsed.items) ? (parsed.items as SkippedOrder[]) : []
  } catch {
    return []
  }
}

/** Subset of `expected` for `ids` (`undefined` when none is guarded). */
export function pickExpected(
  expected: ExpectedStatusMap | undefined,
  ids: string[],
): ExpectedStatusMap | undefined {
  if (!expected) return undefined
  const out: ExpectedStatusMap = {}
  for (const id of ids) {
    const status = expected[id]
    if (status) out[id] = status
  }
  return Object.keys(out).length ? out : undefined
}

export function skippedIds(skipped: SkippedOrder[]): Set<string> {
  return new Set(skipped.map((s) => s.orderId))
}
