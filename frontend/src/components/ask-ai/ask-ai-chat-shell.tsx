import { Maximize2, Minimize2, PanelLeft, Plus, Sparkles, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type WheelEvent } from 'react'
import { useOutletContext } from 'react-router-dom'

import { AskAiComposer } from '@/components/ask-ai/ask-ai-composer'
import { AskAiConversationSidebar } from '@/components/ask-ai/ask-ai-conversation-sidebar'
import { AskAiDotBackground } from '@/components/ask-ai/ask-ai-dot-background'
import { AskAiMessageList } from '@/components/ask-ai/ask-ai-message-list'
import { AskAiQuickActions } from '@/components/ask-ai/ask-ai-quick-actions'
import type { AppLayoutOutletContext } from '@/components/layout/AppLayout'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { useAuth } from '@/auth/auth-context'
import { useAskAiChatContext } from '@/components/ask-ai/ask-ai-chat-provider'
import { AFTER_LEAD_AI_PRODUCT_NAME } from '@/lib/after-lead-ai-brand'
import { askAiTimeGreeting } from '@/lib/ask-ai-greeting'
import { cn } from '@/lib/utils'

import './ask-ai.css'

export const ASK_AI_SHELL_ROOT_CLASS =
  'ask-ai-shell absolute inset-0 flex min-h-0 overflow-hidden'

export type AskAiChatShellProps = {
  variant?: 'page' | 'panel' | 'fullscreen'
  onClosePanel?: () => void
  onExpandFullscreen?: () => void
  onCloseFullscreen?: () => void
  onMinimizeFullscreen?: () => void
}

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

