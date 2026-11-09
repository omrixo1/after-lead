export { applyLocaleAndTimezoneFromPrefs } from '@/lib/locale-preferences'

const TZ_STORAGE_KEY = 'erp_preferred_timezone_v1'

export function getPreferredTimezone(): string {
  if (typeof window === 'undefined') return 'Europe/Paris'
  try {
    const raw = window.sessionStorage.getItem(TZ_STORAGE_KEY)
    if (raw && raw.trim()) return raw.trim()
  } catch {
    /* ignore */
  }
  return 'Europe/Paris'
}
