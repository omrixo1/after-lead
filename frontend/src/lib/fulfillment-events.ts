const FULFILLMENT_CHANGED_EVENT = 'fulfillment:settings:changed'

export function emitFulfillmentChanged() {
  window.dispatchEvent(new CustomEvent(FULFILLMENT_CHANGED_EVENT))
}

export function onFulfillmentChanged(cb: () => void) {
  window.addEventListener(FULFILLMENT_CHANGED_EVENT, cb)
  return () => window.removeEventListener(FULFILLMENT_CHANGED_EVENT, cb)
}
