import { useQuery } from '@tanstack/react-query'
import { useLocation } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import {
  bannerFingerprint,
  isBannerSnoozed,
  useBannerSnoozeVersion,
} from '@/lib/banner-snooze'
import { pollWhileApiUp } from '@/lib/api-reachability'
import { queryKeys } from '@/lib/query-keys'
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'
import { fetchOverdueHandouts, type OverdueHandout } from '@/lib/wms-handout-api'

export const OVERDUE_ALERT_KEY = 'overdue-handouts'
export const HANDOUTS_EMBALLAGE_PATH = '/app/wms/preparation?tab=emballage'

/** Full banner on Accueil (« À traiter ») and Préparation; pill elsewhere. */
export function useOverdueFullSurface(): boolean {
  const { pathname } = useLocation()
  return (
    pathname === '/app' ||
    pathname === '/app/' ||
    pathname.startsWith('/app/wms/preparation')
  )
}

export function useOverdueHandouts(warehouseId: string | null = null) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const { pathname } = useLocation()
  const { loaded, can } = useMyAccess(token)
  const snoozeVersion = useBannerSnoozeVersion()
  const allowed = loaded && (can('warehouse.prep.view') || can('inventory.view'))
  // Accueil banner + Préparation / Expédition only — never poll on Commandes.
  const onOverdueSurface =
    pathname === '/app' ||
    pathname === '/app/' ||
    pathname.startsWith('/app/wms/preparation') ||
    pathname.startsWith('/app/wms/pack') ||
    pathname.startsWith('/app/orders/expedition')
  const q = useQuery({
    queryKey: scope
      ? queryKeys.orders.wmsHandouts(scope, 'overdue', warehouseId ?? 'all')
      : ['orders', 'handouts', 'overdue', 'off'],
    queryFn: () => fetchOverdueHandouts(token!, warehouseId),
    enabled: Boolean(token && scope && allowed && onOverdueSurface),
    staleTime: 60_000,
    refetchInterval: onOverdueSurface ? pollWhileApiUp(60_000) : false,
    refetchIntervalInBackground: false,
    retry: false,
  })
  const items: OverdueHandout[] = q.data?.items ?? []
  const fingerprint = bannerFingerprint(items.map((h) => h.handoutId))
  // snoozeVersion forces recompute after dismiss
  const snoozed = snoozeVersion >= 0 && isBannerSnoozed(OVERDUE_ALERT_KEY, fingerprint)
  return {
    allowed,
    items,
    fingerprint,
    snoozed,
    visible: allowed && items.length > 0 && !snoozed,
    isPending: q.isPending,
  }
}
