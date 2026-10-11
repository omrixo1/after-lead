export type ThemeMode = 'light' | 'dark'

const STORAGE_KEY = 'erp_theme_v1'

const listeners = new Set<() => void>()

function emit() {
  for (const fn of listeners) fn()
}

export function subscribeTheme(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

function normalizeStored(raw: string | null): ThemeMode {
  if (raw === 'light' || raw === 'dark') return raw
  // Ancien réglage « système » : une migration vers clair ou sombre selon l’OS, puis stockage explicite.
  if (raw === 'system' && typeof window !== 'undefined') {
    const next = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // ignore
    }
    return next
  }
  return 'light'
}

export function getThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'light'
  try {
    return normalizeStored(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    return 'light'
  }
}

/** Apply theme to `<html>` (class `dark` + `color-scheme`). */
export function applyThemeFromStorage() {
  if (typeof document === 'undefined') return
  const mode = getThemeMode()
  document.documentElement.classList.toggle('dark', mode === 'dark')
  document.documentElement.style.colorScheme = mode === 'dark' ? 'dark' : 'light'
}

export function setThemeMode(mode: ThemeMode) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, mode)
  } catch {
    // ignore
  }
  applyThemeFromStorage()
  emit()
}

export function toggleTheme() {
  setThemeMode(getThemeMode() === 'dark' ? 'light' : 'dark')
}

/** Call once on app boot. */
export function initTheme() {
  if (typeof window === 'undefined') return
  applyThemeFromStorage()
}
