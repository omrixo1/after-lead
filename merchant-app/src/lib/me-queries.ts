import { useQuery } from '@tanstack/react-query'

import { fetchAccount, USER_ACCOUNT_STALE_MS } from '@/lib/me-api'
import { queryKeys, type QueryScope } from '@/lib/query-keys'

export function useAccountQuery(token: string | null, scope: QueryScope | null) {
  return useQuery({
    queryKey: scope ? queryKeys.me.account(scope) : ['users', 'me', 'account', 'disabled'],
    queryFn: () => fetchAccount(token!),
    enabled: Boolean(token && scope),
    staleTime: USER_ACCOUNT_STALE_MS,
    gcTime: USER_ACCOUNT_STALE_MS * 2,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  })
}