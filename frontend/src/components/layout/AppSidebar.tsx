import { CircleHelp, Settings } from 'lucide-react'
import { useRef, type RefObject } from 'react'
import { NavLink, useLocation } from 'react-router-dom'

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  academyCanvas,
  academyNavIconClass,
  erpShellChromeHeaderRowClass,
} from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import {
  getCollapsedRailFooterClass,
  SidebarNav,
} from '@/components/layout/sidebar-nav'
import { useAuth } from '@/auth/auth-context'
import { canAccessHref } from '@/config/navigation'
import { isSettingsShellPath } from '@/config/settings-sidebar-nav'
import { UserMenu } from '@/components/layout/user-menu'

type AppSidebarProps = {
  collapsed: boolean
  onToggleCollapsed: () => void
  searchInputRef?: RefObject<HTMLInputElement | null>
}

export function AppSidebar({
  collapsed,
  onToggleCollapsed: _onToggleCollapsed,
  searchInputRef: searchInputRefProp,
}: AppSidebarProps) {
  const { user } = useAuth()
  const location = useLocation()
  const isSettingsRoute = isSettingsShellPath(location.pathname)
  const canSeeSettings = canAccessHref('/settings', user?.moduleAccess, Boolean(user?.isSuperAdmin))
  const internalSearchRef = useRef<HTMLInputElement>(null)
  const searchInputRef = searchInputRefProp ?? internalSearchRef

  return (
    <aside
      className="sticky top-0 z-20 hidden h-svh shrink-0 flex-col transition-[width] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none lg:flex"
      style={{
        width: collapsed
          ? 'var(--erp-sidebar-collapsed-width, 48px)'
          : 'var(--erp-sidebar-expanded-width, 240px)',
      }}
    >
      <div
        className={cn(
          'flex h-full min-h-0 flex-1 flex-col',
          collapsed ? 'items-stretch' : '',
        )}
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden border-r border-[#E8EAED] bg-white dark:border-border dark:bg-sidebar">
          {!isSettingsRoute ? (
            <div
              className={cn(
                academyCanvas,
                erpShellChromeHeaderRowClass,
                collapsed ? 'justify-center px-2 sm:px-2 md:px-2' : 'gap-2',
              )}
            >
              <AfterLeadLogo
                markOnly={collapsed}
                className={cn(
                  collapsed ? 'h-6 w-auto max-w-full' : 'h-[1.375rem] min-w-0 max-w-full',
                )}
              />
            </div>
          ) : null}

          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">
            <SidebarNav collapsed={collapsed} searchInputRef={searchInputRef} />
          </div>

          <div
            className={cn(
              'shrink-0 border-t border-[#E8EAED] dark:border-border',
              collapsed ? 'flex flex-col items-center gap-2 px-2 py-3' : 'px-2 py-2',
            )}
          >
            {collapsed ? (
              <>
                <Tooltip delayDuration={0}>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      className={getCollapsedRailFooterClass(false)}
                      aria-label="Aide"
                    >
                      <CircleHelp className={cn('size-[18px] shrink-0 stroke-[1.75]', academyNavIconClass)} aria-hidden />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="right" sideOffset={10}>
                    Aide
                  </TooltipContent>
                </Tooltip>
                {canSeeSettings ? (
                  <Tooltip delayDuration={0}>
                    <TooltipTrigger asChild>
                      <NavLink
                        to="/settings/profil"
                        className={({ isActive }) => getCollapsedRailFooterClass(isActive)}
                        aria-label="Paramètres"
                      >
                        {({ isActive }) => (
                          <Settings
                            className={cn(
                              'size-[18px] shrink-0 stroke-[1.75]',
                              isActive ? 'text-[#121212] dark:text-foreground' : academyNavIconClass,
                            )}
                            aria-hidden
                          />
                        )}
                      </NavLink>
                    </TooltipTrigger>
                    <TooltipContent side="right" sideOffset={10}>
                      Paramètres
                    </TooltipContent>
                  </Tooltip>
                ) : null}
                <div className="flex w-full justify-center">
                  <UserMenu variant="topbar" />
                </div>
              </>
            ) : (
              <UserMenu variant="sidebar" collapsed={false} />
            )}
          </div>
        </div>
      </div>
    </aside>
  )
}
