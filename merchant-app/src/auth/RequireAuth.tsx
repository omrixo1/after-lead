import { Navigate, Outlet, useLocation } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { WorkspaceColdBootSkeleton } from '@/components/layout/WorkspaceSwitchOverlay'
import { isWorkspaceSwitchInFlight } from '@/lib/workspace-switch-state'

export function RequireAuth() {
  const { status, bootstrapping } = useAuth()
  const location = useLocation()

  if (status === 'loading' || (status === 'authenticated' && bootstrapping && !isWorkspaceSwitchInFlight())) {
    return <WorkspaceColdBootSkeleton />
  }

  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return <Outlet />
}
