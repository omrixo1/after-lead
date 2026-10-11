import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { groupAskAiConversations } from '@/lib/ask-ai-conversation-groups'
import { buildAskAiMockReply } from '@/lib/ask-ai-mock-reply'
import {
  askAiStorageKey,
  createEmptyAskAiStore,
  deriveConversationTitle,
  loadAskAiStore,
  saveAskAiStore,
} from '@/lib/ask-ai-storage'
import type { AskAiConversation, AskAiMessage, AskAiStore } from '@/lib/ask-ai-types'

function newId() {
  return crypto.randomUUID()
}

function patchConversation(
  conversations: AskAiConversation[],
  id: string,
  patch: Partial<AskAiConversation>,
): AskAiConversation[] {
  return conversations.map((c) => (c.id === id ? { ...c, ...patch, updatedAt: new Date().toISOString() } : c))
}

function patchMessage(
  messages: AskAiMessage[],
  messageId: string,
  patch: Partial<AskAiMessage>,
): AskAiMessage[] {
  return messages.map((m) => (m.id === messageId ? { ...m, ...patch } : m))
}

export function useAskAiChat(userId: string | undefined, tenantId?: string) {
  const storageKey = userId ? askAiStorageKey(userId, tenantId) : null
  const [store, setStore] = useState<AskAiStore>(() => createEmptyAskAiStore())
  const [sidebarQuery, setSidebarQuery] = useState('')
  const [isGenerating, setIsGenerating] = useState(false)
  const streamAbortRef = useRef(0)

  useEffect(() => {
    if (!storageKey) return
    setStore(loadAskAiStore(storageKey))
  }, [storageKey])

  const persist = useCallback(
    (next: AskAiStore) => {
      setStore(next)
      if (storageKey) saveAskAiStore(storageKey, next)
    },
    [storageKey],
  )

  const activeConversation = useMemo(
    () => store.conversations.find((c) => c.id === store.activeConversationId) ?? null,
    [store.activeConversationId, store.conversations],
  )

  const filteredConversations = useMemo(() => {
    const q = sidebarQuery.trim().toLowerCase()
    if (!q) return store.conversations
    return store.conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q)),
    )
  }, [sidebarQuery, store.conversations])

  const conversationGroups = useMemo(
    () => groupAskAiConversations(filteredConversations),
    [filteredConversations],
  )

  const startNewConversation = useCallback(() => {
    const id = newId()
    const now = new Date().toISOString()
    const conversation: AskAiConversation = {
      id,
      title: 'Nouvelle conversation',
      messages: [],
      createdAt: now,
      updatedAt: now,
    }
    persist({
      ...store,
      activeConversationId: id,
      conversations: [conversation, ...store.conversations],
    })
    return id
  }, [persist, store])

  const selectConversation = useCallback(
    (id: string) => {
      persist({ ...store, activeConversationId: id })
    },
    [persist, store],
  )

  const deleteConversation = useCallback(
    (id: string) => {
      const conversations = store.conversations.filter((c) => c.id !== id)
      const activeConversationId =
        store.activeConversationId === id
          ? (conversations[0]?.id ?? null)
          : store.activeConversationId
      persist({ ...store, conversations, activeConversationId })
    },
    [persist, store],
  )

  const renameConversation = useCallback(
    (id: string, title: string) => {
      const trimmed = title.trim()
      if (!trimmed) return
      persist({
        ...store,
        conversations: patchConversation(store.conversations, id, { title: trimmed }),
      })
    },
    [persist, store],
  )

  const stopGenerating = useCallback(() => {
    streamAbortRef.current += 1
    setIsGenerating(false)
  }, [])

  const sendMessage = useCallback(
    async (raw: string) => {
      const text = raw.trim()
      if (!text || isGenerating) return

      let conversationId = store.activeConversationId
      let conversations = store.conversations

      if (!conversationId || !conversations.some((c) => c.id === conversationId)) {
        const id = newId()
        const now = new Date().toISOString()
        const created: AskAiConversation = {
          id,
          title: deriveConversationTitle(text),
          messages: [],
          createdAt: now,
          updatedAt: now,
        }
        conversations = [created, ...conversations]
        conversationId = id
      }

      const userMessage: AskAiMessage = {
        id: newId(),
        role: 'user',
        content: text,
        createdAt: new Date().toISOString(),
        status: 'complete',
      }

      const assistantId = newId()
      const assistantPlaceholder: AskAiMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        createdAt: new Date().toISOString(),
        status: 'streaming',
      }

      const conv = conversations.find((c) => c.id === conversationId)!
      const isFirstMessage = conv.messages.length === 0
      const title = isFirstMessage ? deriveConversationTitle(text) : conv.title

      const withUser = patchConversation(conversations, conversationId, {
        title,
        messages: [...conv.messages, userMessage, assistantPlaceholder],
      })

      persist({
        ...store,
        activeConversationId: conversationId,
        conversations: withUser,
      })

      setIsGenerating(true)
      const streamToken = streamAbortRef.current + 1
      streamAbortRef.current = streamToken

      const fullReply = buildAskAiMockReply(text)
      const chunkSize = Math.max(2, Math.floor(fullReply.length / 48))

      await new Promise<void>((resolve) => {
        let index = 0

        const tick = () => {
          if (streamAbortRef.current !== streamToken) {
            resolve()
            return
          }

          index = Math.min(fullReply.length, index + chunkSize)
          const slice = fullReply.slice(0, index)

          setStore((prev) => {
            const nextConversations = prev.conversations.map((c) => {
              if (c.id !== conversationId) return c
              return {
                ...c,
                updatedAt: new Date().toISOString(),
                messages: patchMessage(c.messages, assistantId, {
                  content: slice,
                  status: index >= fullReply.length ? 'complete' : 'streaming',
                }),
              }
            })
            const next = { ...prev, conversations: nextConversations }
            if (storageKey) saveAskAiStore(storageKey, next)
            return next
          })

          if (index >= fullReply.length) {
            setIsGenerating(false)
            resolve()
            return
          }
          window.setTimeout(tick, 18)
        }

        window.setTimeout(tick, 120)
      })
    },
    [isGenerating, persist, storageKey, store],
  )

  return {
    store,
    activeConversation,
    conversationGroups,
    sidebarQuery,
    setSidebarQuery,
    isGenerating,
    startNewConversation,
    selectConversation,
    deleteConversation,
    renameConversation,
    sendMessage,
    stopGenerating,
  }
}
