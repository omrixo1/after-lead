import { Fragment, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  BarChart3,
  ChevronDown,
  Home,
  Package,
  Settings,
  ShoppingCart,
  Store,
  Truck,
  Wallet,
  Warehouse,
} from 'lucide-react'
import { NavLink, UNSAFE_LocationContext, useLocation, useNavigationType, useOutlet } from 'react-router-dom'

import { MotionPage, useScrollRestoration } from '@afterlead/ui'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { BugReportNavButton } from '@/components/bug-report/BugReportNavButton'
import { BugReportProvider } from '@/components/bug-report/BugReportProvider'
import { AskAiPanel } from '@/components/ask-ai/ask-ai-panel'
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
import { WmsDisabledPage } from '@/pages/wms/WmsDisabledPage'
import {
  NavTreeCollapse,
  NavTreeGroup,
  NavTreeGroupHeader,
  NavTreeLink,
  navTreeChildDarkActiveClass,
  navTreeChildDarkClass,
  navTreeChildrenClass,
  NavTreeButton,
  NavTreeHeading,
} from '@/components/layout/nav-tree'
import { ShellTopbar } from '@/components/layout/shell-topbar'
import { UserMenu } from '@/components/layout/user-menu'
import { UnassignedStaffBanner } from '@/components/wms/UnassignedStaffBanner'
import { WmsInactiveWarehouseBanner } from '@/components/wms/WarehouseSwitcher'
import { useNavGroupState } from '@/lib/nav-groups'
import { academyNavBadge } from '@/lib/academy-ui'
import { fetchProductStats } from '@/lib/inventory-api'
import { useInventorySettingsQuery, useShippingSettingsQuery } from '@/lib/config-queries'
import { SIDEBAR_TOGGLE_CODE } from '@/lib/keyboard-shortcuts'
import { badgeCount, flowStepCount, type OrderFlowStep } from '@/lib/order-flow'
import { useOrderCountsQuery } from '@/lib/orders-queries'
import { useQueryScope } from '@/lib/use-query-scope'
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

