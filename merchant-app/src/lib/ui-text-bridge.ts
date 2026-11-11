import type { MessageKey } from '@/lib/i18n'

type Lookup = (key: MessageKey) => string

let lookup: Lookup | null = null

/** Called once by `i18n.ts`; lets low-level modules (api client) translate without importing i18n (import cycle). */
export function registerUiText(fn: Lookup): void {
  lookup = fn
}

/** Message in the current UI language (the key itself before i18n has loaded). */
export function uiText(key: MessageKey): string {
  return lookup ? lookup(key) : key
}
