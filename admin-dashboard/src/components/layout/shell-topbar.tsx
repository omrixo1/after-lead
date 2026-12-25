import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { hasPlatformPermission } from '@/auth/access'
import { Button } from '@/components/ui/button'
import { shopifyFont } from '@/components/layout/shell-frame'
import { ShellLocation } from '@/components/layout/shell-location'
import { useAuth } from '@/auth/auth-context'
import { LanguageMenu } from '@/components/layout/language-menu'
import { ThemeToggle } from '@/components/layout/theme-toggle'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { ADMIN_NAV_ITEMS } from '@/lib/nav-config'
import type { PlatformPermission } from '@/auth/types'

const SEARCH_PERMISSION: Partial<Record<string, PlatformPermission>> = {
  '/merchants': 'TENANTS_READ',
  '/requests': 'TENANTS_READ',
  '/integrations': 'TENANTS_READ',
  '/admins': 'USERS_READ',
  '/audit': 'AUDIT_READ',
}

const SEARCH_LINKS: {
  to: string
  key: MessageKey
  permission?: PlatformPermission
}[] = ADMIN_NAV_ITEMS.map((item) => ({
  to: item.to,
  key: item.labelKey as MessageKey,
  permission: SEARCH_PERMISSION[item.to],
}))

export function ShellTopbar() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { t } = useI18n()
  const searchRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const needle = query.trim().toLowerCase()
  const results = SEARCH_LINKS.filter((link) => {
    if (link.permission && !hasPlatformPermission(user, link.permission)) return false
    return needle.length === 0 || t(link.key).toLowerCase().includes(needle)
  })

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchRef.current?.focus()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function go(to: string) {
    setQuery('')
    setOpen(false)
    navigate(to)
  }

  return (
    <header
      className="grid h-12 shrink-0 grid-cols-[minmax(0,1fr)_minmax(0,420px)_minmax(0,1fr)] items-center gap-3 border-b border-[#e3e3e3] px-4 text-[13px] leading-[20px] font-[450] tracking-normal text-[#303030] antialiased dark:border-white/10 dark:text-white"
      style={shopifyFont}
    >
      <ShellLocation />
      <div className="relative min-w-0">
        <label className="relative block w-full">
          <Search className="pointer-events-none absolute start-[10px] top-1/2 size-4 -translate-y-1/2 text-[#8a8a8a]" />
          <input
            ref={searchRef}
            type="search"
            name="app-search"
            autoComplete="off"
            value={query}
            placeholder={t('nav.search')}
            aria-label={t('nav.search')}
            className="h-[32px] w-full rounded-[8px] border border-[#e3e3e3] bg-[#f6f6f6] ps-[32px] pe-[40px] text-[13px] leading-[20px] font-[450] outline-none placeholder:font-[450] placeholder:text-[#8a8a8a] focus:border-[#cfcfcf] focus:bg-white dark:border-white/10 dark:bg-white/5 dark:text-white dark:focus:bg-white/10"
            onChange={(event) => {
              setQuery(event.target.value)
              setOpen(true)
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setQuery('')
                setOpen(false)
                searchRef.current?.blur()
              }
              if (event.key === 'Enter' && results[0]) {
                event.preventDefault()
                go(results[0].to)
              }
            }}
          />
          <kbd className="pointer-events-none absolute end-[10px] top-1/2 -translate-y-1/2 text-[12px] text-[#8a8a8a]">
            ⌘K
          </kbd>
        </label>
        {open && needle.length > 0 ? (
          <div className="absolute inset-x-0 top-[calc(100%+6px)] z-20 overflow-hidden rounded-[8px] border border-[#e3e3e3] bg-white py-1 shadow-sm dark:border-white/10 dark:bg-[#1a1a1a]">
            {results.length > 0 ? (
              results.map((link) => (
                <Button
                  key={link.to}
                  variant="ghost"
                  className="flex h-8 w-full items-center justify-start rounded-none px-3 text-left text-[13px] font-normal active:scale-100"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => go(link.to)}
                >
                  {t(link.key)}
                </Button>
              ))
            ) : (
              <p className="px-3 py-2 text-[13px] text-muted-foreground">{t('nav.searchEmpty')}</p>
            )}
          </div>
        ) : null}
      </div>
      <div className="flex min-w-0 items-center justify-end gap-1">
        <LanguageMenu />
        <ThemeToggle />
      </div>
    </header>
  )
}
