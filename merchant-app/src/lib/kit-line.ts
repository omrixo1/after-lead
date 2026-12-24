import { displayProductTitle, isDefaultVariantTitle } from '@/lib/variant-display'

function shownComponentName(c: {
  title?: string
  componentTitle?: string
  productTitle?: string
}): string {
  const variant = c.title || c.componentTitle || ''
  if (c.productTitle) return displayProductTitle(c.productTitle, variant)
  if (isDefaultVariantTitle(variant)) return ''
  return displayProductTitle(variant, null, variant)
}

/** Kit composition shown on the order drawer: « 2× Gélules + 1× Gel ». */
export function kitCompositionLabel(
  components: Array<{ title?: string; qty?: number; componentTitle?: string; productTitle?: string }>,
): string {
  return components
    .map((c) => `${c.qty ?? 1}× ${shownComponentName(c)}`.trim())
    .filter((s) => s !== '1×' && s !== '×' && !s.endsWith('×'))
    .join(' + ')
}

const RESERVED_STATUSES = new Set(['confirmed', 'packing', 'ready', 'fulfillment'])

/** Drawer reservation chip for a kit line. */
export function kitReservationState(status: string | undefined): 'reserved' | 'awaiting' {
  return status && RESERVED_STATUSES.has(status) ? 'reserved' : 'awaiting'
}
