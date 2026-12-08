// i18n-ignore-file — cookie / header names only.
/** Double-submit CSRF token paired with httpOnly `erp_rt` (readable `erp_csrf` cookie). */
export const CSRF_COOKIE_NAME = 'erp_csrf'
export const CSRF_HEADER_NAME = 'X-CSRF-Token'

export function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null
  const parts = document.cookie.split(';')
  for (const part of parts) {
    const trimmed = part.trim()
    if (!trimmed.startsWith(`${CSRF_COOKIE_NAME}=`)) continue
    return decodeURIComponent(trimmed.slice(CSRF_COOKIE_NAME.length + 1))
  }
  return null
}

export function hasWebRefreshCookies(): boolean {
  return readCsrfCookie() != null
}