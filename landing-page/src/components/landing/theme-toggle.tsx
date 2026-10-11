'use client'

import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'

import { cn } from '@/lib/cn'
import { LANDING_BTN_RADIUS } from '@/lib/landing-radius'

import { LangSwitcher } from './lang-switcher'
import { LandingPerfBoot } from './landing-perf-boot'
import { PreferencesProvider, useLocale, useTheme } from './preferences-provider'

const ArabicFontLoader = dynamic(
  () => import('./arabic-font-loader').then((m) => ({ default: m.ArabicFontLoader })),
  { ssr: false },
)

function ArabicFontLoaderGate() {
  const { locale } = useLocale()
  if (locale !== 'ar') return null
  return <ArabicFontLoader />
}

const FLOATING_SHELL =
  'overflow-hidden rounded-2xl border border-border bg-surface-elevated/98 shadow-[0_10px_40px_rgba(15,23,42,0.14)] ring-1 ring-foreground/[0.05] max-md:backdrop-blur-none sm:backdrop-blur-md dark:shadow-[0_10px_40px_rgba(0,0,0,0.45)] dark:ring-white/[0.06]'

const FAB_BTN =
  'touch-manipulation flex size-11 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:text-brand active:scale-[0.96]'

/** Aligné sur LangSwitcher `size="floating"` */
const FLOATING_TRIGGER =
  'w-11 rounded-none border-0 bg-transparent text-muted-foreground shadow-none hover:bg-foreground/[0.06] hover:text-brand dark:hover:bg-white/[0.06]'

function ThemeToggleButton({
  className = '',
  variant = 'standalone',
}: {
  className?: string
  variant?: 'standalone' | 'floating'
}) {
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
      className={cn(
        FAB_BTN,
        variant === 'standalone' &&
          `size-12 ${LANDING_BTN_RADIUS} border border-border bg-surface-elevated shadow-[0_8px_32px_rgba(0,0,0,0.18)] hover:border-brand/30`,
        variant === 'floating' && FLOATING_TRIGGER,
        className,
      )}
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
  const { t } = useLocale()

  return (
    <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] end-4 z-[60] sm:bottom-6 sm:end-6">
      {/* Mobile : groupe unique langue + thème */}
      <div
        className={cn(FLOATING_SHELL, 'flex w-11 flex-col md:hidden')}
        role="group"
        aria-label={t.lang.floatingBar}
      >
        <LangSwitcher placement="top" size="floating" />
        <div className="h-px w-full bg-border" aria-hidden />
        <ThemeToggleButton variant="floating" />
      </div>

      {/* Desktop : thème seul (langue dans la navbar) */}
      <div className="hidden md:block">
        <ThemeToggleButton variant="standalone" />
      </div>
    </div>
  )
}

export function ThemeShell({ children }: { children: React.ReactNode }) {
  return (
    <PreferencesProvider>
      <LandingPerfBoot />
      <ArabicFontLoaderGate />
      {children}
      <FloatingControls />
    </PreferencesProvider>
  )
}
