import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { PackageX } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { currentAppDateLocale } from '@/lib/date-format'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { fetchOverdueHandouts, type OverdueHandout } from '@/lib/wms-handout-api'

const HANDOUTS_PATH = '/app/wms/preparation?tab=emballage'

/**
 * Dotations still open after their shift (or from a previous day) with units still held by the packer.
 * Nothing is closed automatically: the manager closes them from Préparation › Emballage.
 */
export function OverdueHandoutsBanner({ warehouseId = null, inline = false }: { warehouseId?: string | null; inline?: boolean }) {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const { loaded, can } = useMyAccess(token)
  const allowed = loaded && (can('wms.view') || can('inventory.view'))
  const q = useQuery({
    queryKey: scope
      ? queryKeys.orders.wmsHandouts(scope, 'overdue', warehouseId ?? 'all')
      : ['orders', 'handouts', 'overdue', 'off'],
    queryFn: () => fetchOverdueHandouts(token!, warehouseId),
    enabled: Boolean(token && scope && allowed),
    staleTime: 60_000,
    refetchInterval: false,
    retry: false,
  })
  const items = q.data?.items ?? []
  if (!allowed || !items.length) return null

  return (
    <div
      role="status"
      data-testid="overdue-handouts"
      className={cn(
        'flex items-start gap-2.5 bg-amber-500/[0.08] text-sm text-amber-900 dark:text-amber-100',
        inline ? 'rounded-xl border border-amber-500/30 p-3' : 'border-b border-amber-500/20 px-4 py-2',
      )}
    >
      <PackageX className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{t('wmsHandout.overdue.title')}</p>
        <ul className="mt-0.5 space-y-0.5">
          {items.map((h) => (
            <li key={h.handoutId}>{overdueLine(t, h)}</li>
          ))}
        </ul>
      </div>
      <Link to={HANDOUTS_PATH} className="shrink-0 font-medium underline-offset-2 hover:underline">
        {t('wmsHandout.overdue.open')}
      </Link>
    </div>
  )
}

type Translate = ReturnType<typeof useI18n>['t']

function overdueLine(t: Translate, h: OverdueHandout): string {
  const vars = { name: h.worker.name, n: h.held }
  if (h.daysAgo === 1) return t('wmsHandout.overdue.yesterday', vars)
  if (h.daysAgo > 1) {
    const date = new Date(`${h.date}T00:00:00Z`).toLocaleDateString(currentAppDateLocale(), {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    })
    return t('wmsHandout.overdue.older', { ...vars, date })
  }
  return t('wmsHandout.overdue.shift', { ...vars, end: h.shiftEnd })
}
