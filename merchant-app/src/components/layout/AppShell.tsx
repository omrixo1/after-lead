import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import {
  BarChart3,
  ClipboardList,
  Home,
  Package,
  PanelLeftOpen,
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
  RailTooltip,
  railItemClass,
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
} from '@/components/layout/nav-tree'
import { ShellTopbar } from '@/components/layout/shell-topbar'
import { UserMenu } from '@/components/layout/user-menu'
import { UnassignedStaffBanner } from '@/components/wms/UnassignedStaffBanner'
import { WmsInactiveWarehouseBanner } from '@/components/wms/WarehouseSwitcher'
import { useNavGroupState } from '@/lib/nav-groups'
import { academyNavBadge } from '@/lib/academy-ui'
import { fetchProductStats } from '@/lib/inventory-api'
import { useInventorySettingsQuery, useShippingSettingsQuery } from '@/lib/config-queries'
import { SIDEBAR_TOGGLE_ARIA, SIDEBAR_TOGGLE_CODE, SIDEBAR_TOGGLE_SHORTCUT } from '@/lib/keyboard-shortcuts'
import { badgeCount, flowStepCount, type OrderFlowStep } from '@/lib/order-flow'
import { useOrderCountsQuery } from '@/lib/orders-queries'
import { useQueryScope } from '@/lib/use-query-scope'
import {
  ANALYTICS_NAV,
  filterNavByFlags,
  FINANCE_NAV,
  ORDERS_NAV,
  PROCUREMENT_NAV,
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

function SidebarNavGroup({
  collapsed,
  open,
  onToggle,
  active,
  anchorRef,
  title,
  toggleLabel,
  icon,
  flyoutItems,
  badge,
  badgeLabel,
  children,
}: {
  collapsed: boolean
  open: boolean
  onToggle: () => void
  active: boolean
  anchorRef: RefObject<HTMLDivElement | null>
  title: string
  toggleLabel: string
  icon: ReactNode
  flyoutItems: RailFlyoutItem[]
  badge?: string | null
  badgeLabel?: string
  children: ReactNode
}) {
  if (collapsed) {
    return (
      <RailGroup
        icon={icon}
        label={title}
        active={active}
        items={flyoutItems}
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
        <div className={navTreeChildrenClass}>{children}</div>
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

  const shippingPaths = ['/app/orders/lots', '/app/orders/manifests', '/app/orders/returns']
  const shippingActive = shippingPaths.some(
    (p) => location.pathname === p || location.pathname.startsWith(`${p}/`),
  )
  const ordersActive =
    location.pathname.startsWith('/app/orders') && !shippingActive
  const procurementActive = location.pathname.startsWith('/app/products/approvisionnement')
  const warehouseActive =
    location.pathname.startsWith('/app/wms') ||
    (wmsEnabled && location.pathname.startsWith('/app/products/locations'))
  const productsActive =
    location.pathname.startsWith('/app/products') &&
    !procurementActive &&
    !(wmsEnabled && location.pathname.startsWith('/app/products/locations'))
  const analyticsActive = location.pathname.startsWith('/app/analytics')
  const financeActive = location.pathname.startsWith('/app/finance')

  const { open: ordersOpen, onToggle: toggleOrders } = useNavGroupState(
    token,
    'orders',
    ordersActive,
  )
  const { open: shippingOpen, onToggle: toggleShipping } = useNavGroupState(
    token,
    'shipping',
    shippingActive,
  )
  const { open: productsOpen, onToggle: toggleProducts } = useNavGroupState(
    token,
    'products',
    productsActive,
  )
  const { open: procurementOpen, onToggle: toggleProcurement } = useNavGroupState(
    token,
    'procurement',
    procurementActive,
  )
  const { open: warehouseOpen, onToggle: toggleWarehouse } = useNavGroupState(
    token,
    'warehouse',
    warehouseActive,
  )
  const { open: analyticsOpen, onToggle: toggleAnalytics } = useNavGroupState(
    token,
    'analytics',
    analyticsActive,
  )
  const { open: financeOpen, onToggle: toggleFinance } = useNavGroupState(
    token,
    'finance',
    financeActive,
  )

  const ordersAnchorRef = useRef<HTMLDivElement | null>(null)
  const shippingAnchorRef = useRef<HTMLDivElement | null>(null)
  const productsAnchorRef = useRef<HTMLDivElement | null>(null)
  const procurementAnchorRef = useRef<HTMLDivElement | null>(null)
  const warehouseAnchorRef = useRef<HTMLDivElement | null>(null)
  const analyticsAnchorRef = useRef<HTMLDivElement | null>(null)
  const financeAnchorRef = useRef<HTMLDivElement | null>(null)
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
        .filter((item) => canSee(item.viewPermission)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [access, effectiveWms, lotsEnabled, canSupervise, user?.membershipRole],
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
  const procurementChildren = useMemo(
    () => (isPreparateur ? [] : filterMerchant(PROCUREMENT_NAV)),
    [filterMerchant, isPreparateur],
  )
  const warehouseChildren = useMemo(() => filterMerchant(WAREHOUSE_NAV), [filterMerchant])
  const analyticsChildren = useMemo(
    () => (isPreparateur || !canSee('analytics.view') ? [] : filterMerchant(ANALYTICS_NAV)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filterMerchant, isPreparateur, access],
  )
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
  const itemBadge = (id: string): string | null =>
    id === 'orders.confirmation'
      ? flowBadges.toConfirm.value
      : id === 'warehouse.pack'
        ? flowBadges.toPack.value
        : id === 'shipping.manifests'
          ? flowBadges.readyForCourier.value
          : null

  const renderItems = (items: MerchantNavItem[]) =>
    items.map((item) => {
      const badge = item.badge === 'unmapped' ? (unmappedCount > 0 ? String(unmappedCount) : null) : itemBadge(item.id)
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
      badge: item.badge === 'unmapped' ? badgeCount(unmappedCount) : itemBadge(item.id),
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
  }, [location.pathname, ordersOpen, shippingOpen, productsOpen, warehouseOpen])

  return (
    <SidebarStateProvider value={sidebarState}>
    <BugReportProvider>
      <ShellFrame
        collapsed={collapsed}
        sidebar={
          <>
            <SidebarBrand collapsed={collapsed} onToggle={toggle} />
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

                  {moduleEnabled('orders') && !isPreparateur && ordersChildren.length > 0 ? (
                    <SidebarNavGroup
                      collapsed={collapsed}
                      open={ordersOpen}
                      onToggle={toggleOrders}
                      active={ordersActive}
                      anchorRef={ordersAnchorRef}
                      title={t('nav.orders')}
                      toggleLabel={t('nav.orders.toggle')}
                      icon={<ShoppingCart />}
                      flyoutItems={flyout(ordersChildren)}
                      badge={flowBadges.toConfirm.value}
                      badgeLabel={flowBadges.toConfirm.label}
                    >
                      {renderItems(ordersChildren)}
                    </SidebarNavGroup>
                  ) : null}

                  {moduleEnabled('orders') && !isPreparateur && shippingChildren.length > 0 ? (
                    <SidebarNavGroup
                      collapsed={collapsed}
                      open={shippingOpen}
                      onToggle={toggleShipping}
                      active={shippingActive}
                      anchorRef={shippingAnchorRef}
                      title={t('nav.shipping')}
                      toggleLabel={t('nav.shipping.toggle')}
                      icon={<Truck />}
                      flyoutItems={flyout(shippingChildren)}
                      badge={flowBadges.readyForCourier.value}
                      badgeLabel={flowBadges.readyForCourier.label}
                    >
                      {renderItems(shippingChildren)}
                    </SidebarNavGroup>
                  ) : null}

                  {warehouseChildren.length > 0 ? (
                    <SidebarNavGroup
                      collapsed={collapsed}
                      open={warehouseOpen}
                      onToggle={toggleWarehouse}
                      active={warehouseActive}
                      anchorRef={warehouseAnchorRef}
                      title={t('nav.warehouse')}
                      toggleLabel={t('nav.warehouse.toggle')}
                      icon={<Warehouse />}
                      flyoutItems={flyout(warehouseChildren)}
                      badge={flowBadges.toPack.value}
                      badgeLabel={flowBadges.toPack.label}
                    >
                      {renderItems(warehouseChildren)}
                    </SidebarNavGroup>
                  ) : null}

                  {moduleEnabled('products') && !isPreparateur && productsChildren.length > 0 ? (
                    <SidebarNavGroup
                      collapsed={collapsed}
                      open={productsOpen}
                      onToggle={toggleProducts}
                      active={productsActive}
                      anchorRef={productsAnchorRef}
                      title={t('nav.products')}
                      toggleLabel={t('nav.products.toggle')}
                      icon={<Package />}
                      flyoutItems={flyout(productsChildren)}
                    >
                      {renderItems(productsChildren)}
                    </SidebarNavGroup>
                  ) : null}

                  {moduleEnabled('procurement') &&
                  !isPreparateur &&
                  procurementChildren.length > 0 ? (
                    <SidebarNavGroup
                      collapsed={collapsed}
                      open={procurementOpen}
                      onToggle={toggleProcurement}
                      active={procurementActive}
                      anchorRef={procurementAnchorRef}
                      title={t('nav.procurement')}
                      toggleLabel={t('nav.procurement.toggle')}
                      icon={<ClipboardList />}
                      flyoutItems={flyout(procurementChildren)}
                    >
                      {renderItems(procurementChildren)}
                    </SidebarNavGroup>
                  ) : null}

                  {moduleEnabled('analytics') && analyticsChildren.length > 0 ? (
                    <SidebarNavGroup
                      collapsed={collapsed}
                      open={analyticsOpen}
                      onToggle={toggleAnalytics}
                      active={analyticsActive}
                      anchorRef={analyticsAnchorRef}
                      title={t('nav.analytics')}
                      toggleLabel={t('nav.analytics.toggle')}
                      icon={<BarChart3 />}
                      flyoutItems={flyout(analyticsChildren)}
                    >
                      {renderItems(analyticsChildren)}
                    </SidebarNavGroup>
                  ) : null}

                  {moduleEnabled('finance') && financeChildren.length > 0 ? (
                    <SidebarNavGroup
                      collapsed={collapsed}
                      open={financeOpen}
                      onToggle={toggleFinance}
                      active={financeActive}
                      anchorRef={financeAnchorRef}
                      title={t('nav.finance')}
                      toggleLabel={t('nav.finance.toggle')}
                      icon={<Wallet />}
                      flyoutItems={flyout(financeChildren)}
                    >
                      {renderItems(financeChildren)}
                    </SidebarNavGroup>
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
                {!belowLg ? (
                  <RailTooltip label={t('nav.expand')} hint={SIDEBAR_TOGGLE_SHORTCUT}>
                    <button
                      type="button"
                      onClick={toggle}
                      aria-label={t('nav.expand')}
                      aria-keyshortcuts={SIDEBAR_TOGGLE_ARIA}
                      className={railItemClass(false)}
                    >
                      <PanelLeftOpen className="rtl:-scale-x-100" />
                    </button>
                  </RailTooltip>
                ) : null}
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
