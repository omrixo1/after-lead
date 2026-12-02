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

/**
 * Commercial query roots refetched when the active store changes.
 * Shared (stock, WMS, préparation, livreurs, team) stay out of this list.
 */
const STORE_SCOPED_ROOTS = [
  'orders',
  'finance',
  'reports',
  'dashboard',
  'confirmation',
  'manifests',
  'pos',
] as const

/** Custom event: ⌘K / account menu ask the sidebar switcher to open. */
export const OPEN_STORE_SWITCHER_EVENT = 'afterlead:open-store-switcher'

export function requestOpenStoreSwitcher() {
  window.dispatchEvent(new CustomEvent(OPEN_STORE_SWITCHER_EVENT))
}

/**
 * Global store (boutique) scope: `null` = « Toutes les boutiques ».
 * Order of precedence: `?store=` in the URL, then the choice persisted on the membership of this workspace.
 * Only stores the member may use are offered; a single allowed store is locked (no « Toutes »).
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
  // One accessible shop → that shop (no « Toutes »). Restricted → never « Toutes ».
  const boutiqueId =
    boutiques.length === 1
      ? boutiques[0]!.id
      : restricted
        ? (urlId ?? persistedId ?? boutiques[0]?.id ?? null)
        : (urlId ?? persistedId)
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

  // Restricted + no selection yet: pin the first allowed shop so the server and UI stay aligned.
  useEffect(() => {
    if (!token || !prefsQ.data || !restricted || locked) return
    if (boutiqueId && !prefsQ.data.selectedBoutiqueId && lastPersisted.current !== boutiqueId) {
      lastPersisted.current = boutiqueId
      persist.mutate(boutiqueId)
    }
  }, [token, prefsQ.data, restricted, locked, boutiqueId, persist])

  const select = useCallback(
    (id: string | null) => {
      if (locked) return
      // Restricted members cannot clear to « Toutes ».
      if (restricted && !id) return
      const next = new URLSearchParams(params)
      if (id) next.set(STORE_URL_PARAM, id)
      else next.delete(STORE_URL_PARAM)
      setParams(next, { replace: true })
      lastPersisted.current = id
      persist.mutate(id)
    },
    [locked, restricted, params, setParams, persist],
  )

  return {
    boutiqueId,
    boutique,
    boutiques,
    restricted,
    locked,
    loading: optionsQ.isLoading || prefsQ.isLoading,
    /** Dropdown when 2+ accessible shops. */
    showSwitcher: boutiques.length > 1,
    /** One accessible shop: name only (no dropdown). */
    showSingleLabel: boutiques.length === 1,
    showLockedBadge: locked,
    /** « Toutes les boutiques » only when the member can access every shop. */
    allowAllOption: !restricted,
    select,
    selecting: persist.isPending,
  }
}