function itemMatches(pathname: string, item: MerchantNavItem) {
  return item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`)
}

function SidebarMoreRow({
  id,
  open,
  onToggle,
  count,
  badge,
}: {
  id: string
  open: boolean
  onToggle: () => void
  count: number
  badge: string | null
}) {
  const { t } = useI18n()
  return (
    <NavTreeButton id={`more:${id}`} expanded={open} onClick={onToggle}>
      <span className="min-w-0 flex-1 truncate text-start">
        {open ? t('nav.more.less') : t('nav.more.count', { n: count })}
      </span>
      {badge && !open ? <span className={academyNavBadge}>{badge}</span> : null}
      <ChevronDown
        aria-hidden
        className={cn(
          'size-[14px] shrink-0 transition-transform duration-200 motion-reduce:transition-none',
          open && 'rotate-180',
        )}
      />
    </NavTreeButton>
  )
}

/** One sidebar section: main pages, then rarely used ones under « Plus » (collapsed rail: flyout). */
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
  itemBadge,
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
  const { pathname } = useLocation()
  const { t } = useI18n()
  const anchorRef = useRef<HTMLDivElement | null>(null)
  const main = items.filter((item) => !item.more)
  const more = items.filter((item) => item.more)
  const moreActive = more.some((item) => itemMatches(pathname, item))
  const { open, onToggle } = useNavGroupState(token, id, active)
  const moreState = useNavGroupState(token, `more.${id}` as const, moreActive, { defaultOpen: false })
  const moreBadge = more.map(itemBadge).find(Boolean) ?? null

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
                <span className="shrink-0 rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-[18px] tabular-nums text-primary-foreground">
                  {badge}
                </span>
              ) : null}
            </span>
          }
          className="min-w-0 flex-1"
        />
      </div>
      <NavTreeCollapse open={open}>
        <div className={navTreeChildrenClass}>
          {groupNavByHeading(main).map((group, i) => (
            <Fragment key={group.heading ?? `_${i}`}>
              {group.heading ? <NavTreeHeading>{t(group.heading as MessageKey)}</NavTreeHeading> : null}
              {renderItems(group.items)}
            </Fragment>
          ))}
          {more.length > 0 ? (
            <>
              <SidebarMoreRow
                id={id}
                open={moreState.open}
                onToggle={moreState.onToggle}
                count={more.length}
                badge={moreBadge}
              />
              <NavTreeCollapse open={moreState.open}>
                <div className="flex flex-col gap-[2px]">{renderItems(more)}</div>
              </NavTreeCollapse>
            </>
          ) : null}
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
  const queryScope = useQueryScope()
  const invSettingsQ = useInventorySettingsQuery(token, queryScope)
  const shipSettingsQ = useShippingSettingsQuery(token, queryScope)
  const wmsEnabled = Boolean(invSettingsQ.data?.wmsEnabled)
  const lotsEnabled = shipSettingsQ.data?.lotsEnabled === true

  const path = location.pathname
  const under = (prefix: string) => path === prefix || path.startsWith(`${prefix}/`)
  const shippingActive = ['/app/orders/lots', '/app/orders/manifests', '/app/orders/returns'].some(under)
  const ordersActive = under('/app/orders') && !shippingActive
  const warehouseActive =
    under('/app/wms') ||
    under('/app/products/approvisionnement/receptions') ||
    (wmsEnabled && under('/app/products/locations'))
  const productsActive = under('/app/products') && !warehouseActive
  const financeActive = under('/app/finance')
  const analyticsActive = under('/app/analytics')

  const [unmappedCount, setUnmappedCount] = useState(0)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    void fetchProductStats(token)
      .then((s) => {
        if (!cancelled) setUnmappedCount(s.unmapped ?? 0)
      })
      .catch(() => {
        if (!cancelled) setUnmappedCount(0)
      })
    return () => {
      cancelled = true
    }
  }, [token, location.pathname])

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
      filterNavByFlags(items, { wmsEnabled: effectiveWms, lotsEnabled })
        .filter((item) => !item.managersOnly || canSupervise)
        .filter((item) => !item.module || moduleEnabled(item.module))
        .filter((item) =>
          typeof item.viewPermission === 'string' || !item.viewPermission
            ? canSee(item.viewPermission)
            : item.viewPermission.some((key) => canSee(key)),
        ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [access, effectiveWms, lotsEnabled, canSupervise, user?.membershipRole, sidebarModules],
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
  const warehouseChildren = useMemo(() => filterMerchant(WAREHOUSE_NAV), [filterMerchant])
  const analyticsChildren = useMemo(() => {
    // Preparers only see a report they were explicitly granted (their wms.* shortcut is for stations).
    const granted = (item: MerchantNavItem) =>
      !isPreparateur ||
      Boolean(access?.isAdmin) ||
      [item.viewPermission ?? []].flat().some((key) => access?.permissions.includes(key))
    const items = filterMerchant(ANALYTICS_NAV).filter(granted)
    return items.some((item) => item.id !== 'analytics.overview') ? items : []
  }, [filterMerchant, isPreparateur, access])
  const financeChildren = useMemo(
    () => (isPreparateur || !canSee('finance.view') ? [] : filterMerchant(FINANCE_NAV)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filterMerchant, isPreparateur, access],
  )

  const countsQ = useOrderCountsQuery(token, queryScope, {}, canSee('orders.view'))
  const flowBadges = useMemo(() => {
    const step = (s: OrderFlowStep, key: MessageKey) => {
      const n = flowStepCount(countsQ.data, s)
      return { value: badgeCount(n), label: n > 0 ? t(key, { n }) : undefined }
    }
    return {
      toConfirm: step('toConfirm', 'nav.badge.toConfirm'),
      toPack: step('toPack', 'nav.badge.toPack'),
      readyForCourier: step('readyForCourier', 'nav.badge.readyForCourier'),
    }
  }, [countsQ.data, t])
  const itemBadge = (item: MerchantNavItem): string | null =>
    item.badge === 'unmapped'
      ? badgeCount(unmappedCount)
      : item.id === 'orders.confirmation'
        ? flowBadges.toConfirm.value
        : item.id === 'warehouse.pack'
          ? flowBadges.toPack.value
          : item.id === 'shipping.manifests'
            ? flowBadges.readyForCourier.value
            : null

  const renderItems = (items: MerchantNavItem[]) =>
    items.map((item) => {
      const badge = itemBadge(item)
      return (
        <NavTreeLink
          key={item.id}
          to={item.to}
          end={item.end}
          className={cn(childLinkClass, badge && 'justify-between')}
          activeClassName={childPillClass}
        >
          <span className={sidebarFadeClass(false)}>{t(item.labelKey as MessageKey)}</span>
          {badge ? <span className={cn(academyNavBadge, 'ms-auto')}>{badge}</span> : null}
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
      more: item.more,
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
  }, [location.pathname, collapsed])

  return (
    <SidebarStateProvider value={sidebarState}>
    <BugReportProvider>
      <ShellFrame
        collapsed={collapsed}
        sidebar={
          <>
            <SidebarBrand collapsed={collapsed} onToggle={toggle} canExpand={!belowLg} />
            <div className="sticky top-0 z-20 shrink-0 bg-surface-0 pb-1">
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
                    <NavLink
                      to="/app"
                      end
                      className={({ isActive }) =>
                        cn(
                          'flex h-[36px] items-center gap-2 rounded-[8px] px-[8px] text-[14px] font-semibold leading-[20px] tracking-[-0.01em] text-neutral-300 hover:bg-white/[0.04] hover:text-neutral-100 [&_svg]:size-[18px] [&_svg]:shrink-0 [&_svg]:[stroke-width:1.75]',
                          isActive && 'sidebar-row-active',
                        )
                      }
                    >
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
                      badge={flowBadges.readyForCourier.value}
                      badgeLabel={flowBadges.readyForCourier.label}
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
                    <SidebarSection
                      id="finance"
                      token={token}
                      collapsed={collapsed}
                      active={financeActive}
                      title={t('nav.finance')}
                      toggleLabel={t('nav.finance.toggle')}
                      icon={<Wallet />}
                      items={financeChildren}
                      renderItems={renderItems}
                      flyoutItems={flyout}
                      itemBadge={itemBadge}
                    />
                  ) : null}

                  {analyticsChildren.length > 0 ? (
                    <SidebarSection
                      id="analytics"
                      token={token}
                      collapsed={collapsed}
                      active={analyticsActive}
                      title={t('nav.analytics')}
                      toggleLabel={t('nav.analytics.toggle')}
                      icon={<BarChart3 />}
                      items={analyticsChildren}
                      renderItems={renderItems}
                      flyoutItems={flyout}
                      itemBadge={itemBadge}
                    />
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
                <UserMenu variant="sidebar" collapsed />
                <BugReportNavButton />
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
                <div className="flex shrink-0 items-center gap-[2px]">
                  <div className="min-w-0 flex-1">
                    <UserMenu variant="sidebar" />
                  </div>
                  <BugReportNavButton />
                </div>
              </div>
            )}
          </>
        }
      >
        <ShellTopbar wmsEnabled={wmsEnabled} />
        {wmsEnabled && location.pathname.startsWith('/app/wms') ? <WmsInactiveWarehouseBanner /> : null}
        {wmsEnabled && location.pathname.startsWith('/app/wms') ? <UnassignedStaffBanner /> : null}
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <main ref={mainRef} className="relative min-h-0 min-w-0 flex-1 overflow-auto">
            <MotionPage routeKey={location.pathname} className="h-full">
              {/* Pinned outlet + location: the leaving page keeps rendering its own route while it fades out. */}
              <UNSAFE_LocationContext.Provider value={locationContext}>
                {location.pathname.startsWith('/app/wms') && invSettingsQ.isSuccess && !wmsEnabled ? (
                  <WmsDisabledPage />
                ) : (
                  outlet
                )}
              </UNSAFE_LocationContext.Provider>
            </MotionPage>
          </main>
          <AskAiPanel />
        </div>
      </ShellFrame>
    </BugReportProvider>
    </SidebarStateProvider>
  )
}
