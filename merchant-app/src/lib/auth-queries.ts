import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'

import type { AuthUser } from '@/auth/types'
import {
  clearStoredAuthUser,
  clearStoredToken,
} from '@/auth/token-storage'
import { ApiError, apiFetch } from '@/lib/api'
import { queryKeys } from '@/lib/query-keys'

export const AUTH_ME_STALE_MS = 5 * 60 * 1000
export const AUTH_ME_GC_MS = 10 * 60 * 1000

export function authMeQueryKey(token: string | null) {
  return queryKeys.auth.me(token)
}

export function fetchAuthMe(token: string) {
  return apiFetch<AuthUser>('/auth/me', { token })
}

function purgeAuthSession(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: ['auth', 'me'] })
  clearStoredToken()
  clearStoredAuthUser()
}

export function authMeQueryOptions(queryClient: QueryClient, token: string) {
  return {
    queryKey: authMeQueryKey(token),
    queryFn: async (): Promise<AuthUser> => {
      try {
        return await fetchAuthMe(token)
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          purgeAuthSession(queryClient)
        }
        throw err
      }
    },
    staleTime: AUTH_ME_STALE_MS,
    gcTime: AUTH_ME_GC_MS,
    refetchOnWindowFocus: false as const,
    retry: (failureCount: number, error: unknown) => {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        return false
      }
      return failureCount < 1
    },
  }
}

/** React Query wrapper for GET /auth/me with auth cache invalidation on 401/403. */
export function useAuthMeQuery(token: string | null) {
  const queryClient = useQueryClient()
  return useQuery({
    ...authMeQueryOptions(queryClient, token!),
    enabled: Boolean(token),
  })
}
