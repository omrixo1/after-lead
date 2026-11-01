import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BarChart3, Home, Package, Settings, ShoppingCart, Truck, Wallet, Warehouse } from 'lucide-react'

import { BugReportNavButton } from '@/components/bug-report/BugReportNavButton'
import { BugReportProvider } from '@/components/bug-report/BugReportProvider'
import { NavLink, Outlet, useLocation } from 'react-router-dom'

import { MotionPage } from '@afterlead/ui'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import {
  ShellFrame,
  SidebarBrand,
  shellNavClass,
  sidebarFadeClass,
  useSidebarCollapsed,
} from '@/components/layout/shell-frame'
import { SidebarSearch } from '@/components/layout/sidebar-search'
import {
  NavTreeCollapse,
  NavTreeGroup,
  NavTreeGroupHeader,
  NavTreeLink,
  navTreeChildDarkActiveClass,
  navTreeChildDarkClass,
  navTreeChildrenClass,
} from '@/components/layout/nav-tree'
import { AskAiPanel } from '@/components/ask-ai/ask-ai-panel'
import { ShellTopbar } from '@/components/layout/shell-topbar'
import { UserMenu } from '@/components/layout/user-menu'
import { useNavGroupState } from '@/lib/nav-groups'
import { academyNavBadge } from '@/lib/academy-ui'
import { fetchInventorySettings, fetchProductStats } from '@/lib/inventory-api'
import {
  filterNavByWms,
  PRODUCTS_NAV,
  PROCUREMENT_NAV,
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

type OrdersNavItem = { to: string; key: MessageKey; managersOnly?: boolean; end?: boolean; viewPermission?: string }
type AnalyticsNavItem = { to: string; key: MessageKey; end?: boolean }

const ANALYTICS_CHILDREN: AnalyticsNavItem[] = [
  { to: '/app/analytics/commandes', key: 'analytics.orders.title' },
  { to: '/app/analytics/produits', key: 'analytics.products.title' },
  { to: '/app/analytics/agents', key: 'analytics.agents.title' },
  { to: '/app/analytics/equipes', key: 'analytics.teams.title' },
  { to: '/app/analytics/confirmations', key: 'analytics.confirmations.title' },
  { to: '/app/analytics/presence', key: 'analytics.presence.title' },
  { to: '/app/analytics/livraison', key: 'analytics.delivery.title' },
]

const ANALYTICS_HOME = '/app/analytics/commandes'

type FinanceNavItem = { to: string; key: MessageKey; end?: boolean }

const FINANCE_CHILDREN: FinanceNavItem[] = [
  { to: '/app/finance/vue-ensemble', key: 'finance.overview.title' },
  { to: '/app/finance/encaissements', key: 'finance.remittances.title' },
  { to: '/app/finance/depenses', key: 'finance.expenses.title' },
  { to: '/app/finance/salaires', key: 'finance.payroll.title' },
  { to: '/app/finance/fournisseurs-a-payer', key: 'finance.payables.title' },
  { to: '/app/finance/rapports', key: 'finance.reports.title' },
]

const FINANCE_HOME = '/app/finance/vue-ensemble'

const ORDERS_CHILDREN: OrdersNavItem[] = [
  { to: '/app/orders', key: 'nav.orders.list', end: true, viewPermission: 'orders.view' },
  { to: '/app/orders/confirmation', key: 'nav.orders.confirmation', viewPermission: 'confirmation.view' },
  { to: '/app/orders/supervision', key: 'nav.orders.supervision', managersOnly: true, viewPermission: 'supervision.view' },
  { to: '/app/orders/returns', key: 'nav.orders.returns', viewPermission: 'returns.view' },
  { to: '/app/orders/manifests', key: 'nav.orders.manifests', viewPermission: 'manifests.view' },
  { to: '/app/orders/lots', key: 'nav.orders.lots', viewPermission: 'delivery.view' },
]

/** Sous le breakpoint lg, la barre latérale passe en rail d’icônes (52px)
 * pour laisser la place au contenu — la préférence utilisateur reste
 * appliquée dès que la fenêtre repasse en lg et plus. */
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

export function AppShell() {
  const { t } = useI18n()
  const { user, token } = useAuth()
  const { collapsed: collapsedPref, toggle } = useSidebarCollapsed()
  const belowLg = useBelowLg()
  const collapsed = collapsedPref || belowLg
  const location = useLocation()
  const [wmsEnabled, setWmsEnabled] = useState(false)
  const ordersActive = location.pathname.startsWith('/app/orders')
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
  // Groupes dépliables : défaut ouverts, préférence partagée (local +
  // profil). Le clic sur l’en-tête fait toujours foi, même dans la section
  // consultée (le groupe actif s’ouvre à l’arrivée, puis se replie
  // librement) — voir useNavGroupState.
  const { open: ordersOpen, onToggle: toggleOrders } = useNavGroupState(token, 'orders', ordersActive)
  const { open: productsOpen, onToggle: toggleProducts } = useNavGroupState(token, 'products', productsActive)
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
  const productsAnchorRef = useRef<HTMLDivElement | null>(null)
  const procurementAnchorRef = useRef<HTMLDivElement | null>(null)
  const warehouseAnchorRef = useRef<HTMLDivElement | null>(null)
  const analyticsAnchorRef = useRef<HTMLDivElement | null>(null)
  const financeAnchorRef = useRef<HTMLDivElement | null>(null)
  const [unmappedCount, setUnmappedCount] = useState(0)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    void fetchInventorySettings(token)
      .then((s) => {
        if (!cancelled) setWmsEnabled(Boolean(s.wmsEnabled))
      })
      .catch(() => {
        if (!cancelled) setWmsEnabled(false)
      })
    return () => {
      cancelled = true
    }
  }, [token, location.pathname])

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

  // Heartbeat de présence : signale l’activité (absence automatique,
  // retour présent dès reprise). Échec silencieux.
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

  // Masque les entrées dont l’utilisateur n’a pas la permission « Voir ».
  // Admin (ou accès indisponible) : tout reste visible.
  const canSee = (permission?: string) => {
    if (!permission || !access || access.isAdmin) return true
    if (access.permissions.includes(permission)) return true
    // Préparateur : inventaire / WMS sol.
    if (
      user?.membershipRole === 'PREPARATEUR' &&
      (permission === 'inventory.view' ||
        permission === 'inventory.adjust' ||
        permission?.startsWith('wms.'))
    ) {
      return true
    }
    // « Voir uniquement assignées » donne quand même accès à l’entrée.
    if (permission === 'orders.view' && access.viewAssignedOnly) return true
    if (permission === 'confirmation.view' && access.permissions.includes('confirmation.view_assigned')) return true
    return false
  }
  const ordersChildren = useMemo(
    () =>
      ORDERS_CHILDREN.filter((item) => !item.managersOnly || canSupervise).filter((item) =>
        canSee(item.viewPermission),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canSupervise, access],
  )
  const isPreparateur = user?.membershipRole === 'PREPARATEUR'
  const effectiveWms = isPreparateur || wmsEnabled

  const filterMerchant = useCallback(
    (items: MerchantNavItem[]) =>
      filterNavByWms(items, effectiveWms).filter((item) => canSee(item.viewPermission)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [access, effectiveWms, user?.membershipRole],
  )

  const productsChildren = useMemo(
    () => (isPreparateur ? [] : filterMerchant(PRODUCTS_NAV)),
    [filterMerchant, isPreparateur],
  )
  const procurementChildren = useMemo(
    () => (isPreparateur ? [] : filterMerchant(PROCUREMENT_NAV)),
    [filterMerchant, isPreparateur],
  )
  const warehouseChildren = useMemo(
    () => filterMerchant(WAREHOUSE_NAV),
    [filterMerchant],
  )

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
    productsOpen,
    procurementOpen,
    warehouseOpen,
    analyticsOpen,
    ordersChildren.length,
    productsChildren.length,
    procurementChildren.length,
    warehouseChildren.length,
  ])

  useEffect(() => {
    const root = navScrollRef.current
    if (!root) return
    const active =
      root.querySelector<HTMLElement>('.navtree-active') ??
      root.querySelector<HTMLElement>('[aria-current="page"]')
    if (!active) return
    active.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
    // Laisser le layout se stabiliser (groupe qui s’ouvre) puis recalculer les fades.
    const id = window.setTimeout(updateNavFade, 220)
    return () => window.clearTimeout(id)
  }, [
    location.pathname,
    ordersOpen,
    productsOpen,
    procurementOpen,
    warehouseOpen,
    analyticsOpen,
    updateNavFade,
  ])

  return (
    <BugReportProvider>
    <ShellFrame
      collapsed={collapsed}
      sidebar={
        <>
          <SidebarBrand collapsed={collapsed} onToggle={toggle} />
          <SidebarSearch collapsed={collapsed} />
          <div className="relative min-h-0 flex-1">
            <div
              ref={navScrollRef}
              onScroll={updateNavFade}
              className="sidebar-nav-scroll absolute inset-0 overflow-x-hidden overflow-y-auto"
            >
          <nav
            className="flex flex-col gap-[2px] pb-1"
            aria-label={t('nav.app')}
          >
            <NavLink
              to="/app"
              end
              title={t('nav.home')}
              className={({ isActive }) =>
                cn(
                  // Même style que les en-têtes de groupe (Commandes / Produits) :
                  // icône 18 px, 14 px / 600, hauteur 36 px.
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
              <NavTreeGroup
                tone="dark"
                open={!collapsed && ordersOpen}
                anchorRef={ordersAnchorRef}
                svgClassName="text-neutral-600"
                className="flex flex-col gap-[2px]"
              >
                <div ref={ordersAnchorRef} className="flex items-center gap-[2px]">
                  {collapsed ? (
                    <NavLink
                      to="/app/orders"
                      end
                      title={t('nav.orders.list')}
                      className={({ isActive }) =>
                        cn(
                          shellNavClass({ isActive: isActive || ordersActive, collapsed }),
                          'min-w-0 flex-1',
                        )
                      }
                    >
                      <ShoppingCart />
                      <span className="sr-only">{t('nav.orders')}</span>
                    </NavLink>
                  ) : (
                    <NavTreeGroupHeader
                      tone="dark"
                      title={t('nav.orders')}
                      ariaLabel={t('nav.orders.toggle')}
                      open={ordersOpen}
                      onToggle={toggleOrders}
                      icon={<ShoppingCart />}
                      label={t('nav.orders')}
                      className="min-w-0 flex-1"
                    />
                  )}
                </div>
                {!collapsed ? (
                  <NavTreeCollapse open={ordersOpen}>
                    <div className={navTreeChildrenClass}>
                      {ordersChildren.map((item) => (
                        <NavTreeLink
                          key={item.to}
                          to={item.to}
                          end={item.end}
                          className={childLinkClass}
                          activeClassName={childPillClass}
                        >
                          <span className={sidebarFadeClass(false)}>{t(item.key)}</span>
                        </NavTreeLink>
                      ))}
                    </div>
                  </NavTreeCollapse>
                ) : null}
              </NavTreeGroup>
            ) : null}

            {moduleEnabled('products') && !isPreparateur && productsChildren.length > 0 ? (
              <NavTreeGroup
                tone="dark"
                open={!collapsed && productsOpen}
                anchorRef={productsAnchorRef}
                svgClassName="text-neutral-600"
                className="flex flex-col gap-[2px]"
              >
                <div ref={productsAnchorRef} className="flex items-center gap-[2px]">
                  {collapsed ? (
                    <NavLink
                      to="/app/products"
                      end
                      title={t('nav.products')}
                      className={({ isActive }) =>
                        cn(
                          shellNavClass({ isActive: isActive || productsActive, collapsed }),
                          'min-w-0 flex-1',
                        )
                      }
                    >
                      <Package />
                      <span className="sr-only">{t('nav.products')}</span>
                    </NavLink>
                  ) : (
                    <NavTreeGroupHeader
                      tone="dark"
                      title={t('nav.products')}
                      ariaLabel={t('nav.products.toggle')}
                      open={productsOpen}
                      onToggle={toggleProducts}
                      icon={<Package />}
                      label={t('nav.products')}
                      className="min-w-0 flex-1"
                    />
                  )}
                </div>
                {!collapsed ? (
                  <NavTreeCollapse open={productsOpen}>
                    <div className={navTreeChildrenClass}>
                      {productsChildren.map((item) => (
                        <NavTreeLink
                          key={item.id}
                          to={item.to}
                          end={item.end}
                          className={cn(childLinkClass, 'justify-between')}
                          activeClassName={childPillClass}
                        >
                          <span className={sidebarFadeClass(false)}>
                            {t(item.labelKey as MessageKey)}
                          </span>
                          {item.badge === 'unmapped' && unmappedCount > 0 ? (
                            <span className={cn(academyNavBadge, 'ms-auto')}>{unmappedCount}</span>
                          ) : null}
                        </NavTreeLink>
                      ))}
                    </div>
                  </NavTreeCollapse>
                ) : null}
              </NavTreeGroup>
            ) : null}

            {moduleEnabled('products') && !isPreparateur && procurementChildren.length > 0 ? (
              <NavTreeGroup
                tone="dark"
                open={!collapsed && procurementOpen}
                anchorRef={procurementAnchorRef}
                svgClassName="text-neutral-600"
                className="flex flex-col gap-[2px]"
              >
                <div ref={procurementAnchorRef} className="flex items-center gap-[2px]">
                  {collapsed ? (
                    <NavLink
                      to="/app/products/approvisionnement/fournisseurs"
                      title={t('nav.procurement')}
                      className={({ isActive }) =>
                        cn(
                          shellNavClass({ isActive: isActive || procurementActive, collapsed }),
                          'min-w-0 flex-1',
                        )
                      }
                    >
                      <Truck />
                      <span className="sr-only">{t('nav.procurement')}</span>
                    </NavLink>
                  ) : (
                    <NavTreeGroupHeader
                      tone="dark"
                      title={t('nav.procurement')}
                      ariaLabel={t('nav.procurement.toggle')}
                      open={procurementOpen}
                      onToggle={toggleProcurement}
                      icon={<Truck />}
                      label={t('nav.procurement')}
                      className="min-w-0 flex-1"
                    />
                  )}
                </div>
                {!collapsed ? (
                  <NavTreeCollapse open={procurementOpen}>
                    <div className={navTreeChildrenClass}>
                      {procurementChildren.map((item) => (
                        <NavTreeLink
                          key={item.id}
                          to={item.to}
                          end={item.end}
                          className={childLinkClass}
                          activeClassName={childPillClass}
                        >
                          <span className={sidebarFadeClass(false)}>
                            {t(item.labelKey as MessageKey)}
                          </span>
                        </NavTreeLink>
                      ))}
                    </div>
                  </NavTreeCollapse>
                ) : null}
              </NavTreeGroup>
            ) : null}

            {warehouseChildren.length > 0 ? (
              <NavTreeGroup
                tone="dark"
                open={!collapsed && warehouseOpen}
                anchorRef={warehouseAnchorRef}
                svgClassName="text-neutral-600"
                className="flex flex-col gap-[2px]"
              >
                <div ref={warehouseAnchorRef} className="flex items-center gap-[2px]">
                  {collapsed ? (
                    <NavLink
                      to="/app/products/locations"
                      title={t('nav.warehouse')}
                      className={({ isActive }) =>
                        cn(
                          shellNavClass({ isActive: isActive || warehouseActive, collapsed }),
                          'min-w-0 flex-1',
                        )
                      }
                    >
                      <Warehouse />
                      <span className="sr-only">{t('nav.warehouse')}</span>
                    </NavLink>
                  ) : (
                    <NavTreeGroupHeader
                      tone="dark"
                      title={t('nav.warehouse')}
                      ariaLabel={t('nav.warehouse.toggle')}
                      open={warehouseOpen}
                      onToggle={toggleWarehouse}
                      icon={<Warehouse />}
                      label={t('nav.warehouse')}
                      className="min-w-0 flex-1"
                    />
                  )}
                </div>
                {!collapsed ? (
                  <NavTreeCollapse open={warehouseOpen}>
                    <div className={navTreeChildrenClass}>
                      {warehouseChildren.map((item) => (
                        <NavTreeLink
                          key={item.id}
                          to={item.to}
                          end={item.end}
                          className={childLinkClass}
                          activeClassName={childPillClass}
                        >
                          <span className={sidebarFadeClass(false)}>
                            {t(item.labelKey as MessageKey)}
                          </span>
                        </NavTreeLink>
                      ))}
                    </div>
                  </NavTreeCollapse>
                ) : null}
              </NavTreeGroup>
            ) : null}

            {moduleEnabled('analytics') && !isPreparateur && canSee('analytics.view') ? (
              <NavTreeGroup
                tone="dark"
                open={!collapsed && analyticsOpen}
                anchorRef={analyticsAnchorRef}
                svgClassName="text-neutral-600"
                className="flex flex-col gap-[2px]"
              >
                <div ref={analyticsAnchorRef} className="flex items-center gap-[2px]">
                  {collapsed ? (
                    <NavLink
                      to={ANALYTICS_HOME}
                      title={t('nav.analytics')}
                      className={({ isActive }) =>
                        cn(
                          shellNavClass({ isActive: isActive || analyticsActive, collapsed }),
                          'min-w-0 flex-1',
                        )
                      }
                    >
                      <BarChart3 />
                      <span className="sr-only">{t('nav.analytics')}</span>
                    </NavLink>
                  ) : (
                    <NavTreeGroupHeader
                      tone="dark"
                      title={t('nav.analytics')}
                      ariaLabel={t('nav.analytics.toggle')}
                      open={analyticsOpen}
                      onToggle={toggleAnalytics}
                      icon={<BarChart3 />}
                      label={t('nav.analytics')}
                      className="min-w-0 flex-1"
                    />
                  )}
                </div>
                {!collapsed ? (
                  <NavTreeCollapse open={analyticsOpen}>
                    <div className={navTreeChildrenClass}>
                      {ANALYTICS_CHILDREN.map((item) => (
                        <NavTreeLink
                          key={item.to}
                          to={item.to}
                          end={item.end}
                          className={childLinkClass}
                          activeClassName={childPillClass}
                        >
                          <span className={sidebarFadeClass(false)}>{t(item.key)}</span>
                        </NavTreeLink>
                      ))}
                    </div>
                  </NavTreeCollapse>
                ) : null}
              </NavTreeGroup>
            ) : null}

            {moduleEnabled('finance') && !isPreparateur && canSee('finance.view') ? (
              <NavTreeGroup
                tone="dark"
                open={!collapsed && financeOpen}
                anchorRef={financeAnchorRef}
                svgClassName="text-neutral-600"
                className="flex flex-col gap-[2px]"
              >
                <div ref={financeAnchorRef} className="flex items-center gap-[2px]">
                  {collapsed ? (
                    <NavLink
                      to={FINANCE_HOME}
                      title={t('nav.finance')}
                      className={({ isActive }) =>
                        cn(
                          shellNavClass({ isActive: isActive || financeActive, collapsed }),
                          'min-w-0 flex-1',
                        )
                      }
                    >
                      <Wallet />
                      <span className="sr-only">{t('nav.finance')}</span>
                    </NavLink>
                  ) : (
                    <NavTreeGroupHeader
                      tone="dark"
                      title={t('nav.finance')}
                      ariaLabel={t('nav.finance.toggle')}
                      open={financeOpen}
                      onToggle={toggleFinance}
                      icon={<Wallet />}
                      label={t('nav.finance')}
                      className="min-w-0 flex-1"
                    />
                  )}
                </div>
                {!collapsed ? (
                  <NavTreeCollapse open={financeOpen}>
                    <div className={navTreeChildrenClass}>
                      {FINANCE_CHILDREN.map((item) => (
                        <NavTreeLink
                          key={item.to}
                          to={item.to}
                          end={item.end}
                          className={childLinkClass}
                          activeClassName={childPillClass}
                        >
                          <span className={sidebarFadeClass(false)}>{t(item.key)}</span>
                        </NavTreeLink>
                      ))}
                    </div>
                  </NavTreeCollapse>
                ) : null}
              </NavTreeGroup>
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
                <ShoppingCart />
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
      <ShellTopbar />
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <main className="min-h-0 min-w-0 flex-1 overflow-auto">
          <MotionPage routeKey={location.pathname} className="h-full">
            <Outlet />
          </MotionPage>
        </main>
        <AskAiPanel />
      </div>
    </ShellFrame>
    </BugReportProvider>
  )
}
