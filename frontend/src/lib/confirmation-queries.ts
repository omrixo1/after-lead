import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef } from 'react'

import {
  fetchConfirmationSession,
  openConfirmationStream,
  type ConfirmationSessionState,
} from '@/lib/confirmation-api'
import { queryKeys, type QueryScope } from '@/lib/query-keys'

export const CONFIRMATION_SESSION_STALE_MS = 15_000

export function useConfirmationSessionQuery(token: string | null, scope: QueryScope | null) {
  return useQuery({
    queryKey: scope ? queryKeys.confirmation.session(scope) : ['confirmation', 'session', 'disabled'],
    queryFn: () => fetchConfirmationSession(token!),
    enabled: Boolean(token && scope),
    staleTime: CONFIRMATION_SESSION_STALE_MS,
    gcTime: 30 * 60_000,
    placeholderData: keepPreviousData,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  })
}

export function useSetConfirmationSession() {
  const queryClient = useQueryClient()
  return useCallback(
    (scope: QueryScope, next: ConfirmationSessionState) => {
      queryClient.setQueryData(queryKeys.confirmation.session(scope), next)
    },
    [queryClient],
  )
}

/**
 * SSE for confirmation queue — soft-refresh session / next when available.
 * Polls only while SSE is down.
 */
export function useConfirmationSse(
  token: string | null,
  scope: QueryScope | null,
  opts: {
    enabled: boolean
    onAvailable: () => void
    pollMs?: number
  },
) {
  const queryClient = useQueryClient()
  const onAvailableRef = useRef(opts.onAvailable)
  onAvailableRef.current = opts.onAvailable
  const pollMs = opts.pollMs ?? 30_000

  useEffect(() => {
    if (!token || !scope || !opts.enabled) return
    const ac = new AbortController()
    let pollId: number | null = null
    let reconnectTimer: number | null = null
    let stopped = false

    const softRefresh = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      void queryClient.invalidateQueries({
        queryKey: queryKeys.confirmation.all(scope),
        refetchType: 'active',
      })
      onAvailableRef.current()
    }

    const startPoll = () => {
      if (pollId != null) return
      pollId = window.setInterval(softRefresh, pollMs)
    }
    const stopPoll = () => {
      if (pollId != null) {
        window.clearInterval(pollId)
        pollId = null
      }
    }

    const connect = () => {
      if (stopped || ac.signal.aborted) return
      void openConfirmationStream(
        token,
        {
          onAvailable: () => {
            stopPoll()
            onAvailableRef.current()
          },
          onError: () => {
            startPoll()
            if (!stopped) reconnectTimer = window.setTimeout(connect, 4_000)
          },
        },
        ac.signal,
      )
        .then(() => {
          if (!stopped) {
            startPoll()
            reconnectTimer = window.setTimeout(connect, 2_000)
          }
        })
        .catch(() => {
          startPoll()
          if (!stopped) reconnectTimer = window.setTimeout(connect, 4_000)
        })
    }

    connect()
    const onVis = () => {
      if (document.visibilityState === 'visible') softRefresh()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      stopped = true
      ac.abort()
      stopPoll()
      if (reconnectTimer != null) window.clearTimeout(reconnectTimer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [token, scope, opts.enabled, queryClient, pollMs])
}
