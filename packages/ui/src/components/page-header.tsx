import { Fragment, type ReactNode } from 'react'
import { ChevronRight, MoreHorizontal } from 'lucide-react'

import { cn } from '../cn'

import { HelpTooltip } from './help-tooltip'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from './menu'
import { useUiStrings } from './ui-strings'

/**
 * En-tête de page universel : fil d’Ariane optionnel, titre 22px/600 avec (?) d’aide,
 * puis à droite : actions secondaires, menu « … » (moreActions), action primaire en dernier.
 */
function PageHeader({
  title,
  breadcrumb,
  help,
  meta,
  actions,
  secondaryActions,
  moreActions,
  primaryAction,
  className,
}: {
  title: ReactNode
  /** Parent pages, outermost first (links supplied by the app); the current page is the title. */
  breadcrumb?: ReactNode[]
  /** Page explanation, shown in a (?) tooltip instead of a paragraph. */
  help?: string
  /** Small inline status next to the title (badge, count, « updated 2 min ago »). */
  meta?: ReactNode
  /** @deprecated Free-form actions slot; prefer secondaryActions / moreActions / primaryAction. */
  actions?: ReactNode
  secondaryActions?: ReactNode
  /** DropdownMenuItem elements rendered in the « … » menu. */
  moreActions?: ReactNode
  primaryAction?: ReactNode
  /** Conservé pour compat appelants — non affiché. */
  subtitle?: string
  className?: string
}) {
  const strings = useUiStrings()
  const hasActions = actions || secondaryActions || moreActions || primaryAction
  return (
    <div className={cn('mb-5 flex flex-wrap items-start justify-between gap-3', className)}>
      <div className="min-w-0">
        {breadcrumb?.length ? (
          <nav aria-label={strings.breadcrumb} className="mb-1">
            <ol className="flex flex-wrap items-center gap-1 text-[12px] leading-4 text-neutral-500 dark:text-neutral-400">
              {breadcrumb.map((crumb, index) => (
                <Fragment key={index}>
                  <li className="min-w-0 truncate [&_a:hover]:text-neutral-800 dark:[&_a:hover]:text-neutral-100">
                    {crumb}
                  </li>
                  <li aria-hidden className="text-neutral-300 dark:text-neutral-600">
                    <ChevronRight className="size-3 rtl:rotate-180" />
                  </li>
                </Fragment>
              ))}
            </ol>
          </nav>
        ) : null}
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <h1 className="text-[22px] font-semibold leading-7 text-neutral-900 dark:text-neutral-50">
            {title}
          </h1>
          {help ? <HelpTooltip text={help} side="bottom" /> : null}
          {meta ? <div className="flex items-center gap-2 text-[13px] text-neutral-500 dark:text-neutral-400">{meta}</div> : null}
        </div>
      </div>
      {hasActions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
          {secondaryActions}
          {moreActions ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={strings.moreActions}
                  className="inline-flex size-9 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-600 transition-colors hover:bg-neutral-50 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 dark:border-white/10 dark:bg-white/[0.03] dark:text-neutral-300 dark:hover:bg-white/[0.06] dark:hover:text-neutral-50"
                >
                  <MoreHorizontal className="size-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">{moreActions}</DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          {primaryAction}
        </div>
      ) : null}
    </div>
  )
}

export { PageHeader }
