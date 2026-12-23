const KEY = 'erp_settings_return'

export function isSettingsPath(pathname: string): boolean {
  return pathname === '/app/settings' || pathname.startsWith('/app/settings/')
}

/** Remember the last non-settings in-app route so Back / Esc can restore it. */
export function rememberNonSettingsPath(pathname: string, search = ''): void {
  if (!pathname.startsWith('/app') || isSettingsPath(pathname)) return
  try {
    sessionStorage.setItem(KEY, `${pathname}${search}`)
  } catch {
    /* private mode */
  }
}

export function settingsReturnPath(): string {
  try {
    const stored = sessionStorage.getItem(KEY)
    if (stored && stored.startsWith('/app') && !isSettingsPath(stored.split('?')[0] ?? stored)) {
      return stored
    }
  } catch {
    /* private mode */
  }
  return '/app'
}
