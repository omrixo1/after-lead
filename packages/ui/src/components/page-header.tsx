import type { ReactNode } from 'react'

import { cn } from '../cn'

/**
 * En-tête de page universel : titre 22px/600,
 * actions alignées à droite — l’action primaire se place en dernier.
 */
function PageHeader({
  title,
  actions,
  className,
}: {
  title: string
  /** Conservé pour compat appelants — non affiché. */
  subtitle?: string
  actions?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('mb-5 flex flex-wrap items-start justify-between gap-3', className)}>
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold leading-7 text-neutral-900 dark:text-neutral-50">
          {title}
        </h1>
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  )
}

export { PageHeader }
