import { Check, Globe } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { shopifyFont } from '@/components/layout/shell-frame'
import {
  APP_LOCALE_OPTIONS,
  ensureLocalePrefsLoaded,
  LOCALE_PREFS_CHANGED,
  normalizeAppLocale,
  persistUserLocale,
  readCachedLocale,
  type AppLocale,
} from '@/lib/locale-preferences'
import { ensureAppearanceLoaded } from '@/lib/appearance-sync'
import { setAppLocale, useI18n } from '@/lib/i18n'
import type { UserPreferences } from '@/lib/me-api'

export function LanguageMenu() {
  const { token } = useAuth()
  const { t } = useI18n()
  const [locale, setLocale] = useState<AppLocale>(() => readCachedLocale())
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    const run = () => {
      void ensureLocalePrefsLoaded(token).then((value) => {
        if (!cancelled) setLocale(value)
      })
      // Apparence serveur (personnel + défauts espace) appliquée après login.
      void ensureAppearanceLoaded(token)
    }
    // Après first paint — ne pas concurrencer le chunk page.
    const ric = window.requestIdleCallback?.(run, { timeout: 2_000 })
    const fallback = ric == null ? window.setTimeout(run, 400) : undefined
    return () => {
      cancelled = true
      if (ric != null) window.cancelIdleCallback?.(ric)
      if (fallback != null) window.clearTimeout(fallback)
    }
  }, [token])

  useEffect(() => {
    function onPrefsChanged(event: Event) {
      const detail = (event as CustomEvent<UserPreferences>).detail
      if (detail?.locale) setLocale(normalizeAppLocale(detail.locale))
    }
    window.addEventListener(LOCALE_PREFS_CHANGED, onPrefsChanged)
    return () => window.removeEventListener(LOCALE_PREFS_CHANGED, onPrefsChanged)
  }, [])

  const selectLocale = useCallback(
    async (next: AppLocale) => {
      if (!token || next === locale || saving) return
      const previous = locale
      setLocale(next)
      setAppLocale(next)
      setSaving(true)
      try {
        await persistUserLocale(token, next)
      } catch {
        setLocale(previous)
        setAppLocale(previous)
      } finally {
        setSaving(false)
      }
    },
    [locale, saving, token],
  )

  const activeShort = APP_LOCALE_OPTIONS.find((o) => o.value === locale)?.short ?? 'Fr'

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="hidden h-[32px] w-auto gap-1.5 rounded-[8px] px-2 text-[12px] leading-[16px] font-[550] text-[#303030] hover:bg-[#f1f1f1] md:inline-flex dark:text-[#e3e3e3] dark:hover:bg-white/10 dark:hover:text-white"
          aria-label={t('lang.label', { code: activeShort })}
          disabled={!token || saving}
        >
          <Globe className="size-4" aria-hidden />
          <span className="text-[12px] leading-[16px] font-[550] uppercase">{activeShort}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="min-w-[10rem] border border-[#e3e3e3] bg-white text-[#303030] dark:border-white/10 dark:bg-[#1a1a1a] dark:text-[#e3e3e3]"
        style={shopifyFont}
      >
        {APP_LOCALE_OPTIONS.map((option) => {
          const active = locale === option.value
          return (
            <DropdownMenuItem
              key={option.value}
              disabled={saving}
              onSelect={() => void selectLocale(option.value)}
              className="flex h-[32px] items-center justify-between gap-3 text-[13px] leading-[20px] font-[450] focus:bg-[#f6f6f6] focus:text-[#303030] dark:focus:bg-white/10 dark:focus:text-white"
            >
              <span className="flex items-center gap-2">
                <span className="w-6 text-[12px] leading-[16px] font-[550] uppercase text-[#616161] dark:text-[#a3a3a3]">
                  {option.short}
                </span>
                <span>{option.label}</span>
              </span>
              {active ? <Check className="size-4 shrink-0 text-[#303030] dark:text-white" /> : null}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
