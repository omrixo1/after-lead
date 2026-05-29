import { QueryClient } from '@tanstack/react-query'

/** Instance unique du client — fournie au `QueryClientProvider` dans `main.tsx`. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
    mutations: {
      retry: 0,
    },
  },
})
