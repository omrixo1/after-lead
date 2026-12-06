import type { ReactNode } from 'react'
import { Skeleton } from '@afterlead/ui'

import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { ShellFrame, readDeviceSidebarCollapsed } from '@/components/layout/shell-frame'
import { HomePageSkeleton } from '@/components/skeletons/page-skeletons'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { stableLogoColor } from '@/lib/workspace-logo-color'

export type WorkspaceBootTarget = {
  tenantId: string
  name: string
  logo?: string | null
}

/**
 * Full-app skeleton used for workspace switch + cold boot.
 * Matches docs/design/workspace-switch-skeleton.html: target workspace chip
 * immediately, nav lines, topbar, destination page grid, orange progress bar.
 */
export function WorkspaceBootSkeleton({
  target,
  page,
  className,
  fadingIn = false,
  mode = 'boot',
}: {
  target?: WorkspaceBootTarget | null
  /** Destination page skeleton — Accueil by default (switch lands on /app). */
  page?: ReactNode
  className?: string
  /** 150 ms fade-in when covering the previous workspace UI. */
  fadingIn?: boolean
  /** `switch` shows « Ouverture… »; `boot` is cold load / hard refresh. */
  mode?: 'switch' | 'boot'
}) {
  const { t } = useI18n()
  const collapsed = readDeviceSidebarCollapsed()
  const name = target?.name?.trim() || t('workspace.switching')
  const logo = target?.logo ?? null
  const seed = target?.tenantId ?? name
  const subline = mode === 'switch' ? t('workspace.openingShort') : t('workspace.switching')

  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={target ? t('workspace.opening', { name }) : t('workspace.switching')}
      className={cn(
        'relative h-full min-h-svh w-full bg-surface-0',
        fadingIn && 'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150',
        className,
      )}
    >
      <WorkspaceBootMotionStyles />
      <WorkspaceProgressBar />
      <ShellFrame
        collapsed={collapsed}
        sidebar={
          collapsed ? (
            <div className="flex h-full flex-col items-center gap-2" aria-hidden>
              <AfterLeadLogo markOnly className="mb-1 mt-1 h-4" />
              <Skeleton className="size-10 rounded-[10px] bg-white/10" />
              {Array.from({ length: 7 }).map((_, i) => (
                <Skeleton key={i} className="size-10 rounded-[10px] bg-white/10" />
              ))}
              <div className="mt-auto flex flex-col items-center gap-1">
                <div className="flex size-10 items-center justify-center">
                  <TargetMark name={name} logo={logo} seed={seed} />
                </div>
                <Skeleton className="size-7 rounded-[8px] bg-white/10" />
              </div>
            </div>
          ) : (
            <div className="flex h-full flex-col gap-2.5" aria-hidden>
              <div className="flex h-7 items-center px-1">
                <AfterLeadLogo onDark className="h-4" />
              </div>
              <Skeleton className="h-8 w-full rounded-lg bg-white/10" />
              <nav className="flex flex-col gap-0.5">
                {[70, 96, 110, 80, 74, 86, 72, 84, 76, 70, 64].map((w, i) => (
                  <div
                    key={i}
                    className={cn('flex items-center gap-2.5 px-2 py-1.5', i === 2 || i === 3 || i === 5 || i === 6 || i === 8 ? 'ps-8' : '')}
                  >
                    {i === 2 || i === 3 || i === 5 || i === 6 || i === 8 ? null : (
                      <Skeleton className="size-4 shrink-0 rounded-md bg-white/15" />
                    )}
                    <Skeleton className="h-2.5 rounded-md bg-white/15" style={{ width: w }} />
                  </div>
                ))}
              </nav>
              {/* Store + account block lives at the bottom of the sidebar. */}
              <div className="mt-auto flex items-center gap-1">
                <div className="flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-[13px] px-2">
                  <TargetMark name={name} logo={logo} seed={seed} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body-md font-medium text-[#fcfcfc]">{name}</p>
                    <p className="truncate text-body-sm text-[#a6a6a6]">{subline}</p>
                  </div>
                  <span className="workspace-boot-spin size-3.5 shrink-0 rounded-full border-2 border-white/20 border-t-brand-orange" aria-hidden />
                </div>
                <Skeleton className="size-7 shrink-0 rounded-[8px] bg-white/10" />
              </div>
            </div>
          )
        }
      >
        <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-surface-border px-5" aria-hidden>
          <Skeleton className="h-3.5 w-[120px]" />
          <span className="flex-1" />
          <Skeleton className="h-7 w-[120px] rounded-md" />
          <Skeleton className="h-7 w-[90px] rounded-md" />
          <Skeleton className="h-7 w-[46px] rounded-md" />
        </div>
        <div
          className={cn(
            'min-h-0 flex-1 overflow-auto p-4 md:p-5',
            'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-150',
          )}
        >
          {page ?? <HomePageSkeleton />}
        </div>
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
        className="size-7 shrink-0 rounded-[8px] object-cover"
      />
    )
  }
  const initial = name.trim().slice(0, 1).toUpperCase() || '?'
  return (
    <span
      aria-hidden
      className="inline-flex size-7 shrink-0 items-center justify-center rounded-[8px] text-body-sm text-white"
      style={{ backgroundColor: stableLogoColor(seed, 32) }}
    >
      {initial}
    </span>
  )
}

function WorkspaceBootMotionStyles() {
  return (
    <style>{`
      @keyframes workspace-progress {
        0% { transform: scaleX(0); opacity: 1; }
        10% { transform: scaleX(0.35); }
        55% { transform: scaleX(0.78); }
        70% { transform: scaleX(1); opacity: 1; }
        78%, 100% { transform: scaleX(1); opacity: 0; }
      }
      @keyframes workspace-boot-spin {
        to { transform: rotate(360deg); }
      }
      .workspace-progress-bar {
        transform-origin: left;
        animation: workspace-progress 4s cubic-bezier(0.2, 0.7, 0.2, 1) infinite;
      }
      .workspace-boot-spin {
        animation: workspace-boot-spin 0.8s linear infinite;
      }
      @media (prefers-reduced-motion: reduce) {
        .workspace-progress-bar {
          animation: none;
          transform: scaleX(0.6);
          opacity: 1;
        }
        .workspace-boot-spin { animation: none; }
      }
      [data-motion='reduced'] .workspace-progress-bar {
        animation: none !important;
        transform: scaleX(0.6);
        opacity: 1;
      }
      [data-motion='reduced'] .workspace-boot-spin {
        animation: none !important;
      }
    `}</style>
  )
}

/** Thin brand-orange NProgress-style bar at the very top. */
export function WorkspaceProgressBar({ className }: { className?: string } = {}) {
  return (
    <div
      className={cn(
        'pointer-events-none absolute inset-x-0 top-0 z-[5] h-0.5 origin-left overflow-hidden',
        className,
      )}
      aria-hidden
    >
      <div className="workspace-progress-bar h-full w-full bg-gradient-to-r from-brand-orange to-[#ff9a6b] shadow-[0_0_10px_var(--brand-orange)]" />
    </div>
  )
}
