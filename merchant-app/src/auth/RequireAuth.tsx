import { Navigate, Outlet, useLocation } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { WorkspaceColdBootSkeleton } from '@/components/layout/WorkspaceSwitchOverlay'
import { isWorkspaceSwitchInFlight } from '@/lib/workspace-switch-state'

export function RequireAuth() {
  const { status, bootstrapping, user } = useAuth()
  const location = useLocation()

  // Cold refresh (status=loading) or authenticated without a user yet: boot skeleton, never /login.
  if (
    status === 'loading' ||
    (status === 'authenticated' && bootstrapping && !user && !isWorkspaceSwitchInFlight())
  ) {
    return <WorkspaceColdBootSkeleton />
  }

  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return <Outlet />
}
