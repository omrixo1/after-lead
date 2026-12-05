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
 'flex items-center justify-center gap-3 rounded-xl border border-dashed border-default px-4 py-4 text-start border-default',
 className,
 )}
 >
 <Icon className="size-5 shrink-0 text-ink-disabled text-ink-secondary" strokeWidth={1.5} />
 <div className="min-w-0">
 <p className="text-heading-md text-ink text-ink-disabled">{title}</p>
 {description ? (
 <p className="text-body-sm text-ink-secondary text-ink-disabled">{description}</p>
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
 <span className="mb-4 flex size-14 items-center justify-center rounded-full bg-fill text-ink-disabled al-empty-in bg-surface/[0.06] text-ink-secondary">
 <Icon className="size-7" strokeWidth={1.5} />
 </span>
 <p className="text-display-sm text-ink text-ink-disabled">{title}</p>
 {description ? (
 <p className="text-body-md mt-1 max-w-sm text-ink-secondary text-ink-disabled">
 {description}
 </p>
 ) : null}
 {action ? <div className="mt-5 al-pulse-once">{action}</div> : null}
 </div>
 )
}

export { EmptyState }
