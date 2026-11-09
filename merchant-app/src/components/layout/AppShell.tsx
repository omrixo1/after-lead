import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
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
import { NavLink, Outlet, useLocation } from 'react-router-dom'

import { MotionPage } from '@afterlead/ui'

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
import { WarehouseSwitcher } from '@/components/wms/WarehouseSwitcher'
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
          <NavLink
            to={homeTo}
            title={title}
            className={({ isActive }) =>
              cn(shellNavClass({ isActive: isActive || active, collapsed }), 'min-w-0 flex-1')
            }
          >
            {icon}
            <span className="sr-only">{title}</span>
          </NavLink>
        ) : (
          <NavTreeGroupHeader
            tone="dark"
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

  const navScrollRef = useRef<HTMLDivElement | null>(null)
  const [navFade, setNavFade] = useState({ top: false, bottom: false })

  const updateNavFade = useCallback(() => {
    const el = navScrollRef.current
    if (!el) return
    const { scrollTop, scrollHeight, clientHeight } = el
    const canScroll = scrollHeight > clientHeight + 1
    setNavFade({
      top: canScroll && scrollTop > 2,
      bottom: canScroll && scrollTop + clientHeight < scrollHeight - 2,
    })
  }, [])

  useEffect(() => {
    updateNavFade()
    const el = navScrollRef.current
    if (!el) return
    const ro = new ResizeObserver(() => updateNavFade())
    ro.observe(el)
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    return () => ro.disconnect()
  }, [
    updateNavFade,
    collapsed,
    ordersOpen,
    shippingOpen,
    productsOpen,
    procurementOpen,
    warehouseOpen,
    analyticsOpen,
    financeOpen,
    ordersChildren.length,
    shippingChildren.length,
    productsChildren.length,
  ])

  useEffect(() => {
    const root = navScrollRef.current
    if (!root) return
    const activeEl =
      root.querySelector<HTMLElement>('.navtree-active') ??
      root.querySelector<HTMLElement>('[aria-current="page"]')
    if (!activeEl) return
    activeEl.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
    const id = window.setTimeout(updateNavFade, 220)
    return () => window.clearTimeout(id)
  }, [location.pathname, ordersOpen, shippingOpen, productsOpen, warehouseOpen, updateNavFade])

  return (
    <BugReportProvider>
      <ShellFrame
        collapsed={collapsed}
        sidebar={
          <>
            <SidebarBrand collapsed={collapsed} onToggle={toggle} />
            <div className="sticky top-0 z-20 shrink-0 bg-[#0a0a0a] pb-1">
              <SidebarSearch collapsed={collapsed} />
            </div>
            <div className="relative min-h-0 flex-1">
              <div
                ref={navScrollRef}
                onScroll={updateNavFade}
                className="sidebar-nav-scroll absolute inset-0 overflow-x-hidden overflow-y-auto"
              >
                <nav className="flex flex-col gap-[2px] pb-1 pt-1" aria-label={t('nav.app')}>
                  <NavLink
                    to="/app"
                    end
                    title={t('nav.home')}
                    className={({ isActive }) =>
                      cn(
                        'flex h-[36px] items-center rounded-[8px] text-[14px] font-semibold leading-[20px] tracking-[-0.01em] text-neutral-100 hover:bg-neutral-800 hover:text-neutral-100 [&_svg]:size-[18px] [&_svg]:shrink-0 [&_svg]:[stroke-width:1.75]',
                        collapsed ? 'justify-center px-0' : 'gap-2 px-[8px]',
                        isActive && 'bg-neutral-800 text-white',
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
                    >
                      {warehouseOpen && !collapsed ? (
                        <WarehouseSwitcher className="mb-1" />
                      ) : null}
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
                    >
                      {renderItems(financeChildren)}
                    </SidebarNavGroup>
                  ) : null}
                </nav>
              </div>
              <div
                aria-hidden
                className={cn(
                  'pointer-events-none absolute inset-x-0 top-0 z-10 h-5 bg-gradient-to-b from-[#0a0a0a] to-transparent transition-opacity duration-150',
                  navFade.top ? 'opacity-100' : 'opacity-0',
                )}
              />
              <div
                aria-hidden
                className={cn(
                  'pointer-events-none absolute inset-x-0 bottom-0 z-10 h-5 bg-gradient-to-t from-[#0a0a0a] to-transparent transition-opacity duration-150',
                  navFade.bottom ? 'opacity-100' : 'opacity-0',
                )}
              />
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
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <main className="min-h-0 min-w-0 flex-1 overflow-auto">
            <MotionPage routeKey={location.pathname} className="h-full">
              {location.pathname.startsWith('/app/wms') && invSettingsQ.isSuccess && !wmsEnabled ? (
                <WmsDisabledPage />
              ) : (
                <Outlet />
              )}
            </MotionPage>
          </main>
          <AskAiPanel />
        </div>
      </ShellFrame>
    </BugReportProvider>
  )
}
