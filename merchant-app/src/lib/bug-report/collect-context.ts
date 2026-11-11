// i18n-ignore-file — diagnostic values sent with bug reports, never rendered.
import type { AuthUser } from '@/auth/types'
import { getBugApiCalls, getBugConsoleEntries } from '@/lib/bug-report/rings'

declare const __APP_GIT_SHA__: string | undefined

function detectOs(): string {
  const ua = navigator.userAgent
  if (/Mac OS X/.test(ua)) return 'macOS'
  if (/Windows/.test(ua)) return 'Windows'
  if (/Android/.test(ua)) return 'Android'
  if (/iPhone|iPad/.test(ua)) return 'iOS'
  if (/Linux/.test(ua)) return 'Linux'
  return 'Unknown'
}

function detectBrowser(): string {
  const ua = navigator.userAgent
  if (/Edg\//.test(ua)) return 'Edge'
  if (/Chrome\//.test(ua)) return 'Chrome'
  if (/Firefox\//.test(ua)) return 'Firefox'
  if (/Safari\//.test(ua)) return 'Safari'
  return 'Unknown'
}

function appVersion(): string {
  try {
    if (typeof __APP_GIT_SHA__ === 'string' && __APP_GIT_SHA__) return __APP_GIT_SHA__.slice(0, 12)
  } catch {
    /* ignore */
  }
  return (import.meta.env.VITE_GIT_SHA as string | undefined)?.slice(0, 12) || 'dev'
}

function currentTheme(): string {
  if (typeof document === 'undefined') return 'unknown'
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}

export function collectBugContext(user: AuthUser | null, sourceApp: 'app' | 'admin' = 'app') {
  return {
    url: typeof window !== 'undefined' ? window.location.href.slice(0, 1000) : '',
    route: typeof window !== 'undefined' ? window.location.pathname.slice(0, 300) : '',
    pageTitle: typeof document !== 'undefined' ? document.title.slice(0, 300) : '',
    appVersion: appVersion(),
    browser: detectBrowser(),
    os: detectOs(),
    screenWidth: typeof window !== 'undefined' ? window.screen.width : 0,
    screenHeight: typeof window !== 'undefined' ? window.screen.height : 0,
    language: typeof navigator !== 'undefined' ? navigator.language : '',
    theme: currentTheme(),
    userId: user?.id ?? null,
    userRole: user?.membershipRole || user?.platformRole || null,
    tenantId: user?.tenantId ?? null,
    timestamp: new Date().toISOString(),
    sourceApp,
    apiCalls: getBugApiCalls(),
    consoleEntries: getBugConsoleEntries(),
  }
}