export function AskAiChatShell({
  variant = 'page',
  onClosePanel,
  onExpandFullscreen,
  onCloseFullscreen,
  onMinimizeFullscreen,
}: AskAiChatShellProps) {
  const isPanel = variant === 'panel'
  const isFullscreen = variant === 'fullscreen'
  const isEmbedded = isPanel || isFullscreen
  const { user } = useAuth()
  const outlet = useOutletContext<AppLayoutOutletContext | undefined>()
  const setContentChrome = outlet?.setContentChrome
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false)
  const shellRef = useRef<HTMLDivElement>(null)

  const chat = useAskAiChatContext()

  useEffect(() => {
    if (isEmbedded || !setContentChrome) return
    setContentChrome('full')
    return () => setContentChrome('default')
  }, [isEmbedded, setContentChrome])

  useEffect(() => {
    if (isEmbedded) return
    document.documentElement.classList.add('ask-ai-route-lock')
    return () => {
      document.documentElement.classList.remove('ask-ai-route-lock')
    }
  }, [isEmbedded])

  const initials = useMemo(
    () => userInitials(user?.fullName, user?.email),
    [user?.email, user?.fullName],
  )

  const messages = chat.activeConversation?.messages ?? []
  const showWelcome = messages.length === 0
  const greeting = useMemo(() => askAiTimeGreeting(), [])
  const activeTitle = chat.activeConversation?.title?.trim() || 'Nouvelle conversation'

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

  const handleExpand = useCallback(() => {
    onExpandFullscreen?.()
  }, [onExpandFullscreen])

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

  const rootClass = isPanel
    ? 'ask-ai-shell flex h-full min-h-0 flex-col overflow-hidden'
    : isFullscreen
      ? 'ask-ai-shell flex h-full min-h-0 flex-row overflow-hidden'
      : ASK_AI_SHELL_ROOT_CLASS

  const embeddedBody = (
    <div ref={shellRef} className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      {isPanel ? <AskAiDotBackground containerRef={shellRef} /> : null}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden">
        <div
          className={cn(
            'flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden',
            showWelcome && (isFullscreen ? 'px-4 pb-4 pt-8' : 'px-4 pb-4 pt-6'),
          )}
          onWheel={stopPageScroll}
        >
          {showWelcome ? (
            <div className={cn('flex flex-col', isFullscreen && 'mx-auto w-full max-w-3xl')}>
              {isFullscreen ? (
                <div className="mb-8 flex flex-col items-center text-center">
                  <Sparkles className="mb-3 size-5 text-[var(--brand-orange)]" aria-hidden />
                  <h1 className="text-2xl font-normal tracking-tight text-[var(--ask-ai-text)]">
                    {greeting}
                  </h1>
                  <p className="mt-2 text-sm text-[var(--ask-ai-muted)]">
                    Que souhaitez-vous faire aujourd&apos;hui ?
                  </p>
                </div>
              ) : (
                <div className="mb-6 flex flex-col items-center text-center">
                  <div className="mb-4 flex items-center justify-center gap-1" aria-hidden>
                    <span className="size-10 rounded-full bg-[color-mix(in_srgb,var(--brand-orange)_35%,transparent)] blur-[1px]" />
                    <span className="size-14 rounded-full bg-[color-mix(in_srgb,var(--brand-orange)_55%,var(--ask-ai-bg))] shadow-[0_8px_32px_color-mix(in_srgb,var(--brand-orange)_25%,transparent)]" />
                    <span className="size-8 rounded-full bg-[color-mix(in_srgb,var(--brand-orange)_25%,transparent)]" />
                  </div>
                  <h1 className="text-2xl font-normal tracking-tight text-[var(--ask-ai-text)]">
                    {greeting}
                  </h1>
                  <p className="mt-2 text-sm text-[var(--ask-ai-muted)]">
                    Que souhaitez-vous faire aujourd&apos;hui ?
                  </p>
                </div>
              )}
              <AskAiQuickActions className="mx-auto w-full max-w-none" onSelect={handleSuggestion} />
            </div>
          ) : (
            <div className={cn('ask-ai-messages-scroll min-h-0 flex-1 py-4', isFullscreen ? 'px-2 sm:px-4' : 'px-4')}>
              <AskAiMessageList
                messages={messages}
                userInitials={initials}
                userLabel={user?.fullName ?? user?.email}
              />
            </div>
          )}
        </div>
        <div
          className={cn(
            isFullscreen
              ? 'shrink-0 bg-[var(--ask-ai-bg)] px-4 pb-5 pt-2'
              : 'shrink-0 border-t border-[var(--ask-ai-border)] bg-[color-mix(in_srgb,var(--ask-ai-bg)_90%,transparent)] px-4 pb-4 pt-2 backdrop-blur-[1px]',
          )}
        >
          <div className={cn(isFullscreen && 'mx-auto w-full max-w-3xl')}>
            <AskAiComposer
              layout="bottom"
              docked
              isGenerating={chat.isGenerating}
              onSend={(text) => void chat.sendMessage(text)}
              onStop={chat.stopGenerating}
              placeholder={isFullscreen ? 'Ask anything...' : 'Comment puis-je vous aider ?'}
            />
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <div className={rootClass}>
      {isFullscreen && !sidebarCollapsed ? (
        <AskAiConversationSidebar
          {...sidebarProps}
          onToggleCollapse={() => setSidebarCollapsed(true)}
          className="hidden border-r border-[var(--ask-ai-border)] lg:flex"
        />
      ) : null}
      {isFullscreen && sidebarCollapsed ? (
        <AskAiConversationSidebar
          {...sidebarProps}
          collapsed
          onToggleCollapse={() => setSidebarCollapsed(false)}
          className="hidden border-r border-[var(--ask-ai-border)] lg:flex"
        />
      ) : null}
      {!isEmbedded && !sidebarCollapsed ? (
        <AskAiConversationSidebar {...sidebarProps} className="hidden lg:flex" />
      ) : null}
      {!isEmbedded && sidebarCollapsed ? (
        <AskAiConversationSidebar {...sidebarProps} collapsed className="hidden lg:flex" />
      ) : null}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {isPanel ? (
          <header className="flex h-12 shrink-0 items-center gap-2 border-b border-[var(--ask-ai-border)] px-3">
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--ask-ai-text)]">
              {activeTitle}
            </span>
            <div className="flex shrink-0 items-center gap-0.5">
              <Button type="button" variant="ghost" size="icon" className="size-9 rounded-lg text-[var(--ask-ai-muted)] hover:bg-[var(--ask-ai-hover)] hover:text-[var(--ask-ai-text)]" onClick={handleNewChat} aria-label="Nouvelle conversation">
                <Plus className="size-5" aria-hidden />
              </Button>
              <Button type="button" variant="ghost" size="icon" className="size-9 rounded-lg text-[var(--ask-ai-muted)] hover:bg-[var(--ask-ai-hover)] hover:text-[var(--ask-ai-text)]" onClick={handleExpand} aria-label="Ouvrir en plein écran">
                <Maximize2 className="size-4" aria-hidden />
              </Button>
              <Button type="button" variant="ghost" size="icon" className="size-9 rounded-lg text-[var(--ask-ai-muted)] hover:bg-[var(--ask-ai-hover)] hover:text-[var(--ask-ai-text)]" onClick={onClosePanel} aria-label="Fermer">
                <X className="size-5" aria-hidden />
              </Button>
            </div>
          </header>
        ) : null}

        {isFullscreen ? (
          <header className="relative flex h-11 shrink-0 items-center border-b border-[var(--ask-ai-border)] px-3 sm:px-4">
            <Button type="button" variant="ghost" size="icon" className="size-9 shrink-0 rounded-lg text-[var(--ask-ai-text)] hover:bg-[var(--ask-ai-hover)] lg:hidden" onClick={() => setMobileHistoryOpen(true)} aria-label="Historique">
              <PanelLeft className="size-5" aria-hidden />
            </Button>
            <span className="pointer-events-none absolute left-1/2 max-w-[min(60%,20rem)] -translate-x-1/2 truncate text-sm font-medium text-[var(--ask-ai-text)]">
              {activeTitle}
            </span>
            <div className="ml-auto flex shrink-0 items-center gap-0.5">
              <Button type="button" variant="ghost" size="icon" className="size-9 rounded-lg text-[var(--ask-ai-muted)] hover:bg-[var(--ask-ai-hover)] hover:text-[var(--ask-ai-text)]" onClick={onMinimizeFullscreen} aria-label="Réduire">
                <Minimize2 className="size-4" aria-hidden />
              </Button>
              <Button type="button" variant="ghost" size="icon" className="size-9 rounded-lg text-[var(--ask-ai-muted)] hover:bg-[var(--ask-ai-hover)] hover:text-[var(--ask-ai-text)]" onClick={onCloseFullscreen} aria-label="Fermer">
                <X className="size-5" aria-hidden />
              </Button>
            </div>
          </header>
        ) : null}

        {!isEmbedded ? (
          <header className="flex h-12 shrink-0 items-center gap-2 px-3 sm:px-4">
            <Button type="button" variant="ghost" size="icon" className="size-9 shrink-0 rounded-lg text-[var(--ask-ai-text)] hover:bg-[var(--ask-ai-hover)] lg:hidden" onClick={() => setMobileHistoryOpen(true)} aria-label="Historique">
              <PanelLeft className="size-5" aria-hidden />
            </Button>
            <Button type="button" variant="ghost" size="icon" className="hidden size-9 shrink-0 rounded-lg text-[var(--ask-ai-text)] hover:bg-[var(--ask-ai-hover)] lg:inline-flex" onClick={() => setSidebarCollapsed((v) => !v)} aria-label={sidebarCollapsed ? 'Afficher la barre latérale' : 'Masquer la barre latérale'}>
              <PanelLeft className="size-5" aria-hidden />
            </Button>
            <span className="truncate px-1 text-base font-medium text-[var(--ask-ai-text)]">{AFTER_LEAD_AI_PRODUCT_NAME}</span>
          </header>
        ) : null}

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {isEmbedded ? (
            embeddedBody
          ) : showWelcome ? (
            <div className={cn('flex h-0 min-h-0 flex-1 flex-col overflow-y-auto items-center justify-center px-4 pb-10')} onWheel={stopPageScroll}>
              <h1 className="mb-10 text-center text-[32px] font-normal tracking-tight text-[var(--ask-ai-text)] sm:text-[36px]">Par où commencer ?</h1>
              <AskAiComposer layout="centered" showSuggestions isGenerating={chat.isGenerating} onSend={(text) => void chat.sendMessage(text)} onStop={chat.stopGenerating} onSuggestion={handleSuggestion} />
            </div>
          ) : (
            <>
              <div className="ask-ai-messages-scroll h-0 min-h-0 flex-1 overflow-y-auto overflow-x-hidden" onWheel={stopPageScroll}>
                <AskAiMessageList messages={messages} userInitials={initials} userLabel={user?.fullName ?? user?.email} />
              </div>
              <AskAiComposer layout="bottom" isGenerating={chat.isGenerating} onSend={(text) => void chat.sendMessage(text)} onStop={chat.stopGenerating} />
            </>
          )}
        </div>
      </div>

      <Sheet open={mobileHistoryOpen} onOpenChange={setMobileHistoryOpen}>
        <SheetContent side="left" className="w-[min(100vw,280px)] border-[var(--ask-ai-border)] bg-[var(--ask-ai-sidebar)] p-0 text-[var(--ask-ai-text)]" showCloseButton>
          <AskAiConversationSidebar {...sidebarProps} className="h-full w-full" />
        </SheetContent>
      </Sheet>
    </div>
  )
}
