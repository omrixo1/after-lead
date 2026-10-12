import { AppWindow, CircleCheck, ClipboardList, House, LayoutGrid, Package, ScrollText, Search, Settings, ShoppingBag, Undo2, Users } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { hasPlatformPermission } from '@/auth/access'
import { shopifyFont } from '@/components/layout/shell-frame'
import { useAuth } from '@/auth/auth-context'
import { LanguageMenu } from '@/components/layout/language-menu'
import { ThemeToggle } from '@/components/layout/theme-toggle'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { canSeePage, getTeamProfiles, subscribeTeamProfiles, type TeamPageId } from '@/lib/staff-roles'

const PAGE_TITLES = [
  { prefix: '/platform/orders/confirmation', key: 'nav.orders.confirmation', icon: CircleCheck },
  { prefix: '/platform/orders/returns', key: 'nav.orders.returns', icon: Undo2 },
  { prefix: '/platform/orders/manifests', key: 'nav.orders.manifests', icon: ClipboardList },
  { prefix: '/platform/orders', key: 'nav.orders', icon: ShoppingBag },
  { prefix: '/platform/products', key: 'nav.products', icon: Package },
  { prefix: '/platform/apps', key: 'nav.apps', icon: AppWindow },
  { prefix: '/platform/settings/orders', key: 'nav.orders', icon: ShoppingBag },
  { prefix: '/platform/settings/confirmation', key: 'settings.nav.confirmation', icon: CircleCheck },
  { prefix: '/platform/settings/admins', key: 'nav.admins', icon: Users },
  { prefix: '/platform/settings/audit', key: 'nav.audit', icon: ScrollText },
  { prefix: '/platform/settings', key: 'nav.settings', icon: Settings },
  { prefix: '/platform', key: 'nav.platform', icon: LayoutGrid },
  { prefix: '/app/apps', key: 'nav.apps', icon: AppWindow },
  { prefix: '/app', key: 'nav.welcome', icon: House },
] as const

const SEARCH_LINKS: { to: string; key: MessageKey; page?: TeamPageId; permission?: 'USERS_READ' | 'AUDIT_READ' }[] = [
  { to: '/platform/orders', key: 'nav.orders', page: 'orders.list' },
  { to: '/platform/products', key: 'nav.products', page: 'products.list' },
  { to: '/platform/apps', key: 'nav.apps', page: 'apps.list' },
  { to: '/platform/orders/confirmation', key: 'nav.orders.confirmation', page: 'orders.confirmation' },
  { to: '/platform/orders/returns', key: 'nav.orders.returns', page: 'orders.returns' },
  { to: '/platform/orders/manifests', key: 'nav.orders.manifests', page: 'orders.manifests' },
  { to: '/platform/settings/admins', key: 'nav.admins', page: 'settings.admins', permission: 'USERS_READ' },
  { to: '/platform/settings/audit', key: 'nav.audit', page: 'settings.audit', permission: 'AUDIT_READ' },
  { to: '/platform/settings', key: 'nav.settings', page: 'settings.account' },
  { to: '/platform/settings/company', key: 'settings.nav.company', page: 'settings.company' },
  { to: '/platform/settings/orders', key: 'nav.orders', page: 'settings.orders' },
  { to: '/platform/settings/confirmation', key: 'settings.nav.confirmation', page: 'settings.confirmation' },
  { to: '/app/apps', key: 'nav.apps' },
  { to: '/app', key: 'nav.welcome' },
]

export function ShellTopbar() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { t } = useI18n()
  const profiles = useSyncExternalStore(subscribeTeamProfiles, getTeamProfiles)
  const searchRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const match = PAGE_TITLES.find((entry) => pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`))
  const needle = query.trim().toLowerCase()
  const onPlatform = pathname.startsWith('/platform')
  const results = SEARCH_LINKS.filter((link) => {
    if (onPlatform ? link.to === '/app' : link.to.startsWith('/platform')) return false
    void profiles
    if (link.page && user?.platformRole !== 'SUPER_ADMIN' && !canSeePage(user?.id, link.page)) return false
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
      {match ? (
        <h1 className="flex min-w-0 items-center gap-2 text-[14px] leading-[20px] font-[650] text-[#303030] dark:text-white">
          <match.icon className="size-4 shrink-0 text-[#616161]" aria-hidden />
          <span className="truncate">{t(match.key)}</span>
        </h1>
      ) : (
        <span />
      )}
      <div className="relative min-w-0">
        <label className="relative block w-full">
          <Search className="pointer-events-none absolute start-[10px] top-1/2 size-4 -translate-y-1/2 text-[#8a8a8a]" />
          <input
            ref={searchRef}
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
          <kbd className="pointer-events-none absolute end-[10px] top-1/2 -translate-y-1/2 text-[12px] text-[#8a8a8a]">⌘K</kbd>
        </label>
        {open && needle.length > 0 ? (
          <div className="absolute inset-x-0 top-[calc(100%+6px)] z-20 overflow-hidden rounded-[8px] border border-[#e3e3e3] bg-white py-1 shadow-sm dark:border-white/10 dark:bg-[#1a1a1a]">
            {results.length > 0 ? (
              results.map((link) => (
                <button
                  key={link.to}
                  type="button"
                  className="flex h-[32px] w-full items-center px-3 text-left text-[13px] leading-[20px] font-[450] hover:bg-[#f6f6f6] dark:hover:bg-white/10"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => go(link.to)}
                >
                  {t(link.key)}
                </button>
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
