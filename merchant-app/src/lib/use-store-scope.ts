import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { useChannelOptionsQuery } from '@/lib/config-queries'
import {
  fetchPreferences,
  patchPreferences,
  userPreferencesQueryKey,
  USER_PREFERENCES_STALE_MS,
} from '@/lib/me-api'
import { useQueryScope } from '@/lib/use-query-scope'

/** URL param carrying the active store (`?store=<boutiqueId>`); it wins over the persisted choice. */
export const STORE_URL_PARAM = 'store'

/** Store-scoped query roots refetched when the active store changes. */
const STORE_SCOPED_ROOTS = [
  'orders',
  'products',
  'inventory',
  'finance',
  'reports',
  'dashboard',
  'confirmation',
  'manifests',
  'wms',
] as const

/**
 * Global store (boutique) scope: `null` = « Toutes les boutiques ».
 * Order of precedence: `?store=` in the URL, then the choice persisted on the membership of this workspace.
 * Only stores the member may use are offered; a single allowed store is locked.
 */
export function useStoreScope() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const optionsQ = useChannelOptionsQuery(token, scope)
  const prefsQ = useQuery({
    queryKey: userPreferencesQueryKey,
    queryFn: () => fetchPreferences(token!),
    enabled: Boolean(token),
    staleTime: USER_PREFERENCES_STALE_MS,
  })

  const boutiques = optionsQ.data?.boutiques ?? []
  const restricted = optionsQ.data?.restricted === true
  const locked = restricted && boutiques.length === 1
  const valid = (id: string | null | undefined) => (id && boutiques.some((b) => b.id === id) ? id : null)

  const urlId = valid(params.get(STORE_URL_PARAM))
  const persistedId = valid(prefsQ.data?.selectedBoutiqueId)
  const boutiqueId = locked ? boutiques[0]!.id : (urlId ?? persistedId)
  const boutique = boutiques.find((b) => b.id === boutiqueId) ?? null

  const persist = useMutation({
    mutationFn: (id: string | null) => patchPreferences(token!, { selectedBoutiqueId: id }),
    onSuccess: (next) => {
      qc.setQueryData(userPreferencesQueryKey, next)
      for (const root of STORE_SCOPED_ROOTS) void qc.invalidateQueries({ queryKey: [root] })
    },
  })

  // A store coming from the URL is also persisted, so server-side consumers (confirmation queue) follow it.
  const lastPersisted = useRef<string | null | undefined>(undefined)
  useEffect(() => {
    if (!token || !prefsQ.data || locked) return
    if (urlId && urlId !== prefsQ.data.selectedBoutiqueId && lastPersisted.current !== urlId) {
      lastPersisted.current = urlId
      persist.mutate(urlId)
    }
  }, [token, prefsQ.data, urlId, locked, persist])

  const select = useCallback(
    (id: string | null) => {
      if (locked) return
      const next = new URLSearchParams(params)
      if (id) next.set(STORE_URL_PARAM, id)
      else next.delete(STORE_URL_PARAM)
      setParams(next, { replace: true })
      lastPersisted.current = id
      persist.mutate(id)
    },
    [locked, params, setParams, persist],
  )

  return {
    boutiqueId,
    boutique,
    boutiques,
    restricted,
    locked,
    loading: optionsQ.isLoading || prefsQ.isLoading,
    /** Switcher is useful from two stores; a single locked store shows a badge instead. */
    showSwitcher: boutiques.length > 1,
    showLockedBadge: locked,
    select,
    selecting: persist.isPending,
  }
}
