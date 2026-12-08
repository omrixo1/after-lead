import {
  Fragment,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  BarChart3,
  Home,
  Package,
  Settings,
  ShoppingCart,
  Store,
  Truck,
  Wallet,
  Warehouse,
} from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { NavLink, UNSAFE_LocationContext, useLocation, useNavigationType, useOutlet } from 'react-router-dom'

import { RollingNumber, useScrollRestoration } from '@afterlead/ui'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { ensureClientPrefsHydrated } from '@/lib/client-prefs-sync'
import { AskAiPanel } from '@/components/ask-ai/ask-ai-panel'
import { ForcePasswordChangeDialog } from '@/components/auth/ForcePasswordChangeDialog'
import { OfflineDrainDialog } from '@/components/offline/OfflineDrainDialog'
import {
  ShellFrame,
  SidebarBrand,
  SidebarStateProvider,
  shellNavClass,
  sidebarFadeClass,
  useSidebarCollapsedState,
} from '@/components/layout/shell-frame'
import {
  RailGroup,
  RailLink,
  railStackClass,
  type RailFlyoutItem,
} from '@/components/layout/sidebar-rail'
import { SidebarSearch } from '@/components/layout/sidebar-search'
import {
  NavTreeCollapse,
  NavTreeGroup,
  NavTreeGroupHeader,
  NavTreeLink,
  navTreeChildDarkActiveClass,
  navTreeChildDarkClass,
  navTreeChildrenClass,
  NavTreeHeading,
} from '@/components/layout/nav-tree'
import { ApiDownBanner } from '@/components/ApiDownBanner'
import { NavProgressBar } from '@/components/layout/NavProgressBar'
import { RouteSkeleton } from '@/components/skeletons/route-skeletons'
import { ShellTopbar } from '@/components/layout/shell-topbar'
import { BugReportNavButton } from '@/components/bug-report/BugReportNavButton'
import { AccountSwitcher } from '@/components/layout/account-switcher'
import { KeyboardShortcutsHost } from '@/components/layout/keyboard-shortcuts-dialog'
import { UnassignedStaffBanner } from '@/components/wms/UnassignedStaffBanner'
import { WmsInactiveWarehouseBanner } from '@/components/wms/WarehouseSwitcher'
import { useNavGroupState } from '@/lib/nav-groups'
import { markNavCommitted, usePendingLocation } from '@/lib/nav-pending'
import { prefetchRoute } from '@/lib/route-prefetch'
import { academyNavBadge } from '@/lib/academy-ui'
import { fetchUnmappedCount } from '@/lib/inventory-api'
import { fetchExpeditionNavBadge } from '@/lib/expedition-api'
import { useInventorySettingsQuery, useShippingSettingsQuery } from '@/lib/config-queries'
import { SIDEBAR_TOGGLE_CODE } from '@/lib/keyboard-shortcuts'
import { badgeCount, flowStepCount, type OrderFlowStep } from '@/lib/order-flow'
import { useOrderCountsQuery, useOrdersSse } from '@/lib/orders-queries'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { useStoreScope } from '@/lib/use-store-scope'
import {
  ANALYTICS_NAV,
  filterNavByFlags,
  FINANCE_NAV,
  groupNavByHeading,
  ORDERS_NAV,
  PRODUCTS_NAV,
  SHIPPING_NAV,
  WAREHOUSE_NAV,
  type MerchantNavItem,
} from '@/lib/merchant-nav'
import {
  ensureSidebarModulesLoaded,
  readCachedSidebarModules,
  SIDEBAR_MODULES_CHANGED,
  type SidebarModules,
} from '@/lib/sidebar-modules'
import { sendHeartbeat } from '@/lib/team-api'
import { useMyAccess } from '@/lib/use-my-access'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

function useBelowLg() {
  const [below, setBelow] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches,
  )
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)')
    const onChange = () => setBelow(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return below
}

type NavSectionId = 'orders' | 'warehouse' | 'shipping' | 'products' | 'finance' | 'analytics'

