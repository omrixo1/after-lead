import { Navigate, Outlet, useLocation } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { PageLogoLoader } from '@/components/shared/after-lead-loading'
import { academyCanvas, academyShell } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

export function RequireAuth() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return (
      <div className={cn(academyShell, academyCanvas, 'min-h-svh')}>
        <PageLogoLoader variant="screen" />
      </div>
    )
  }

  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return <Outlet />
}
