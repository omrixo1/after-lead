/**
 * In-app navigation for code that lives outside React (API helpers, toasts).
 * The router registers itself once at startup.
 */
type Navigate = (to: string) => void

let navigateImpl: Navigate | null = null

export function setAppNavigate(fn: Navigate | null) {
  navigateImpl = fn
}

export function appNavigate(to: string) {
  if (navigateImpl) navigateImpl(to)
  else window.location.assign(to)
}
