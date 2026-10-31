import { MotionRoot } from '@afterlead/ui'
import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { ErrorBoundary } from '@/components/ErrorBoundary'
import { RemoteDbBanner } from '@/components/RemoteDbBanner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { clearChunkReloadFlag } from '@/lib/lazy-with-retry'
import { queryClient } from '@/lib/query-client'
import { applyAppearance, cachedAppearance } from '@/lib/appearance'
import { initTheme } from '@/lib/theme'
import { applyStoredUiPreferences } from '@/lib/ui-preferences'

import './index.css'
import App from './router'

initTheme()
applyStoredUiPreferences()
// Apparence cachée (fusionnée) : réappliquée avant le premier rendu React.
applyAppearance(cachedAppearance())
clearChunkReloadFlag()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={200}>
        <ErrorBoundary>
          <MotionRoot>
            <RemoteDbBanner />
            <App />
          </MotionRoot>
        </ErrorBoundary>
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
)
