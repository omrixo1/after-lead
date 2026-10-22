import type { ReactNode } from 'react'

import { cn } from '../cn'

/**
 * En-tête de page universel : titre (20 px), sous-titre (13 px),
 * actions alignées à droite — l’action primaire se place en dernier.
 */
function PageHeader({
  title,
  subtitle,
  actions,
  className,
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('mb-5 flex flex-wrap items-start justify-between gap-3', className)}>
      <div className="min-w-0">
        <h1 className="text-[20px] font-semibold leading-7 text-neutral-900 dark:text-neutral-50">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-1 text-[13px] leading-5 text-neutral-600 dark:text-neutral-300">
            {subtitle}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  )
}

export { PageHeader }
