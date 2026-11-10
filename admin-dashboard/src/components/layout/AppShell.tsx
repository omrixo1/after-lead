import { MotionPage, useScrollRestoration } from '@afterlead/ui'
import { AppWindow } from 'lucide-react'
import { useContext, useRef } from 'react'
import { NavLink, UNSAFE_LocationContext, useLocation, useNavigationType, useOutlet } from 'react-router-dom'

import { ShellFrame, SidebarBrand, shellNavClass, sidebarFadeClass, useSidebarCollapsed } from '@/components/layout/shell-frame'
import { ShellTopbar } from '@/components/layout/shell-topbar'
import { UserMenu } from '@/components/layout/user-menu'
import { useI18n } from '@/lib/i18n'

export function AppShell() {
  const { t } = useI18n()
  const location = useLocation()
  const mainRef = useRef<HTMLElement>(null)
  useScrollRestoration(mainRef, location.pathname, useNavigationType())
  const outlet = useOutlet()
  const locationContext = useContext(UNSAFE_LocationContext)
  const { collapsed, toggle } = useSidebarCollapsed()
  return (
    <ShellFrame
      collapsed={collapsed}
      sidebar={
        <>
          <SidebarBrand collapsed={collapsed} onToggle={toggle} />
          <nav className="flex min-h-0 flex-1 flex-col gap-[2px] overflow-x-hidden overflow-y-auto" aria-label={t('nav.app')}>
            <NavLink to="/app/apps" title={t('nav.apps')} className={({ isActive }) => shellNavClass({ isActive, collapsed })}>
              <AppWindow />
              {collapsed ? <span className="sr-only">{t('nav.apps')}</span> : <span className={sidebarFadeClass(false)}>{t('nav.apps')}</span>}
            </NavLink>
          </nav>
          <div className="mt-[8px]">
            <UserMenu variant="sidebar" collapsed={collapsed} />
          </div>
        </>
      }
    >
      <ShellTopbar />
      <main ref={mainRef} className="relative min-h-0 flex-1 overflow-auto">
        <MotionPage routeKey={location.pathname} className="h-full">
          {/* Pinned outlet + location: the leaving page keeps rendering its own route while it fades out. */}
          <UNSAFE_LocationContext.Provider value={locationContext}>{outlet}</UNSAFE_LocationContext.Provider>
        </MotionPage>
      </main>
    </ShellFrame>
  )
}
