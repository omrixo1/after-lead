// i18n-ignore-file — DOM event name only, never rendered.
/**
 * Opens the sidebar store + account menu from anywhere (shortcut, onboarding link,
 * command palette…). The single `AccountSwitcher` instance in the app shell listens.
 */
export const OPEN_ACCOUNT_SWITCHER_EVENT = 'afterlead:open-account-switcher'

export function requestOpenAccountSwitcher() {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(OPEN_ACCOUNT_SWITCHER_EVENT))
}
