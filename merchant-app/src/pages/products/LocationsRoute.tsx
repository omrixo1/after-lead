import { Navigate } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { TablePageSkeleton, withPagePad } from '@/components/skeletons/page-skeletons'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { useQueryScope } from '@/lib/use-query-scope'
import { WMS_VISUAL_DESIGNER } from '@/lib/wms-features'
import { LocationsPage } from '@/pages/products/LocationsPage'

/** Designer mode: Products → Warehouses redirects into the Warehouse section when WMS is on. */
export function LocationsRoute() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const inv = useInventorySettingsQuery(token, scope)
  const wmsEnabled = Boolean(inv.data?.wmsEnabled)
  if (inv.isLoading) {
    return withPagePad(
      <TablePageSkeleton
        columnWidths={['1.2fr', '1fr', '1fr', '100px', '100px']}
        cellKinds={['long', 'medium', 'medium', 'badge', 'badge']}
      />,
    )
  }
  if (wmsEnabled && WMS_VISUAL_DESIGNER) {
    return <Navigate to="/app/wms/locations" replace />
  }
  return <LocationsPage />
}
