import { ConfirmProvider, MotionRoot } from '@afterlead/ui'
import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { ErrorBoundary } from '@/components/ErrorBoundary'
import { TooltipProvider } from '@/components/ui/tooltip'
import { clearChunkReloadFlag } from '@/lib/lazy-with-retry'
import { queryClient } from '@/lib/query-client'
import { initTheme } from '@/lib/theme'
import { applyStoredUiPreferences } from '@/lib/ui-preferences'

import '@afterlead/ui/tokens.css'
import '@afterlead/ui/motion.css'
import '../../packages/ui/src/feedback/feedback.css'
import './index.css'
import App from './router'

initTheme()
applyStoredUiPreferences()
clearChunkReloadFlag()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={200}>
        <ErrorBoundary>
          <MotionRoot>
            <ConfirmProvider>
              <App />
            </ConfirmProvider>
          </MotionRoot>
        </ErrorBoundary>
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
)
