import { toast } from '@afterlead/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { requestOpenAccountSwitcher } from '@/lib/account-switcher-events'
import { useChannelOptionsQuery } from '@/lib/config-queries'
import { useI18n } from '@/lib/i18n'
import {
  fetchPreferences,
  patchPreferences,
  userPreferencesQueryKey,
  USER_PREFERENCES_STALE_MS,
  type UserPreferences,
} from '@/lib/me-api'
import { useQueryScope } from '@/lib/use-query-scope'

/** URL param carrying the active store (`?store=<boutiqueId>`); it wins over the persisted choice. */
export const STORE_URL_PARAM = 'store'
export const OPEN_STORE_SWITCHER_EVENT = 'afterlead:open-store-switcher'

/**
 * Commercial query roots refetched when the active store changes.
 * Company-level domains (stock, WMS, products, team, payroll, carrier accounts) stay shared.
 */
const STORE_SCOPED_ROOTS = [
  'orders',
  'finance',
  'reports',
  'dashboard',
  'confirmation',
  'pos',
] as const

/** Routes where the global store selector is locked (ops / catalogue are company-wide). */
export const OPS_COMPANY_WIDE_PREFIXES = [
  '/app/wms',
  '/app/orders/expedition',
  '/app/orders/returns',
  '/app/pos',
  '/app/products',
] as const

export function isOpsCompanyWidePath(pathname: string): boolean {
  return OPS_COMPANY_WIDE_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  )
}

/** The store selector lives in the sidebar account block: open that one. */
export function requestOpenStoreSwitcher() {
  requestOpenAccountSwitcher()
}

export type StoreScopeBoutique = {
  id: string
  name: string
  isDefault?: boolean
  logo?: string | null
  color?: string | null
  shopDomain?: string | null
  provider?: string
}

/**
 * Global store (boutique) scope inside the current workspace: `null` = « Toutes les boutiques »
 * (for restricted members, backend `StoreAccessService` narrows `null` to their allowed stores).
 */
const EMPTY_BOUTIQUES: StoreScopeBoutique[] = []
const EMPTY_PENDING: StoreScopePendingStore[] = []

/** Shopify store requested in this workspace whose custom app is not connected yet. */
export type StoreScopePendingStore = { requestId: string; shopDomain: string }

export function useStoreScope() {
  const { token } = useAuth()
  const { t } = useI18n()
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

  const boutiques: StoreScopeBoutique[] = optionsQ.data?.boutiques ?? EMPTY_BOUTIQUES
  const pendingStores: StoreScopePendingStore[] = optionsQ.data?.pendingStores ?? EMPTY_PENDING
  const restricted = optionsQ.data?.restricted === true
  const locked = restricted && boutiques.length === 1
  const valid = (id: string | null | undefined) =>
    id && boutiques.some((b) => b.id === id) ? id : null

  const urlId = valid(params.get(STORE_URL_PARAM))
  const persistedId = valid(prefsQ.data?.selectedBoutiqueId)
  const boutiqueId = urlId ?? persistedId ?? null
  const boutique = boutiques.find((b) => b.id === boutiqueId) ?? null

  const invalidateScopedQueries = useCallback(() => {
    for (const root of STORE_SCOPED_ROOTS) {
      void qc.invalidateQueries({ queryKey: [root] })
    }
  }, [qc])

  const persist = useMutation({
    mutationFn: (id: string | null) => patchPreferences(token!, { selectedBoutiqueId: id }),
    onMutate: async (id: string | null) => {
      const prev = qc.getQueryData<UserPreferences>(userPreferencesQueryKey)
      if (prev) {
        qc.setQueryData<UserPreferences>(userPreferencesQueryKey, {
          ...prev,
          selectedBoutiqueId: id,
        })
      }
      invalidateScopedQueries()
      return { prev }
    },
    onSuccess: (next) => {
      qc.setQueryData(userPreferencesQueryKey, next)
      invalidateScopedQueries()
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(userPreferencesQueryKey, ctx.prev)
      invalidateScopedQueries()
      toast.error(t('acct.storeSwitchError'))
    },
  })

  const lastPersisted = useRef<string | null | undefined>(undefined)
  useEffect(() => {
    if (!token || !prefsQ.data) return
    if (urlId && urlId !== prefsQ.data.selectedBoutiqueId && lastPersisted.current !== urlId) {
      lastPersisted.current = urlId
      persist.mutate(urlId)
    }
  }, [token, prefsQ.data, urlId, persist])

  const select = useCallback(
    (id: string | null) => {
      const target = id && boutiques.some((b) => b.id === id) ? id : null
      if (params.has(STORE_URL_PARAM)) {
        const next = new URLSearchParams(params)
        if (target) next.set(STORE_URL_PARAM, target)
        else next.delete(STORE_URL_PARAM)
        setParams(next, { replace: true })
      }
      if (target === boutiqueId && !params.has(STORE_URL_PARAM)) return
      lastPersisted.current = target
      if (token) persist.mutate(target)
    },
    [boutiques, params, setParams, boutiqueId, token, persist],
  )

  return {
    boutiqueId,
    boutique,
    boutiques,
    pendingStores,
    restricted,
    locked,
    loading: optionsQ.isLoading || prefsQ.isLoading,
    showSwitcher: boutiques.length > 1,
    showSingleLabel: boutiques.length === 1,
    showLockedBadge: locked,
    allowAllOption: true,
    select,
    selecting: persist.isPending,
  }
}
