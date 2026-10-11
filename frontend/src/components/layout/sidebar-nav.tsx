import { Gear } from '@phosphor-icons/react/dist/icons/Gear'
import { ChevronDown, ChevronLeft, Search } from 'lucide-react'
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { useAuth } from '@/auth/auth-context'
import { Separator } from '@/components/ui/separator'
import {
  getAllowedNavSections,
  isNavChildHrefActive,
  type NavIcon,
  type NavItem,
} from '@/config/navigation'

type SidebarSearchHit = {
  title: string
  href: string
  icon: NavIcon
  brandIcon?: boolean
  section: string
  haystack: string
}
import {
  isSettingsShellPath,
  isSettingsSidebarItemActive,
  settingsSidebarGroups,
  settingsSidebarItemKey,
  settingsSidebarItemPath,
} from '@/config/settings-sidebar-nav'
import {
  SidebarNavItemGroup,
  resolveSidebarNavIconClass,
  sidebarNavExpandedClass,
  sidebarNavIconClass,
  sidebarNavRailClass,
  sidebarNavSubLinkClass,
} from '@/components/layout/sidebar-nav-link'
import { academyNavIconClass } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

type SidebarNavProps = {
  collapsed: boolean
  onNavigate?: () => void
  /** Réf. pour focus ⌘K depuis la barre latérale. */
  searchInputRef?: RefObject<HTMLInputElement | null>
}

/** Rail replié — pastille icône. */
export function getCollapsedRailClass(isActive: boolean) {
  return sidebarNavRailClass(isActive)
}

export function getCollapsedRailFooterClass(isActive: boolean) {
  return sidebarNavRailClass(isActive)
}

