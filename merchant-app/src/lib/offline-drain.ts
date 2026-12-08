import {
  clearOfflineQueueScope,
  flushConfirmationQueue,
  flushWmsOfflineQueueScoped,
  getOfflineQueueScope,
  getOfflineQueueSummary,
  withOfflineFlushLock,
  type OfflineQueueScope,
} from '@/lib/offline-queues'
import { submitConfirmationOutcome } from '@/lib/confirmation-api'
import { apiFetch } from '@/lib/api'

export type OfflineDrainChoice = 'proceed' | 'sync' | 'abandon' | 'cancel'

type DrainRequest = {
  count: number
  resolve: (choice: OfflineDrainChoice) => void
}

let pending: DrainRequest | null = null
const listeners = new Set<(req: DrainRequest | null) => void>()

export function subscribeOfflineDrain(listener: (req: DrainRequest | null) => void): () => void {
  listeners.add(listener)
  if (pending) listener(pending)
  return () => {
    listeners.delete(listener)
  }
}

function emit(req: DrainRequest | null) {
  for (const listener of listeners) listener(req)
}

/**
 * Ask what to do with unsynced offline items.
 * - `proceed` = nothing pending (caller continues)
 * - `sync` / `abandon` = user chose
 * - `cancel` = user dismissed (abort logout / switch)
 */
export async function promptOfflineDrainIfNeeded(
  scope: OfflineQueueScope | null = getOfflineQueueScope(),
): Promise<OfflineDrainChoice> {
  const summary = await getOfflineQueueSummary(scope)
  const count =
    summary.confirmation.pending + summary.confirmation.failed + summary.wms.pending
  if (count <= 0) return 'proceed'
  if (pending) return 'cancel'
  return new Promise<OfflineDrainChoice>((resolve) => {
    pending = { count, resolve }
    emit(pending)
  })
}

export function resolveOfflineDrain(choice: OfflineDrainChoice) {
  const req = pending
  if (!req) return
  pending = null
  emit(null)
  req.resolve(choice)
}

/** Flush or clear the active scope after the user chose. */
export async function applyOfflineDrainChoice(
  choice: Exclude<OfflineDrainChoice, 'cancel'>,
  token: string | null,
  scope: OfflineQueueScope | null = getOfflineQueueScope(),
): Promise<void> {
  if (!scope) return
  if (choice === 'abandon') {
    await clearOfflineQueueScope(scope)
    return
  }
  if (!token) {
    await clearOfflineQueueScope(scope)
    return
  }
  await withOfflineFlushLock(async () => {
    await flushConfirmationQueue(scope, (item) =>
      submitConfirmationOutcome(token, {
        ...(item.body as Parameters<typeof submitConfirmationOutcome>[1]),
        orderIds: item.body.orderIds ?? [item.orderId],
      }),
    )
    await flushWmsOfflineQueueScoped(scope, (item) =>
      apiFetch(item.path, { method: 'POST', token, body: JSON.stringify(item.body) }),
    )
  })
  await clearOfflineQueueScope(scope)
}
