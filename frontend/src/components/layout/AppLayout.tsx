import { Plus } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { createElement, lazy, Suspense, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Link, Navigate, Outlet, useLocation, useMatches, useNavigate } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { isNoWorkspaceUser } from '@/auth/access'
import { FulfillmentNavigationProvider } from '@/context/fulfillment-navigation-context'
import { AskAiHostProvider } from '@/components/ask-ai/ask-ai-host-context'
import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { AppFooter } from '@/components/layout/AppFooter'
import { AppSidebar } from '@/components/layout/AppSidebar'
import { AppTopbar } from '@/components/layout/AppTopbar'
const LayoutTabStrip = lazy(() =>
  import('@/components/layout/LayoutTabStrip').then((m) => ({ default: m.LayoutTabStrip })),
)
import { SidebarNav } from '@/components/layout/sidebar-nav'
import { UserMenu } from '@/components/layout/user-menu'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import {
  academyCanvas,
  academyNavIconClass,
  academyShell,
  erpShellChromeHeaderRowClass,
} from '@/lib/academy-ui'
import {
  allNavItems,
  canAccessHref,
  getAllowedNavSections,
  getFirstAllowedHref,
  isLayoutTabHrefAllowed,
  RECENT_WORKSPACE_HREF,
} from '@/config/navigation'
import {
  isSettingsShellPath,
  settingsPageIconFromSearch,
  settingsPageTitleFromSearch,
  settingsShellPageIcon,
  settingsShellPageTitle,
} from '@/config/settings-sidebar-nav'
import {
  isWorkspaceHubPath,
  resolveLayoutTabHref,
  WORKSPACE_HUB_NAV_HREF,
} from '@/lib/workspace-hub-tabs'
import { getPreferences, type UserPreferences } from '@/lib/me-api'
import { sessionCacheGet, sessionCacheSet } from '@/lib/session-data-cache'
import { applyLocaleAndTimezoneFromPrefs } from '@/lib/user-reading-preferences'
import { applyUiPreferences, persistUiPreferences } from '@/lib/ui-preferences'
import { cn } from '@/lib/utils'
import {
  capOpenTabs,
  loadStoredTabs,
  persistBlankWorkspaceSession,
  persistTabs,
  readBlankWorkspaceSession,
  rememberTabVisit,
  type LayoutTab,
} from '@/lib/layout-tabs'

export type AppLayoutContentChrome = 'default' | 'full'

export type AppLayoutOutletContext = {
  setPageHeaderEnd: (node: ReactNode | null) => void
  setContentChrome: (mode: AppLayoutContentChrome) => void
}

function routeTitle(matches: ReturnType<typeof useMatches>) {
  for (let i = matches.length - 1; i >= 0; i--) {
    const handle = matches[i]?.handle as { title?: string } | undefined
    if (handle?.title) return handle.title
  }
  return 'After Lead'
}

