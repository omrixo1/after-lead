import { Bell, Menu, PanelLeft, Search, Sparkles } from 'lucide-react'
import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { useAskAiHost } from '@/components/ask-ai/ask-ai-host-context'
import { LanguageMenu } from '@/components/layout/language-menu'
import { ThemeToggle } from '@/components/layout/theme-toggle'
import { UserMenu } from '@/components/layout/user-menu'
import { WalletTopbarChip } from '@/components/layout/wallet-topbar-chip'
import { brandNavIconClass } from '@/components/layout/sidebar-nav-link'
import { getAllowedNavSections } from '@/config/navigation'
import { AFTER_LEAD_AI_PRODUCT_NAME } from '@/lib/after-lead-ai-brand'
import {
  academyCanvas,
  academyNavIconClass,
  academySearchInput,
  ACADEMY,
  erpShellChromeHeaderRowClass,
} from '@/lib/academy-ui'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

type AppTopbarProps = {
  onOpenMobileNav: () => void
  onToggleSidebarCollapse?: () => void
  /** Masque la recherche desktop quand la sidebar large affiche déjà la recherche (⌘K). */
  hideDesktopNavSearch?: boolean
  /** Onglets ouverts : affichés entre le toggle sidebar et la recherche. */
  tabsToolbar?: ReactNode
}

