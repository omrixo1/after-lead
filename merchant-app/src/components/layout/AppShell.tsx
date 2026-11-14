import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import {
  BarChart3,
  ClipboardList,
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
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@afterlead/ui/primitives/hover-card'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { BugReportNavButton } from '@/components/bug-report/BugReportNavButton'
import { BugReportProvider } from '@/components/bug-report/BugReportProvider'
import { AskAiPanel } from '@/components/ask-ai/ask-ai-panel'
import {
  ShellFrame,
  SidebarBrand,
  shellNavClass,
  sidebarFadeClass,
  useSidebarCollapsed,
} from '@/components/layout/shell-frame'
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
import { WMS_HOME_PATH } from '@/lib/wms-features'
import { useNavGroupState } from '@/lib/nav-groups'
import { academyNavBadge } from '@/lib/academy-ui'
import { fetchProductStats } from '@/lib/inventory-api'
import { useInventorySettingsQuery, useShippingSettingsQuery } from '@/lib/config-queries'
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

const ANALYTICS_HOME = '/app/analytics/commandes'
const FINANCE_HOME = '/app/finance/vue-ensemble'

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

type FlyoutItem = { id: string; to: string; end?: boolean; label: string }

function SidebarFlyout({ title, items, children }: { title: string; items: FlyoutItem[]; children: ReactNode }) {
  const { locale } = useI18n()
  return (
    <HoverCard openDelay={60}>
      <HoverCardTrigger asChild>{children}</HoverCardTrigger>
      <HoverCardContent side={locale === 'ar' ? 'left' : 'right'} sideOffset={12} className="min-w-[200px]">
      <p className="px-2 pt-1.5 pb-1 text-[11px] font-medium tracking-[0.04em] text-neutral-500 uppercase dark:text-neutral-400">
        {title}
      </p>
      <nav aria-label={title} className="flex flex-col">
        {items.map((item) => (
          <NavLink
            key={item.id}
            to={item.to}
            end={item.end}
            data-al-item=""
            className={({ isActive }) =>
              cn(
                'flex h-8 items-center rounded-[7px] px-2 text-neutral-700 transition-colors duration-100 hover:bg-black/[0.05] hover:text-neutral-900 dark:text-neutral-200 dark:hover:bg-white/[0.08] dark:hover:text-white',
                isActive && 'bg-black/[0.05] font-medium text-neutral-900 dark:bg-white/[0.08] dark:text-white',
              )
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
      </HoverCardContent>
    </HoverCard>
  )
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
  homeTo,
  flyoutItems,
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
  homeTo: string
  flyoutItems: FlyoutItem[]
  children: ReactNode
}) {
  return (
    <NavTreeGroup
      tone="dark"
      open={!collapsed && open}
      anchorRef={anchorRef}
      svgClassName="text-neutral-600"
      className="flex flex-col gap-[2px]"
    >
      <div ref={anchorRef} className="flex items-center gap-[2px]">
        {collapsed ? (
          <SidebarFlyout title={title} items={flyoutItems}>
            <NavLink
              to={homeTo}
              className={({ isActive }) =>
                cn(shellNavClass({ isActive: isActive || active, collapsed }), 'min-w-0 flex-1')
              }
            >
              {icon}
              <span className="sr-only">{title}</span>
            </NavLink>
          </SidebarFlyout>
        ) : (
          <NavTreeGroupHeader
            tone="dark"
            active={active}
            title={title}
            ariaLabel={toggleLabel}
            open={open}
            onToggle={onToggle}
            icon={icon}
            label={title}
            className="min-w-0 flex-1"
          />
        )}
      </div>
      {!collapsed ? (
        <NavTreeCollapse open={open}>
          <div className={navTreeChildrenClass}>{children}</div>
        </NavTreeCollapse>
      ) : null}
    </NavTreeGroup>
  )
}

export function AppShell() {
  const { t } = useI18n()
  const { user, token } = useAuth()
  const { collapsed: collapsedPref, toggle } = useSidebarCollapsed()
  const belowLg = useBelowLg()
  const collapsed = collapsedPref || belowLg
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
        .filter((item) =>
          typeof item.viewPermission === 'string' || !item.viewPermission
            ? canSee(item.viewPermission)
            : item.viewPermission.some((key) => canSee(key)),
        ),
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

  const renderItems = (items: MerchantNavItem[]) =>
    items.map((item) => (
      <NavTreeLink
        key={item.id}
        to={item.to}
        end={item.end}
        className={cn(childLinkClass, item.badge === 'unmapped' && 'justify-between')}
        activeClassName={childPillClass}
      >
        <span className={sidebarFadeClass(false)}>{t(item.labelKey as MessageKey)}</span>
        {item.badge === 'unmapped' && unmappedCount > 0 ? (
          <span className={cn(academyNavBadge, 'ms-auto')}>{unmappedCount}</span>
        ) : null}
      </NavTreeLink>
    ))

  const flyout = (items: MerchantNavItem[]): FlyoutItem[] =>
    items.map((item) => ({ id: item.id, to: item.to, end: item.end, label: t(item.labelKey as MessageKey) }))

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
                <nav className="flex flex-col gap-[2px] pb-1 pt-1" aria-label={t('nav.app')}>
                  <NavLink
                    to="/app"
                    end
                    title={t('nav.home')}
                    className={({ isActive }) =>
                      cn(
                        'flex h-[36px] items-center rounded-[8px] text-[14px] font-semibold leading-[20px] tracking-[-0.01em] text-neutral-300 hover:bg-white/[0.04] hover:text-neutral-100 [&_svg]:size-[18px] [&_svg]:shrink-0 [&_svg]:[stroke-width:1.75]',
                        collapsed ? 'justify-center px-0' : 'gap-2 px-[8px]',
                        isActive && 'sidebar-row-active',
                      )
                    }
                  >
                    <Home />
                    {collapsed ? (
                      <span className="sr-only">{t('nav.home')}</span>
                    ) : (
                      <span className={sidebarFadeClass(false)}>{t('nav.home')}</span>
                    )}
                  </NavLink>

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
                      homeTo="/app/orders"
                      flyoutItems={flyout(ordersChildren)}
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
                      homeTo={shippingChildren[0]?.to ?? '/app/orders/manifests'}
                      flyoutItems={flyout(shippingChildren)}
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
                      homeTo={WMS_HOME_PATH}
                      flyoutItems={flyout(warehouseChildren)}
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
                      homeTo="/app/products"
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
                      homeTo="/app/products/approvisionnement/fournisseurs"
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
                      homeTo={ANALYTICS_HOME}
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
                      homeTo={FINANCE_HOME}
                      flyoutItems={flyout(financeChildren)}
                    >
                      {renderItems(financeChildren)}
                    </SidebarNavGroup>
                  ) : null}
                </nav>
              </div>
            </div>
            <div className="mt-[8px] flex shrink-0 flex-col gap-[2px]">
              {moduleEnabled('pos') && !isPreparateur ? (
                <NavLink
                  to="/app/pos"
                  title={t('nav.pos')}
                  className={({ isActive }) => shellNavClass({ isActive, collapsed })}
                >
                  <Store />
                  {collapsed ? (
                    <span className="sr-only">{t('nav.pos')}</span>
                  ) : (
                    <span className={sidebarFadeClass(false)}>{t('nav.pos')}</span>
                  )}
                </NavLink>
              ) : null}
              <NavLink
                to="/app/settings"
                title={t('nav.settings')}
                className={({ isActive }) => shellNavClass({ isActive, collapsed })}
              >
                <Settings />
                {collapsed ? (
                  <span className="sr-only">{t('nav.settings')}</span>
                ) : (
                  <span className={sidebarFadeClass(false)}>{t('nav.settings')}</span>
                )}
              </NavLink>
              <div
                className={cn(
                  'flex shrink-0',
                  collapsed ? 'flex-col gap-[2px]' : 'items-center gap-[2px]',
                )}
              >
                <div className="min-w-0 flex-1">
                  <UserMenu variant="sidebar" collapsed={collapsed} />
                </div>
                <BugReportNavButton />
              </div>
            </div>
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
  )
}
