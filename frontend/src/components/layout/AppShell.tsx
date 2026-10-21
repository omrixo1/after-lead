import { useEffect, useMemo, useState } from 'react'
import {
  AppWindow,
  ChevronDown,
  Package,
  Settings,
  ShoppingCart,
} from 'lucide-react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'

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
import { ShellTopbar } from '@/components/layout/shell-topbar'
import { UserMenu } from '@/components/layout/user-menu'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { academyNavBadge } from '@/lib/academy-ui'
import { fetchProductStats } from '@/lib/inventory-api'
import { sendHeartbeat } from '@/lib/team-api'
import { useMyAccess } from '@/lib/use-my-access'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

type OrdersNavItem = { to: string; key: MessageKey; managersOnly?: boolean; end?: boolean; viewPermission?: string }
type ProductsNavItem = { to: string; key: MessageKey; end?: boolean; badge?: 'unmapped'; viewPermission?: string }

const ORDERS_CHILDREN: OrdersNavItem[] = [
  { to: '/app/orders', key: 'nav.orders.list', end: true, viewPermission: 'orders.view' },
  { to: '/app/orders/confirmation', key: 'nav.orders.confirmation', viewPermission: 'confirmation.view' },
  { to: '/app/orders/supervision', key: 'nav.orders.supervision', managersOnly: true, viewPermission: 'supervision.view' },
  { to: '/app/orders/returns', key: 'nav.orders.returns', viewPermission: 'returns.view' },
  { to: '/app/orders/manifests', key: 'nav.orders.manifests', viewPermission: 'manifests.view' },
]

const PRODUCTS_CHILDREN: ProductsNavItem[] = [
  { to: '/app/products', key: 'nav.products.catalog', end: true, viewPermission: 'products.view' },
  { to: '/app/products/inventory', key: 'nav.products.inventory', viewPermission: 'inventory.view' },
  { to: '/app/products/movements', key: 'nav.products.movements', viewPermission: 'inventory.view' },
  { to: '/app/products/unmapped', key: 'nav.products.unmapped', badge: 'unmapped', viewPermission: 'products.view' },
]

const ORDERS_OPEN_KEY = 'erp-nav-orders-open'
const PRODUCTS_OPEN_KEY = 'erp-nav-products-open'

function readNavOpen(key: string, fallback: boolean) {
  try {
    const raw = localStorage.getItem(key)
    if (raw === '1') return true
    if (raw === '0') return false
  } catch {
    /* ignore */
  }
  return fallback
}

/** Ligne verticale de l’arborescence des sous-options : elle s’arrête au
 * centre du dernier enfant, chaque enfant la rejoint par un coude arrondi. */
function NavTreeLine() {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute bottom-[18px] start-[16px] top-0 w-px bg-white/[0.25]"
    />
  )
}

