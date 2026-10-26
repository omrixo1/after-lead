import { useEffect, useState } from 'react'
import { NavLink, Navigate, Outlet, useLocation } from 'react-router-dom'

import { MotionPage } from '@afterlead/ui'
import { Button } from '@/components/ui/button'
import {
  Activity,
  Bug,
  Building2,
  Inbox,
  LayoutDashboard,
  Link2,
  ScrollText,
  Shield,
  Sparkles,
  Users,
} from 'lucide-react'

import { isPlatformUser } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { AdminBugReportButton } from '@/components/bug-report/AdminBugReportButton'
import { ShellSkeleton } from '@/components/platform/platform-skeletons'
import { fetchConnectionRequestsCount } from '@/lib/connection-requests-api'
import { cn } from '@/lib/utils'

const NAV = [
  { to: '/', label: 'Tableau de bord', icon: LayoutDashboard, end: true },
  { to: '/merchants', label: 'Marchands', icon: Building2 },
  { to: '/requests', label: 'Demandes', icon: Inbox, badge: true },
  { to: '/bug-reports', label: 'Signalements', icon: Bug },
  { to: '/integrations', label: 'Intégrations', icon: Link2 },
  { to: '/monitoring', label: 'Monitoring', icon: Activity },
  { to: '/admins', label: 'Admins', icon: Users },
  { to: '/ai', label: 'IA', icon: Sparkles },
  { to: '/audit', label: "Journal d'audit", icon: ScrollText },
] as const

export function AdminShell() {
  const { user, status, logout, token } = useAuth()
  const location = useLocation()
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
    <div data-app="admin" className="flex min-h-screen bg-neutral-50 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <aside className="flex w-60 shrink-0 flex-col border-r border-teal-900/20 bg-[#0b3d3a] text-teal-50">
        <div className="border-b border-white/10 px-4 py-4">
          <div className="flex items-center gap-2">
            <Shield className="size-5 text-teal-300" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-300">After Lead Admin</p>
              <p className="truncate text-[12px] text-teal-100/80">{user?.email}</p>
            </div>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 p-2">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={'end' in item ? item.end : false}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors',
                  isActive ? 'bg-teal-500/25 text-white' : 'text-teal-100/85 hover:bg-white/10 hover:text-white',
                )
              }
            >
              <item.icon className="size-4 opacity-90" />
              <span className="flex-1">{item.label}</span>
              {'badge' in item && item.badge && requestCount > 0 ? (
                <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-teal-950">
                  {requestCount}
                </span>
              ) : null}
            </NavLink>
          ))}
        </nav>
        <div className="m-2 flex flex-col gap-0.5">
          <AdminBugReportButton />
          <Button
            variant="ghost"
            onClick={() => logout()}
            className="justify-start px-3 text-left text-teal-100/80 hover:bg-white/10 hover:text-white"
          >
            Déconnexion
          </Button>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 items-center justify-between border-b border-neutral-200 bg-white px-5 dark:border-neutral-800 dark:bg-neutral-900">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-teal-50 px-2 py-0.5 text-[12px] font-semibold text-teal-800 dark:bg-teal-950/50 dark:text-teal-200">
            After Lead Admin
          </span>
        </header>
        <main className="min-h-0 flex-1 overflow-auto p-5">
          <MotionPage routeKey={location.pathname}>
            <Outlet />
          </MotionPage>
        </main>
      </div>
    </div>
  )
}
