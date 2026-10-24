import type { ReactNode } from 'react'
import { Outlet } from 'react-router-dom'

import { AskAiHostProvider } from '@/components/ask-ai/ask-ai-host-context'
import { AskAiSessionProvider } from '@/components/ask-ai/ask-ai-session-context'

/** Host + session partagés entre panneau latéral et /app/ai. */
export function AskAiProviders({ children }: { children?: ReactNode }) {
  return (
    <AskAiHostProvider>
      <AskAiSessionProvider>{children ?? <Outlet />}</AskAiSessionProvider>
    </AskAiHostProvider>
  )
}
