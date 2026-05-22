import { Navigate, Outlet, useLocation } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { Skeleton, SkeletonText } from '@/components/ui/Skeleton'
import { academyCanvas, academyShell } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

export function RequireAuth() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return (
      <div
        className={cn(academyShell, academyCanvas, 'flex min-h-svh items-center justify-center p-6')}
      >
        <div className="w-full max-w-xl rounded-2xl border border-white/35 bg-white/50 p-6 backdrop-blur-md dark:border-white/10 dark:bg-white/[0.05]">
          <Skeleton className="mb-4 h-6 w-48" />
          <SkeletonText lines={3} />
        </div>
      </div>
    )
  }

  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return <Outlet />
}
