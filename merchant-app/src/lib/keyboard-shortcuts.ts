// i18n-ignore-file — key codes and aria-keyshortcuts values, never rendered as prose.

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

/** `KeyboardEvent.code` for the sidebar toggle (⌘\ / Ctrl+\). */
export const SIDEBAR_TOGGLE_CODE = 'Backslash'

/** Shortcut label shown in tooltips. */
export const SIDEBAR_TOGGLE_SHORTCUT = IS_MAC ? '⌘\\' : 'Ctrl+\\'

export const SIDEBAR_TOGGLE_ARIA = 'Meta+Backslash Control+Backslash'

export const SEARCH_ARIA = 'Meta+K Control+K'
