import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { pollWhileApiUp } from '@/lib/api-reachability'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import {
  fetchHandout,
  fetchOrdersPrepack,
  fetchPrepackStock,
  fetchPrepackWaiting,
  type HandoutDetail,
} from '@/lib/wms-handout-api'

import { timedPrepFetch } from './prep-timing'

function useOnPrepOrExpedition(): boolean {
  const { pathname } = useLocation()
  return (
    pathname.startsWith('/app/wms/preparation') ||
    pathname.startsWith('/app/wms/pack') ||
    pathname.startsWith('/app/orders/expedition')
  )
}

export function useHandoutDetail(
  id: string | null,
  opts?: { initialData?: HandoutDetail | null; enabled?: boolean },
) {
  const { token } = useAuth()
  const scope = useQueryScope()
  return useQuery({
    queryKey: scope && id ? queryKeys.orders.wmsHandouts(scope, 'detail', id) : ['orders', 'handouts', 'detail', 'off'],
    queryFn: () => timedPrepFetch('detail', () => fetchHandout(token!, id!)),
    enabled: Boolean(token && scope && id && opts?.enabled !== false),
    staleTime: 30_000,
    initialData: opts?.initialData ?? undefined,
  })
}

/** Prefetch handout detail (row hover) so Retour opens warm. */
export function usePrefetchHandout() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  return (id: string) => {
    if (!token || !scope) return
    void qc.prefetchQuery({
      queryKey: queryKeys.orders.wmsHandouts(scope, 'detail', id),
      queryFn: () => timedPrepFetch('detail', () => fetchHandout(token, id)),
      staleTime: 30_000,
    })
  }
}

export function usePrepackStock(warehouseId: string | null, enabled = true) {
  const { token } = useAuth()
  const scope = useQueryScope()
  return useQuery({
    queryKey: scope ? queryKeys.orders.wmsHandouts(scope, 'stock', warehouseId ?? 'all') : ['orders', 'handouts', 'stock', 'off'],
    queryFn: () => fetchPrepackStock(token!, warehouseId),
    enabled: Boolean(enabled && token && scope),
    staleTime: 30_000,
  })
}

/** Confirmed orders waiting for a ready bag (« À emballer »). */
export function usePrepackWaiting(warehouseId: string | null, enabled = true) {
  const { token } = useAuth()
  const scope = useQueryScope()
  return useQuery({
    queryKey: scope ? queryKeys.orders.wmsHandouts(scope, 'waiting', warehouseId ?? 'all') : ['orders', 'handouts', 'waiting', 'off'],
    queryFn: () => timedPrepFetch('waiting', () => fetchPrepackWaiting(token!, warehouseId || undefined)),
    enabled: Boolean(enabled && token && scope && warehouseId),
    staleTime: 15_000,
  })
}

export function useOrderPrepack(orderId: string | null | undefined, enabled = true) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const onPrepOrExpedition = useOnPrepOrExpedition()
  const q = useQuery({
    queryKey: scope && orderId ? queryKeys.orders.wmsHandouts(scope, 'orders', orderId) : ['orders', 'handouts', 'orders', 'off'],
    queryFn: () => fetchOrdersPrepack(token!, [orderId!]),
    // Poll only on Préparation / Expédition — never on Commandes.
    enabled: Boolean(enabled && token && scope && orderId && onPrepOrExpedition),
    staleTime: 60_000,
    refetchInterval: onPrepOrExpedition ? pollWhileApiUp(60_000) : false,
    refetchIntervalInBackground: false,
  })
  return orderId ? (q.data?.items[orderId] ?? null) : null
}
