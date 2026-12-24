import { ConfirmProvider, MotionRoot, installColdBootEnd } from '@afterlead/ui'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { ErrorBoundary } from '@/components/ErrorBoundary'
import { AppMenuStrings } from '@/components/ui/dropdown-menu'
import { TooltipProvider } from '@/components/ui/tooltip'
import { clearChunkReloadFlag } from '@/lib/lazy-with-retry'
import { queryClient } from '@/lib/query-client'
import { createAppQueryPersister, persistOptions } from '@/lib/query-persist'
import { prefetchRoute } from '@/lib/route-prefetch'
import { applyAppearance, cachedAppearance } from '@/lib/appearance'
import { initTheme } from '@/lib/theme'
import { applyStoredUiPreferences } from '@/lib/ui-preferences'
import { storagePurgeUnknown } from '@/lib/storage'

import './index.css'
import App from './router'

storagePurgeUnknown()
initTheme()
applyStoredUiPreferences()
// Apparence cachée (fusionnée) : réappliquée avant le premier rendu React.
applyAppearance(cachedAppearance())
clearChunkReloadFlag()
installColdBootEnd()
// Reload / deep link: fetch the page's chunk alongside the app boot (its skeleton is already painted).
prefetchRoute(window.location.pathname, null)
if (import.meta.env.DEV) {
  void import('@/lib/dev-longtask-guard').then((m) => m.installLongTaskGuard())
}

const persister = createAppQueryPersister()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={
        persister
          ? {
              persister,
              ...persistOptions,
            }
          : {
              // SSR / storage blocked — still satisfy the provider; no-op persister.
              persister: {
                persistClient: async () => undefined,
                restoreClient: async () => undefined,
                removeClient: async () => undefined,
              },
              maxAge: 0,
            }
      }
    >
      <TooltipProvider delayDuration={200}>
        <ErrorBoundary>
          <MotionRoot>
            <AppMenuStrings>
              <ConfirmProvider>
                <App />
              </ConfirmProvider>
            </AppMenuStrings>
          </MotionRoot>
        </ErrorBoundary>
      </TooltipProvider>
    </PersistQueryClientProvider>
  </StrictMode>,
)
