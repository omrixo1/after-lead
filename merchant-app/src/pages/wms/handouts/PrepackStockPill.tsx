import { Link } from 'react-router-dom'
import { PackageCheck } from 'lucide-react'

import { LinkButton } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'

import { usePrepackStock } from './handout-queries'
import { readyParcelCount } from './ready-parcel-count'

/** Stock page: pre-packed parcels have their own count, next to the unit stock. */
export function PrepackStockPill({ warehouseId, linkable }: { warehouseId: string | null; linkable: boolean }) {
  const { t } = useI18n()
  const q = usePrepackStock(warehouseId, true)
  const items = q.data?.items ?? []
  const parcels = readyParcelCount(items)
  const free = items.reduce((n, i) => n + i.free, 0)
  const reserved = items.reduce((n, i) => n + i.reserved, 0)
  if (!parcels) return null
  const body = (
    <>
      <PackageCheck className="size-3.5" />
      {reserved > 0
        ? t('wmsHandout.prepack.stockLinkDetail', { free, reserved })
        : t('wmsHandout.prepack.stockLink', { n: parcels })}
    </>
  )
  const cls =
    'inline-flex h-auto items-center gap-1 rounded-md bg-violet-100 px-1.5 py-0.5 text-xs font-medium text-violet-900 no-underline hover:bg-violet-100 hover:underline dark:bg-violet-950/50 dark:text-violet-200 dark:hover:bg-violet-950/50'
  return linkable ? (
    <LinkButton asChild className={cls}>
      <Link to="/app/wms/preparation?tab=colis-prets">{body}</Link>
    </LinkButton>
  ) : (
    <span className={cls}>{body}</span>
  )
}
