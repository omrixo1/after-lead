import { QueryClient } from '@tanstack/react-query'

import { ApiError } from '@/lib/api'
import {
  isApiDown,
  isUnreachableStatus,
  subscribeApiReachability,
} from '@/lib/api-reachability'
import { ensureCacheAppVersion } from '@/lib/cache-lifecycle'

function isUnreachableError(err: unknown): boolean {
  if (err instanceof ApiError) return isUnreachableStatus(err.status)
  return false
}

/**
 * Single app-wide client. Lists use SWR (stale-while-revalidate);
 * config keys get longer staleTime at the hook level (phase 3).
 *
 * While the API/DB is down: no retries (health probe owns backoff); cancel in-flight work.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 30 * 60_000,
      refetchOnWindowFocus: false,
      refetchOnMount: true,
      retry: (failureCount, error) => {
        if (isApiDown() || isUnreachableError(error)) return false
        return failureCount < 1
      },
      retryDelay: (attempt, error) => {
        if (isApiDown() || isUnreachableError(error)) return 30_000
        return Math.min(1_200 * 2 ** attempt, 8_000)
      },
    },
    mutations: {
      retry: 0,
    },
  },
})

/** Wipe persisted/in-memory caches when the deployed app version changes. */
if (typeof window !== 'undefined') {
  ensureCacheAppVersion(queryClient)
  subscribeApiReachability(() => {
    if (isApiDown()) void queryClient.cancelQueries()
  })
}
