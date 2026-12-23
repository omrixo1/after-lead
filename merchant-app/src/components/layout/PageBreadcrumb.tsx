import { Fragment } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'

import { useI18n } from '@/lib/i18n'
import { crumbLabel, displayCrumbs, resolveNav } from '@/lib/nav-config'
import { cn } from '@/lib/utils'
import { usePageBreadcrumbDetailValue } from '@/components/layout/page-breadcrumb-detail'

/** Agent queue — title lives in the shell; a « Commandes › Appels… » crumb adds nothing. */
const HIDE_BREADCRUMB = new Set(['/app/orders/confirmation'])

/** Route-fed breadcrumb: section › menu item › tab › detail. Last crumb is the current page. */
export function PageBreadcrumb({ className }: { className?: string }) {
  const { t } = useI18n()
  const { pathname, search } = useLocation()
  const detail = usePageBreadcrumbDetailValue()
  const crumbs = displayCrumbs(resolveNav(pathname, search, detail), t)
  if (crumbs.length === 0 || HIDE_BREADCRUMB.has(pathname)) return null

  return (
    <nav aria-label={t('uiChrome.kit.breadcrumb')} className={cn('mb-3 px-4 pt-3', className)}>
      <ol className="flex flex-wrap items-center gap-1.5 text-body-sm text-neutral-400">
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1
          const label = crumbLabel(crumb, t)
          return (
            <Fragment key={`${crumb.id}-${index}`}>
              {index > 0 ? (
                <li aria-hidden>
                  <ChevronRight className="size-3.5 rtl:rotate-180" />
                </li>
              ) : null}
              <li className={cn('min-w-0 truncate', last && 'font-medium text-neutral-700 dark:text-neutral-200')}>
                {last || !crumb.to ? (
                  <span aria-current={last ? 'page' : undefined}>{label}</span>
                ) : (
                  <Link to={crumb.to} className="transition-colors hover:text-neutral-700 dark:hover:text-neutral-200">
                    {label}
                  </Link>
                )}
              </li>
            </Fragment>
          )
        })}
      </ol>
    </nav>
  )
}
