import { useQuery } from '@tanstack/react-query'

import { useAuth } from '@/auth/auth-context'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { fetchHandout, fetchOrdersPrepack, fetchPrepackStock, fetchPrepackWaiting } from '@/lib/wms-handout-api'

import { timedPrepFetch } from './prep-timing'

export function useHandoutDetail(id: string | null) {
  const { token } = useAuth()
  const scope = useQueryScope()
  return useQuery({
    queryKey: scope && id ? queryKeys.orders.wmsHandouts(scope, 'detail', id) : ['orders', 'handouts', 'detail', 'off'],
    queryFn: () => fetchHandout(token!, id!),
    enabled: Boolean(token && scope && id),
    staleTime: 15_000,
  })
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
  const q = useQuery({
    queryKey: scope && orderId ? queryKeys.orders.wmsHandouts(scope, 'orders', orderId) : ['orders', 'handouts', 'orders', 'off'],
    queryFn: () => fetchOrdersPrepack(token!, [orderId!]),
    enabled: Boolean(enabled && token && scope && orderId),
    staleTime: 15_000,
  })
  return orderId ? (q.data?.items[orderId] ?? null) : null
}
