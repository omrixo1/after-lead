import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useLocation } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import {
  createAiConversation,
  deleteAiConversation,
  getAiConversation,
  getAiQuota,
  listAiConversations,
  renameAiConversation,
  searchAiMentions,
  setAiFeedback,
  streamAiChat,
  type AiConversationSummary,
  type AiEntity,
  type AiMentionItem,
  type AiMessage,
  type AiQuota,
} from '@/lib/ask-ai-api'
import { getAppLocale, useI18n } from '@/lib/i18n'

export type UiMessage = AiMessage & { streaming?: boolean }

export type AskAiErrorState = {
  message: string
  code?: string
  requestId?: string
  /** Last user text + mentions for retry. */
  retryPayload?: { text: string; mentions: AiEntity[] }
}

type AskAiSessionValue = {
  history: AiConversationSummary[]
  conversationId: string | null
  title: string
  messages: UiMessage[]
  draft: string
  setDraft: (v: string) => void
  generating: boolean
  error: AskAiErrorState | null
  setError: (v: AskAiErrorState | null) => void
  retryLast: () => Promise<void>
  mentions: AiMentionItem[]
  mentionsLoading: boolean
  firstName: string
  quota: AiQuota | null
  reloadQuota: () => Promise<void>
  reloadHistory: () => Promise<void>
  loadConversation: (id: string) => Promise<void>
  startNew: () => Promise<string | null>
  send: (text: string, picked: AiEntity[]) => Promise<void>
  stop: () => void
  onSearchMentions: (q: string) => void
  rename: (id: string, title: string) => Promise<void>
  remove: (id: string) => Promise<void>
  feedback: (messageId: string, value: 1 | -1 | null) => Promise<void>
  clearLocal: () => void
}

const AskAiSessionContext = createContext<AskAiSessionValue | null>(null)

