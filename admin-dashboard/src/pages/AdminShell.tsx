import { useEffect, useRef, useState } from 'react'
import { NavLink, Navigate, Outlet, useLocation, useNavigationType } from 'react-router-dom'

import { MotionPage, useScrollRestoration } from '@afterlead/ui'
import {
  Activity,
  Bug,
  Building2,
  Inbox,
  LayoutDashboard,
  Link2,
  ScrollText,
  Sparkles,
  Users,
} from 'lucide-react'

import { isPlatformUser } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { AdminBugReportButton } from '@/components/bug-report/AdminBugReportButton'
import {
  ShellFrame,
  SidebarBrand,
  sidebarFadeClass,
  useSidebarCollapsed,
} from '@/components/layout/shell-frame'
import { ShellTopbar } from '@/components/layout/shell-topbar'
import { UserMenu } from '@/components/layout/user-menu'
import { ShellSkeleton } from '@/components/platform/platform-skeletons'
import { fetchConnectionRequestsCount } from '@/lib/connection-requests-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

type AdminNavItem = {
  to: string
  key: MessageKey
  icon: typeof LayoutDashboard
  end?: boolean
  badge?: boolean
}

type AdminNavGroup = {
  id: string
  labelKey: MessageKey
  items: AdminNavItem[]
}

const NAV_GROUPS: AdminNavGroup[] = [
  {
    id: 'ops',
    labelKey: 'nav.group.operations',
    items: [
      { to: '/merchants', key: 'nav.merchants', icon: Building2 },
      { to: '/requests', key: 'nav.requests', icon: Inbox, badge: true },
      { to: '/bug-reports', key: 'nav.bugReports', icon: Bug },
    ],
  },
  {
    id: 'platform',
    labelKey: 'nav.group.platform',
    items: [
      { to: '/integrations', key: 'nav.apps', icon: Link2 },
      { to: '/ai', key: 'nav.ai', icon: Sparkles },
      { to: '/monitoring', key: 'nav.monitoring', icon: Activity },
    ],
  },
  {
    id: 'admin',
    labelKey: 'nav.group.administration',
    items: [
      { to: '/admins', key: 'nav.admins', icon: Users },
      { to: '/audit', key: 'nav.audit', icon: ScrollText },
      { to: '/settings/company', key: 'nav.company', icon: Building2 },
    ],
  },
]

function adminNavClass({ isActive, collapsed }: { isActive: boolean; collapsed: boolean }) {
  return cn(
    'flex h-[36px] items-center rounded-[8px] text-[14px] font-semibold leading-[20px] tracking-[-0.01em] text-neutral-100 hover:bg-neutral-800 hover:text-neutral-100 [&_svg]:size-[18px] [&_svg]:shrink-0 [&_svg]:[stroke-width:1.75]',
    collapsed ? 'justify-center px-0' : 'gap-2 px-[8px]',
    isActive && 'bg-neutral-800 text-white',
  )
}

export function AdminShell() {
  const { user, status, token } = useAuth()
  const location = useLocation()
  const mainRef = useRef<HTMLElement>(null)
  useScrollRestoration(mainRef, location.pathname, useNavigationType())
  const { t } = useI18n()
  const { collapsed, toggle } = useSidebarCollapsed()
  const [requestCount, setRequestCount] = useState(0)

  useEffect(() => {
    if (!token) return
    fetchConnectionRequestsCount(token)
      .then((r) => setRequestCount(r.count))
      .catch(() => setRequestCount(0))
    const id = window.setInterval(() => {
      fetchConnectionRequestsCount(token)
        .then((r) => setRequestCount(r.count))
        .catch(() => undefined)
    }, 60_000)
    return () => window.clearInterval(id)
  }, [token])

  if (status === 'loading') return <ShellSkeleton />
  if (!isPlatformUser(user)) {
    return <Navigate to="/login" replace />
  }

  return (
    <div data-app="admin">
      <ShellFrame
        collapsed={collapsed}
        sidebar={
          <>
            <SidebarBrand collapsed={collapsed} onToggle={toggle} label="Admin" />
            <div className="relative min-h-0 flex-1">
              <nav
                className="absolute inset-0 flex flex-col gap-[2px] overflow-x-hidden overflow-y-auto pb-1"
                aria-label={t('nav.platform')}
              >
                <NavLink
                  to="/"
                  end
                  title={t('nav.platform')}
                  className={({ isActive }) => adminNavClass({ isActive, collapsed })}
                >
                  <LayoutDashboard />
                  {collapsed ? (
                    <span className="sr-only">{t('nav.platform')}</span>
                  ) : (
                    <span className={sidebarFadeClass(false)}>{t('nav.platform')}</span>
                  )}
                </NavLink>

                {NAV_GROUPS.map((group) => (
                  <div key={group.id} className="mt-2 flex flex-col gap-[2px]">
                    {!collapsed ? (
                      <p className="px-[8px] pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
                        {t(group.labelKey)}
                      </p>
                    ) : null}
                    {group.items.map((item) => (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.end}
                        title={t(item.key)}
                        className={({ isActive }) => adminNavClass({ isActive, collapsed })}
                      >
                        <item.icon />
                        {collapsed ? (
                          <span className="sr-only">{t(item.key)}</span>
                        ) : (
                          <span
                            className={cn(
                              sidebarFadeClass(false),
                              'flex min-w-0 flex-1 items-center gap-2',
                            )}
                          >
                            <span className="min-w-0 truncate">{t(item.key)}</span>
                            {item.badge && requestCount > 0 ? (
                              <span className="ms-auto rounded-md bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-neutral-950">
                                {requestCount}
                              </span>
                            ) : null}
                          </span>
                        )}
                      </NavLink>
                    ))}
                  </div>
                ))}
              </nav>
            </div>
            <div className="mt-[8px] flex shrink-0 flex-col gap-[2px]">
              <AdminBugReportButton collapsed={collapsed} />
              <UserMenu variant="sidebar" collapsed={collapsed} />
            </div>
          </>
        }
      >
        <ShellTopbar />
        <main ref={mainRef} className="min-h-0 flex-1 overflow-auto p-5">
          <MotionPage routeKey={location.pathname}>
            <Outlet />
          </MotionPage>
        </main>
      </ShellFrame>
    </div>
  )
}
