import { Link } from 'react-router-dom'
import { ClipboardList, PackageCheck, ScanLine, Warehouse } from 'lucide-react'

import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const STATIONS: Array<{
  to: string
  labelKey: MessageKey
  descKey: MessageKey
  icon: typeof Warehouse
}> = [
  {
    to: '/app/wms/preparation',
    labelKey: 'nav.wms.preparation',
    descKey: 'home.stations.preparationDesc',
    icon: ScanLine,
  },
  {
    to: '/app/wms/reception',
    labelKey: 'nav.wms.reception',
    descKey: 'home.stations.receptionDesc',
    icon: PackageCheck,
  },
  {
    to: '/app/wms/dotations',
    labelKey: 'nav.wms.handouts',
    descKey: 'home.stations.handoutsDesc',
    icon: ClipboardList,
  },
  {
    to: '/app/products/inventory?tab=comptage',
    labelKey: 'nav.tab.comptage',
    descKey: 'home.stations.countsDesc',
    icon: Warehouse,
  },
]

/** Tablet-first Accueil for warehouse staff: one big button per station. */
export function PackerStationsHome() {
  const { t } = useI18n()
  return (
    <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col gap-4 p-4 sm:p-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight">{t('home.stations.title')}</h1>
        <p className="text-[14px] text-neutral-500">{t('home.stations.subtitle')}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {STATIONS.map((s) => {
          const Icon = s.icon
          return (
            <Link
              key={s.to}
              to={s.to}
              className={cn(
                'flex min-h-[7.5rem] flex-col justify-between rounded-2xl border border-surface-border bg-surface-2 p-5 shadow-card',
                'outline-none transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-primary/40',
              )}
            >
              <span className="flex size-11 items-center justify-center rounded-xl bg-neutral-100 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100">
                <Icon className="size-5" aria-hidden />
              </span>
              <span>
                <span className="block text-[18px] font-semibold tracking-tight">{t(s.labelKey)}</span>
                <span className="mt-1 block text-[13px] text-neutral-500">{t(s.descKey)}</span>
              </span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
