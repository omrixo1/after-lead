import { Fragment, useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  House,
  Package,
  Settings,
  ShoppingCart,
  Store,
  Truck,
  Users,
  Wallet,
  Warehouse,
} from 'lucide-react'

import { useI18n } from '@/lib/i18n'
import { crumbLabel, displayTopBarCrumbs, resolveNav, topBarTrail } from '@/lib/nav-config'
import { cn } from '@/lib/utils'
import { usePageLocationDetailValue } from '@/components/layout/page-location-detail'

const SECTION_ICON = {
  home: House,
  calendar: CalendarDays,
  orders: ShoppingCart,
  warehouse: Warehouse,
  shipping: Truck,
  products: Package,
  finance: Wallet,
  hr: Users,
  analytics: BarChart3,
  pos: Store,
  settings: Settings,
  ai: House,
  ui: House,
} as const

export function useDetailBackShortcut(enabled: boolean, backTo: string | null) {
  const navigate = useNavigate()
  useEffect(() => {
    if (!enabled) return
    function onKey(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
      if (event.key !== '[') return
      event.preventDefault()
      if (window.history.length > 1) navigate(-1)
      else if (backTo) navigate(backTo)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [backTo, enabled, navigate])
}

/** Top-bar location: section, section › page, or ‹ section › item. */
export function ShellLocation({
  className,
  titleClassName,
}: {
  className?: string
  titleClassName?: string
}) {
  const { t } = useI18n()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const detail = usePageLocationDetailValue()
  const nav = resolveNav(pathname, search, detail)
  const trail = topBarTrail(pathname, search, detail)
  const crumbs = displayTopBarCrumbs(trail, t)
  const Icon = SECTION_ICON[nav.sectionId as keyof typeof SECTION_ICON] ?? House
  useDetailBackShortcut(trail.detail, trail.backTo)

  return (
    <nav
      aria-label={t('nav.location')}
      data-topbar-location=""
      className={cn('flex min-w-0 items-center gap-2', className)}
    >
      {trail.detail ? (
        <button
          type="button"
          className="flex size-7 shrink-0 items-center justify-center rounded-md text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-white/10 dark:hover:text-neutral-100"
          aria-label={t('nav.back')}
          title={t('nav.back')}
          onClick={() => {
            if (window.history.length > 1) navigate(-1)
            else if (trail.backTo) navigate(trail.backTo)
          }}
        >
          <ChevronLeft className="size-4 rtl:rotate-180" />
        </button>
      ) : (
        <Icon className="size-4 shrink-0 text-neutral-500" />
      )}
      <ol className="flex min-w-0 items-center gap-1.5">
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1
          const label = crumbLabel(crumb, t)
          return (
            <Fragment key={`${crumb.id}-${index}`}>
              {index > 0 ? (
                <li aria-hidden>
                  <ChevronRight className="size-3.5 text-neutral-400 rtl:rotate-180" />
                </li>
              ) : null}
              <li
                className={cn(
                  'min-w-0 truncate',
                  last ? titleClassName ?? 'text-page-title' : 'text-body-sm text-neutral-500',
                )}
              >
                {last || !crumb.to ? (
                  <span aria-current={last ? 'page' : undefined}>{label}</span>
                ) : (
                  <Link
                    to={crumb.to}
                    className="transition-colors hover:text-neutral-800 dark:hover:text-neutral-100"
                  >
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
