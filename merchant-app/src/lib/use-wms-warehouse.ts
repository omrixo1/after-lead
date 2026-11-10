import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { useAuth } from '@/auth/auth-context'
import { useWarehousesQuery } from '@/lib/config-queries'
import { fetchMyWmsWarehouses } from '@/lib/inventory-api'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import {
  isWmsWarehouse,
  pickDefaultWarehouseId,
  WMS_WAREHOUSE_EVENT,
  writeLastWarehouseId,
} from '@/lib/wms-warehouse'

/** Warehouses the signed-in user may work in; `null` while unknown or when unrestricted. */
export function useMyWmsWarehouseIds() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const query = useQuery({
    queryKey: scope ? queryKeys.wms.myWarehouses(scope) : ['wms', 'myWarehouses', 'disabled'],
    queryFn: () => fetchMyWmsWarehouses(token!),
    enabled: Boolean(token && scope),
    staleTime: 5 * 60_000,
    retry: false,
  })
  const ids = query.data && !query.data.all ? query.data.warehouseIds : null
  return { ids, loading: query.isLoading }
}

/** Selected WMS warehouse (top bar switcher), remembered per user and kept in sync across pages. */
export function useWmsWarehouse() {
  const { token, user } = useAuth()
  const userId = user?.id ?? null
  const scope = useQueryScope()
  const query = useWarehousesQuery(token, scope)
  const mine = useMyWmsWarehouseIds()
  const warehouses = useMemo(
    () => (query.data ?? []).filter((w) => isWmsWarehouse(w) && (!mine.ids || mine.ids.includes(w.id))),
    [query.data, mine.ids],
  )
  const [picked, setPicked] = useState<string | null>(null)

  useEffect(() => {
    const onChange = (e: Event) => {
      const id = (e as CustomEvent<string>).detail
      if (id) setPicked(id)
    }
    window.addEventListener(WMS_WAREHOUSE_EVENT, onChange)
    return () => window.removeEventListener(WMS_WAREHOUSE_EVENT, onChange)
  }, [])

  const warehouseId =
    picked && warehouses.some((w) => w.id === picked) ? picked : pickDefaultWarehouseId(warehouses, userId)

  return {
    warehouseId,
    warehouse: warehouses.find((w) => w.id === warehouseId) ?? null,
    warehouses,
    loading: query.isLoading || mine.loading,
    select: (id: string) => writeLastWarehouseId(id, userId),
  }
}
