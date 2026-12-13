import type { ReactNode } from 'react'
import { SkeletonBar, SkeletonTable, skeletonRootClass } from '@afterlead/ui'

import { PAGE_GUTTER_X } from '@/lib/page-layout'
import { cn } from '@/lib/utils'

export function HrPageSkeleton() {
  return (
    <div aria-busy="true" className={cn(skeletonRootClass, 'flex h-full min-h-0 flex-1 flex-col bg-surface-1')}>
      <div className={cn('shrink-0 space-y-2', PAGE_GUTTER_X, 'pt-4')}>
        <SkeletonBar width="28%" className="!h-6" />
        <SkeletonBar width="48%" className="!h-3" />
        <div className="flex gap-4 pt-3">
          <SkeletonBar width={88} className="!h-4" />
          <SkeletonBar width={108} className="!h-4" />
          <SkeletonBar width={72} className="!h-4" />
        </div>
      </div>
      <div className={cn('min-h-0 flex-1 pt-4', PAGE_GUTTER_X)}>
        <div className="rounded-xl border border-surface-border-subtle bg-card p-3">
          <SkeletonTable rows={8} columns={5} />
        </div>
      </div>
    </div>
  )
}

export function HrSection({
  title,
  action,
  children,
  className,
}: {
  title?: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn('rounded-xl border border-surface-border-subtle bg-card', className)}>
      {title || action ? (
        <header className="flex flex-wrap items-center gap-2 border-b border-surface-border-subtle px-4 py-3">
          {title ? <h2 className="text-heading-md text-content">{title}</h2> : null}
          {action ? <div className="ms-auto flex flex-wrap items-center gap-2">{action}</div> : null}
        </header>
      ) : null}
      <div className="p-4">{children}</div>
    </section>
  )
}
