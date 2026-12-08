import { useState, type CSSProperties } from 'react'

import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { ShellFrame, readDeviceSidebarCollapsed } from '@/components/layout/shell-frame'
import { RouteSkeleton } from '@/components/skeletons/route-skeletons'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { WORKSPACE_SWITCH_BOOT_ID } from '@/lib/workspace-switch-state'
import { stableLogoColor } from '@/lib/workspace-logo-color'

export type WorkspaceBootTarget = {
  tenantId: string
  name: string
  logo?: string | null
}

/** Short label bars of the nav rows (px): varied like the real menu labels. */
const NAV_ROW_WIDTHS = [52, 76, 64, 88, 58, 70, 82, 60, 74, 66]

const rowStyle = (row: number) => ({ ['--row' as string]: row }) as CSSProperties

/**
 * Cold boot + workspace switch: the dark shell with a sidebar skeleton (real logo, search pill,
 * nav rows appearing top → bottom 25 ms apart). On cold boot the main panel already shows the
 * topbar and the page's skeleton frame (never an empty panel); a workspace switch keeps a plain
 * panel under its short overlay. The real page fades in (150 ms) once it is ready.
 */
export function WorkspaceBootSkeleton({
  target,
  className,
  fadingIn = false,
  mode = 'boot',
}: {
  target?: WorkspaceBootTarget | null
  className?: string
  /** 150 ms fade-in when covering the previous workspace UI. */
  fadingIn?: boolean
  /** `switch` announces the target workspace; `boot` is cold load / hard refresh. */
  mode?: 'switch' | 'boot'
}) {
  const { t } = useI18n()
  const collapsed = readDeviceSidebarCollapsed()
  const name = target?.name?.trim() || ''
  const logo = target?.logo ?? null
  const seed = target?.tenantId ?? name
  const label = mode === 'switch' && name ? t('workspace.opening', { name }) : t('workspace.switching')
  // Taking over from the static index.html shell: the rows are already on screen, no second stagger.
  const [row] = useState(() =>
    typeof document !== 'undefined' && document.getElementById(WORKSPACE_SWITCH_BOOT_ID) ? '' : 'boot-row',
  )

  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={label}
      data-testid="workspace-boot-skeleton"
      className={cn('relative h-full min-h-svh w-full bg-surface-0', fadingIn && 'content-reveal', className)}
    >
      <ShellFrame
        collapsed={collapsed}
        sidebar={
          <div className={cn('boot-shell skeleton-on-dark flex h-full min-h-0 flex-col', collapsed && 'items-center')} aria-hidden>
            <div className={cn('mb-[8px] flex h-12 shrink-0 items-center', collapsed ? 'justify-center' : 'px-[8px]')}>
              {collapsed ? (
                <AfterLeadLogo markOnly onDark className="h-[20px] w-auto" />
              ) : (
                <AfterLeadLogo onDark className="h-[18px] w-[151px] max-w-none" />
              )}
            </div>
            <div className={cn(row, 'mb-1 shrink-0', !collapsed && 'px-1')} style={rowStyle(0)}>
              {collapsed ? (
                <div className="flex size-[40px] items-center justify-center">
                  <span className="skeleton-bar block size-4 rounded-[5px]" />
                </div>
              ) : (
                <div className="flex h-[36px] items-center gap-2 rounded-[13px] bg-white/[0.12] px-2.5">
                  <span className="skeleton-bar block size-4 rounded-[5px]" />
                  <span className="skeleton-bar block h-2 w-16 rounded-full" />
                </div>
              )}
            </div>
            <div className={cn('flex flex-col pt-1', collapsed ? 'gap-1' : 'gap-[2px]')}>
              {NAV_ROW_WIDTHS.map((width, i) =>
                collapsed ? (
                  <div key={i} className={cn(row, 'flex size-[40px] items-center justify-center')} style={rowStyle(i + 1)}>
                    <span className="skeleton-bar block size-4 rounded-[5px]" />
                  </div>
                ) : (
                  <div key={i} className={cn(row, 'flex h-[30px] items-center gap-[8px] px-[8px]')} style={rowStyle(i + 1)}>
                    <span className="skeleton-bar block size-4 shrink-0 rounded-[5px]" />
                    <span className="skeleton-bar block h-2 rounded-full" style={{ width }} />
                  </div>
                ),
              )}
            </div>
            <div
              className={cn(
                row,
                'mt-auto flex h-[36px] items-center gap-[8px] rounded-[12px]',
                collapsed ? 'mx-auto size-[36px] justify-center' : 'ps-[6px] pe-[8px]',
              )}
              style={rowStyle(NAV_ROW_WIDTHS.length + 1)}
            >
              {target ? (
                <TargetMark name={name || '?'} logo={logo} seed={seed} />
              ) : (
                <span className="skeleton-bar block size-[22px] shrink-0 rounded-[6px]" />
              )}
              {collapsed ? null : name ? (
                <p className="min-w-0 flex-1 truncate text-body-sm font-medium leading-[14px] text-sidebar-foreground">
                  {name}
                </p>
              ) : (
                <span className="skeleton-bar block h-2 w-24 rounded-full" />
              )}
            </div>
          </div>
        }
      >
        {mode === 'boot' && typeof window !== 'undefined' ? (
          <>
            <div
              aria-hidden
              className="flex h-12 shrink-0 items-center gap-3 border-b border-surface-border-subtle bg-surface-1 px-4"
            >
              <span className="skeleton-bar block size-4 rounded-sm" />
              <span className="skeleton-bar block h-2 w-24 rounded-full" />
            </div>
            <div className="relative min-h-0 flex-1 overflow-hidden">
              <RouteSkeleton pathname={window.location.pathname} search={window.location.search} />
            </div>
          </>
        ) : (
          <div className="min-h-0 flex-1" />
        )}
      </ShellFrame>
    </div>
  )
}

function TargetMark({ name, logo, seed }: { name: string; logo: string | null; seed: string }) {
  if (logo) {
    return (
      <img
        src={logo}
        alt=""
        width={28}
        height={28}
        className="size-[22px] shrink-0 rounded-[6px] object-cover"
      />
    )
  }
  const initial = name.trim().slice(0, 1).toUpperCase() || '?'
  return (
    <span
      aria-hidden
      className="inline-flex size-[22px] shrink-0 items-center justify-center rounded-[6px] text-body-xs text-white"
      style={{ backgroundColor: stableLogoColor(seed, 32) }}
    >
      {initial}
    </span>
  )
}
