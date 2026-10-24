import { useMotionEnabled } from '@afterlead/ui'
import {
  BarChart3,
  Check,
  ChevronDown,
  Copy,
  MapPin,
  Maximize2,
  Minimize2,
  PackageSearch,
  PhoneCall,
  Plus,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Truck,
  X,
  type LucideIcon,
} from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { AskAiComposer } from '@/components/ask-ai/ask-ai-composer'
import { AskAiDotsCanvas } from '@/components/ask-ai/ask-ai-dots-canvas'
import { useAskAiHost } from '@/components/ask-ai/ask-ai-host-context'
import { AskAiMarkdown } from '@/components/ask-ai/ask-ai-markdown'
import { AskAiMark3d, AskAiSparkleIcon } from '@/components/ask-ai/ask-ai-mark-3d'
import { Button } from '@/components/ui/button'
import { useMediaQuery } from '@/hooks/use-media-query'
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

import './ask-ai.css'

const SUPPORT_URL = 'https://wa.me/21600000000'
const PANEL_NARROW = 420
const PANEL_WIDE = 720
/** Spring open / push / expand — brief. */
const PANEL_SPRING = { type: 'spring' as const, stiffness: 380, damping: 36 }
const CLOSE_EASE = { duration: 0.18, ease: [0.4, 0, 1, 1] as const }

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
  icon: LucideIcon
}> = [
  {
    titleKey: 'assistant.suggest.daySummary',
    descKey: 'assistant.suggest.daySummaryDesc',
    prompt: 'Fais-moi un résumé de la journée : KPIs, points d’attention.',
    icon: BarChart3,
  },
  {
    titleKey: 'assistant.suggest.lateConfirm',
    descKey: 'assistant.suggest.lateConfirmDesc',
    prompt: 'Quelles commandes sont en retard de confirmation ?',
    icon: PhoneCall,
  },
  {
    titleKey: 'assistant.suggest.orderStatus',
    descKey: 'assistant.suggest.orderStatusDesc',
    prompt: 'Où en est la commande — utilise @ pour en citer une.',
    icon: PackageSearch,
  },
  {
    titleKey: 'assistant.suggest.deliveryGov',
    descKey: 'assistant.suggest.deliveryGovDesc',
    prompt: 'Quel est le taux de livraison par gouvernorat ?',
    icon: MapPin,
  },
  {
    titleKey: 'assistant.suggest.connectCarrier',
    descKey: 'assistant.suggest.connectCarrierDesc',
    prompt: 'Comment connecter un transporteur dans After Lead ?',
    icon: Truck,
  },
]

function nearBottom(el: HTMLElement, threshold = 48) {
  return el.scrollHeight - el.scrollTop - el.clientHeight < threshold
}

