import { QueryClient } from '@tanstack/react-query'

import { ensureCacheAppVersion } from '@/lib/cache-lifecycle'

/**
 * Single app-wide client. Lists use SWR (stale-while-revalidate);
 * config keys get longer staleTime at the hook level (phase 3).
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 30 * 60_000,
      refetchOnWindowFocus: false,
      refetchOnMount: true,
      retry: 1,
    },
    mutations: {
      retry: 0,
    },
  },
})

/** Wipe persisted/in-memory caches when the deployed app version changes. */
if (typeof window !== 'undefined') {
  ensureCacheAppVersion(queryClient)
}
