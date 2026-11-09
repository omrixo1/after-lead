import { useEffect, useMemo, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { useWarehousesQuery } from '@/lib/config-queries'
import { useQueryScope } from '@/lib/use-query-scope'
import {
  isWmsWarehouse,
  pickDefaultWarehouseId,
  WMS_WAREHOUSE_EVENT,
  writeLastWarehouseId,
} from '@/lib/wms-warehouse'

/** Selected WMS warehouse (top bar switcher), remembered per user and kept in sync across pages. */
export function useWmsWarehouse() {
  const { token, user } = useAuth()
  const userId = user?.id ?? null
  const scope = useQueryScope()
  const query = useWarehousesQuery(token, scope)
  const warehouses = useMemo(() => (query.data ?? []).filter(isWmsWarehouse), [query.data])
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
    loading: query.isLoading,
    select: (id: string) => writeLastWarehouseId(id, userId),
  }
}