export function AppLayout() {
  const { token, user } = useAuth()

  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [pageHeaderEnd, setPageHeaderEnd] = useState<ReactNode | null>(null)
  const [contentChrome, setContentChrome] = useState<AppLayoutContentChrome>('default')
  const isFullContentChrome = contentChrome === 'full'
  const [tabs, setTabs] = useState<LayoutTab[]>(() => loadStoredTabs())
  const matches = useMatches()
  const location = useLocation()
  const isSettingsLayout = isSettingsShellPath(location.pathname)
  const navigate = useNavigate()
  const sidebarSearchRef = useRef<HTMLInputElement>(null)
  const title = useMemo(() => {
    if (location.pathname.startsWith('/settings')) {
      return settingsPageTitleFromSearch(location.search)
    }
    const shellTitle = settingsShellPageTitle(location.pathname)
    if (shellTitle) return shellTitle
    return routeTitle(matches)
  }, [location.pathname, location.search, matches])
  const layoutTabHref = resolveLayoutTabHref(location.pathname)
  const firstAllowedHref = getFirstAllowedHref(user?.moduleAccess, Boolean(user?.isSuperAdmin))
  const allowedNavItems = useMemo(
    () =>
      getAllowedNavSections(user?.moduleAccess, Boolean(user?.isSuperAdmin)).flatMap(
        (section) => section.items,
      ),
    [user?.isSuperAdmin, user?.moduleAccess],
  )
  const currentNavItem = useMemo(() => {
    const path = location.pathname
    const prefixMatch = allNavItems
      .filter(
        (item) =>
          path === item.href ||
          (item.href !== '/' && path.startsWith(`${item.href}/`)),
      )
      .sort((a, b) => b.href.length - a.href.length)[0]
    if (prefixMatch) return prefixMatch
    if (isWorkspaceHubPath(path)) {
      return allNavItems.find((item) => item.href === WORKSPACE_HUB_NAV_HREF)
    }
    return allNavItems.find((item) => item.href === layoutTabHref)
  }, [location.pathname, layoutTabHref])
  const pageTitleIcon: LucideIcon | undefined = useMemo(() => {
    if (location.pathname.startsWith('/settings')) {
      return settingsPageIconFromSearch(location.search)
    }
    const shellIcon = settingsShellPageIcon(location.pathname)
    if (shellIcon) return shellIcon
    return currentNavItem?.icon
  }, [location.pathname, location.search, currentNavItem?.icon])
  const hasRouteAccess = canAccessHref(
    layoutTabHref,
    user?.moduleAccess,
    Boolean(user?.isSuperAdmin),
  )
  const isRecentWorkspaceView =
    location.pathname === RECENT_WORKSPACE_HREF && tabs.length === 0

  useEffect(() => {
    if (tabs.length > 0) persistBlankWorkspaceSession(false)
  }, [tabs.length])

  useEffect(() => {
    if (!user) return
    if (tabs.length !== 0) return
    if (!readBlankWorkspaceSession()) return
    if (location.pathname === RECENT_WORKSPACE_HREF) return
    if (isSettingsShellPath(location.pathname)) return
    navigate(RECENT_WORKSPACE_HREF, { replace: true })
  }, [user, tabs.length, location.pathname, navigate])

  useEffect(() => {
    if (!user) return
    if (location.pathname !== RECENT_WORKSPACE_HREF) return
    if (tabs.length === 0) return
    navigate(tabs[0].href, { replace: true })
  }, [user, location.pathname, tabs, navigate])
  useEffect(() => {
    if (!user) return
    setTabs((prev) => {
      const allowed = new Set(allowedNavItems.map((item) => item.href))
      const filtered = prev.filter((tab) => allowed.has(tab.href))
      if (layoutTabHref === RECENT_WORKSPACE_HREF) {
        if (filtered.length !== prev.length) persistTabs(filtered)
        return filtered
      }
      const layoutHrefAllowed = isLayoutTabHrefAllowed(
        layoutTabHref,
        allowed,
        user?.moduleAccess,
        Boolean(user?.isSuperAdmin),
      )
      if (!hasRouteAccess || !layoutHrefAllowed) {
        if (filtered.length !== prev.length) persistTabs(filtered)
        return filtered
      }

      const nextTab = {
        href: layoutTabHref,
        title: location.pathname.startsWith('/settings')
          ? settingsPageTitleFromSearch(location.search)
          : settingsShellPageTitle(location.pathname) ?? currentNavItem?.title ?? title,
      }
      const exists = filtered.some((tab) => tab.href === layoutTabHref)
      const next = exists
        ? filtered.map((tab) =>
            tab.href === layoutTabHref && tab.title !== nextTab.title ? nextTab : tab,
          )
        : capOpenTabs([...filtered, nextTab])
      persistTabs(next)
      rememberTabVisit(nextTab)
      return next
    })
  }, [allowedNavItems, layoutTabHref, currentNavItem?.title, hasRouteAccess, location.pathname, location.search, title, user])

  function closeTab(event: MouseEvent<HTMLButtonElement>, href: string) {
    event.preventDefault()
    event.stopPropagation()

    setTabs((prev) => {
      const index = prev.findIndex((tab) => tab.href === href)
      if (index === -1) return prev
      const next = prev.filter((tab) => tab.href !== href)
      persistTabs(next)

      if (next.length === 0) {
        queueMicrotask(() => {
          setPageHeaderEnd(null)
          persistBlankWorkspaceSession(true)
          navigate(RECENT_WORKSPACE_HREF, { replace: true })
        })
      } else if (href === layoutTabHref) {
        const fallback = next[index - 1] ?? next[index] ?? null
        if (fallback) {
          queueMicrotask(() => {
            navigate(fallback.href)
          })
        }
      }

      return next
    })
  }

  useEffect(() => {
    let cancelled = false
    async function syncPrefs() {
      if (!token) return
      try {
        const cached = sessionCacheGet<UserPreferences>('settings-prefs', 'me')
        if (cached && !cancelled) {
          persistUiPreferences({
            fontScale: cached.fontScale,
            cardDensity: cached.cardDensity,
            sidebarSize: cached.sidebarSize,
            contentWidth: cached.contentWidth,
          })
          applyLocaleAndTimezoneFromPrefs(cached)
          return
        }
        const prefs = await getPreferences(token)
        if (cancelled) return
        sessionCacheSet('settings-prefs', 'me', prefs)
        persistUiPreferences({
          fontScale: prefs.fontScale,
          cardDensity: prefs.cardDensity,
          sidebarSize: prefs.sidebarSize,
          contentWidth: prefs.contentWidth,
        })
        applyLocaleAndTimezoneFromPrefs(prefs)
      } catch {
        // Keep last local prefs if API is unavailable.
        applyUiPreferences(null)
      }
    }
    void syncPrefs()
    return () => {
      cancelled = true
    }
  }, [token])

  if (user && !hasRouteAccess && firstAllowedHref !== location.pathname) {
    return <Navigate to={firstAllowedHref} replace />
  }

  const shellStyle = useMemo(
    () =>
      ({
        '--sidebar-width': collapsed
          ? 'var(--erp-sidebar-collapsed-width, 48px)'
          : 'var(--erp-sidebar-expanded-width, 240px)',
      }) as React.CSSProperties,
    [collapsed],
  )

  if (isNoWorkspaceUser(user)) {
    return <Navigate to="/no-workspace" replace />
  }

  return (
    <AskAiHostProvider>
    <FulfillmentNavigationProvider>
    <div
      className={cn(academyShell, academyCanvas, 'flex h-svh min-h-0 w-full overflow-hidden')}
      style={shellStyle}
    >
      <AppSidebar
        collapsed={collapsed}
        onToggleCollapsed={() => setCollapsed((c) => !c)}
        searchInputRef={sidebarSearchRef}
      />

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          className={cn(academyCanvas, 'w-[252px] border-r border-slate-200/80 p-0 shadow-xl dark:border-border/70 lg:hidden')}
        >
          <div className="flex h-full flex-col">
            <div className={cn(academyCanvas, erpShellChromeHeaderRowClass, 'flex-col items-start gap-1 px-4')}>
              <AfterLeadLogo className="h-4 min-w-0 max-w-full" />
              <p className="truncate text-xs font-medium text-slate-500 dark:text-muted-foreground">
                Menu
              </p>
            </div>
            <ScrollArea className="min-h-0 flex-1">
              <SidebarNav
                collapsed={false}
                onNavigate={() => setMobileOpen(false)}
                searchInputRef={sidebarSearchRef}
              />
            </ScrollArea>
            <div className="border-t border-slate-200/70 p-3 pt-2 dark:border-border/60">
              <UserMenu variant="sidebar" collapsed={false} />
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <AppTopbar
          onOpenMobileNav={() => setMobileOpen(true)}
          onToggleSidebarCollapse={() => setCollapsed((c) => !c)}
          hideDesktopNavSearch={!collapsed}
          tabsToolbar={
            <>
              {tabs.length > 0 ? (
                <Suspense fallback={null}>
                  <LayoutTabStrip
                    tabs={tabs}
                    currentHref={layoutTabHref}
                    onReorder={(next) => {
                      setTabs(next)
                      persistTabs(next)
                    }}
                    onCloseTab={closeTab}
                  />
                </Suspense>
              ) : (
                <div className="min-w-0 flex-1 shrink" aria-hidden />
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="size-7 shrink-0 rounded-full text-slate-500 hover:bg-white hover:text-slate-900 dark:text-muted-foreground dark:hover:bg-card dark:hover:text-foreground"
                    aria-label="Ouvrir un nouvel onglet"
                  >
                    <Plus className={cn('size-3.5', academyNavIconClass)} aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-h-[min(420px,calc(100vh-8rem))] w-64 overflow-y-auto rounded-xl border border-slate-200/80 bg-white/95 p-1.5 shadow-xl dark:border-border dark:bg-card/95">
                  {allowedNavItems.map((item) => {
                    const Icon = item.icon
                    return (
                      <DropdownMenuItem key={item.href} asChild>
                        <Link
                          to={item.href}
                          className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm"
                        >
                          <Icon className={cn('size-4', academyNavIconClass)} aria-hidden />
                          <span>{item.title}</span>
                        </Link>
                      </DropdownMenuItem>
                    )
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          }
        />
        <main
          className={cn(
            'min-h-0 flex-1',
            isSettingsLayout
              ? 'overflow-y-auto overscroll-y-auto px-4 py-5 sm:px-6 sm:py-6'
              : isFullContentChrome
                ? 'relative flex min-h-0 flex-1 flex-col overflow-hidden px-0 py-0'
                : isRecentWorkspaceView
                  ? 'relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-auto px-0 py-0'
                  : 'overflow-y-auto overscroll-y-auto px-4 py-4 md:px-5 lg:px-6 xl:px-8',
          )}
        >
          <div
            className={cn(
              'mx-auto w-full',
              isRecentWorkspaceView
                ? 'relative flex min-h-0 min-w-0 flex-1 flex-col max-w-none'
                : isFullContentChrome
                  ? 'relative flex min-h-0 min-w-0 w-full flex-1 flex-col max-w-none overflow-hidden'
                  : isSettingsLayout
                    ? 'max-w-[var(--erp-content-max-width,1642px)] space-y-5 transition-[max-width] duration-300 ease-out motion-reduce:transition-none'
                    : 'max-w-[var(--erp-content-max-width,1642px)] space-y-6 transition-[max-width] duration-300 ease-out motion-reduce:transition-none',
            )}
          >
            {isRecentWorkspaceView ? (
              <Outlet
                context={{ setPageHeaderEnd, setContentChrome } satisfies AppLayoutOutletContext}
              />
            ) : (
              <>
                {!isFullContentChrome ? (
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {pageTitleIcon
                        ? createElement(pageTitleIcon, {
                            className: cn('size-6 shrink-0 stroke-[1.75]', academyNavIconClass),
                            'aria-hidden': true,
                          })
                        : null}
                      <h1
                        className={cn(
                          'min-w-0 flex-1 truncate font-semibold tracking-tight text-[#1F2937] dark:text-foreground',
                          isSettingsLayout ? 'text-lg sm:text-xl' : 'text-xl',
                        )}
                      >
                        {title}
                      </h1>
                    </div>
                  </div>
                  {pageHeaderEnd ? (
                    <div className="flex shrink-0 items-center">{pageHeaderEnd}</div>
                  ) : null}
                </div>
                ) : null}
                {user && !hasRouteAccess ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm dark:border-border dark:bg-card dark:text-muted-foreground">
                    Aucun module n’est autorisé pour ce compte. Contactez un administrateur.
                  </div>
                ) : (
                  <Outlet
                    context={{ setPageHeaderEnd, setContentChrome } satisfies AppLayoutOutletContext}
                  />
                )}
              </>
            )}
          </div>
        </main>
        {!isFullContentChrome ? <AppFooter /> : null}
      </div>
    </div>
    </FulfillmentNavigationProvider>
    </AskAiHostProvider>
  )
}
