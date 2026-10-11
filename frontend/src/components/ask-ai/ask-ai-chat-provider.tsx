import { createContext, useContext, type ReactNode } from 'react'

import { useAuth } from '@/auth/auth-context'
import { useAskAiChat } from '@/hooks/use-ask-ai-chat'

type AskAiChatContextValue = ReturnType<typeof useAskAiChat>

const AskAiChatContext = createContext<AskAiChatContextValue | null>(null)

export function AskAiChatProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const chat = useAskAiChat(user?.id, user?.tenantId)
  return <AskAiChatContext.Provider value={chat}>{children}</AskAiChatContext.Provider>
}

export function useAskAiChatContext() {
  const ctx = useContext(AskAiChatContext)
  if (!ctx) {
    throw new Error('useAskAiChatContext must be used within AskAiChatProvider')
  }
  return ctx
}
