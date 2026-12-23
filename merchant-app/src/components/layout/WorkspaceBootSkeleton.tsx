import type { CSSProperties } from 'react'

import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { LogoImg } from '@/components/layout/logo-mark'
import { ShellFrame, readDeviceSidebarCollapsed } from '@/components/layout/shell-frame'
import { RouteSkeleton } from '@/components/skeletons/route-skeletons'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { stableLogoColor } from '@/lib/workspace-logo-color'

export type WorkspaceBootTarget = {
  tenantId: string
  name: string
  logo?: string | null
}

/** Short label bars of the nav rows (px): varied like the real menu labels. */
const NAV_ROW_WIDTHS = [52, 76, 64, 88, 58, 70, 82, 60, 74, 66]

/**
 * Cold boot + workspace switch: dark shell with a **static** sidebar (real logo, solid nav
 * chips — never pulsing) and the page-shaped RouteSkeleton in the main panel.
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
  const settingsBoot =
    typeof window !== 'undefined' && window.location.pathname.startsWith('/app/settings')
  const collapsed = settingsBoot || readDeviceSidebarCollapsed()
  const name = target?.name?.trim() || ''
  const logo = target?.logo ?? null
  const seed = target?.tenantId ?? name
  const label = mode === 'switch' && name ? t('workspace.opening', { name }) : t('workspace.switching')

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
        settingsRail={settingsBoot}
        settingsNavOpen={settingsBoot}
        settingsNav={
          settingsBoot ? (
            <div className="flex h-full w-[240px] flex-col gap-2 bg-surface-1 px-4 py-3" aria-hidden>
              <span className="boot-nav-chip block h-2 w-20" />
              <span className="boot-nav-chip block h-7 w-full rounded-[8px]" />
              <span className="boot-nav-chip mt-1 block h-8 w-full rounded-[8px]" />
              {NAV_ROW_WIDTHS.slice(0, 8).map((width, i) => (
                <span key={i} className="boot-nav-chip block h-2" style={{ width } as CSSProperties} />
              ))}
            </div>
          ) : null
        }
        sidebar={
          <div className={cn('boot-shell flex h-full min-h-0 flex-col', collapsed && 'items-center')} aria-hidden>
            <div className={cn('mb-[8px] flex h-12 shrink-0 items-center', collapsed ? 'justify-center' : 'px-[8px]')}>
              {collapsed ? (
                <AfterLeadLogo markOnly onDark className="h-[20px] w-auto" />
              ) : (
                <AfterLeadLogo onDark className="h-[18px] w-[151px] max-w-none" />
              )}
            </div>
            <div className={cn('mb-1 shrink-0', !collapsed && 'px-1')}>
              {collapsed ? (
                <div className="flex size-[40px] items-center justify-center">
                  <span className="boot-nav-chip block size-4 rounded-[5px]" />
                </div>
              ) : (
                <div className="flex h-[36px] items-center gap-2 rounded-[13px] bg-white/[0.12] px-2.5">
                  <span className="boot-nav-chip block size-4 rounded-[5px]" />
                  <span className="boot-nav-chip block h-2 w-16" />
                </div>
              )}
            </div>
            <div className={cn('flex flex-col pt-1', collapsed ? 'gap-1' : 'gap-[2px]')}>
              {NAV_ROW_WIDTHS.map((width, i) =>
                collapsed ? (
                  <div key={i} className="flex size-[40px] items-center justify-center">
                    <span className="boot-nav-chip block size-4 rounded-[5px]" />
                  </div>
                ) : (
                  <div key={i} className="flex h-[30px] items-center gap-[8px] px-[8px]">
                    <span className="boot-nav-chip block size-4 shrink-0 rounded-[5px]" />
                    <span className="boot-nav-chip block h-2" style={{ width } as CSSProperties} />
                  </div>
                ),
              )}
            </div>
            <div
              className={cn(
                'mt-auto flex h-[36px] items-center gap-[8px] rounded-[12px]',
                collapsed ? 'mx-auto size-[36px] justify-center' : 'ps-[6px] pe-[8px]',
              )}
            >
              {target ? (
                <TargetMark name={name || '?'} logo={logo} seed={seed} />
              ) : (
                <span className="boot-nav-chip block size-[22px] shrink-0 rounded-[6px]" />
              )}
              {collapsed ? null : name ? (
                <p className="min-w-0 flex-1 truncate text-body-sm font-medium leading-[14px] text-sidebar-foreground">
                  {name}
                </p>
              ) : (
                <span className="boot-nav-chip block h-2 w-24" />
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
  const initial = name.trim().slice(0, 1).toUpperCase() || '?'
  const fallback = (
    <span
      aria-hidden
      className="inline-flex size-[22px] shrink-0 items-center justify-center rounded-[6px] text-body-xs text-white"
      style={{ backgroundColor: stableLogoColor(seed, 32) }}
    >
      {initial}
    </span>
  )
  return (
    <LogoImg
      src={logo}
      width={28}
      height={28}
      className="size-[22px] shrink-0 rounded-[6px] object-cover"
      fallback={fallback}
    />
  )
}
