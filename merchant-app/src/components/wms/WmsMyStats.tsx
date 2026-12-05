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
 'inline-flex items-center rounded-full bg-fill px-2 py-0.5 text-body-sm tabular-nums text-ink bg-surface/[0.06] text-ink-disabled',
 q.data.damaged > 0 && 'bg-tone-warning text-tone-warning-fg bg-tone-warning-fg/40 text-tone-warning',
 )}
 >
 {t('wmsTeam.mine.today', { orders, damaged: q.data.damaged })}
 </span>
 )
}
