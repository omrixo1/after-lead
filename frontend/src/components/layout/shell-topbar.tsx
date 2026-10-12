import { AppWindow, House, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { shopifyFont } from '@/components/layout/shell-frame'
import { LanguageMenu } from '@/components/layout/language-menu'
import { ThemeToggle } from '@/components/layout/theme-toggle'
import { useI18n, type MessageKey } from '@/lib/i18n'

const PAGE_TITLES = [
  { prefix: '/app/apps', key: 'nav.apps' as const, icon: AppWindow },
  { prefix: '/app', key: 'nav.welcome' as const, icon: House },
] as const

const SEARCH_LINKS: { to: string; key: MessageKey }[] = [
  { to: '/app/apps', key: 'nav.apps' },
  { to: '/app', key: 'nav.welcome' },
]

export function ShellTopbar() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { t } = useI18n()
  const searchRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const match = PAGE_TITLES.find((entry) => pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`))
  const needle = query.trim().toLowerCase()
  const results = SEARCH_LINKS.filter(
    (link) => needle.length === 0 || t(link.key).toLowerCase().includes(needle),
  )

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

  const Icon = match?.icon ?? House

  return (
    <header
      className="flex h-12 items-center gap-3 border-b border-neutral-200 bg-white px-4 dark:border-neutral-800 dark:bg-neutral-950"
      style={shopifyFont}
    >
      <div className="flex min-w-0 items-center gap-2">
        <Icon className="size-4 shrink-0 text-neutral-500" />
        <h1 className="truncate text-[14px] font-semibold">{match ? t(match.key) : 'After Lead'}</h1>
      </div>
      <div className="relative ms-auto w-full max-w-xs">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-neutral-400" />
        <input
          ref={searchRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder={t('apps.search')}
          className="h-8 w-full rounded-lg border border-neutral-200 bg-neutral-50 pe-3 ps-8 text-[13px] outline-none focus:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900"
        />
        {open && results.length > 0 ? (
          <ul className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-lg dark:border-neutral-700 dark:bg-neutral-900">
            {results.map((link) => (
              <li key={link.to}>
                <button
                  type="button"
                  className="block w-full px-3 py-2 text-start text-[13px] hover:bg-neutral-50 dark:hover:bg-neutral-800"
                  onMouseDown={() => {
                    navigate(link.to)
                    setOpen(false)
                    setQuery('')
                  }}
                >
                  {t(link.key)}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <LanguageMenu />
      <ThemeToggle />
    </header>
  )
}
