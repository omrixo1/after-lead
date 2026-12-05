import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { UserX } from 'lucide-react'

import { canManageTeam } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { fetchWmsUnassignedStaff } from '@/lib/inventory-api'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'

const SHOWN_NAMES = 3

/**
 * Owner/admin notice: WMS staff with no assigned warehouse still reach every warehouse.
 * `inline` renders as a card (settings page) instead of a full-width strip.
 */
export function UnassignedStaffBanner({ inline = false }: { inline?: boolean }) {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const scope = useQueryScope()
  const allowed = canManageTeam(user)
  const query = useQuery({
    queryKey: scope ? queryKeys.wms.unassignedStaff(scope) : ['wms', 'unassignedStaff', 'disabled'],
    queryFn: () => fetchWmsUnassignedStaff(token!),
    enabled: Boolean(token && scope && allowed),
    staleTime: 5 * 60_000,
    retry: false,
  })
  const staff = query.data?.items ?? []
  if (!allowed || staff.length === 0) return null

  const names = staff.slice(0, SHOWN_NAMES).map((s) => s.name?.trim() || s.email)
  const more = staff.length - names.length
  const list = more > 0 ? t('wms.unassigned.listMore', { names: names.join(', '), count: more }) : names.join(', ')

  return (
    <div
      role="status"
      className={cn(
        'flex items-start gap-2.5 bg-amber-500/[0.08] text-sm text-amber-900 dark:text-amber-100',
        inline ? 'rounded-xl border border-amber-500/30 p-3' : 'border-b border-amber-500/20 px-4 py-2',
      )}
    >
      <UserX className="mt-0.5 size-4 shrink-0" />
      <p className="min-w-0 flex-1">
        <span className="font-medium">
          {t(staff.length === 1 ? 'wms.unassigned.titleOne' : 'wms.unassigned.title', { count: staff.length })}
        </span>{' '}
        {t('wms.unassigned.body', { names: list })}
      </p>
      {inline ? null : (
        <Link to="/app/settings/users" className="shrink-0 font-medium underline-offset-2 hover:underline">
          {t('wms.unassigned.action')}
        </Link>
      )}
    </div>
  )
}
