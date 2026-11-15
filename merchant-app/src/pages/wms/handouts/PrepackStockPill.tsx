import { Link } from 'react-router-dom'
import { PackageCheck } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { useI18n } from '@/lib/i18n'
import { useQueryScope } from '@/lib/use-query-scope'

import { usePrepackStock } from './handout-queries'

/** Stock page: pre-packed parcels have their own count, next to the unit stock. */
export function PrepackStockPill({ warehouseId, linkable }: { warehouseId: string | null; linkable: boolean }) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const { t } = useI18n()
  const settingsQ = useInventorySettingsQuery(token, scope)
  const q = usePrepackStock(warehouseId, settingsQ.data?.wmsEnabled === true)
  const items = q.data?.items ?? []
  const parcels = items.reduce((n, i) => n + i.parcels, 0)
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
    'inline-flex items-center gap-1 rounded-md bg-violet-100 px-1.5 py-0.5 text-xs font-semibold text-violet-900 dark:bg-violet-950/50 dark:text-violet-200'
  return linkable ? (
    <Link to="/app/wms/dotations?tab=parcels" className={`${cls} hover:underline`}>
      {body}
    </Link>
  ) : (
    <span className={cls}>{body}</span>
  )
}