export function AskAiPanel() {
  const { open, expanded, closePanel, setExpanded, assistantAvailable } =
    useAskAiHost()
  const { token, user } = useAuth()
  const { t, locale } = useI18n()
  const location = useLocation()
  const motionEnabled = useMotionEnabled()
  const reduceMotion = useReducedMotion()
  const pushLayout = useMediaQuery('(min-width: 1440px)')
  const enterX = locale === 'ar' ? '-100%' : '100%'
  const [history, setHistory] = useState<AiConversationSummary[]>([])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [messages, setMessages] = useState<UiMessage[]>([])
  const [title, setTitle] = useState('Nouvelle conversation')
  const [historyOpen, setHistoryOpen] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mentions, setMentions] = useState<AiMentionItem[]>([])
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const abortRef = useRef<AbortController | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickBottom = useRef(true)

  const firstName =
    user?.fullName?.trim().split(/\s+/)[0] ||
    user?.email?.split('@')[0] ||
    'là'

  const targetWidth = expanded ? PANEL_WIDE : PANEL_NARROW
  const showWelcome = messages.length === 0 && !draft.trim()
  const showConversation = messages.length > 0 || Boolean(draft.trim())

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
    const el = scrollRef.current
    if (!el || !stickBottom.current) return
    el.scrollTo({
      top: el.scrollHeight,
      behavior: motionEnabled ? 'smooth' : 'auto',
    })
  }, [messages, generating, motionEnabled])

  const onScroll = () => {
    const el = scrollRef.current
    if (!el) return
    stickBottom.current = nearBottom(el)
  }

  const loadConversation = async (id: string) => {
    if (!token) return
    const conv = await getAiConversation(token, id)
    setConversationId(conv.id)
    setTitle(conv.title)
    setMessages(conv.messages)
    setDraft('')
    setHistoryOpen(false)
    setError(null)
    stickBottom.current = true
  }

  const startNew = async () => {
    if (!token) return
    abortRef.current?.abort()
    setGenerating(false)
    const conv = await createAiConversation(token)
    setConversationId(conv.id)
    setTitle(conv.title)
    setMessages([])
    setDraft('')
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
    setDraft('')
    stickBottom.current = true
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

  const panelInner = (
    <>
      <AskAiDotsCanvas
        active={open}
        className="pointer-events-none absolute inset-0 z-0"
      />
      <motion.div
        className="relative z-10 flex min-h-0 flex-1 flex-col"
        initial={motionEnabled ? { opacity: 0, y: 6 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={
          motionEnabled
            ? { ...PANEL_SPRING, delay: 0.06 }
            : { duration: 0 }
        }
      >
        <header className="flex shrink-0 items-center gap-1 px-3 pb-1 pt-2">
          <div className="relative min-w-0 flex-1">
            <button
              type="button"
              className="flex max-w-full items-center gap-1 rounded-lg px-2 py-1.5 text-start text-[13px] font-medium hover:bg-[var(--ask-ai-card-hover)]"
              onClick={() => setHistoryOpen((v) => !v)}
            >
              <span className="truncate">{title}</span>
              <ChevronDown className="size-3.5 shrink-0 text-[var(--ask-ai-muted)]" />
            </button>
            {historyOpen ? (
              <div className="absolute start-0 top-full z-20 mt-1 w-[min(100%,320px)] overflow-hidden rounded-xl border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card)] shadow-xl">
                <div className="max-h-64 overflow-auto p-1">
                  {history.length === 0 ? (
                    <p className="px-2 py-3 text-[12px] text-[var(--ask-ai-muted)]">
                      {t('assistant.emptyHistory')}
                    </p>
                  ) : (
                    history.map((h) => (
                      <div
                        key={h.id}
                        className="group flex items-center gap-1 rounded-lg hover:bg-[var(--ask-ai-card-hover)]"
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
                          className="hidden size-7 items-center justify-center rounded-md text-[var(--ask-ai-muted)] hover:bg-[var(--ask-ai-card)] group-hover:flex"
                          title={t('assistant.rename')}
                          onClick={async () => {
                            const next = window.prompt(t('assistant.rename'), h.title)
                            if (!next?.trim() || !token) return
                            await renameAiConversation(token, h.id, next.trim())
                            if (h.id === conversationId) setTitle(next.trim())
                            void reloadHistory()
                          }}
                        >
                          <AskAiSparkleIcon className="size-3" />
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

        <div className="shrink-0 px-3 pb-2">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card)] px-3 py-2.5">
            <p className="text-[13px] text-[var(--ask-ai-fg)]">
              {t('assistant.supportBanner')}
            </p>
            <a
              href={SUPPORT_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 shrink-0 items-center rounded-lg border border-[var(--ask-ai-border)] bg-transparent px-3 text-[12px] font-medium text-[var(--ask-ai-fg)] transition hover:bg-[var(--ask-ai-card-hover)]"
            >
              {t('assistant.supportLink')}
            </a>
          </div>
        </div>

        <div
          ref={scrollRef}
          onScroll={onScroll}
          className="relative min-h-0 flex-1 overflow-y-auto px-4 py-3"
        >
          <AnimatePresence mode="popLayout" initial={false}>
            {showWelcome ? (
              <motion.div
                key="welcome"
                initial={false}
                exit={
                  motionEnabled
                    ? {
                        opacity: 0,
                        scale: 0.98,
                        transition: { duration: 0.16 },
                      }
                    : { opacity: 0, transition: { duration: 0 } }
                }
                className="mx-auto flex max-w-md flex-col items-center pt-4 text-center"
              >
                <AskAiMark3d className="mb-5" />
                <h2 className="text-[20px] font-semibold leading-7 tracking-tight text-[var(--ask-ai-fg)]">
                  {t(greetingKey(), { name: firstName })}
                </h2>
                <p className="mt-1 text-[13px] text-[var(--ask-ai-muted)]">
                  {t('assistant.subtitle')}
                </p>
                <div className="mt-6 flex w-full flex-col gap-2">
                  {SUGGESTIONS.map((s, i) => (
                    <motion.button
                      key={s.titleKey}
                      type="button"
                      initial={
                        motionEnabled
                          ? { opacity: 0, y: 8 }
                          : false
                      }
                      animate={{ opacity: 1, y: 0 }}
                      transition={
                        motionEnabled
                          ? {
                              ...PANEL_SPRING,
                              delay: 0.08 + i * 0.04,
                            }
                          : { duration: 0 }
                      }
                      whileHover={
                        motionEnabled
                          ? { y: -1, transition: { duration: 0.12 } }
                          : undefined
                      }
                      whileTap={
                        motionEnabled ? { scale: 0.98 } : undefined
                      }
                      onClick={() => void send(s.prompt, [])}
                      className="ask-ai-suggest flex w-full items-center gap-3 rounded-xl border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card)] px-3 py-3 text-start will-change-transform"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card-hover)] text-[var(--ask-ai-fg)]">
                        <s.icon className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[14px] font-medium leading-5">
                          {t(s.titleKey)}
                        </span>
                        <span className="mt-0.5 block text-[13px] leading-4 text-[var(--ask-ai-muted)]">
                          {t(s.descKey)}
                        </span>
                      </span>
                    </motion.button>
                  ))}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>

          <AnimatePresence mode="popLayout" initial={false}>
            {showConversation ? (
              <motion.div
                key="conversation"
                initial={
                  motionEnabled ? { opacity: 0, y: 12 } : false
                }
                animate={{ opacity: 1, y: 0 }}
                transition={
                  motionEnabled
                    ? { duration: 0.16, ease: [0.2, 0, 0, 1] }
                    : { duration: 0 }
                }
                className="mx-auto flex max-w-xl flex-col gap-4"
              >
                {messages.map((m) => (
                  <motion.div
                    key={m.id}
                    layout={motionEnabled && !reduceMotion}
                    initial={
                      motionEnabled
                        ? m.role === 'user'
                          ? { opacity: 0, scale: 0.96 }
                          : { opacity: 0, y: 8 }
                        : false
                    }
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={
                      motionEnabled
                        ? { duration: 0.14, ease: [0.2, 0, 0, 1] }
                        : { duration: 0 }
                    }
                    className={cn(
                      'rounded-2xl px-3.5 py-3 will-change-transform',
                      m.role === 'user'
                        ? 'ms-8 bg-neutral-900 text-[13px] text-white dark:bg-white dark:text-neutral-900'
                        : 'me-2 border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card)]',
                    )}
                  >
                    {m.role === 'user' ? (
                      <p className="whitespace-pre-wrap">{m.content}</p>
                    ) : (
                      <>
                        {m.streaming && !m.content ? (
                          <p className="text-[13px] text-[var(--ask-ai-muted)]">
                            {t('assistant.loading')}
                            <span className="ask-ai-caret ms-0.5" />
                          </p>
                        ) : (
                          <div className="relative">
                            <AskAiMarkdown
                              content={m.content}
                              entities={m.entities}
                              className={
                                !m.streaming
                                  ? 'ask-ai-md-enter'
                                  : undefined
                              }
                            />
                            {m.streaming ? (
                              <span className="ask-ai-caret inline-block align-text-bottom" />
                            ) : null}
                          </div>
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
                              {copiedId === m.id
                                ? t('assistant.copied')
                                : t('assistant.copy')}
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
                                void setAiFeedback(
                                  token,
                                  m.id,
                                  m.feedback === 1 ? null : 1,
                                )
                                setMessages((prev) =>
                                  prev.map((x) =>
                                    x.id === m.id
                                      ? {
                                          ...x,
                                          feedback: x.feedback === 1 ? null : 1,
                                        }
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
                                void setAiFeedback(
                                  token,
                                  m.id,
                                  m.feedback === -1 ? null : -1,
                                )
                                setMessages((prev) =>
                                  prev.map((x) =>
                                    x.id === m.id
                                      ? {
                                          ...x,
                                          feedback:
                                            x.feedback === -1 ? null : -1,
                                        }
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
                  </motion.div>
                ))}
              </motion.div>
            ) : null}
          </AnimatePresence>

          {error ? (
            <p
              className="mx-auto mt-3 max-w-xl rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
              role="alert"
            >
              {error}
            </p>
          ) : null}
        </div>

        <div className="shrink-0 p-3 pt-1">
          <AskAiComposer
            generating={generating}
            mentions={mentions}
            onSearchMentions={onSearchMentions}
            onSend={(text, ents) => void send(text, ents)}
            onStop={() => abortRef.current?.abort()}
            onDraftChange={setDraft}
          />
        </div>
      </motion.div>
    </>
  )

  if (!assistantAvailable) return null

  return (
    <AnimatePresence>
      {open ? (
        <motion.aside
          key="ask-ai-panel"
          initial={
            motionEnabled
              ? { x: enterX, opacity: 0 }
              : false
          }
          animate={{
            x: 0,
            opacity: 1,
            width: targetWidth,
          }}
          exit={
            motionEnabled
              ? { x: enterX, opacity: 0, transition: CLOSE_EASE }
              : { opacity: 0, transition: { duration: 0 } }
          }
          transition={motionEnabled ? PANEL_SPRING : { duration: 0 }}
          className={cn(
            'ask-ai-panel flex h-full min-h-0 flex-col overflow-hidden will-change-transform',
            pushLayout
              ? 'relative shrink-0'
              : 'absolute inset-y-0 end-0 z-40 shadow-[-12px_0_40px_rgba(0,0,0,0.18)] dark:shadow-[-12px_0_40px_rgba(0,0,0,0.45)]',
          )}
          aria-label={t('assistant.open')}
        >
          {panelInner}
        </motion.aside>
      ) : null}
    </AnimatePresence>
  )
}

export function AskAiTopbarButton() {
  const { open, togglePanel, assistantAvailable, status } = useAskAiHost()
  const { t } = useI18n()
  const isMac = useMemo(
    () =>
      typeof navigator !== 'undefined' &&
      /Mac|iPhone|iPad/.test(navigator.platform),
    [],
  )

  if (status && !assistantAvailable) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={cn(
          'hidden h-8 gap-1.5 rounded-[8px] px-2.5 text-[13px] font-medium text-neutral-400 sm:inline-flex',
          'dark:text-neutral-500',
        )}
        disabled
        title={status.comingSoonMessage || t('assistant.comingSoonHint')}
        aria-label={t('assistant.comingSoon')}
      >
        <AskAiSparkleIcon className="size-3.5 opacity-60" />
        <span>{t('assistant.comingSoon')}</span>
      </Button>
    )
  }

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
        <AskAiSparkleIcon className="size-[18px] text-[var(--brand-orange)]" />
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
        <AskAiSparkleIcon className="size-3.5 text-[var(--brand-orange)]" />
        <span>{t('assistant.open')}</span>
        <kbd className="ms-0.5 hidden rounded border border-neutral-200 px-1 text-[10px] font-normal text-neutral-400 lg:inline dark:border-white/10">
          {isMac ? '⌘J' : 'Ctrl+J'}
        </kbd>
      </Button>
    </>
  )
}
