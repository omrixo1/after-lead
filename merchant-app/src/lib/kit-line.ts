/** Kit composition shown on the order drawer: « 2× Gélules + 1× Gel ». */
export function kitCompositionLabel(
  components: Array<{ title?: string; qty?: number; componentTitle?: string }>,
): string {
  return components
    .map((c) => `${c.qty ?? 1}× ${c.title || c.componentTitle || ''}`.trim())
    .filter((s) => s !== '1×' && s !== '×')
    .join(' + ')
}

const RESERVED_STATUSES = new Set(['confirmed', 'packing', 'ready', 'fulfillment'])

/** Drawer reservation chip for a kit line. */
export function kitReservationState(status: string | undefined): 'reserved' | 'awaiting' {
  return status && RESERVED_STATUSES.has(status) ? 'reserved' : 'awaiting'
}
