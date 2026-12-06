/**
 * Legacy store-within-tenant scope — retired as a UX filter.
 * Each boutique is now a separate Tenant (workspace). Commercial queries
 * no longer filter by selectedBoutiqueId from a sidebar switcher.
 * `StoreBadge` and MembershipStoreAccess remain for settings/admin edges.
 */

import { requestOpenAccountSwitcher } from '@/lib/account-switcher-events'

export const STORE_URL_PARAM = 'store'
export const OPEN_STORE_SWITCHER_EVENT = 'afterlead:open-store-switcher'

/** The store selector now lives in the sidebar account block: open that one. */
export function requestOpenStoreSwitcher() {
  requestOpenAccountSwitcher()
}

export function useStoreScope() {
  return {
    boutiqueId: null as string | null,
    boutique: null as {
      id: string
      name: string
      logo?: string | null
      color?: string | null
    } | null,
    boutiques: [] as Array<{
      id: string
      name: string
      logo?: string | null
      color?: string | null
      provider?: string
    }>,
    restricted: false,
    locked: false,
    showSwitcher: false,
    showSingleLabel: false,
    allowAllOption: false,
    loading: false,
    select: (_id: string | null) => undefined,
  }
}
