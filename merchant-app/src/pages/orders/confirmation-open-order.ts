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
