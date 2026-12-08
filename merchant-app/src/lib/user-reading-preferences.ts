export { applyLocaleAndTimezoneFromPrefs } from '@/lib/locale-preferences'

import { storageGet } from '@/lib/storage'

export function getPreferredTimezone(): string {
  if (typeof window === 'undefined') return 'Europe/Paris'
  try {
    const raw = storageGet<string>('preferredTimezone')
    if (raw && raw.trim()) return raw.trim()
  } catch {
    /* ignore */
  }
  return 'Europe/Paris'
}