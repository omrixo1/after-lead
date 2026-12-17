import type { ComponentType, ReactNode } from 'react'
import { CalendarClock } from 'lucide-react'
import { EmptyState, SkeletonBar, SkeletonTable, StatusBadge, skeletonRootClass } from '@afterlead/ui'

import { HR_USE_MOCK } from '@/lib/hr-features'
import { hrPayRegimeKey } from '@/lib/hr-format'
import type { HrPayRegime } from '@/lib/hr-types'
import { useI18n } from '@/lib/i18n'
import { PAGE_GUTTER_X } from '@/lib/page-layout'
import { cn } from '@/lib/utils'

export function HrPageSkeleton() {
  return (
    <div
      aria-busy="true"
      className={cn(skeletonRootClass, 'flex h-full min-h-0 flex-1 flex-col bg-surface-1')}
    >
      <div className={cn('shrink-0 space-y-3', PAGE_GUTTER_X, 'pt-4')}>
        <div data-skeleton-block="header" className="space-y-1">
          <SkeletonBar width="28%" className="!h-6" />
          <SkeletonBar width="48%" className="!h-3" />
        </div>
        <div data-skeleton-block="kpi" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl border border-surface-border bg-surface-2 p-3"
            >
              <SkeletonBar width="55%" className="!h-3" />
              <SkeletonBar width="40%" className="mt-3 !h-6" />
            </div>
          ))}
        </div>
        <div data-skeleton-block="tabs">
          <SkeletonBar width="60%" className="!h-8" />
        </div>
      </div>
      <div className={cn('min-h-0 flex-1 pt-4', PAGE_GUTTER_X)}>
        <div
          data-skeleton-block="table"
          className="rounded-xl border border-surface-border-subtle bg-card p-3"
        >
          <SkeletonTable rows={8} columns={6} />
        </div>
      </div>
    </div>
  )
}

export function HrMockBanner() {
  const { t } = useI18n()
  if (!HR_USE_MOCK) return null
  return (
    <div
      className={cn(
        'shrink-0 border-b border-amber-200/80 bg-amber-50 px-4 py-2 text-body-sm text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/40 dark:text-amber-100',
        PAGE_GUTTER_X,
      )}
    >
      {t('hr.mockBanner')}
    </div>
  )
}

export function HrPageChrome({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-surface-1">
      <HrMockBanner />
      <div className={cn('shrink-0 space-y-1 pb-3 pt-4', PAGE_GUTTER_X)}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-heading-lg text-content">{title}</h1>
            {subtitle ? (
              <p className="mt-0.5 text-body-sm text-content-secondary">{subtitle}</p>
            ) : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      </div>
      <div className={cn('min-h-0 flex-1 space-y-4 overflow-auto pb-8', PAGE_GUTTER_X)}>
        {children}
      </div>
    </div>
  )
}

export function HrSection({
  title,
  description,
  action,
  children,
  className,
}: {
  title?: string
  description?: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={cn(
        'overflow-hidden rounded-xl border border-surface-border bg-surface-2 shadow-card',
        className,
      )}
    >
      {title || action || description ? (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-100 px-4 py-3.5 dark:border-neutral-800">
          <div className="min-w-0">
            {title ? (
              <h2 className="text-body-md tracking-tight text-neutral-900 dark:text-neutral-50">
                {title}
              </h2>
            ) : null}
            {description ? (
              <p className="mt-0.5 text-body-sm text-neutral-500 dark:text-neutral-400">
                {description}
              </p>
            ) : null}
          </div>
          {action ? <div className="flex flex-wrap items-center gap-2">{action}</div> : null}
        </header>
      ) : null}
      <div className="p-4">{children}</div>
    </section>
  )
}

export function HrPhasePlaceholder({
  phaseLabel,
  title,
  body,
  icon: Icon = CalendarClock,
}: {
  phaseLabel: string
  title: string
  body: string
  icon?: ComponentType<{ className?: string; strokeWidth?: number }>
}) {
  return (
    <div className="rounded-xl border border-dashed border-surface-border bg-surface-2 px-6 py-6 text-center">
      <span className="inline-flex rounded-full bg-neutral-100 px-2.5 py-0.5 text-label-sm font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
        {phaseLabel}
      </span>
      <EmptyState
        icon={Icon}
        title={title}
        description={body}
        className="mt-2 border-0 bg-transparent py-6 shadow-none"
      />
    </div>
  )
}

export function HrField({
  label,
  children,
  className,
}: {
  label: string
  children: ReactNode
  className?: string
}) {
  return (
    <label className={cn('block space-y-1.5', className)}>
      <span className="text-label-sm text-content-secondary">{label}</span>
      {children}
    </label>
  )
}

export function HrStatusPill({
  active,
  activeLabel,
  inactiveLabel,
}: {
  active: boolean
  activeLabel: string
  inactiveLabel: string
}) {
  return (
    <StatusBadge tone={active ? 'success' : 'neutral'} muted={!active}>
      {active ? activeLabel : inactiveLabel}
    </StatusBadge>
  )
}


function payRegimeTone(r: HrPayRegime) {
  switch (r) {
    case 'PRESTATAIRE':
      return 'bg-caution-soft text-caution-strong'
    case 'CIVP':
    case 'STAGE':
      return 'bg-primary/10 text-primary'
    default:
      return 'bg-surface-secondary text-content-secondary'
  }
}

export function HrPayRegimeBadge({ regime }: { regime: HrPayRegime }) {
  const { t } = useI18n()
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center rounded-full px-2 text-label-sm font-medium',
        payRegimeTone(regime),
      )}
    >
      {t(hrPayRegimeKey(regime))}
    </span>
  )
}

export function hrInputClass(extra?: string) {
  return cn(
    'h-9 w-full rounded-lg border border-surface-border bg-surface-1 px-3 text-body-sm text-content outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
    extra,
  )
}
