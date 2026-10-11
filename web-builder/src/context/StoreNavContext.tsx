import { createContext, useContext, type ReactNode } from 'react'

import type { DashboardStorePage } from '@/lib/dashboard-api'
import type { StoreNavigationKind } from '@/lib/nav-link'

export type StoreNavContextValue = {
  websiteId: string | null
  currentPageId: string | null
  pages: DashboardStorePage[]
  navigationKind: StoreNavigationKind
}

const StoreNavContext = createContext<StoreNavContextValue>({
  websiteId: null,
  currentPageId: null,
  pages: [],
  navigationKind: 'off',
})

export function StoreNavProvider({
  children,
  websiteId = null,
  currentPageId = null,
  pages = [],
  navigationKind = 'off',
}: {
  children: ReactNode
  websiteId?: string | null
  currentPageId?: string | null
  pages?: DashboardStorePage[]
  navigationKind?: StoreNavigationKind
}) {
  return (
    <StoreNavContext.Provider
      value={{ websiteId, currentPageId, pages, navigationKind }}
    >
      {children}
    </StoreNavContext.Provider>
  )
}

export function useStoreNav(): StoreNavContextValue {
  return useContext(StoreNavContext)
}
