import { useMemo } from 'react'

import { useAuth } from '@/auth/auth-context'
import type { QueryScope } from '@/lib/query-keys'

/** Active user/tenant scope for TanStack keys, or null until auth is ready. */
export function useQueryScope(): QueryScope | null {
  const { user } = useAuth()
  return useMemo(() => {
    if (!user?.id || !user.tenantId) return null
    return { userId: user.id, tenantId: user.tenantId }
  }, [user?.id, user?.tenantId])
}
