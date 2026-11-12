import type { ComponentType, ReactNode } from 'react'

import { cn } from '../cn'

/**
 * État vide universel : icône dans un halo, titre, description,
 * action suivante claire (un seul bouton primaire).
 * `compact` : une ligne discrète pour une section entière à zéro (cartes, KPI, graphiques).
 */
function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  size = 'default',
  className,
}: {
  icon: ComponentType<{ className?: string; strokeWidth?: number }>
  title: string
  description?: string
  action?: ReactNode
  size?: 'default' | 'compact'
  className?: string
}) {
  if (size === 'compact') {
    return (
      <div
        className={cn(
          'flex items-center justify-center gap-3 rounded-xl border border-dashed border-neutral-200 px-4 py-4 text-start dark:border-white/10',
          className,
        )}
      >
        <Icon className="size-5 shrink-0 text-neutral-400 dark:text-neutral-500" strokeWidth={1.5} />
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-neutral-700 dark:text-neutral-200">{title}</p>
          {description ? (
            <p className="text-[12px] leading-[18px] text-neutral-500 dark:text-neutral-400">{description}</p>
          ) : null}
        </div>
        {action ? <div className="ms-auto shrink-0">{action}</div> : null}
      </div>
    )
  }
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center px-6 py-12 text-center',
        className,
      )}
    >
      <span className="mb-4 flex size-14 items-center justify-center rounded-full bg-neutral-100 text-neutral-400 al-empty-in dark:bg-white/[0.06] dark:text-neutral-500">
        <Icon className="size-7" strokeWidth={1.5} />
      </span>
      <p className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">{title}</p>
      {description ? (
        <p className="mt-1 max-w-sm text-[13px] leading-5 text-neutral-500 dark:text-neutral-400">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-5 al-pulse-once">{action}</div> : null}
    </div>
  )
}

export { EmptyState }