function SidebarNavHubItem({
  item,
  onNavigate,
}: {
  item: NavItem
  onNavigate?: () => void
}) {
  const location = useLocation()
  const children = item.children ?? []
  const Icon = item.icon
  const hubActive = children.some((child) =>
    isNavChildHrefActive(child.href, location.pathname),
  )
  const defaultOpen = hubActive

  return (
    <Collapsible defaultOpen={defaultOpen} key={item.href}>
      <CollapsibleTrigger
        className={cn(
          'group flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm font-medium outline-none',
          'transition-[background-color,color] duration-200 ease-out motion-reduce:transition-none',
          'hover:bg-[#F5F5F5]/90 dark:hover:bg-white/5',
          'focus-visible:ring-2 focus-visible:ring-slate-300/50',
          'text-[#525866] dark:text-muted-foreground',
          '[&[data-state=open]>svg:last-child]:rotate-180',
        )}
      >
        <Icon className={resolveSidebarNavIconClass(hubActive, item.brandIcon)} aria-hidden />
        <span className="min-w-0 flex-1 truncate">{item.title}</span>
        <ChevronDown
          className={cn(
            'size-4 shrink-0 transition-transform duration-200 ease-out motion-reduce:transition-none',
            academyNavIconClass,
          )}
          aria-hidden
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="overflow-hidden space-y-px pt-0.5">
        <SidebarNavItemGroup className="space-y-px" layoutKey={`${item.href}-children`}>
          {children.map((child) => {
            const active = isNavChildHrefActive(child.href, location.pathname)
            return (
              <NavLink
                key={child.href}
                to={child.href}
                end={child.href === '/dashboard'}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                data-sidebar-nav-active={active ? 'true' : undefined}
                className={sidebarNavSubLinkClass(active)}
              >
                <span className="min-w-0 flex-1 truncate">{child.title}</span>
              </NavLink>
            )
          })}
        </SidebarNavItemGroup>
      </CollapsibleContent>
    </Collapsible>
  )
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function SidebarNav({ collapsed, onNavigate, searchInputRef }: SidebarNavProps) {
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const navSections = useMemo(
    () => getAllowedNavSections(user?.moduleAccess, Boolean(user?.isSuperAdmin)),
    [user?.isSuperAdmin, user?.moduleAccess],
  )
  const lastMainHrefRef = useRef('/dashboard')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [activeHit, setActiveHit] = useState(0)
  const internalSearchRef = useRef<HTMLInputElement>(null)
  const searchRootRef = useRef<HTMLDivElement>(null)
  const inputRef = searchInputRef ?? internalSearchRef

  const isSettingsRoute = isSettingsShellPath(location.pathname)

  useEffect(() => {
    if (!isSettingsShellPath(location.pathname)) {
      lastMainHrefRef.current = `${location.pathname}${location.search}` || '/dashboard'
    }
  }, [location.pathname, location.search])

  const searchablePages = useMemo((): SidebarSearchHit[] => {
    const hits: SidebarSearchHit[] = []
    for (const section of navSections) {
      for (const item of section.items) {
        if (item.children?.length) {
          for (const child of item.children) {
            hits.push({
              title: child.title,
              href: child.href,
              icon: item.icon,
              brandIcon: item.brandIcon,
              section: section.label,
              haystack: normalizeSearchText(
                `${child.title} ${child.href} ${item.title} ${section.label}`,
              ),
            })
          }
        } else {
          hits.push({
            title: item.title,
            href: item.href,
            icon: item.icon,
            brandIcon: item.brandIcon,
            section: section.label,
            haystack: normalizeSearchText(`${item.title} ${item.href} ${section.label}`),
          })
        }
      }
    }
    return hits
  }, [navSections])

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
  }, [inputRef])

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

  if (collapsed && !isSettingsRoute) {
    let isFirstSection = true
    return (
      <nav className="flex w-full flex-1 flex-col items-center gap-3 px-2 pb-2 pt-2">
        {navSections.map((section) => {
          const items = section.items.filter((item) => item.href !== '/settings')
          if (items.length === 0) return null
          const showRule = !isFirstSection
          isFirstSection = false
          return (
            <Fragment key={section.label}>
              {showRule ? (
                <Separator className="mx-auto h-px !w-1/2 shrink-0 bg-[#E8EAED] dark:bg-border" />
              ) : null}
              <SidebarNavItemGroup className="flex w-full flex-col items-center gap-2.5">
                {items.map((item) => {
                  const Icon = item.icon
                  return (
                    <Tooltip key={item.href} delayDuration={0}>
                      <TooltipTrigger asChild>
                        <NavLink
                          to={item.href}
                          onClick={onNavigate}
                          className={({ isActive }) => sidebarNavRailClass(isActive)}
                        >
                          {({ isActive }) => (
                            <Icon className={resolveSidebarNavIconClass(isActive, item.brandIcon)} aria-hidden />
                          )}
                        </NavLink>
                      </TooltipTrigger>
                      <TooltipContent side="right" sideOffset={10}>
                        {item.title}
                      </TooltipContent>
                    </Tooltip>
                  )
                })}
              </SidebarNavItemGroup>
            </Fragment>
          )
        })}
      </nav>
    )
  }

  if (collapsed && isSettingsRoute) {
    let isFirstSettingsGroup = true
    return (
      <nav className="flex w-full flex-1 flex-col items-center gap-3 px-2 pb-2 pt-2">
        <Tooltip delayDuration={0}>
          <TooltipTrigger asChild>
            <button
              type="button"
              className={getCollapsedRailClass(false)}
              aria-label="Retour"
              onClick={() => {
                navigate(lastMainHrefRef.current)
                onNavigate?.()
              }}
            >
              <ChevronLeft className={cn('size-[18px] stroke-[1.75]', academyNavIconClass)} aria-hidden />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={10}>
            Retour
          </TooltipContent>
        </Tooltip>
        {settingsSidebarGroups.map((g) => {
          const visible = g.items.filter((it) => !it.superAdminOnly || user?.isSuperAdmin)
          if (visible.length === 0) return null
          const showRule = !isFirstSettingsGroup
          isFirstSettingsGroup = false
          return (
            <Fragment key={g.id}>
              {showRule ? (
                <Separator className="mx-auto h-px !w-1/2 shrink-0 bg-[#E8EAED] dark:bg-border" />
              ) : null}
              <SidebarNavItemGroup className="flex w-full flex-col items-center gap-2.5">
                {visible.map((it) => {
                  const Icon = it.icon
                  const active = isSettingsSidebarItemActive(
                    it,
                    location.pathname,
                    location.search,
                  )
                  return (
                    <Tooltip key={settingsSidebarItemKey(it)} delayDuration={0}>
                      <TooltipTrigger asChild>
                        <Link
                          to={settingsSidebarItemPath(it)}
                          onClick={onNavigate}
                          aria-current={active ? 'page' : undefined}
                          data-sidebar-nav-active={active ? 'true' : undefined}
                          className={sidebarNavRailClass(active)}
                        >
                          <Icon className={sidebarNavIconClass(active)} aria-hidden />
                        </Link>
                      </TooltipTrigger>
                      <TooltipContent side="right" sideOffset={10}>
                        {it.title}
                      </TooltipContent>
                    </Tooltip>
                  )
                })}
              </SidebarNavItemGroup>
            </Fragment>
          )
        })}
      </nav>
    )
  }

  if (isSettingsRoute) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-[52px] shrink-0 items-center gap-2 border-b border-slate-200/80 py-2 pl-2 pr-3 backdrop-blur sm:pl-3 md:gap-3 md:px-5 dark:border-border/70">
          <button
            type="button"
            className={cn(
              sidebarNavRailClass(false),
              'size-9 shrink-0 border border-[#E8EAED] bg-[#FAFAFA] shadow-sm',
              'hover:border-[#10B981]/30 hover:text-[#047857] dark:border-border dark:bg-muted/30',
              'dark:hover:border-primary/35 dark:hover:text-primary',
            )}
            aria-label="Retour au menu principal"
            onClick={() => {
              navigate(lastMainHrefRef.current)
              onNavigate?.()
            }}
          >
            <ChevronLeft className={cn('size-4 stroke-[1.75]', academyNavIconClass)} aria-hidden />
          </button>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Gear
              weight="duotone"
              size={18}
              className={cn('shrink-0', academyNavIconClass)}
              aria-hidden
            />
            <span className="min-w-0 truncate text-sm font-semibold tracking-tight text-[#121212] dark:text-foreground">
              Paramètres
            </span>
          </div>
        </div>
        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-2 pb-3 pt-2">
          {settingsSidebarGroups.map((group) => {
            const visible = group.items.filter((it) => !it.superAdminOnly || user?.isSuperAdmin)
            if (visible.length === 0) return null
            return (
              <Collapsible key={group.id} defaultOpen>
                <CollapsibleTrigger className="group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-[0.12em] outline-none transition-colors duration-150 hover:bg-[#F5F5F5] dark:hover:bg-white/5 [&[data-state=open]>svg:first-child]:rotate-180">
                  <ChevronDown
                    className={cn(
                      'size-3.5 shrink-0 transition-transform duration-200 ease-out motion-reduce:transition-none',
                      academyNavIconClass,
                    )}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate text-[#868C98] dark:text-muted-foreground">{group.title}</span>
                </CollapsibleTrigger>
                <CollapsibleContent className="overflow-hidden space-y-px pt-1">
                  <SidebarNavItemGroup className="space-y-px" layoutKey={group.id}>
                    {visible.map((it) => {
                      const Icon = it.icon
                      const active = isSettingsSidebarItemActive(
                        it,
                        location.pathname,
                        location.search,
                      )
                      return (
                        <Link
                          key={settingsSidebarItemKey(it)}
                          to={settingsSidebarItemPath(it)}
                          onClick={onNavigate}
                          aria-current={active ? 'page' : undefined}
                          data-sidebar-nav-active={active ? 'true' : undefined}
                          className={sidebarNavExpandedClass(active)}
                        >
                          <Icon className={sidebarNavIconClass(active)} aria-hidden />
                          <span className="min-w-0 flex-1 truncate">{it.title}</span>
                        </Link>
                      )
                    })}
                  </SidebarNavItemGroup>
                </CollapsibleContent>
              </Collapsible>
            )
          })}
        </nav>
      </div>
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
              'border-[color-mix(in_srgb,var(--brand-orange)_32%,#e2e8f0)]',
              'bg-[color-mix(in_srgb,var(--brand-orange)_7%,#ffffff)]',
              'shadow-[0_14px_40px_rgba(252,90,49,0.14),0_4px_14px_rgba(15,23,42,0.07)]',
              'ring-1 ring-[color-mix(in_srgb,var(--brand-orange)_18%,transparent)]',
              'dark:border-[color-mix(in_srgb,var(--brand-orange)_28%,var(--border))]',
              'dark:bg-[color-mix(in_srgb,var(--brand-orange)_12%,var(--brand-black))]',
              'dark:shadow-[0_18px_48px_rgba(0,0,0,0.55)]',
              'dark:ring-[color-mix(in_srgb,var(--brand-orange)_22%,transparent)]',
            )}
          >
            <p className="px-2 pb-1 pt-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[color-mix(in_srgb,var(--brand-orange)_58%,#64748b)] dark:text-[color-mix(in_srgb,var(--brand-orange)_52%,#94a3b8)]">
              Navigation
            </p>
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
                      'group flex w-full items-center gap-2.5 rounded-lg border-l-[3px] border-transparent py-2.5 pl-2 pr-2.5 text-left text-sm outline-none transition-[background-color,border-color,box-shadow,color,transform]',
                      active
                        ? 'border-l-[var(--brand-orange)] bg-[color-mix(in_srgb,var(--brand-orange)_16%,white)] font-medium text-[#0F172A] shadow-sm dark:border-l-[var(--brand-orange)] dark:bg-[color-mix(in_srgb,var(--brand-orange)_22%,var(--brand-black))] dark:text-foreground dark:shadow-none'
                        : 'text-[#525866] hover:border-l-[color-mix(in_srgb,var(--brand-orange)_45%,#cbd5e1)] hover:bg-[color-mix(in_srgb,var(--brand-orange)_9%,white)] hover:text-[#1F2937] active:scale-[0.99] dark:text-muted-foreground dark:hover:border-l-[color-mix(in_srgb,var(--brand-orange)_40%,transparent)] dark:hover:bg-[color-mix(in_srgb,var(--brand-orange)_14%,var(--brand-black))] dark:hover:text-foreground',
                    )}
                    onMouseEnter={() => setActiveHit(index)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => goToHit(index)}
                  >
                    <Icon
                      className={resolveSidebarNavIconClass(active, item.brandIcon)}
                      aria-hidden
                    />
                    <span
                      className={cn(
                        'min-w-0 flex-1 truncate',
                        active ? 'font-semibold' : 'font-medium',
                      )}
                    >
                      {item.title}
                    </span>
                    <span
                      className={cn(
                        'max-w-[42%] shrink-0 truncate text-xs tabular-nums',
                        active
                          ? 'font-medium text-[color-mix(in_srgb,var(--brand-orange)_55%,#475569)] dark:text-[color-mix(in_srgb,var(--brand-orange)_50%,#e2e8f0)]'
                          : 'text-[#868C98] group-hover:text-[color-mix(in_srgb,var(--brand-orange)_40%,#64748b)] dark:text-muted-foreground dark:group-hover:text-[color-mix(in_srgb,var(--brand-orange)_38%,#94a3b8)]',
                      )}
                    >
                      {item.section}
                    </span>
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
        {navSections.map((section) => {
          const items = section.items
          if (items.length === 0) return null
          return (
            <Collapsible key={section.label} defaultOpen>
              <CollapsibleTrigger className="group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-[0.12em] outline-none transition-colors duration-150 hover:bg-[#F5F5F5] dark:hover:bg-white/5 [&[data-state=open]>svg:first-child]:rotate-180">
                <ChevronDown
                  className={cn(
                    'size-3.5 shrink-0 transition-transform duration-200 ease-out motion-reduce:transition-none',
                    academyNavIconClass,
                  )}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate text-[#868C98] dark:text-muted-foreground">{section.label}</span>
              </CollapsibleTrigger>
              <CollapsibleContent className="overflow-hidden space-y-px pt-1">
                <SidebarNavItemGroup className="space-y-px" layoutKey={section.label}>
                  {items.map((item) => {
                    if (item.children?.length) {
                      return <SidebarNavHubItem key={item.href} item={item} onNavigate={onNavigate} />
                    }
                    const Icon = item.icon
                    return (
                      <NavLink
                        key={item.href}
                        to={item.href}
                        onClick={onNavigate}
                        className={({ isActive }) => sidebarNavExpandedClass(isActive)}
                      >
                        {({ isActive }) => (
                          <>
                            <Icon className={resolveSidebarNavIconClass(isActive, item.brandIcon)} aria-hidden />
                            <span className="min-w-0 flex-1 truncate">{item.title}</span>
                          </>
                        )}
                      </NavLink>
                    )
                  })}
                </SidebarNavItemGroup>
              </CollapsibleContent>
            </Collapsible>
          )
        })}
      </nav>
    </div>
  )
}
