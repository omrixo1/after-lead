import { Fragment, type ReactNode } from 'react'
import { ChevronRight, MoreHorizontal } from 'lucide-react'

import { cn } from '../cn'

import { IconButton } from './button'
import { HelpTooltip } from './help-tooltip'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from './menu'
import { useUiStrings } from './ui-strings'

/**
 * Page header §9: icon + title left (14px/650); secondary then primary right; 16px padding via page shell.
 */
function PageHeader({
  title,
  icon,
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
  /** Optional 16px icon left of the title (§3 / §9). */
  icon?: ReactNode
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
    <div className={cn('mb-4 flex flex-wrap items-center justify-between gap-3', className)}>
      <div className="min-w-0">
        {breadcrumb?.length ? (
          <nav aria-label={strings.breadcrumb} className="mb-1">
            <ol className="flex flex-wrap items-center gap-1 text-[12px] leading-4 text-[#8a8a8a]">
              {breadcrumb.map((crumb, index) => (
                <Fragment key={index}>
                  <li className="min-w-0 truncate [&_a:hover]:text-[#101010] dark:[&_a:hover]:text-[#f1f1f1]">
                    {crumb}
                  </li>
                  <li aria-hidden className="text-[#dddddd] dark:text-[#3a3a3a]">
                    <ChevronRight className="size-3 rtl:rotate-180" />
                  </li>
                </Fragment>
              ))}
            </ol>
          </nav>
        ) : null}
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          {icon ? (
            <span className="inline-flex size-4 shrink-0 items-center justify-center text-[#4a4a4a] [&_svg]:size-4">
              {icon}
            </span>
          ) : null}
          <h1 className="text-[14px] font-semibold leading-5 text-[#101010] dark:text-[#f1f1f1]">
            {title}
          </h1>
          {help ? <HelpTooltip text={help} side="bottom" /> : null}
          {meta ? (
            <div className="flex items-center gap-2 text-[13px] text-[#4a4a4a] dark:text-[#a8a8a8]">
              {meta}
            </div>
          ) : null}
        </div>
      </div>
      {hasActions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
          {secondaryActions}
          {moreActions ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton
                  variant="secondary"
                  label={strings.moreActions}
                  icon={<MoreHorizontal />}
                />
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
