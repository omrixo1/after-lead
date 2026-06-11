import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

import { AskAiFullscreenModal } from '@/components/ask-ai/ask-ai-fullscreen-modal'
import { AskAiSlidePanel } from '@/components/ask-ai/ask-ai-slide-panel'
import { AskAiChatProvider } from '@/components/ask-ai/ask-ai-chat-provider'

type AskAiHostContextValue = {
  openPanel: () => void
  closePanel: () => void
  expandFullscreen: () => void
  closeFullscreen: () => void
  minimizeFullscreen: () => void
  panelOpen: boolean
  fullscreenOpen: boolean
}

const AskAiHostContext = createContext<AskAiHostContextValue | null>(null)

export function AskAiHostProvider({ children }: { children: ReactNode }) {
  const [panelOpen, setPanelOpen] = useState(false)
  const [fullscreenOpen, setFullscreenOpen] = useState(false)
  const [chatMounted, setChatMounted] = useState(false)

  const openPanel = useCallback(() => {
    setChatMounted(true)
    setPanelOpen(true)
  }, [])
  const closePanel = useCallback(() => setPanelOpen(false), [])
  const expandFullscreen = useCallback(() => {
    setChatMounted(true)
    setPanelOpen(false)
    setFullscreenOpen(true)
  }, [])
  const closeFullscreen = useCallback(() => setFullscreenOpen(false), [])
  const minimizeFullscreen = useCallback(() => {
    setFullscreenOpen(false)
    setPanelOpen(true)
  }, [])

  const value = useMemo(
    () => ({
      openPanel,
      closePanel,
      expandFullscreen,
      closeFullscreen,
      minimizeFullscreen,
      panelOpen,
      fullscreenOpen,
    }),
    [
      openPanel,
      closePanel,
      expandFullscreen,
      closeFullscreen,
      minimizeFullscreen,
      panelOpen,
      fullscreenOpen,
    ],
  )

  return (
    <AskAiHostContext.Provider value={value}>
      {children}
      {chatMounted ? (
        <AskAiChatProvider>
          <AskAiSlidePanel
            open={panelOpen}
            onOpenChange={setPanelOpen}
            onExpand={expandFullscreen}
          />
          <AskAiFullscreenModal
            open={fullscreenOpen}
            onOpenChange={setFullscreenOpen}
            onMinimize={minimizeFullscreen}
          />
        </AskAiChatProvider>
      ) : null}
    </AskAiHostContext.Provider>
  )
}

export function useAskAiHost() {
  const ctx = useContext(AskAiHostContext)
  if (!ctx) {
    throw new Error('useAskAiHost must be used within AskAiHostProvider')
  }
  return ctx
}
