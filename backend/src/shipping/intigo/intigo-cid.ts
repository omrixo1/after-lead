/** Stable Intigo `cid` for an After Lead order (max 50 chars, Partner V3). */
export function intigoCidForOrder(orderId: string): string {
  return `AL-${orderId}`.slice(0, 50)
}

export const INTIGO_EXCHANGE_EVENT_PREFIX = 'exchange:'

export function intigoExchangeRawStatus(code: number): string {
  return `${INTIGO_EXCHANGE_EVENT_PREFIX}${Math.trunc(code)}`
}

export function isIntigoExchangeRawStatus(raw: string | null | undefined): boolean {
  return typeof raw === 'string' && raw.startsWith(INTIGO_EXCHANGE_EVENT_PREFIX)
}
