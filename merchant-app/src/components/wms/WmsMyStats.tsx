import { useQuery } from '@tanstack/react-query'

import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { fetchWmsTeamMine } from '@/lib/wms-team-api'

/** Station header pill: the worker's own counters for today (pick or pack). */
export function WmsMyStats({ kind }: { kind: 'pick' | 'pack' }) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const { t } = useI18n()
  const q = useQuery({
    queryKey: scope ? queryKeys.orders.wmsTeam(scope, 'mine', {}) : ['orders', 'wmsTeam', 'mine', 'disabled'],
    queryFn: () => fetchWmsTeamMine(token!),
    enabled: Boolean(token && scope),
    staleTime: 30_000,
    retry: false,
  })
  if (!q.data) return null
  const orders = kind === 'pick' ? q.data.ordersPicked : q.data.ordersPacked
  return (
    <span
      data-testid="wms-my-stats"
      className={cn(
        'inline-flex items-center rounded-full bg-neutral-100 px-2 py-0.5 text-[12px] font-medium tabular-nums text-neutral-700 dark:bg-white/[0.06] dark:text-neutral-300',
        q.data.damaged > 0 && 'bg-amber-100 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200',
      )}
    >
      {t('wmsTeam.mine.today', { orders, damaged: q.data.damaged })}
    </span>
  )
}
