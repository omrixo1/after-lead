import { Fragment, useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'

import { usePageLocationDetailValue } from '@/components/layout/page-location-detail'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { adminCrumbLabel, adminTopBarTrail } from '@/lib/nav-config'
import { cn } from '@/lib/utils'

function useDetailBackShortcut(enabled: boolean, backTo: string | null) {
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

export function ShellLocation({ className }: { className?: string }) {
  const { t } = useI18n()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const detail = usePageLocationDetailValue()
  const trail = adminTopBarTrail(pathname, search, detail)
  const Icon = trail.icon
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
          className="flex size-7 shrink-0 items-center justify-center rounded-md text-[#616161] transition-colors hover:bg-neutral-100 hover:text-[#303030] dark:hover:bg-white/10 dark:hover:text-white"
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
        <Icon className="size-4 shrink-0 text-[#616161]" aria-hidden />
      )}
      <ol className="flex min-w-0 items-center gap-1.5">
        {trail.crumbs.map((crumb, index) => {
          const last = index === trail.crumbs.length - 1
          const label = adminCrumbLabel(crumb, (key) => t(key as MessageKey))
          return (
            <Fragment key={`${crumb.id}-${index}`}>
              {index > 0 ? (
                <li aria-hidden>
                  <ChevronRight className="size-3.5 text-[#8a8a8a] rtl:rotate-180" />
                </li>
              ) : null}
              <li
                className={cn(
                  'min-w-0 truncate',
                  last
                    ? 'text-[14px] leading-[20px] font-[650] text-[#303030] dark:text-white'
                    : 'text-[13px] text-[#616161]',
                )}
              >
                {last || !crumb.to ? (
                  <span aria-current={last ? 'page' : undefined}>{label}</span>
                ) : (
                  <Link to={crumb.to} className="transition-colors hover:text-[#303030] dark:hover:text-white">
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
