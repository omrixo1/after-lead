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
import { academyNavIconClass } from '@/lib/academy-ui'
import {
  APP_LOCALE_OPTIONS,
  ensureLocalePrefsLoaded,
  LOCALE_PREFS_CHANGED,
  normalizeAppLocale,
  persistUserLocale,
  readCachedLocale,
  type AppLocale,
} from '@/lib/locale-preferences'
import type { UserPreferences } from '@/lib/me-api'
import { cn } from '@/lib/utils'

export function LanguageMenu() {
  const { token } = useAuth()
  const [locale, setLocale] = useState<AppLocale>(() => readCachedLocale())
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    void ensureLocalePrefsLoaded(token).then((value) => {
      if (!cancelled) setLocale(value)
    })
    return () => {
      cancelled = true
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
      setSaving(true)
      try {
        await persistUserLocale(token, next)
      } catch {
        setLocale(previous)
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
          size="icon"
          className="hidden size-8 rounded-md text-slate-600 hover:bg-slate-100 md:inline-flex dark:hover:bg-muted"
          aria-label={`Langue : ${activeShort}`}
          disabled={!token || saving}
        >
          <Globe className={cn('size-4', academyNavIconClass)} aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[10rem]">
        {APP_LOCALE_OPTIONS.map((option) => {
          const active = locale === option.value
          return (
            <DropdownMenuItem
              key={option.value}
              disabled={saving}
              onSelect={() => void selectLocale(option.value)}
              className="flex items-center justify-between gap-3"
            >
              <span className="flex items-center gap-2">
                <span className="w-6 text-xs font-semibold uppercase text-muted-foreground">
                  {option.short}
                </span>
                <span>{option.label}</span>
              </span>
              {active ? <Check className="size-4 shrink-0 text-[#1F2937] dark:text-foreground" /> : null}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