/** One sidebar section (collapsed rail: flyout). No Plus/Moins fold. */
function SidebarSection({
  id,
  token,
  collapsed,
  active,
  title,
  toggleLabel,
  icon,
  items,
  renderItems,
  flyoutItems,
  badge,
  badgeLabel,
}: {
  id: NavSectionId
  token: string | null
  collapsed: boolean
  active: boolean
  title: string
  toggleLabel: string
  icon: ReactNode
  items: MerchantNavItem[]
  renderItems: (items: MerchantNavItem[]) => ReactNode
  flyoutItems: (items: MerchantNavItem[]) => RailFlyoutItem[]
  itemBadge: (item: MerchantNavItem) => string | null
  badge?: string | null
  badgeLabel?: string
}) {
  const { t } = useI18n()
  const anchorRef = useRef<HTMLDivElement | null>(null)
  const { open, onToggle } = useNavGroupState(token, id, active)

  if (collapsed) {
    return (
      <RailGroup
        icon={icon}
        label={title}
        active={active}
        items={flyoutItems(items)}
        badge={badge}
        badgeLabel={badgeLabel}
      />
    )
  }
  return (
    <NavTreeGroup
      tone="dark"
      open={open}
      anchorRef={anchorRef}
      svgClassName="text-neutral-600"
      className="flex flex-col gap-[2px]"
    >
      <div ref={anchorRef} className="flex items-center gap-[2px]">
        <NavTreeGroupHeader
          tone="dark"
          active={active}
          title={badgeLabel ? `${title} — ${badgeLabel}` : title}
          ariaLabel={toggleLabel}
          open={open}
          onToggle={onToggle}
          icon={icon}
          label={
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate">{title}</span>
              {badge ? (
                <span className={cn(academyNavBadge, 'shrink-0')}>
                  <RollingNumber value={badge} />
                </span>
              ) : null}
            </span>
          }
          className="min-w-0 flex-1"
        />
      </div>
      <NavTreeCollapse open={open}>
        <div className={navTreeChildrenClass}>
          {groupNavByHeading(items).map((group, i) => (
            <Fragment key={group.heading ?? `_${i}`}>
              {group.heading ? <NavTreeHeading>{t(group.heading as MessageKey)}</NavTreeHeading> : null}
              {renderItems(group.items)}
            </Fragment>
          ))}
        </div>
      </NavTreeCollapse>
    </NavTreeGroup>
  )
}

