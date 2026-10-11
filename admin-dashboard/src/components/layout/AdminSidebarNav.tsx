import { Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'

import {
  SidebarNavItemGroup,
  sidebarNavExpandedClass,
  sidebarNavIconClass,
  sidebarNavRailClass,
} from '@/components/layout/sidebar-nav-link'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ADMIN_NAV } from '@/config/admin-navigation'
import { academyNavIconClass } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

type AdminSidebarNavProps = {
  collapsed: boolean
  onNavigate?: () => void
}

export function AdminSidebarNav({ collapsed, onNavigate }: AdminSidebarNavProps) {
  const navigate = useNavigate()
  const searchRootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [activeHit, setActiveHit] = useState(0)

  const searchablePages = useMemo(
    () =>
      ADMIN_NAV.map((item) => ({
        title: item.label,
        href: item.to,
        icon: item.icon,
        haystack: normalizeSearchText(`${item.label} ${item.to} Admin`),
      })),
    [],
  )

  const searchHits = useMemo(() => {
    const term = normalizeSearchText(searchQuery)
    const pool = term
      ? searchablePages.filter((item) => item.haystack.includes(term))
      : searchablePages
    return pool.slice(0, 8)
  }, [searchQuery, searchablePages])

  const goToHit = useCallback(
    (index: number) => {
      const item = searchHits[index]
      if (!item) return
      setSearchQuery('')
      setSearchOpen(false)
      setActiveHit(0)
      navigate(item.href)
      onNavigate?.()
    },
    [navigate, onNavigate, searchHits],
  )

  const onSearchKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (!searchOpen && ['ArrowDown', 'Enter'].includes(e.key)) setSearchOpen(true)
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveHit((i) => Math.min(i + 1, Math.max(searchHits.length - 1, 0)))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveHit((i) => Math.max(i - 1, 0))
      } else if (e.key === 'Enter') {
        e.preventDefault()
        goToHit(activeHit)
      } else if (e.key === 'Escape') {
        setSearchOpen(false)
      }
    },
    [activeHit, goToHit, searchHits.length, searchOpen],
  )

  useEffect(() => {
    function onDocKey(ev: Event) {
      if (!(ev instanceof KeyboardEvent)) return
      if ((ev.metaKey || ev.ctrlKey) && ev.key === 'k') {
        ev.preventDefault()
        inputRef.current?.focus()
        setSearchOpen(true)
      }
    }
    document.addEventListener('keydown', onDocKey)
    return () => document.removeEventListener('keydown', onDocKey)
  }, [])

  useEffect(() => {
    if (!searchOpen) return
    function onPointerDown(ev: MouseEvent | PointerEvent) {
      const root = searchRootRef.current
      const t = ev.target
      if (!root || !(t instanceof Node) || root.contains(t)) return
      setSearchOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [searchOpen])

  if (collapsed) {
    return (
      <nav className="flex w-full flex-1 flex-col items-center gap-3 px-2 pb-2 pt-2">
        <SidebarNavItemGroup className="flex w-full flex-col items-center gap-2.5">
          {ADMIN_NAV.map(({ to, label, icon: Icon, end }) => (
            <Tooltip key={to} delayDuration={0}>
              <TooltipTrigger asChild>
                <NavLink
                  to={to}
                  end={end}
                  onClick={onNavigate}
                  className={({ isActive }) => sidebarNavRailClass(isActive)}
                >
                  {({ isActive }) => (
                    <Icon className={sidebarNavIconClass(isActive)} aria-hidden />
                  )}
                </NavLink>
              </TooltipTrigger>
              <TooltipContent side="right" sideOffset={10}>
                {label}
              </TooltipContent>
            </Tooltip>
          ))}
        </SidebarNavItemGroup>
      </nav>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 px-2.5 pb-2 pt-3 sm:px-3">
      <div ref={searchRootRef} className="relative shrink-0 px-0.5">
        <Search
          className={cn(
            'pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2',
            academyNavIconClass,
          )}
          strokeWidth={1.75}
          aria-hidden
        />
        <input
          ref={inputRef}
          type="search"
          placeholder="Rechercher…"
          autoComplete="off"
          aria-label="Rechercher dans la navigation"
          className={cn(
            'h-9 w-full rounded-lg border border-[#E8EAED] bg-[#F5F6F8] py-2 pl-9 pr-14 text-sm text-[#121212] outline-none transition-[border,box-shadow]',
            'placeholder:text-[#868C98] focus:border-[#1F2937]/35 focus:ring-2 focus:ring-[#1F2937]/15 dark:border-border dark:bg-muted/40 dark:text-foreground dark:focus:border-primary/40 dark:focus:ring-primary/20',
          )}
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value)
            setSearchOpen(true)
            setActiveHit(0)
          }}
          onFocus={() => setSearchOpen(true)}
          onKeyDown={onSearchKeyDown}
        />
        <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-[#E8EAED] bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#868C98] sm:inline dark:border-border dark:bg-card dark:text-muted-foreground">
          ⌘K
        </kbd>
        {searchOpen ? (
          <div
            role="listbox"
            className={cn(
              'absolute left-0 right-0 top-full z-50 mt-2 max-h-[min(320px,50vh)] overflow-y-auto rounded-xl border p-1.5',
              'border-[#E8EAED] bg-white shadow-[0_12px_40px_rgba(15,23,42,0.14)] ring-1 ring-black/[0.04]',
              'dark:border-border dark:bg-card dark:shadow-[0_18px_50px_rgba(0,0,0,0.55)]',
            )}
          >
            {searchHits.length > 0 ? (
              searchHits.map((item, index) => {
                const Icon = item.icon
                const active = index === activeHit
                return (
                  <button
                    key={item.href}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={cn(
                      'flex w-full min-w-0 items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors',
                      active
                        ? 'bg-[#F5F6F8] font-medium text-[#1F2937] shadow-sm dark:bg-muted dark:text-foreground'
                        : 'text-[#525866] hover:bg-[#F5F6F8] dark:text-foreground dark:hover:bg-muted/70',
                    )}
                    onMouseEnter={() => setActiveHit(index)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => goToHit(index)}
                  >
                    <Icon className={sidebarNavIconClass(active)} aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{item.title}</span>
                  </button>
                )
              })
            ) : (
              <div className="px-3 py-5 text-center text-sm font-medium text-[color-mix(in_srgb,var(--brand-orange)_42%,#64748b)] dark:text-[color-mix(in_srgb,var(--brand-orange)_38%,#94a3b8)]">
                Aucun résultat
              </div>
            )}
          </div>
        ) : null}
      </div>

      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain pb-2">
        <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#868C98] dark:text-muted-foreground">
          Administration
        </p>
        <SidebarNavItemGroup className="space-y-px">
          {ADMIN_NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onNavigate}
              className={({ isActive }) => sidebarNavExpandedClass(isActive)}
            >
              {({ isActive }) => (
                <>
                  <Icon className={sidebarNavIconClass(isActive)} aria-hidden />
                  <span
                    className={cn(
                      'min-w-0 flex-1 truncate',
                      isActive ? 'font-semibold' : 'font-medium',
                    )}
                  >
                    {label}
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </SidebarNavItemGroup>
      </nav>
    </div>
  )
}
