import { PanelLeft } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type WheelEvent } from 'react'
import { useOutletContext } from 'react-router-dom'

import { AskAiComposer } from '@/components/ask-ai/ask-ai-composer'
import { AskAiConversationSidebar } from '@/components/ask-ai/ask-ai-conversation-sidebar'
import { AskAiMessageList } from '@/components/ask-ai/ask-ai-message-list'
import type { AppLayoutOutletContext } from '@/components/layout/AppLayout'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { useAuth } from '@/auth/auth-context'
import { useAskAiChat } from '@/hooks/use-ask-ai-chat'
import { AFTER_LEAD_AI_PRODUCT_NAME } from '@/lib/after-lead-ai-brand'

import './ask-ai.css'

export const ASK_AI_SHELL_ROOT_CLASS =
  'ask-ai-shell absolute inset-0 flex min-h-0 overflow-hidden'

function userInitials(fullName?: string, email?: string) {
  if (fullName?.trim()) {
    const parts = fullName.trim().split(/\s+/)
    if (parts.length >= 2) {
      return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase()
    }
    return (parts[0]?.slice(0, 2) ?? 'U').toUpperCase()
  }
  return (email?.slice(0, 2) ?? 'U').toUpperCase()
}

export function AskAiChatShell() {
  const { user } = useAuth()
  const { setContentChrome } = useOutletContext<AppLayoutOutletContext>()
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false)

  const chat = useAskAiChat(user?.id, user?.tenantId)

  useEffect(() => {
    setContentChrome('full')
    return () => setContentChrome('default')
  }, [setContentChrome])

  useEffect(() => {
    document.documentElement.classList.add('ask-ai-route-lock')
    return () => {
      document.documentElement.classList.remove('ask-ai-route-lock')
    }
  }, [])

  const initials = useMemo(
    () => userInitials(user?.fullName, user?.email),
    [user?.email, user?.fullName],
  )

  const messages = chat.activeConversation?.messages ?? []
  const showWelcome = messages.length === 0

  const handleNewChat = useCallback(() => {
    chat.startNewConversation()
    setMobileHistoryOpen(false)
  }, [chat])

  const handleSelect = useCallback(
    (id: string) => {
      chat.selectConversation(id)
      setMobileHistoryOpen(false)
    },
    [chat],
  )

  const handleSuggestion = useCallback(
    (prompt: string) => {
      void chat.sendMessage(prompt)
    },
    [chat],
  )

  const stopPageScroll = (e: WheelEvent<HTMLDivElement>) => {
    e.stopPropagation()
  }

  const sidebarProps = {
    groups: chat.conversationGroups,
    activeId: chat.store.activeConversationId,
    query: chat.sidebarQuery,
    onQueryChange: chat.setSidebarQuery,
    onNewChat: handleNewChat,
    onSelect: handleSelect,
    onDelete: chat.deleteConversation,
    onRename: chat.renameConversation,
  }

  return (
    <div className={ASK_AI_SHELL_ROOT_CLASS}>
      {!sidebarCollapsed ? (
        <AskAiConversationSidebar
          {...sidebarProps}
          className="hidden lg:flex"
        />
      ) : (
        <AskAiConversationSidebar
          {...sidebarProps}
          collapsed
          className="hidden lg:flex"
        />
      )}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-2 px-3 sm:px-4">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9 shrink-0 rounded-lg text-[var(--ask-ai-text)] hover:bg-[var(--ask-ai-hover)] lg:hidden"
            onClick={() => setMobileHistoryOpen(true)}
            aria-label="Historique"
          >
            <PanelLeft className="size-5" aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="hidden size-9 shrink-0 rounded-lg text-[var(--ask-ai-text)] hover:bg-[var(--ask-ai-hover)] lg:inline-flex"
            onClick={() => setSidebarCollapsed((v) => !v)}
            aria-label={sidebarCollapsed ? 'Afficher la barre latérale' : 'Masquer la barre latérale'}
          >
            <PanelLeft className="size-5" aria-hidden />
          </Button>

          <span className="truncate px-1 text-base font-medium text-[var(--ask-ai-text)]">
            {AFTER_LEAD_AI_PRODUCT_NAME}
          </span>
        </header>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {showWelcome ? (
            <div
              className="flex h-0 min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 pb-10"
              onWheel={stopPageScroll}
            >
              <h1 className="mb-10 text-center text-[32px] font-normal tracking-tight text-[var(--ask-ai-text)] sm:text-[36px]">
                Par où commencer ?
              </h1>
              <AskAiComposer
                layout="centered"
                showSuggestions
                isGenerating={chat.isGenerating}
                onSend={(text) => void chat.sendMessage(text)}
                onStop={chat.stopGenerating}
                onSuggestion={handleSuggestion}
              />
            </div>
          ) : (
            <>
              <div
                className="ask-ai-messages-scroll h-0 min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
                onWheel={stopPageScroll}
              >
                <AskAiMessageList
                  messages={messages}
                  userInitials={initials}
                  userLabel={user?.fullName ?? user?.email}
                />
              </div>
              <AskAiComposer
                layout="bottom"
                isGenerating={chat.isGenerating}
                onSend={(text) => void chat.sendMessage(text)}
                onStop={chat.stopGenerating}
              />
            </>
          )}
        </div>
      </div>

      <Sheet open={mobileHistoryOpen} onOpenChange={setMobileHistoryOpen}>
        <SheetContent
          side="left"
          className="w-[min(100vw,280px)] border-[var(--ask-ai-border)] bg-[var(--ask-ai-sidebar)] p-0 text-[var(--ask-ai-text)]"
          showCloseButton
        >
          <AskAiConversationSidebar {...sidebarProps} className="h-full w-full" />
        </SheetContent>
      </Sheet>
    </div>
  )
}
