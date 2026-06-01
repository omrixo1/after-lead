import { AdminSidebarNav } from '@/components/layout/AdminSidebarNav'
import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { OwnerUserMenu } from '@/components/layout/OwnerUserMenu'
import {
  academyCanvas,
  erpShellChromeHeaderRowClass,
} from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

type OwnerSidebarProps = {
  className?: string
  collapsed?: boolean
  onNavigate?: () => void
}

export function OwnerSidebar({ className, collapsed = false, onNavigate }: OwnerSidebarProps) {
  return (
    <aside
      className={cn(
        'sticky top-0 z-20 flex h-svh shrink-0 flex-col transition-[width] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none',
        className,
      )}
      style={{
        width: collapsed
          ? 'var(--erp-sidebar-collapsed-width, 48px)'
          : 'var(--erp-sidebar-expanded-width, 240px)',
      }}
    >
      <div className={cn('flex h-full min-h-0 flex-1 flex-col', collapsed ? 'items-stretch' : '')}>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden border-r border-[#E8EAED] bg-white dark:border-border dark:bg-sidebar">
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

          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">
            <AdminSidebarNav collapsed={collapsed} onNavigate={onNavigate} />
          </div>

          <div
            className={cn(
              'shrink-0 border-t border-[#E8EAED] dark:border-border',
              collapsed ? 'flex flex-col items-center gap-2 px-2 py-3' : 'px-2 py-2',
            )}
          >
            {collapsed ? (
              <div className="flex w-full justify-center">
                <OwnerUserMenu variant="topbar" />
              </div>
            ) : (
              <OwnerUserMenu variant="sidebar" collapsed={false} />
            )}
          </div>
        </div>
      </div>
    </aside>
  )
}

export function OwnerSidebarDesktop({ collapsed }: { collapsed: boolean }) {
  return <OwnerSidebar className="hidden lg:flex" collapsed={collapsed} />
}