export function AskAiSessionProvider({ children }: { children: ReactNode }) {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const location = useLocation()
  const [history, setHistory] = useState<AiConversationSummary[]>([])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [messages, setMessages] = useState<UiMessage[]>([])
  const [title, setTitle] = useState(() => t('assistant.newChat'))
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<AskAiErrorState | null>(null)
  const [mentions, setMentions] = useState<AiMentionItem[]>([])
  const [mentionsLoading, setMentionsLoading] = useState(false)
  const [draft, setDraft] = useState('')
  const [quota, setQuota] = useState<AiQuota | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const firstName =
    user?.fullName?.trim().split(/\s+/)[0] ||
    user?.email?.split('@')[0] ||
    'là'

  // Nothing is fetched on mount: the panel / full-screen page call these when they open.
  // Concurrent calls (StrictMode, panel + page) share one request.
  const historyInflight = useRef<Promise<void> | null>(null)
  const quotaInflight = useRef<Promise<void> | null>(null)

  const reloadHistory = useCallback(() => {
    if (!token) return Promise.resolve()
    if (!historyInflight.current) {
      historyInflight.current = listAiConversations(token)
        .then((rows) => setHistory(rows))
        .catch(() => undefined)
        .finally(() => {
          historyInflight.current = null
        })
    }
    return historyInflight.current
  }, [token])

  const reloadQuota = useCallback(() => {
    if (!token) return Promise.resolve()
    if (!quotaInflight.current) {
      quotaInflight.current = getAiQuota(token)
        .then((q) => setQuota(q))
        .catch(() => undefined)
        .finally(() => {
          quotaInflight.current = null
        })
    }
    return quotaInflight.current
  }, [token])

  const loadConversation = useCallback(
    async (id: string) => {
      if (!token) return
      const conv = await getAiConversation(token, id)
      setConversationId(conv.id)
      setTitle(conv.title)
      setMessages(conv.messages)
      setDraft('')
      setError(null)
    },
    [token],
  )

  const startNew = useCallback(async () => {
    if (!token) return null
    abortRef.current?.abort()
    setGenerating(false)
    const conv = await createAiConversation(token)
    setConversationId(conv.id)
    setTitle(conv.title)
    setMessages([])
    setDraft('')
    setError(null)
    void reloadHistory()
    return conv.id
  }, [token, reloadHistory])

  const clearLocal = useCallback(() => {
    abortRef.current?.abort()
    setGenerating(false)
    setConversationId(null)
    setMessages([])
    setTitle(t('assistant.newChat'))
    setDraft('')
    setError(null)
  }, [t])

  const onSearchMentions = useCallback(
    async (q: string) => {
      if (!token || !q.trim()) {
        setMentions([])
        setMentionsLoading(false)
        return
      }
      setMentionsLoading(true)
      try {
        const res = await searchAiMentions(token, q)
        setMentions(res.items)
      } catch {
        setMentions([])
      } finally {
        setMentionsLoading(false)
      }
    },
    [token],
  )

  const stop = useCallback(() => {
    abortRef.current?.abort()
    setGenerating(false)
  }, [])

  const send = useCallback(
    async (text: string, picked: AiEntity[]) => {
      if (!token || generating) return
      setError(null)
      setDraft('')
      const userMsg: UiMessage = {
        id: `local-u-${Date.now()}`,
        role: 'user',
        content: text,
        entities: picked,
        feedback: null,
        createdAt: new Date().toISOString(),
      }
      const streamId = `local-a-${Date.now()}`
      setMessages((prev) => [
        ...prev,
        userMsg,
        {
          id: streamId,
          role: 'assistant',
          content: '',
          entities: null,
          feedback: null,
          createdAt: new Date().toISOString(),
          streaming: true,
        },
      ])
      setGenerating(true)
      const ac = new AbortController()
      abortRef.current = ac

      await streamAiChat({
        token,
        message: text,
        conversationId,
        locale: getAppLocale(),
        pagePath: location.pathname,
        mentions: picked,
        signal: ac.signal,
        onEvent: (ev) => {
          if (ev.type === 'meta') {
            setConversationId(ev.conversationId)
          } else if (ev.type === 'delta') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === streamId ? { ...m, content: m.content + ev.text } : m,
              ),
            )
          } else if (ev.type === 'done') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === streamId
                  ? {
                      ...m,
                      id: ev.messageId,
                      content: ev.content,
                      entities: ev.entities,
                      links: ev.links ?? null,
                      followups: ev.followups ?? null,
                      intentId: ev.intentId ?? null,
                      fastPath: ev.fastPath ?? false,
                      streaming: false,
                    }
                  : m,
              ),
            )
            if (ev.quota) setQuota(ev.quota)
            void reloadHistory()
            void reloadQuota()
          } else if (ev.type === 'error') {
            const msg = friendlyAiErrorMessage(ev.code, ev.message, t)
            setError({
              message: msg,
              code: ev.code,
              requestId: ev.requestId,
              retryPayload: { text, mentions: picked },
            })
            setMessages((prev) => prev.filter((m) => m.id !== streamId))
            if (ev.code === 'AI_QUOTA_EXCEEDED') void reloadQuota()
          }
        },
      })
      setGenerating(false)
      abortRef.current = null
    },
    [token, generating, conversationId, location.pathname, reloadHistory, reloadQuota, t],
  )

  const retryLast = useCallback(async () => {
    const payload = error?.retryPayload
    if (!payload) return
    setError(null)
    await send(payload.text, payload.mentions)
  }, [error, send])

  const rename = useCallback(
    async (id: string, next: string) => {
      if (!token) return
      await renameAiConversation(token, id, next)
      if (id === conversationId) setTitle(next)
      void reloadHistory()
    },
    [token, conversationId, reloadHistory],
  )

  const remove = useCallback(
    async (id: string) => {
      if (!token) return
      await deleteAiConversation(token, id)
      if (id === conversationId) clearLocal()
      void reloadHistory()
    },
    [token, conversationId, clearLocal, reloadHistory],
  )

  const feedback = useCallback(
    async (messageId: string, value: 1 | -1 | null) => {
      if (!token) return
      await setAiFeedback(token, messageId, value)
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, feedback: value } : m)),
      )
    },
    [token],
  )

  const value = useMemo(
    () => ({
      history,
      conversationId,
      title,
      messages,
      draft,
      setDraft,
      generating,
      error,
      setError,
      retryLast,
      mentions,
      mentionsLoading,
      firstName,
      quota,
      reloadQuota,
      reloadHistory,
      loadConversation,
      startNew,
      send,
      stop,
      onSearchMentions,
      rename,
      remove,
      feedback,
      clearLocal,
    }),
    [
      history,
      conversationId,
      title,
      messages,
      draft,
      generating,
      error,
      retryLast,
      mentions,
      mentionsLoading,
      firstName,
      quota,
      reloadQuota,
      reloadHistory,
      loadConversation,
      startNew,
      send,
      stop,
      onSearchMentions,
      rename,
      remove,
      feedback,
      clearLocal,
    ],
  )

  return (
    <AskAiSessionContext.Provider value={value}>
      {children}
    </AskAiSessionContext.Provider>
  )
}

function friendlyAiErrorMessage(
  code: string | undefined,
  serverMessage: string | undefined,
  t: (key: Parameters<ReturnType<typeof useI18n>['t']>[0]) => string,
): string {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return t('assistant.errorNetwork')
  }
  switch (code) {
    case 'AI_QUOTA_EXCEEDED':
      return t('assistant.quotaDailyExceeded')
    case 'AI_ACCESS_DENIED':
      return t('assistant.errorNoPermission')
    case 'AI_DISABLED':
      return t('assistant.errorDisabled')
    case 'AI_PROVIDER_TIMEOUT':
      return t('assistant.errorTimeout')
    case 'AI_PROVIDER_UNAVAILABLE':
      return t('assistant.errorUnavailable')
    case 'NETWORK_ERROR':
      return t('assistant.errorNetwork')
    default:
      break
  }
  if (
    serverMessage &&
    !/\/Users\/|ENOENT|node_modules|at\s+\S+\s+\(/.test(serverMessage)
  ) {
    return serverMessage
  }
  return t('assistant.errorRetry')
}

export function useAskAiSession() {
  const ctx = useContext(AskAiSessionContext)
  if (!ctx) throw new Error('useAskAiSession must be used within AskAiSessionProvider')
  return ctx
}