export function AppShell() {
  const { t } = useI18n()
  const { user, token } = useAuth()
  const { collapsed: collapsedPref, toggle } = useSidebarCollapsedState(user?.id)
  const belowLg = useBelowLg()
  const collapsed = collapsedPref || belowLg
  const sidebarState = useMemo(() => ({ collapsed, toggle }), [collapsed, toggle])

  useEffect(() => {
    ensureClientPrefsHydrated(token, user?.id ?? null, user?.tenantId ?? null)
  }, [token, user?.id, user?.tenantId])

  useEffect(() => {
    const base = 'After Lead'
    const name = user?.tenantName?.trim()
    document.title = name ? `${name} · ${base}` : base
    return () => {
      document.title = base
    }
  }, [user?.tenantName])

  // Workspace logo → browser tab favicon (falls back to /favicon.svg).
  useEffect(() => {
    const href = user?.tenantLogo?.trim() || '/favicon.svg'
    let link = document.querySelector<HTMLLinkElement>("link[rel='icon'][data-workspace-favicon]")
    if (!link) {
      link = document.createElement('link')
      link.rel = 'icon'
      link.dataset.workspaceFavicon = '1'
      document.head.appendChild(link)
    }
    link.href = href
    return () => {
      if (link) link.href = '/favicon.svg'
    }
  }, [user?.tenantLogo])

  useEffect(() => {
    if (belowLg) return
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.code === SIDEBAR_TOGGLE_CODE) {
        event.preventDefault()
        toggle()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [belowLg, toggle])
  const location = useLocation()
  const mainRef = useRef<HTMLElement>(null)
  useScrollRestoration(mainRef, location.pathname, useNavigationType())
  const outlet = useOutlet()
  const locationContext = useContext(UNSAFE_LocationContext)
  // Navigations are transitions: the page on screen stays until the next one is ready, but the
  // sidebar follows the target location at once.
  const pendingLocation = usePendingLocation()
  const navLocation = pendingLocation ?? location
  const sidebarLocationContext = useMemo(
    () => ({ ...locationContext, location: navLocation }),
    [locationContext, navLocation],
  )
  useLayoutEffect(() => {
    markNavCommitted(location.key)
  }, [location.key])
  const queryScope = useQueryScope()
  const queryClient = useQueryClient()
  const { boutiqueId: storeId } = useStoreScope()
  const prefetchFromEvent = (target: EventTarget | null) => {
    const link = target instanceof Element ? target.closest('a[href]') : null
    const href = link?.getAttribute('href')
    if (!href) return
    prefetchRoute(href, token && queryScope ? { queryClient, token, scope: queryScope, boutiqueId: storeId } : null)
  }
  const invSettingsQ = useInventorySettingsQuery(token, queryScope)
  const shipSettingsQ = useShippingSettingsQuery(token, queryScope)
  const wmsEnabled = Boolean(invSettingsQ.data?.wmsEnabled)
  const parcelOnly = invSettingsQ.data?.reservationMode === 'PARCEL_ONLY'
  const lotsEnabled = shipSettingsQ.data?.lotsEnabled === true

  const path = navLocation.pathname
  const under = (prefix: string) => path === prefix || path.startsWith(`${prefix}/`)
  const shippingActive = ['/app/orders/expedition', '/app/orders/returns'].some(under)
  const ordersActive = under('/app/orders') && !shippingActive
  const warehouseActive = under('/app/wms')
  const productsActive = under('/app/products')
  const unmappedQ = useQuery({
    queryKey: queryScope ? queryKeys.stock.unmappedCount(queryScope) : ['stock', 'unmappedCount', 'disabled'],
    queryFn: () => fetchUnmappedCount(token!),
    enabled: Boolean(token && queryScope),
    staleTime: 5 * 60_000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  })
  const unmappedCount = unmappedQ.data?.unmapped ?? 0

  const childLinkClass = navTreeChildDarkClass
  const childPillClass = navTreeChildDarkActiveClass

  const canSupervise = canManageApps(user)
  const { access } = useMyAccess(token)

  useEffect(() => {
    if (!token) return
    const beat = () => {
      void sendHeartbeat(token).catch(() => undefined)
    }
    beat()
    const id = window.setInterval(beat, 60_000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') beat()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [token])

  const [sidebarModules, setSidebarModules] = useState<SidebarModules>(() =>
    readCachedSidebarModules(),
  )

  useEffect(() => {
    if (!token) return
    void ensureSidebarModulesLoaded(token).then(setSidebarModules)
  }, [token])

  useEffect(() => {
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<SidebarModules>).detail
      if (detail) setSidebarModules(detail)
    }
    window.addEventListener(SIDEBAR_MODULES_CHANGED, onChange)
    return () => window.removeEventListener(SIDEBAR_MODULES_CHANGED, onChange)
  }, [])

  const moduleEnabled = (key: keyof SidebarModules) => sidebarModules[key] !== false

  const canSee = (permission?: string) => {
    if (!permission || !access || access.isAdmin) return true
    if (access.permissions.includes(permission)) return true
    if (
      user?.membershipRole === 'PREPARATEUR' &&
      (permission === 'inventory.view' ||
        permission === 'inventory.adjust' ||
        permission?.startsWith('wms.'))
    ) {
      return true
    }
    if (permission === 'orders.view' && access.viewAssignedOnly) return true
    if (
      permission === 'confirmation.view' &&
      access.permissions.includes('confirmation.view_assigned')
    ) {
      return true
    }
    return false
  }

  const isPreparateur = user?.membershipRole === 'PREPARATEUR'
  const effectiveWms = wmsEnabled

  const filterMerchant = useCallback(
    (items: readonly MerchantNavItem[]) =>
      filterNavByFlags(items, { wmsEnabled: effectiveWms, lotsEnabled, parcelOnly })
        .filter((item) => !item.managersOnly || canSupervise)
        .filter((item) => !item.module || moduleEnabled(item.module))
        .filter((item) =>
          typeof item.viewPermission === 'string' || !item.viewPermission
            ? canSee(item.viewPermission)
            : item.viewPermission.some((key) => canSee(key)),
        ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [access, effectiveWms, parcelOnly, lotsEnabled, canSupervise, user?.membershipRole, sidebarModules],
  )

  const ordersChildren = useMemo(
    () => (isPreparateur ? [] : filterMerchant(ORDERS_NAV)),
    [filterMerchant, isPreparateur],
  )
  const shippingChildren = useMemo(
    () => (isPreparateur ? [] : filterMerchant(SHIPPING_NAV)),
    [filterMerchant, isPreparateur],
  )
  const productsChildren = useMemo(
    () => (isPreparateur ? [] : filterMerchant(PRODUCTS_NAV)),
    [filterMerchant, isPreparateur],
  )
  const parcelOnlyNav = invSettingsQ.data?.reservationMode === 'PARCEL_ONLY'
  const warehouseChildren = useMemo(() => {
    const items = filterMerchant(WAREHOUSE_NAV)
    // PARCEL_ONLY: Dotations live under Préparation › Emballage — hide duplicate nav.
    if (parcelOnlyNav) return items.filter((i) => i.id !== 'warehouse.handouts')
    return items
  }, [filterMerchant, parcelOnlyNav])
  const analyticsChildren = useMemo(() => {
    // Preparers only see Analytique when explicitly granted analytics.view (wms.* is for stations).
    if (
      isPreparateur &&
      !access?.isAdmin &&
      !access?.permissions.includes('analytics.view') &&
      !access?.permissions.includes('wms.team.view') &&
      !access?.permissions.includes('wms.all_warehouses')
    ) {
      return []
    }
    return filterMerchant(ANALYTICS_NAV)
  }, [filterMerchant, isPreparateur, access])
  const financeChildren = useMemo(
    () => (isPreparateur || !canSee('finance.view') ? [] : filterMerchant(FINANCE_NAV)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filterMerchant, isPreparateur, access],
  )

  const countsFilters = useMemo(
    () => (storeId ? { boutiqueId: storeId } : {}),
    [storeId],
  )
  const countsQ = useOrderCountsQuery(token, queryScope, countsFilters, canSee('orders.view'))
  const canExpeditionBadge = canSee('manifests.view') || canSee('delivery.manage') || canSee('orders.manage')
  const shipBadgeQ = useQuery({
    queryKey: queryScope
      ? [...queryKeys.orders.shipBadge(queryScope), storeId ?? 'all']
      : ['orders', 'shipBadge', 'idle'],
    queryFn: () => fetchExpeditionNavBadge(token!, storeId),
    enabled: Boolean(token && queryScope && canExpeditionBadge),
    staleTime: 15_000,
    refetchOnWindowFocus: true,
  })
  // Badges follow order changes from ANY page: recount + expedition badge only (never station/index storms).
  useOrdersSse(token, canSee('orders.view') ? queryScope : null, {
    countsOnly: true,
    softKeys: canExpeditionBadge ? ['shipBadge'] : undefined,
  })
  const flowBadges = useMemo(() => {
    const step = (s: OrderFlowStep, key: MessageKey) => {
      const n = flowStepCount(countsQ.data, s)
      return { value: badgeCount(n), label: n > 0 ? t(key, { n }) : undefined }
    }
    const none = { value: null as string | null, label: undefined as string | undefined }
    const b = shipBadgeQ.data
    const shipping =
      b && b.count > 0
        ? {
            value: badgeCount(b.count),
            label: t('exp.badge.tooltip', {
              late: b.late,
              toPrint: b.toPrint,
              toScan: b.toScan,
              ready: b.ready,
              waiting: b.waiting,
            }),
          }
        : b
          ? { value: null, label: t('exp.badge.tooltip.zero') }
          : none
    return {
      toConfirm: step('toCall', 'nav.badge.toConfirm'),
      toPack: parcelOnly ? none : step('toPack', 'nav.badge.toPack'),
      shipping,
    }
  }, [countsQ.data, parcelOnly, shipBadgeQ.data, t])
  const itemBadge = (item: MerchantNavItem): string | null =>
    item.badge === 'unmapped'
      ? badgeCount(unmappedCount)
      : item.id === 'orders.confirmation'
        ? flowBadges.toConfirm.value
        : item.id === 'warehouse.preparation'
          ? flowBadges.toPack.value
          : item.id === 'shipping.ship'
            ? flowBadges.shipping.value
            : null
  const itemBadgeLabel = (item: MerchantNavItem): string | undefined =>
    item.id === 'shipping.ship' ? flowBadges.shipping.label : undefined

  const renderItems = (items: MerchantNavItem[]) =>
    items.map((item) => {
      const badge = itemBadge(item)
      const tip = itemBadgeLabel(item)
      return (
        <NavTreeLink
          key={item.id}
          to={item.to}
          end={item.end}
          className={cn(childLinkClass, badge && 'justify-between')}
          activeClassName={childPillClass}
        >
          <span className={sidebarFadeClass(false)}>{t(item.labelKey as MessageKey)}</span>
          {badge ? (
            <span className={cn(academyNavBadge, 'ms-auto')} title={tip}>
              <RollingNumber value={badge} />
            </span>
          ) : null}
        </NavTreeLink>
      )
    })

  const flyout = (items: MerchantNavItem[]): RailFlyoutItem[] =>
    items.map((item) => ({
      id: item.id,
      to: item.to,
      end: item.end,
      label: t(item.labelKey as MessageKey),
      badge: itemBadge(item),
      heading: item.heading ? t(item.heading as MessageKey) : undefined,
    }))

  const navScrollRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const root = navScrollRef.current
    if (!root) return
    const activeEl =
      root.querySelector<HTMLElement>('.navtree-active') ??
      root.querySelector<HTMLElement>('[aria-current="page"]')
    if (!activeEl) return
    activeEl.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  }, [navLocation.pathname, collapsed])

  return (
    <SidebarStateProvider value={sidebarState}>
      <ShellFrame
        collapsed={collapsed}
        sidebar={
          <UNSAFE_LocationContext.Provider value={sidebarLocationContext}>
          <div
            className="contents"
            onPointerOver={(event) => prefetchFromEvent(event.target)}
            onFocus={(event) => prefetchFromEvent(event.target)}
          >
            <SidebarBrand collapsed={collapsed} onToggle={toggle} canExpand={!belowLg} />
            <div className="sticky top-0 z-20 shrink-0 bg-sidebar pb-1">
              <SidebarSearch collapsed={collapsed} />
            </div>
            <div className="relative min-h-0 flex-1">
              <div
                ref={navScrollRef}
                className="sidebar-nav-scroll absolute inset-0 overflow-x-hidden overflow-y-auto"
              >
                <nav
                  className={cn('flex flex-col pb-1 pt-1', collapsed ? railStackClass : 'gap-[2px]')}
                  aria-label={t('nav.app')}
                >
                  {collapsed ? (
                    <RailLink to="/app" end icon={<Home />} label={t('nav.home')} />
                  ) : (
                    <NavLink to="/app" end className={({ isActive }) => shellNavClass({ isActive })}>
                      <Home />
                      <span className={sidebarFadeClass(false)}>{t('nav.home')}</span>
                    </NavLink>
                  )}

                  {moduleEnabled('orders') && ordersChildren.length > 0 ? (
                    <SidebarSection
                      id="orders"
                      token={token}
                      collapsed={collapsed}
                      active={ordersActive}
                      title={t('nav.orders')}
                      toggleLabel={t('nav.orders.toggle')}
                      icon={<ShoppingCart />}
                      items={ordersChildren}
                      renderItems={renderItems}
                      flyoutItems={flyout}
                      itemBadge={itemBadge}
                      badge={flowBadges.toConfirm.value}
                      badgeLabel={flowBadges.toConfirm.label}
                    />
                  ) : null}

                  {warehouseChildren.length > 0 ? (
                    <SidebarSection
                      id="warehouse"
                      token={token}
                      collapsed={collapsed}
                      active={warehouseActive}
                      title={t('nav.warehouse')}
                      toggleLabel={t('nav.warehouse.toggle')}
                      icon={<Warehouse />}
                      items={warehouseChildren}
                      renderItems={renderItems}
                      flyoutItems={flyout}
                      itemBadge={itemBadge}
                      badge={flowBadges.toPack.value}
                      badgeLabel={flowBadges.toPack.label}
                    />
                  ) : null}

                  {moduleEnabled('orders') && shippingChildren.length > 0 ? (
                    <SidebarSection
                      id="shipping"
                      token={token}
                      collapsed={collapsed}
                      active={shippingActive}
                      title={t('nav.shipping')}
                      toggleLabel={t('nav.shipping.toggle')}
                      icon={<Truck />}
                      items={shippingChildren}
                      renderItems={renderItems}
                      flyoutItems={flyout}
                      itemBadge={itemBadge}
                      badge={flowBadges.shipping.value}
                      badgeLabel={flowBadges.shipping.label}
                    />
                  ) : null}

                  {moduleEnabled('products') && productsChildren.length > 0 ? (
                    <SidebarSection
                      id="products"
                      token={token}
                      collapsed={collapsed}
                      active={productsActive}
                      title={t('nav.products')}
                      toggleLabel={t('nav.products.toggle')}
                      icon={<Package />}
                      items={productsChildren}
                      renderItems={renderItems}
                      flyoutItems={flyout}
                      itemBadge={itemBadge}
                    />
                  ) : null}

                  {moduleEnabled('finance') && financeChildren.length > 0 ? (
                    collapsed ? (
                      <RailLink
                        to="/app/finance"
                        end
                        icon={<Wallet />}
                        label={t('nav.finance')}
                      />
                    ) : (
                      <NavLink
                        to="/app/finance"
                        end
                        className={({ isActive }) => shellNavClass({ isActive })}
                      >
                        <Wallet />
                        <span className={sidebarFadeClass(false)}>{t('nav.finance')}</span>
                      </NavLink>
                    )
                  ) : null}

                  {analyticsChildren.length > 0 ? (
                    collapsed ? (
                      <RailLink
                        to="/app/analytics"
                        end
                        icon={<BarChart3 />}
                        label={t('nav.analytics')}
                      />
                    ) : (
                      <NavLink
                        to="/app/analytics"
                        end
                        className={({ isActive }) => shellNavClass({ isActive })}
                      >
                        <BarChart3 />
                        <span className={sidebarFadeClass(false)}>{t('nav.analytics')}</span>
                      </NavLink>
                    )
                  ) : null}
                </nav>
              </div>
            </div>
            {collapsed ? (
              <div className={cn('mt-[8px] shrink-0 border-t border-white/[0.06] pt-2', railStackClass)}>
                {moduleEnabled('pos') && !isPreparateur ? (
                  <RailLink to="/app/pos" icon={<Store />} label={t('nav.pos')} />
                ) : null}
                <RailLink to="/app/settings" icon={<Settings />} label={t('nav.settings')} />
                <div className="flex flex-col items-center gap-[4px]">
                  <AccountSwitcher />
                  <BugReportNavButton />
                </div>
              </div>
            ) : (
              <div className="mt-[8px] flex shrink-0 flex-col gap-[2px]">
                {moduleEnabled('pos') && !isPreparateur ? (
                  <NavLink to="/app/pos" className={({ isActive }) => shellNavClass({ isActive })}>
                    <Store />
                    <span className={sidebarFadeClass(false)}>{t('nav.pos')}</span>
                  </NavLink>
                ) : null}
                <NavLink to="/app/settings" className={({ isActive }) => shellNavClass({ isActive })}>
                  <Settings />
                  <span className={sidebarFadeClass(false)}>{t('nav.settings')}</span>
                </NavLink>
                <div className="flex shrink-0 items-center gap-[4px]">
                  <div className="min-w-0 flex-1">
                    <AccountSwitcher />
                  </div>
                  <BugReportNavButton />
                </div>
              </div>
            )}
          </div>
          </UNSAFE_LocationContext.Provider>
        }
      >
        <NavProgressBar pendingKey={pendingLocation?.key ?? null} />
        <ShellTopbar />
        <KeyboardShortcutsHost />
        <ApiDownBanner />
        {location.pathname.startsWith('/app/wms') ? <WmsInactiveWarehouseBanner /> : null}
        {location.pathname.startsWith('/app/wms') ? <UnassignedStaffBanner /> : null}
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          {/*
            List pages own a StickyTableShell / orders scrollport.
            Keep main from becoming a second vertical scroller on those routes.
          */}
          <main
            ref={mainRef}
            className={cn(
              'relative min-h-0 min-w-0 flex-1',
              location.pathname === '/app/orders' ||
                location.pathname.startsWith('/app/products') ||
                location.pathname.startsWith('/app/orders/returns') ||
                location.pathname.startsWith('/app/orders/expedition') ||
                location.pathname.startsWith('/app/finance') ||
                location.pathname.startsWith('/app/wms')
                ? 'overflow-hidden'
                : 'overflow-auto',
            )}
          >
            {/* Single boundary: on cold load the page's skeleton frame paints at once, on navigation the previous page stays. */}
            <Suspense
              fallback={
                <div className="h-full min-h-0">
                  <RouteSkeleton pathname={location.pathname} search={location.search} />
                </div>
              }
            >
              <div key={location.pathname} className="h-full min-h-0">
                {outlet}
              </div>
            </Suspense>
          </main>
          <AskAiPanel />
        </div>
        <ForcePasswordChangeDialog />
        <OfflineDrainDialog />
      </ShellFrame>
    </SidebarStateProvider>
  )
}
