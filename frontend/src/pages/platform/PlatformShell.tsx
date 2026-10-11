import { NavLink, Navigate, Outlet } from 'react-router-dom'

import { hasPlatformPermission, isPlatformUser } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { LanguageMenu } from '@/components/layout/language-menu'
import { ThemeToggle } from '@/components/layout/theme-toggle'
import { UserMenu } from '@/components/layout/user-menu'
import { PageLogoLoader } from '@/components/shared/after-lead-loading'
import { academyCanvas, academyShell } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'block rounded-md px-3 py-2 text-sm',
    isActive ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground hover:bg-muted/60',
  )

export function PlatformShell() {
  const { user, status } = useAuth()
  if (status === 'loading') return <PageLogoLoader variant="screen" />
  if (!isPlatformUser(user)) return <Navigate to="/app" replace />

  const showAdmins = hasPlatformPermission(user, 'USERS_READ')
  const showAudit = hasPlatformPermission(user, 'AUDIT_READ')

  return (
    <div className={cn(academyShell, academyCanvas, 'min-h-svh')}>
      <aside className="fixed inset-y-0 left-0 flex w-56 flex-col border-r border-border bg-card">
        <div className="flex h-14 items-center px-4">
          <AfterLeadLogo />
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3 py-2" aria-label="Plateforme">
          {showAdmins ? (
            <NavLink to="/platform/admins" className={linkClass}>
              Admins
            </NavLink>
          ) : null}
          {showAudit ? (
            <NavLink to="/platform/audit" className={linkClass}>
              Journal
            </NavLink>
          ) : null}
        </nav>
        <div className="border-t border-border p-2">
          <UserMenu variant="sidebar" />
        </div>
      </aside>
      <div className="min-h-svh pl-56">
        <header className="flex h-14 items-center justify-end gap-1 border-b border-border bg-card px-4">
          <LanguageMenu />
          <ThemeToggle />
          <UserMenu variant="topbar" />
        </header>
        <main>
          <Outlet />
        </main>
      </div>
    </div>
  )
}

export function PlatformHomeRedirect() {
  const { user } = useAuth()
  if (hasPlatformPermission(user, 'USERS_READ')) return <Navigate to="/platform/admins" replace />
  if (hasPlatformPermission(user, 'AUDIT_READ')) return <Navigate to="/platform/audit" replace />
  return (
    <section className="mx-auto max-w-lg px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Plateforme</h1>
      <p className="mt-2 text-sm text-muted-foreground">Aucun module ne vous est encore attribué.</p>
    </section>
  )
}
