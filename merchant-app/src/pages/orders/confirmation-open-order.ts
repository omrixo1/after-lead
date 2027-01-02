/** Background refresh may update the open card, but must never swap in another order. */
export function backgroundRefreshKeepsOpenOrder(
  openOrderId: string | null | undefined,
  incomingOrderId: string | null | undefined,
): boolean {
  if (!openOrderId) return false
  return incomingOrderId !== openOrderId
}

export function isStaleSearchResponse(startedSeq: number, currentSeq: number): boolean {
  return startedSeq !== currentSeq
}

export type PinnedLockState =
  | { kind: 'held'; agent: string }
  | { kind: 'unreserved' }

/** Classify a search/open reply after a lost pulse. Never treats a held lock as ours. */
export function pinnedLockFromSearchOpen(opened: {
  readOnly: boolean
  heldBy: string | null
}): PinnedLockState | { kind: 'acquired' } {
  if (!opened.readOnly) return { kind: 'acquired' }
  const agent = opened.heldBy?.trim()
  if (agent) return { kind: 'held', agent }
  return { kind: 'unreserved' }
}