export function AppTopbar({
  onOpenMobileNav,
  onToggleSidebarCollapse,
  hideDesktopNavSearch,
  tabsToolbar,
}: AppTopbarProps) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const searchRootRef = useRef<HTMLDivElement | null>(null)
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const { openPanel } = useAskAiHost()

  const searchablePages = useMemo(
    () =>
      getAllowedNavSections(user?.moduleAccess, Boolean(user?.isSuperAdmin)).flatMap((section) =>
        section.items.map((item) => ({
          ...item,
          section: section.label,
          haystack: normalizeSearchText(`${item.title} ${item.href} ${section.label}`),
        })),
      ),
    [user?.isSuperAdmin, user?.moduleAccess],
  )

  const searchResults = useMemo(() => {
    const term = normalizeSearchText(query)
    const pool = term
      ? searchablePages.filter((item) => item.haystack.includes(term))
      : searchablePages
    return pool.slice(0, 8)
  }, [query, searchablePages])

  function goToResult(index: number) {
    const item = searchResults[index]
    if (!item) return
    setQuery('')
    setSearchOpen(false)
    setActiveIndex(0)
    navigate(item.href)
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!searchOpen && ['ArrowDown', 'Enter'].includes(event.key)) {
      setSearchOpen(true)
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((i) => Math.min(i + 1, Math.max(searchResults.length - 1, 0)))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((i) => Math.max(i - 1, 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      goToResult(activeIndex)
    } else if (event.key === 'Escape') {
      setSearchOpen(false)
    }
  }

  return (
    <header
      className={cn(
        academyCanvas,
        erpShellChromeHeaderRowClass,
        'sticky top-0 z-30 flex-nowrap',
      )}
    >
      <div className="flex shrink-0 items-center gap-0.5 border-slate-200/70 pr-2 sm:gap-1 sm:pr-3 lg:border-r lg:pr-4 dark:border-border/60">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-9 shrink-0 rounded-lg text-slate-600 hover:bg-slate-100/90 lg:hidden dark:hover:bg-muted"
          onClick={onOpenMobileNav}
          aria-label="Open menu"
        >
          <Menu className={cn('size-4', academyNavIconClass)} aria-hidden />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="hidden size-9 shrink-0 rounded-lg border border-transparent text-slate-600 transition-colors hover:border-slate-200/90 hover:bg-slate-100/90 lg:inline-flex dark:border-transparent dark:text-muted-foreground dark:hover:border-border dark:hover:bg-muted/60"
          onClick={onToggleSidebarCollapse}
          aria-label="Toggle sidebar"
        >
          <PanelLeft className={cn('size-[18px]', academyNavIconClass)} strokeWidth={1.75} aria-hidden />
        </Button>
      </div>

      {tabsToolbar ? (
        <div className="flex min-h-8 min-w-0 flex-1 items-center gap-1 overflow-x-auto overflow-y-hidden transition-opacity duration-300 ease-out">
          {tabsToolbar}
        </div>
      ) : null}

      <div
        ref={searchRootRef}
        className={cn(
          'relative min-w-0',
          tabsToolbar
            ? 'shrink-0 basis-[min(100%,280px)] sm:basis-72 md:basis-80 sm:max-w-xl lg:max-w-2xl'
            : 'flex-1 basis-full sm:basis-auto sm:max-w-xl lg:max-w-2xl',
          hideDesktopNavSearch && 'lg:hidden',
        )}
        onBlur={(event) => {
          if (!searchRootRef.current?.contains(event.relatedTarget as Node | null)) {
            setSearchOpen(false)
          }
        }}
      >
        <Search
          className={cn(
            'pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2',
            academyNavIconClass,
          )}
          aria-hidden
          strokeWidth={1.75}
        />
        <Input
          className={cn(academySearchInput, 'h-8 w-full pl-9')}
          placeholder="Rechercher une page..."
          aria-label="Global search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setSearchOpen(true)
            setActiveIndex(0)
          }}
          onFocus={() => setSearchOpen(true)}
          onKeyDown={handleSearchKeyDown}
          role="combobox"
          aria-expanded={searchOpen}
          aria-controls="global-search-results"
          aria-autocomplete="list"
        />
        {searchOpen ? (
          <div
            id="global-search-results"
            role="listbox"
            className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-white/55 bg-white/75 p-1.5 shadow-[0_18px_45px_rgba(15,23,42,0.16)] ring-1 ring-black/[0.04] backdrop-blur-2xl backdrop-saturate-150 dark:border-white/10 dark:bg-[#141414]/95 dark:shadow-[0_18px_50px_rgba(0,0,0,0.65)] dark:ring-white/8"
          >
            <div className="px-2 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400 dark:text-muted-foreground">
              Navigation
            </div>
            {searchResults.length > 0 ? (
              <div className="max-h-[min(360px,calc(100vh-8rem))] overflow-y-auto">
                {searchResults.map((item, index) => {
                  const Icon = item.icon
                  const active = index === activeIndex
                  return (
                    <button
                      key={item.href}
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={cn(
                        'flex w-full min-w-0 items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors',
                        active
                          ? 'bg-white/65 text-[#1F2937] shadow-sm ring-1 ring-[#64748B]/12 dark:bg-white/10 dark:text-foreground dark:ring-white/10'
                          : 'text-slate-700 hover:bg-white/45 dark:text-foreground dark:hover:bg-white/10',
                      )}
                      onMouseEnter={() => setActiveIndex(index)}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => goToResult(index)}
                    >
                      <span
                        className={cn(
                          'flex size-8 shrink-0 items-center justify-center rounded-lg',
                          item.brandIcon
                            ? 'bg-[#0081FB]/12 dark:bg-[#0081FB]/22'
                            : 'bg-[#64748B]/12 text-[#475569] dark:bg-white/10 dark:text-neutral-300',
                        )}
                      >
                        <Icon
                          className={item.brandIcon ? brandNavIconClass('sm') : 'size-4'}
                          aria-hidden
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{item.title}</span>
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                          {item.section} · {item.href}
                        </span>
                      </span>
                    </button>
                  )
                })}
              </div>
            ) : (
              <div className="px-3 py-5 text-center text-sm text-muted-foreground">
                Aucun module trouvé
              </div>
            )}
          </div>
        ) : null}
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 rounded-lg text-slate-600 hover:bg-slate-100 dark:hover:bg-muted"
          onClick={() => openPanel()}
          aria-label={`Ouvrir ${AFTER_LEAD_AI_PRODUCT_NAME}`}
        >
          <Sparkles className="size-4 text-[var(--brand-orange)]" aria-hidden />
        </Button>
        <WalletTopbarChip />
        <LanguageMenu />
        <ThemeToggle />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="relative size-8 rounded-md text-slate-600 hover:bg-slate-100 dark:hover:bg-muted"
          aria-label="Notifications"
        >
          <Bell className={cn('size-4', academyNavIconClass)} />
          <span
            className="absolute right-1.5 top-1.5 size-2 rounded-full ring-2 ring-[#F8F9FA] dark:ring-background"
            style={{ backgroundColor: ACADEMY.bellDot }}
          />
        </Button>
        <UserMenu variant="topbar" />
      </div>
    </header>
  )
}
