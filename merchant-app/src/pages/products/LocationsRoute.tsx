import { Navigate } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { useQueryScope } from '@/lib/use-query-scope'
import { LocationsPage } from '@/pages/products/LocationsPage'

/** When WMS is on, Products → Warehouses redirects into the Warehouse section. */
export function LocationsRoute() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const inv = useInventorySettingsQuery(token, scope)
  const wmsEnabled = Boolean(inv.data?.wmsEnabled)
  if (inv.isLoading) {
    return <p className="p-6 text-sm text-neutral-500">Loading…</p>
  }
  if (wmsEnabled) {
    return <Navigate to="/app/wms/locations" replace />
  }
  return <LocationsPage />
}
