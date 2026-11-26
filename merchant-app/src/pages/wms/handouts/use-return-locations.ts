import { useQuery } from '@tanstack/react-query'

import { useAuth } from '@/auth/auth-context'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { fetchWmsTree } from '@/lib/inventory-api'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'

/**
 * « Emplacements (WMS) » is OFF: the warehouse has one stock, so no location is ever picked in dotations
 * (units leave from and return to it automatically) and the technical « Chez … » code is not shown.
 */
export function useLocationsOff(): boolean {
  const { token } = useAuth()
  const scope = useQueryScope()
  return useInventorySettingsQuery(token, scope).data?.wmsEnabled === false
}

const NOT_A_SHELF = new Set(['COLIS-PRETS', 'STAGING-OUT'])

/** Shelves units can be put back on (no worker « Chez … », parcel or staging location). */
export function useReturnLocations(warehouseId: string | null | undefined, enabled: boolean) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const q = useQuery({
    queryKey: scope && warehouseId ? queryKeys.orders.wmsHandouts(scope, 'stock', `tree:${warehouseId}`) : ['orders', 'handouts', 'tree', 'off'],
    queryFn: () => fetchWmsTree(token!, warehouseId!),
    enabled: Boolean(enabled && token && scope && warehouseId),
    staleTime: 5 * 60_000,
  })
  const locations = (q.data?.zones ?? [])
    .flatMap((z) => z.locations)
    .filter((l) => !NOT_A_SHELF.has(l.code) && !l.code.startsWith('CHEZ-'))
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.code.localeCompare(b.code))
  return { locations, loading: q.isLoading }
}
