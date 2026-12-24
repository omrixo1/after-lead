import { Link } from 'react-router-dom'
import { ClipboardList, PackageCheck, ScanLine, Warehouse } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'

type Station = {
  to: string
  labelKey: MessageKey
  descKey: MessageKey
  icon: typeof Warehouse
}

const CLASSIC_STATIONS: Station[] = [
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

const PARCEL_STATIONS: Station[] = [
  {
    to: '/app/wms/dotations',
    labelKey: 'nav.wms.handouts',
    descKey: 'home.stations.handoutsDesc',
    icon: ClipboardList,
  },
  {
    to: '/app/wms/colis-prets',
    labelKey: 'nav.wms.readyBags',
    descKey: 'home.stations.readyBagsDesc',
    icon: PackageCheck,
  },
  {
    to: '/app/wms/preparation',
    labelKey: 'nav.wms.toLabel',
    descKey: 'home.stations.toLabelDesc',
    icon: ScanLine,
  },
  {
    to: '/app/wms/reception',
    labelKey: 'nav.wms.reception',
    descKey: 'home.stations.receptionDesc',
    icon: PackageCheck,
  },
]

/** Tablet-first Accueil for warehouse staff: one big button per station. */
export function PackerStationsHome() {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const invQ = useInventorySettingsQuery(token, scope)
  const stations = invQ.data?.reservationMode === 'PARCEL_ONLY' ? PARCEL_STATIONS : CLASSIC_STATIONS
  return (
    <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col gap-4 p-4 sm:p-6">
      <div>
        <h1 className="text-page-title tracking-tight">{t('home.stations.title')}</h1>
        <p className="text-page-title text-content-secondary">{t('home.stations.subtitle')}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {stations.map((s) => {
          const Icon = s.icon
          return (
            <Link
              key={s.to}
              to={s.to}
              className={cn(
                'flex min-h-[7.5rem] flex-col justify-between rounded-[20px] border-0 bg-surface-2 p-5 shadow-card',
                'outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-brand-orange/40',
              )}
            >
              <span className="flex size-11 items-center justify-center rounded-xl bg-fill text-content">
                <Icon className="size-5" aria-hidden />
              </span>
              <span>
                <span className="block text-heading-lg tracking-tight text-content">{t(s.labelKey)}</span>
                <span className="mt-1 block text-label text-content-secondary">{t(s.descKey)}</span>
              </span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
