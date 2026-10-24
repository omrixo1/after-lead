import {
  Check,
  ChevronDown,
  Copy,
  Maximize2,
  Minimize2,
  Plus,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { AskAiComposer } from '@/components/ask-ai/ask-ai-composer'
import { useAskAiHost } from '@/components/ask-ai/ask-ai-host-context'
import { AskAiMarkdown } from '@/components/ask-ai/ask-ai-markdown'
import { Button } from '@/components/ui/button'
import {
  createAiConversation,
  deleteAiConversation,
  getAiConversation,
  listAiConversations,
  renameAiConversation,
  searchAiMentions,
  setAiFeedback,
  streamAiChat,
  type AiConversationSummary,
  type AiEntity,
  type AiMentionItem,
  type AiMessage,
} from '@/lib/ask-ai-api'
import { getAppLocale, useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const SUPPORT_URL = 'https://wa.me/21600000000'

type UiMessage = AiMessage & { streaming?: boolean }

function greetingKey(): MessageKey {
  const h = new Date().getHours()
  if (h < 12) return 'assistant.greeting.morning'
  if (h < 18) return 'assistant.greeting.afternoon'
  return 'assistant.greeting.evening'
}

const SUGGESTIONS: Array<{
  titleKey: MessageKey
  descKey: MessageKey
  prompt: string
  icon: typeof Sparkles
}> = [
  {
    titleKey: 'assistant.suggest.daySummary',
    descKey: 'assistant.suggest.daySummaryDesc',
    prompt: 'Fais-moi un résumé de la journée : KPIs, points d’attention.',
    icon: Sparkles,
  },
  {
    titleKey: 'assistant.suggest.lateConfirm',
    descKey: 'assistant.suggest.lateConfirmDesc',
    prompt: 'Quelles commandes sont en retard de confirmation ?',
    icon: Sparkles,
  },
  {
    titleKey: 'assistant.suggest.orderStatus',
    descKey: 'assistant.suggest.orderStatusDesc',
    prompt: 'Où en est la commande — utilise @ pour en citer une.',
    icon: Sparkles,
  },
  {
    titleKey: 'assistant.suggest.deliveryGov',
    descKey: 'assistant.suggest.deliveryGovDesc',
    prompt: 'Quel est le taux de livraison par gouvernorat ?',
    icon: Sparkles,
  },
  {
    titleKey: 'assistant.suggest.connectCarrier',
    descKey: 'assistant.suggest.connectCarrierDesc',
    prompt: 'Comment connecter un transporteur dans After Lead ?',
    icon: Sparkles,
  },
]

export function AskAiPanel() {
  const { open, expanded, closePanel, setExpanded } = useAskAiHost()
  const { token, user } = useAuth()
  const { t } = useI18n()
  const location = useLocation()
  const [history, setHistory] = useState<AiConversationSummary[]>([])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [messages, setMessages] = useState<UiMessage[]>([])
  const [title, setTitle] = useState('Nouvelle conversation')
  const [historyOpen, setHistoryOpen] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mentions, setMentions] = useState<AiMentionItem[]>([])
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const firstName =
    user?.fullName?.trim().split(/\s+/)[0] ||
    user?.email?.split('@')[0] ||
    'là'

  const width = expanded ? 720 : 420

  const reloadHistory = useCallback(async () => {
    if (!token) return
    try {
      const rows = await listAiConversations(token)
      setHistory(rows)
    } catch {
      /* ignore */
    }
  }, [token])

  useEffect(() => {
    if (open) void reloadHistory()
  }, [open, reloadHistory])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
  }, [messages, generating])

  const loadConversation = async (id: string) => {
    if (!token) return
    const conv = await getAiConversation(token, id)
    setConversationId(conv.id)
    setTitle(conv.title)
    setMessages(conv.messages)
    setHistoryOpen(false)
    setError(null)
  }

  const startNew = async () => {
    if (!token) return
    abortRef.current?.abort()
    setGenerating(false)
    const conv = await createAiConversation(token)
    setConversationId(conv.id)
    setTitle(conv.title)
    setMessages([])
    setError(null)
    void reloadHistory()
  }

  const onSearchMentions = useCallback(
    async (q: string) => {
      if (!token || !q.trim()) {
        setMentions([])
        return
      }
      try {
        const res = await searchAiMentions(token, q)
        setMentions(res.items)
      } catch {
        setMentions([])
      }
    },
    [token],
  )

  const send = async (text: string, picked: AiEntity[]) => {
    if (!token || generating) return
    setError(null)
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
              m.id === streamId
                ? { ...m, content: m.content + ev.text }
                : m,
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
                    streaming: false,
                  }
                : m,
            ),
          )
          void reloadHistory()
        } else if (ev.type === 'error') {
          const msg =
            ev.code === 'AI_QUOTA_EXCEEDED'
              ? t('assistant.quotaExceeded')
              : ev.message || t('assistant.error')
          setError(msg)
          setMessages((prev) => prev.filter((m) => m.id !== streamId))
        }
      },
    })
    setGenerating(false)
    abortRef.current = null
  }

  const showWelcome = messages.length === 0

  const panel = (
    <aside
      className={cn(
        'flex h-full min-h-0 flex-col border-l border-neutral-200 bg-[#fafafa] dark:border-white/10 dark:bg-[#141414]',
        'transition-[width] duration-200 ease-out',
      )}
      style={{ width }}
      aria-label={t('assistant.open')}
    >
      <header className="flex shrink-0 items-center gap-1 border-b border-neutral-200 px-3 py-2 dark:border-white/10">
        <div className="relative min-w-0 flex-1">
          <button
            type="button"
            className="flex max-w-full items-center gap-1 rounded-lg px-2 py-1.5 text-start text-[13px] font-medium hover:bg-neutral-100 dark:hover:bg-white/5"
            onClick={() => setHistoryOpen((v) => !v)}
          >
            <span className="truncate">{title}</span>
            <ChevronDown className="size-3.5 shrink-0 text-neutral-400" />
          </button>
          {historyOpen ? (
            <div className="absolute start-0 top-full z-20 mt-1 w-[min(100%,320px)] overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xl dark:border-white/10 dark:bg-[#1a1a1a]">
              <div className="max-h-64 overflow-auto p-1">
                {history.length === 0 ? (
                  <p className="px-2 py-3 text-[12px] text-neutral-500">
                    {t('assistant.emptyHistory')}
                  </p>
                ) : (
                  history.map((h) => (
                    <div
                      key={h.id}
                      className="group flex items-center gap-1 rounded-lg hover:bg-neutral-50 dark:hover:bg-white/5"
                    >
                      <button
                        type="button"
                        className="min-w-0 flex-1 truncate px-2 py-2 text-start text-[13px]"
                        onClick={() => void loadConversation(h.id)}
                      >
                        {h.title}
                      </button>
                      <button
                        type="button"
                        className="hidden size-7 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-100 group-hover:flex dark:hover:bg-white/10"
                        title={t('assistant.rename')}
                        onClick={async () => {
                          const next = window.prompt(t('assistant.rename'), h.title)
                          if (!next?.trim() || !token) return
                          await renameAiConversation(token, h.id, next.trim())
                          if (h.id === conversationId) setTitle(next.trim())
                          void reloadHistory()
                        }}
                      >
                        <Sparkles className="size-3" />
                      </button>
                      <button
                        type="button"
                        className="me-1 hidden size-7 items-center justify-center rounded-md text-red-500 hover:bg-red-50 group-hover:flex dark:hover:bg-red-950/40"
                        title={t('assistant.delete')}
                        onClick={async () => {
                          if (!token) return
                          if (!window.confirm(t('assistant.delete'))) return
                          await deleteAiConversation(token, h.id)
                          if (h.id === conversationId) {
                            setConversationId(null)
                            setMessages([])
                            setTitle('Nouvelle conversation')
                          }
                          void reloadHistory()
                        }}
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}
        </div>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-8"
          aria-label={t('assistant.newChat')}
          onClick={() => void startNew()}
        >
          <Plus className="size-4" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-8"
          aria-label={expanded ? t('assistant.collapse') : t('assistant.expand')}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? (
            <Minimize2 className="size-4" />
          ) : (
            <Maximize2 className="size-4" />
          )}
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-8"
          aria-label={t('assistant.close')}
          onClick={closePanel}
        >
          <X className="size-4" />
        </Button>
      </header>

      <a
        href={SUPPORT_URL}
        target="_blank"
        rel="noreferrer"
        className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-200/80 bg-amber-50 px-3 py-2 text-[12px] text-amber-950 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <span>{t('assistant.supportBanner')}</span>
        <span className="font-medium underline-offset-2 hover:underline">
          → {t('assistant.supportLink')}
        </span>
      </a>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {showWelcome ? (
          <div className="mx-auto flex max-w-md flex-col items-center pt-6 text-center">
            <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900">
              <Sparkles className="size-5" />
            </div>
            <h2 className="text-[22px] font-semibold tracking-tight">
              {t(greetingKey(), { name: firstName })}
            </h2>
            <p className="mt-1 text-[13px] text-neutral-500">{t('assistant.subtitle')}</p>
            <div className="mt-6 grid w-full gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s.titleKey}
                  type="button"
                  onClick={() => void send(s.prompt, [])}
                  className="flex items-start gap-3 rounded-xl border border-neutral-200 bg-white px-3 py-3 text-start transition hover:border-neutral-300 hover:bg-neutral-50 dark:border-white/10 dark:bg-[#1a1a1a] dark:hover:bg-white/5"
                >
                  <s.icon className="mt-0.5 size-4 shrink-0 text-neutral-400" />
                  <span>
                    <span className="block text-[13px] font-medium">{t(s.titleKey)}</span>
                    <span className="mt-0.5 block text-[12px] text-neutral-500">
                      {t(s.descKey)}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto flex max-w-xl flex-col gap-4">
            {messages.map((m) => (
              <div
                key={m.id}
                className={cn(
                  'rounded-2xl px-3.5 py-3',
                  m.role === 'user'
                    ? 'ms-8 bg-neutral-900 text-[13px] text-white dark:bg-white dark:text-neutral-900'
                    : 'me-2 border border-neutral-200 bg-white dark:border-white/10 dark:bg-[#1a1a1a]',
                )}
              >
                {m.role === 'user' ? (
                  <p className="whitespace-pre-wrap">{m.content}</p>
                ) : (
                  <>
                    {m.streaming && !m.content ? (
                      <p className="text-[13px] text-neutral-400">{t('assistant.loading')}</p>
                    ) : (
                      <AskAiMarkdown content={m.content} entities={m.entities} />
                    )}
                    {!m.streaming && m.content ? (
                      <div className="mt-2 flex items-center gap-1 border-t border-neutral-100 pt-2 dark:border-white/5">
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-neutral-500 hover:bg-neutral-50 dark:hover:bg-white/5"
                          onClick={async () => {
                            await navigator.clipboard.writeText(m.content)
                            setCopiedId(m.id)
                            setTimeout(() => setCopiedId(null), 1500)
                          }}
                        >
                          {copiedId === m.id ? (
                            <Check className="size-3" />
                          ) : (
                            <Copy className="size-3" />
                          )}
                          {copiedId === m.id ? t('assistant.copied') : t('assistant.copy')}
                        </button>
                        <button
                          type="button"
                          className={cn(
                            'rounded-md p-1 text-neutral-400 hover:bg-neutral-50 dark:hover:bg-white/5',
                            m.feedback === 1 && 'text-emerald-600',
                          )}
                          aria-label={t('assistant.feedbackUp')}
                          onClick={() => {
                            if (!token) return
                            void setAiFeedback(token, m.id, m.feedback === 1 ? null : 1)
                            setMessages((prev) =>
                              prev.map((x) =>
                                x.id === m.id
                                  ? { ...x, feedback: x.feedback === 1 ? null : 1 }
                                  : x,
                              ),
                            )
                          }}
                        >
                          <ThumbsUp className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          className={cn(
                            'rounded-md p-1 text-neutral-400 hover:bg-neutral-50 dark:hover:bg-white/5',
                            m.feedback === -1 && 'text-red-500',
                          )}
                          aria-label={t('assistant.feedbackDown')}
                          onClick={() => {
                            if (!token) return
                            void setAiFeedback(token, m.id, m.feedback === -1 ? null : -1)
                            setMessages((prev) =>
                              prev.map((x) =>
                                x.id === m.id
                                  ? { ...x, feedback: x.feedback === -1 ? null : -1 }
                                  : x,
                              ),
                            )
                          }}
                        >
                          <ThumbsDown className="size-3.5" />
                        </button>
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            ))}
          </div>
        )}
        {error ? (
          <p
            className="mx-auto mt-3 max-w-xl rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
            role="alert"
          >
            {error}
          </p>
        ) : null}
      </div>

      <div className="shrink-0 border-t border-neutral-200 bg-[#fafafa] p-3 dark:border-white/10 dark:bg-[#141414]">
        <AskAiComposer
          generating={generating}
          mentions={mentions}
          onSearchMentions={onSearchMentions}
          onSend={(text, ents) => void send(text, ents)}
          onStop={() => abortRef.current?.abort()}
        />
      </div>
    </aside>
  )

  if (!open) return null
  return panel
}

export function AskAiTopbarButton() {
  const { open, togglePanel } = useAskAiHost()
  const { t } = useI18n()
  const isMac = useMemo(
    () =>
      typeof navigator !== 'undefined' &&
      /Mac|iPhone|iPad/.test(navigator.platform),
    [],
  )

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn(
          'size-[32px] rounded-[8px] text-[#303030] hover:bg-[#f1f1f1] sm:hidden',
          'dark:text-[#e3e3e3] dark:hover:bg-white/10',
          open && 'bg-[#f1f1f1] dark:bg-white/10',
        )}
        onClick={togglePanel}
        aria-pressed={open}
        aria-label={t('assistant.open')}
      >
        <Sparkles className="size-[18px]" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={cn(
          'hidden h-8 gap-1.5 rounded-[8px] px-2.5 text-[13px] font-medium text-[#303030] hover:bg-[#f1f1f1] sm:inline-flex',
          'dark:text-[#e3e3e3] dark:hover:bg-white/10',
          open && 'bg-[#f1f1f1] dark:bg-white/10',
        )}
        onClick={togglePanel}
        aria-pressed={open}
        aria-label={t('assistant.open')}
      >
        <Sparkles className="size-3.5" />
        <span>{t('assistant.open')}</span>
        <kbd className="ms-0.5 hidden rounded border border-neutral-200 px-1 text-[10px] font-normal text-neutral-400 lg:inline dark:border-white/10">
          {isMac ? '⌘J' : 'Ctrl+J'}
        </kbd>
      </Button>
    </>
  )
}