function NavTreeElbow() {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute -start-[14px] top-0 h-1/2 w-[14px] rounded-es-[12px] border-b border-s border-white/[0.25]"
    />
  )
}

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
  const collapsed = collapsedPref || useBelowLg()
  const location = useLocation()
  const ordersActive = location.pathname.startsWith('/app/orders')
  const productsActive = location.pathname.startsWith('/app/products')
  const [ordersOpen, setOrdersOpen] = useState(() => readNavOpen(ORDERS_OPEN_KEY, ordersActive))
  const [productsOpen, setProductsOpen] = useState(() =>
    readNavOpen(PRODUCTS_OPEN_KEY, productsActive),
  )
  const [unmappedCount, setUnmappedCount] = useState(0)
  /** Pas d’anim collapsible au premier paint (évite jank sidebar). */
  const [navMotionReady, setNavMotionReady] = useState(false)
  useEffect(() => {
    const id = window.requestAnimationFrame(() => setNavMotionReady(true))
    return () => window.cancelAnimationFrame(id)
  }, [])

  useEffect(() => {
    if (ordersActive) setOrdersOpen(true)
  }, [ordersActive])
  useEffect(() => {
    if (productsActive) setProductsOpen(true)
  }, [productsActive])
  useEffect(() => {
    try {
      localStorage.setItem(ORDERS_OPEN_KEY, ordersOpen ? '1' : '0')
    } catch {
      /* ignore */
    }
  }, [ordersOpen])
  useEffect(() => {
    try {
      localStorage.setItem(PRODUCTS_OPEN_KEY, productsOpen ? '1' : '0')
    } catch {
      /* ignore */
    }
  }, [productsOpen])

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

  // Masque les entrées dont l’utilisateur n’a pas la permission « Voir ».
  // Admin (ou accès indisponible) : tout reste visible.
  const canSee = (permission?: string) => {
    if (!permission || !access || access.isAdmin) return true
    if (access.permissions.includes(permission)) return true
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
  const productsChildren = useMemo(
    () => PRODUCTS_CHILDREN.filter((item) => canSee(item.viewPermission)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [access],
  )

  return (
    <ShellFrame
      collapsed={collapsed}
      sidebar={
        <>
          <SidebarBrand collapsed={collapsed} onToggle={toggle} />
          <SidebarSearch collapsed={collapsed} />
          <nav
            className="flex min-h-0 flex-1 flex-col gap-[2px] overflow-x-hidden overflow-y-auto"
            aria-label={t('nav.app')}
          >
            {ordersChildren.length > 0 ? (
            <Collapsible open={collapsed ? false : ordersOpen} onOpenChange={setOrdersOpen}>
              <div className="flex flex-col gap-[2px]">
                <div className="flex items-center gap-[2px]">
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
                    <CollapsibleTrigger
                      type="button"
                      title={t('nav.orders')}
                      aria-label={t('nav.orders.toggle')}
                      className={cn(
                        shellNavClass({ isActive: ordersActive, collapsed: false }),
                        'min-w-0 flex-1 cursor-pointer',
                      )}
                    >
                      <ShoppingCart />
                      <span className={cn(sidebarFadeClass(false), 'text-start')}>
                        {t('nav.orders')}
                      </span>
                      <ChevronDown
                        className={cn(
                          'ms-auto size-4 shrink-0 opacity-70 transition-transform',
                          ordersOpen && 'rotate-180',
                        )}
                      />
                    </CollapsibleTrigger>
                  )}
                </div>
                {!collapsed ? (
                  <CollapsibleContent
                    className={cn(
                      'relative flex flex-col gap-[2px] ps-[30px]',
                      !navMotionReady &&
                        'data-[state=open]:animate-none data-[state=closed]:animate-none',
                    )}
                  >
                    <NavTreeLine />
                    {ordersChildren.map((item) => (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.end}
                        title={t(item.key)}
                        className={({ isActive }) =>
                          cn(
                            shellNavClass({ isActive, collapsed: false }),
                            'relative h-9 rounded-[10px] px-3 text-[13px]',
                          )
                        }
                      >
                        <NavTreeElbow />
                        <span className={sidebarFadeClass(false)}>{t(item.key)}</span>
                      </NavLink>
                    ))}
                  </CollapsibleContent>
                ) : null}
              </div>
            </Collapsible>
            ) : null}

            {productsChildren.length > 0 ? (
            <Collapsible open={collapsed ? false : productsOpen} onOpenChange={setProductsOpen}>
              <div className="flex flex-col gap-[2px]">
                <div className="flex items-center gap-[2px]">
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
                    {collapsed ? (
                      <span className="sr-only">{t('nav.products')}</span>
                    ) : (
                      <span className={sidebarFadeClass(false)}>{t('nav.products')}</span>
                    )}
                  </NavLink>
                  {!collapsed ? (
                    <CollapsibleTrigger
                      type="button"
                      aria-label={t('nav.products.toggle')}
                      className="flex size-8 shrink-0 items-center justify-center rounded-[8px] text-[#e3e3e3] hover:bg-white/10 hover:text-white"
                    >
                      <ChevronDown
                        className={cn('size-4 transition-transform', productsOpen && 'rotate-180')}
                      />
                    </CollapsibleTrigger>
                  ) : null}
                </div>
                {!collapsed ? (
                  <CollapsibleContent
                    className={cn(
                      'relative flex flex-col gap-[2px] ps-[30px]',
                      !navMotionReady &&
                        'data-[state=open]:animate-none data-[state=closed]:animate-none',
                    )}
                  >
                    <NavTreeLine />
                    {productsChildren.map((item) => (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.end}
                        title={t(item.key)}
                        className={({ isActive }) =>
                          cn(
                            shellNavClass({ isActive, collapsed: false }),
                            'relative h-9 justify-between gap-2 rounded-[10px] px-3 text-[13px]',
                          )
                        }
                      >
                        <NavTreeElbow />
                        <span className={sidebarFadeClass(false)}>{t(item.key)}</span>
                        {item.badge === 'unmapped' && unmappedCount > 0 ? (
                          <span className={cn(academyNavBadge, 'ms-auto')}>{unmappedCount}</span>
                        ) : null}
                      </NavLink>
                    ))}
                  </CollapsibleContent>
                ) : null}
              </div>
            </Collapsible>
            ) : null}
          </nav>
          <div className="mt-[8px] flex flex-col gap-[2px]">
            <NavLink
              to="/app/apps"
              title={t('nav.apps')}
              className={({ isActive }) => shellNavClass({ isActive, collapsed })}
            >
              <AppWindow />
              {collapsed ? (
                <span className="sr-only">{t('nav.apps')}</span>
              ) : (
                <span className={sidebarFadeClass(false)}>{t('nav.apps')}</span>
              )}
            </NavLink>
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
            <UserMenu variant="sidebar" collapsed={collapsed} />
          </div>
        </>
      }
    >
      <ShellTopbar />
      <main className="min-h-0 flex-1 overflow-auto">
        <Outlet />
      </main>
    </ShellFrame>
  )
}
