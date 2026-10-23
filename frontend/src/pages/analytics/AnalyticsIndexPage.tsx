import { Link } from 'react-router-dom'
import {
  BarChart3,
  Boxes,
  Headset,
  MapPinned,
  Timer,
  Truck,
  Users,
  UserRound,
} from 'lucide-react'

import { ANALYTICS_REPORTS } from '@/lib/analytics-api'
import { useI18n, type MessageKey } from '@/lib/i18n'

const ICONS = {
  orders: BarChart3,
  products: Boxes,
  agents: UserRound,
  teams: Users,
  confirmations: Headset,
  presence: Timer,
  delivery: Truck,
} as const

export function AnalyticsIndexPage() {
  const { t } = useI18n()
  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 py-6 md:px-6">
      <div className="mb-6">
        <h1 className="text-[22px] font-semibold tracking-tight">{t('analytics.title')}</h1>
        <p className="mt-1 text-[14px] text-neutral-500">{t('analytics.subtitle')}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {ANALYTICS_REPORTS.map((r) => {
          const Icon = ICONS[r.id] ?? MapPinned
          return (
            <Link
              key={r.id}
              to={`/app/analytics/${r.path}`}
              className="group flex flex-col rounded-2xl border border-neutral-200 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900 dark:shadow-none"
            >
              <span className="mb-3 flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="size-5" />
              </span>
              <h2 className="text-[15px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-50">
                {t(r.titleKey as MessageKey)}
              </h2>
              <p className="mt-1.5 line-clamp-2 text-[13px] leading-5 text-neutral-500">
                {t(r.descKey as MessageKey)}
              </p>
              <span className="mt-4 text-[12px] font-medium text-primary opacity-80 group-hover:opacity-100">
                {t('analytics.open')} →
              </span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
