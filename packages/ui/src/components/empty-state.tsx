import type { ComponentType, ReactNode } from 'react'

import { cn } from '../cn'

/**
 * État vide universel : icône dans un halo, titre, description,
 * action suivante claire (un seul bouton primaire).
 */
function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: ComponentType<{ className?: string; strokeWidth?: number }>
  title: string
  description?: string
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center px-6 py-12 text-center',
        className,
      )}
    >
      <span className="mb-4 flex size-14 items-center justify-center rounded-full bg-neutral-100 text-neutral-400 motion-safe:animate-[al-pulse-once_400ms_ease-out] dark:bg-white/[0.06] dark:text-neutral-500">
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
