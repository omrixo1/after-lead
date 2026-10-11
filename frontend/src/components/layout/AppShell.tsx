import { Outlet } from 'react-router-dom'

import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { LanguageMenu } from '@/components/layout/language-menu'
import { ThemeToggle } from '@/components/layout/theme-toggle'
import { UserMenu } from '@/components/layout/user-menu'
import { academyCanvas, academyShell } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

export function AppShell() {
  return (
    <div className={cn(academyShell, academyCanvas, 'min-h-svh')}>
      <aside className="fixed inset-y-0 left-0 flex w-56 flex-col border-r border-border bg-card">
        <div className="flex h-14 items-center px-4">
          <AfterLeadLogo />
        </div>
        <nav className="flex-1 px-3 py-2" aria-label="Navigation" />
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
