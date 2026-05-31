'use client'

import { useEffect, useState } from 'react'

import { LangSwitcher } from './lang-switcher'
import { PreferencesProvider, useLocale, useTheme } from './preferences-provider'

function ThemeToggleButton() {
  const { theme, toggleTheme } = useTheme()
  const { t } = useLocale()
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const isDark = theme === 'dark'

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={mounted ? (isDark ? t.theme.light : t.theme.dark) : t.theme.dark}
      suppressHydrationWarning
      className="flex size-12 items-center justify-center rounded-full border border-border bg-surface-elevated text-foreground shadow-[0_8px_32px_rgba(0,0,0,0.18)] transition-colors duration-200 hover:border-brand/30 hover:text-brand"
    >
      {!mounted ? (
        <span className="size-5" aria-hidden />
      ) : isDark ? (
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 3v1.5M12 19.5V21M4.22 4.22l1.06 1.06M18.72 18.72l1.06 1.06M3 12h1.5M19.5 12H21M4.22 19.78l1.06-1.06M18.72 5.28l1.06-1.06M16.5 12a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0z"
          />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M21 12.79A9 9 0 1111.21 3a7 7 0 109.79 9.79z"
          />
        </svg>
      )}
    </button>
  )
}

function FloatingControls() {
  return (
    <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] end-4 z-[60] flex flex-col items-end gap-2 sm:bottom-6 sm:end-6">
      <LangSwitcher placement="top" size="compact" className="md:hidden" />
      <ThemeToggleButton />
    </div>
  )
}

export function ThemeShell({ children }: { children: React.ReactNode }) {
  return (
    <PreferencesProvider>
      {children}
      <FloatingControls />
    </PreferencesProvider>
  )
}
