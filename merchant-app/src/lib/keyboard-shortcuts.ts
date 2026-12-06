// i18n-ignore-file — key codes and aria-keyshortcuts values, never rendered as prose.

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

/** `KeyboardEvent.code` for the sidebar toggle (⌘\ / Ctrl+\). */
export const SIDEBAR_TOGGLE_CODE = 'Backslash'

/** Shortcut label shown in tooltips. */
export const SIDEBAR_TOGGLE_SHORTCUT = IS_MAC ? '⌘\\' : 'Ctrl+\\'

export const SIDEBAR_TOGGLE_ARIA = 'Meta+Backslash Control+Backslash'

export const SEARCH_ARIA = 'Meta+K Control+K'

/** Store + account menu (⌘⇧S / Ctrl+Shift+S) — `KeyboardEvent.code`. */
export const ACCOUNT_SWITCHER_CODE = 'KeyS'
export const ACCOUNT_SWITCHER_SHORTCUT = IS_MAC ? '⌘⇧S' : 'Ctrl+Shift+S'
export const ACCOUNT_SWITCHER_ARIA = 'Meta+Shift+S Control+Shift+S'

/** Display labels for the shortcuts dialog. */
export const SHORTCUT_SEARCH = IS_MAC ? '⌘K' : 'Ctrl+K'
export const SHORTCUT_ASK_AI = IS_MAC ? '⌘J' : 'Ctrl+J'
export const SHORTCUT_SCANNER = IS_MAC ? '⌘B' : 'Ctrl+B'
export const SHORTCUT_BUG = IS_MAC ? '⌘⇧B' : 'Ctrl+Shift+B'
export const SHORTCUT_HELP = '?'

let helpKeyClaims = 0

/**
 * A page with its own contextual « ? » help (e.g. the confirmation screen) claims the key while
 * mounted, so the global shortcuts dialog stays closed there. Returns the release function.
 */
export function claimHelpKey(): () => void {
  helpKeyClaims += 1
  return () => {
    helpKeyClaims = Math.max(0, helpKeyClaims - 1)
  }
}

export function isHelpKeyClaimed(): boolean {
  return helpKeyClaims > 0
}
