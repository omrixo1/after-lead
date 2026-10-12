import { useState } from 'react'
import {
  AppWindow,
  ChevronDown,
  Package,
  Settings,
  ShoppingCart,
} from 'lucide-react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'

import {
  ShellFrame,
  SidebarBrand,
  shellNavClass,
  sidebarFadeClass,
  useSidebarCollapsed,
} from '@/components/layout/shell-frame'
import { ShellTopbar } from '@/components/layout/shell-topbar'
import { UserMenu } from '@/components/layout/user-menu'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const ORDERS_CHILDREN = [
  { to: '/app/orders/confirmation', key: 'nav.orders.confirmation' },
  { to: '/app/orders/returns', key: 'nav.orders.returns' },
  { to: '/app/orders/manifests', key: 'nav.orders.manifests' },
] as const

export function AppShell() {
  const { t } = useI18n()
  const { collapsed, toggle } = useSidebarCollapsed()
  const location = useLocation()
  const ordersActive = location.pathname.startsWith('/app/orders')
  const [ordersOpen, setOrdersOpen] = useState(ordersActive)

  return (
    <ShellFrame
      collapsed={collapsed}
      sidebar={
        <>
          <SidebarBrand collapsed={collapsed} onToggle={toggle} />
          <nav
            className="flex min-h-0 flex-1 flex-col gap-[2px] overflow-x-hidden overflow-y-auto"
            aria-label={t('nav.app')}
          >
            <Collapsible open={collapsed ? false : ordersOpen} onOpenChange={setOrdersOpen}>
              <div className="flex flex-col gap-[2px]">
                <div className="flex items-center gap-[2px]">
                  <NavLink
                    to="/app/orders"
                    end
                    title={t('nav.orders')}
                    className={({ isActive }) =>
                      cn(shellNavClass({ isActive: isActive || ordersActive, collapsed }), 'min-w-0 flex-1')
                    }
                  >
                    <ShoppingCart />
                    {collapsed ? (
                      <span className="sr-only">{t('nav.orders')}</span>
                    ) : (
                      <span className={sidebarFadeClass(false)}>{t('nav.orders')}</span>
                    )}
                  </NavLink>
                  {!collapsed ? (
                    <CollapsibleTrigger
                      type="button"
                      aria-label={t('nav.orders.toggle')}
                      className="flex size-8 shrink-0 items-center justify-center rounded-[8px] text-[#e3e3e3] hover:bg-white/10 hover:text-white"
                    >
                      <ChevronDown
                        className={cn('size-4 transition-transform', ordersOpen && 'rotate-180')}
                      />
                    </CollapsibleTrigger>
                  ) : null}
                </div>
                {!collapsed ? (
                  <CollapsibleContent className="ms-3 flex flex-col gap-[2px] border-s border-white/10 ps-2">
                    {ORDERS_CHILDREN.map((item) => (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        title={t(item.key)}
                        className={({ isActive }) =>
                          cn(shellNavClass({ isActive, collapsed: false }), 'h-[28px] text-[12px]')
                        }
                      >
                        <span className={sidebarFadeClass(false)}>{t(item.key)}</span>
                      </NavLink>
                    ))}
                  </CollapsibleContent>
                ) : null}
              </div>
            </Collapsible>

            <NavLink
              to="/app/products"
              title={t('nav.products')}
              className={({ isActive }) => shellNavClass({ isActive, collapsed })}
            >
              <Package />
              {collapsed ? (
                <span className="sr-only">{t('nav.products')}</span>
              ) : (
                <span className={sidebarFadeClass(false)}>{t('nav.products')}</span>
              )}
            </NavLink>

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
          </nav>
          <div className="mt-[8px]">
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
