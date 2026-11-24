import { Outlet, useLocation } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { TabbedWorkspaceSkeleton, withPagePad } from '@/components/skeletons/page-skeletons'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { useQueryScope } from '@/lib/use-query-scope'
import { wmsRouteAccess } from '@/lib/wms-route-access'
import { WmsDisabledPage } from '@/pages/wms/WmsDisabledPage'

/** Layout route around every `/app/wms/*` route (see wms-route-access.ts). */
export function WmsRouteGuard() {
  const { pathname } = useLocation()
  const { token } = useAuth()
  const queryScope = useQueryScope()
  const invQ = useInventorySettingsQuery(token, queryScope)
  // Settings failed to load: let the page render its own error rather than spin forever.
  const access = invQ.isError ? 'allow' : wmsRouteAccess(pathname, invQ.data)
  if (access === 'pending') return withPagePad(<TabbedWorkspaceSkeleton tabs={3} body="station" />)
  if (access === 'disabled') return <WmsDisabledPage />
  return <Outlet />
}
