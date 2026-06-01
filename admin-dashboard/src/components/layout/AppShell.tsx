import { useState } from 'react'
import { Outlet } from 'react-router-dom'

import { AdminSidebarNav } from '@/components/layout/AdminSidebarNav'
import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { OwnerSidebarDesktop } from '@/components/layout/OwnerSidebar'
import { OwnerTopbar } from '@/components/layout/OwnerTopbar'
import { OwnerUserMenu } from '@/components/layout/OwnerUserMenu'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import {
  academyCanvas,
  academyShell,
  erpShellChromeHeaderRowClass,
} from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)

  return (
    <div className={cn(academyShell, academyCanvas, 'flex min-h-svh')}>
      <OwnerSidebarDesktop collapsed={collapsed} />

      <div className="flex min-h-svh min-w-0 flex-1 flex-col">
        <OwnerTopbar
          onOpenMobileNav={() => setMobileOpen(true)}
          onToggleSidebarCollapse={() => setCollapsed((c) => !c)}
          hideDesktopNavSearch={!collapsed}
        />

        <ScrollArea className="min-h-0 flex-1">
          <div className="mx-auto w-full max-w-[var(--erp-content-max-width)] px-4 py-5 sm:px-6 sm:py-6">
            <Outlet />
          </div>
        </ScrollArea>
      </div>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          className={cn(
            academyCanvas,
            'w-[252px] border-r border-slate-200/80 p-0 shadow-xl dark:border-border/70 lg:hidden',
          )}
        >
          <div className="flex h-full flex-col bg-white dark:bg-sidebar">
            <div className={cn(academyCanvas, erpShellChromeHeaderRowClass, 'flex-col items-start gap-1 px-4')}>
              <AfterLeadLogo className="h-4 min-w-0 max-w-full" />
              <p className="truncate text-xs font-medium text-slate-500 dark:text-muted-foreground">Menu</p>
            </div>
            <ScrollArea className="min-h-0 flex-1">
              <AdminSidebarNav collapsed={false} onNavigate={() => setMobileOpen(false)} />
            </ScrollArea>
            <div className="border-t border-slate-200/70 p-3 pt-2 dark:border-border/60">
              <OwnerUserMenu variant="sidebar" collapsed={false} />
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
