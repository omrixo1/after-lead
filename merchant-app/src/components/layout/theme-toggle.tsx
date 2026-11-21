import { Moon, Sun } from 'lucide-react'
import { useEffect, useRef, useSyncExternalStore } from 'react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { patchPreferences } from '@/lib/me-api'
import {
  getThemeMode,
  getThemePreference,
  setThemePreference,
  subscribeTheme,
  type ThemeMode,
} from '@/lib/theme'
import { cn } from '@/lib/utils'

/**
 * Sole UI control that may change the theme preference.
 * Persists to user appearance on the server so ensureAppearanceLoaded
 * cannot silently revert to “system” / OS dark after overlays remount.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const mode = useSyncExternalStore(subscribeTheme, getThemeMode, (): ThemeMode => 'light')
  const { t } = useI18n()
  const { token } = useAuth()
  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (persistTimer.current) clearTimeout(persistTimer.current)
    },
    [],
  )

  function onToggle() {
    const next = getThemeMode() === 'dark' ? 'light' : 'dark'
    setThemePreference(next)
    if (!token) return
    if (persistTimer.current) clearTimeout(persistTimer.current)
    persistTimer.current = setTimeout(() => {
      void patchPreferences(token, { appearance: { theme: next } }).catch(() => {
        /* offline: cache already applied; next successful sync will retry from UI */
      })
    }, 200)
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn(
        'size-[32px] rounded-[8px] text-[#303030] hover:bg-[#f1f1f1] dark:text-[#e3e3e3] dark:hover:bg-white/10 dark:hover:text-white',
        className,
      )}
      aria-label={mode === 'dark' ? t('theme.toLight') : t('theme.toDark')}
      aria-pressed={mode === 'dark'}
      data-theme-preference={getThemePreference()}
      onClick={onToggle}
    >
      {mode === 'dark' ? (
        <Moon className="size-[18px]" aria-hidden />
      ) : (
        <Sun className="size-[18px]" aria-hidden />
      )}
    </Button>
  )
}
