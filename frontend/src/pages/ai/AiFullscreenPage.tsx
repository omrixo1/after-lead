import { useMotionEnabled } from '@afterlead/ui'
import {
  Dices,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { AskAiComposer } from '@/components/ask-ai/ask-ai-composer'
import { AskAiDotsCanvas } from '@/components/ask-ai/ask-ai-dots-canvas'
import { useAskAiHost } from '@/components/ask-ai/ask-ai-host-context'
import { AskAiMark3d } from '@/components/ask-ai/ask-ai-mark-3d'
import { AskAiMessageList } from '@/components/ask-ai/ask-ai-message-list'
import { useAskAiSession } from '@/components/ask-ai/ask-ai-session-context'
import {
  filterHistoryByQuery,
  groupHistoryByPeriod,
  pickSuggestions,
  relativeAge,
  type AskAiSuggestion,
  type HistoryPeriod,
} from '@/components/ask-ai/ask-ai-suggestions'
import { AskAiVizTiles } from '@/components/ask-ai/ask-ai-viz-tiles'
import { Button } from '@/components/ui/button'
import type { AiEntity, AiMentionItem } from '@/lib/ask-ai-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

import '@/components/ask-ai/ask-ai.css'

const FULL_SPRING = { type: 'spring' as const, stiffness: 320, damping: 34, mass: 0.9 }
const PERIOD_KEYS: Record<HistoryPeriod, MessageKey> = {
  today: 'assistant.history.today',
  yesterday: 'assistant.history.yesterday',
  week: 'assistant.history.week',
  older: 'assistant.history.older',
}

function nearBottom(el: HTMLElement, threshold = 48) {
  return el.scrollHeight - el.scrollTop - el.clientHeight < threshold
}

export function AiFullscreenPage() {
  const { conversationId: routeId } = useParams<{ conversationId?: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { t, locale } = useI18n()
  const { assistantAvailable, status, exitFullscreen, scopeLabels } =
    useAskAiHost()
  const session = useAskAiSession()
  const motionEnabled = useMotionEnabled()
  const reduceMotion = useReducedMotion()

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [searchQ, setSearchQ] = useState('')
  const [suggestSeed, setSuggestSeed] = useState(0)
  const [excludeIds, setExcludeIds] = useState<string[]>([])
  const searchRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickBottom = useRef(true)

  const inConversation =
    session.messages.length > 0 || Boolean(session.draft.trim()) || Boolean(routeId)

  const suggestions = useMemo(
    () =>
      pickSuggestions({
        count: 3,
        role: user?.membershipRole,
        path: '/app/ai',
        excludeIds,
        seed: suggestSeed,
        scopes: status?.scopes ?? null,
      }),
    [user?.membershipRole, suggestSeed, excludeIds, status?.scopes],
  )

  useEffect(() => {
    if (!assistantAvailable && status) {
      navigate('/app', { replace: true })
    }
  }, [assistantAvailable, status, navigate])

  useEffect(() => {
    if (routeId && routeId !== session.conversationId) {
      void session.loadConversation(routeId).catch(() => {
        navigate('/app/ai', { replace: true })
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only sync on route change
  }, [routeId])

  useEffect(() => {
    if (session.conversationId && session.conversationId !== routeId) {
      navigate(`/app/ai/${session.conversationId}`, { replace: true })
    }
  }, [session.conversationId, routeId, navigate])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      setSidebarCollapsed(false)
      queueMicrotask(() => searchRef.current?.focus())
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const el = scrollRef.current
    if (!el || !stickBottom.current) return
    el.scrollTo({
      top: el.scrollHeight,
      behavior: motionEnabled ? 'smooth' : 'auto',
    })
  }, [session.messages, session.generating, motionEnabled])

  const filteredHistory = useMemo(
    () => filterHistoryByQuery(session.history, searchQ),
    [session.history, searchQ],
  )
  const grouped = useMemo(
    () => groupHistoryByPeriod(filteredHistory),
    [filteredHistory],
  )
  const recentCards = filteredHistory.slice(0, 4)

  const shuffleSuggestions = () => {
    setExcludeIds(suggestions.map((s) => s.id))
    setSuggestSeed((s) => s + 1)
  }

  const openConversation = async (id: string) => {
    await session.loadConversation(id)
    navigate(`/app/ai/${id}`)
  }

  const onNew = async () => {
    const id = await session.startNew()
    navigate(id ? `/app/ai/${id}` : '/app/ai')
  }

  const onSend = async (text: string, ents: Parameters<typeof session.send>[1]) => {
    stickBottom.current = true
    await session.send(text, ents)
  }

  const onOpenVizInChat = useCallback(
    async (prompt: string, content: string) => {
      await session.startNew()
      // Seed conversation with the viz result as assistant context via a user ask
      await session.send(
        `${prompt}\n\n(Résultat déjà généré — reformule ou approfondis si besoin.)\n\n${content.slice(0, 6000)}`,
        [],
      )
    },
    [session],
  )

  if (status && !assistantAvailable) {
    return (
      <div className="ask-ai-panel flex h-dvh items-center justify-center p-6 text-center">
        <p className="max-w-md text-[15px] text-[var(--ask-ai-muted)]">
          {status.comingSoonMessage || t('assistant.comingSoonHint')}
        </p>
      </div>
    )
  }

  return (
    <motion.div
      className="ask-ai-panel relative flex h-dvh min-h-0 overflow-hidden bg-[var(--ask-ai-bg)] text-[var(--ask-ai-fg)]"
      initial={
        motionEnabled && !reduceMotion
          ? { opacity: 0.92, scale: 0.985 }
          : false
      }
      animate={{ opacity: 1, scale: 1 }}
      transition={motionEnabled ? { ...FULL_SPRING, duration: 0.26 } : { duration: 0 }}
    >
      <AskAiDotsCanvas
        active
        className="pointer-events-none absolute inset-0 z-0"
      />

      {/* Sidebar */}
      <aside
        className={cn(
          'relative z-10 flex h-full shrink-0 flex-col border-e border-[var(--ask-ai-border)] bg-[color-mix(in_srgb,var(--ask-ai-bg)_88%,transparent)] backdrop-blur-md transition-[width] duration-200',
          sidebarCollapsed ? 'w-14' : 'w-[260px]',
        )}
      >
        <div
          className={cn(
            'flex items-center gap-2 px-3 pt-3',
            sidebarCollapsed && 'flex-col px-2',
          )}
        >
          {!sidebarCollapsed ? (
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <AskAiMark3d className="!size-8 !h-8 !w-8 shrink-0" />
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold">
                  {t('assistant.fullscreen.brand')}
                </p>
                {session.firstName ? (
                  <p className="truncate text-[11px] text-[var(--ask-ai-muted)]">
                    {session.firstName}
                  </p>
                ) : null}
              </div>
            </div>
          ) : (
            <AskAiMark3d className="!size-8 !h-8 !w-8" />
          )}
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8 shrink-0"
            aria-label={
              sidebarCollapsed
                ? t('assistant.fullscreen.expandSidebar')
                : t('assistant.fullscreen.collapseSidebar')
            }
            title={
              sidebarCollapsed
                ? t('assistant.fullscreen.expandSidebar')
                : t('assistant.fullscreen.collapseSidebar')
            }
            onClick={() => setSidebarCollapsed((v) => !v)}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="size-4" />
            ) : (
              <PanelLeftClose className="size-4" />
            )}
          </Button>
        </div>

        <div className={cn('mt-3 space-y-2 px-3', sidebarCollapsed && 'px-2')}>
          <Button
            type="button"
            variant="outline"
            className={cn(
              'h-9 w-full justify-start gap-2 rounded-xl border-[var(--ask-ai-border)]',
              sidebarCollapsed && 'justify-center px-0',
            )}
            onClick={() => void onNew()}
          >
            <Plus className="size-4" />
            {!sidebarCollapsed ? t('assistant.newChat') : null}
          </Button>
          {!sidebarCollapsed ? (
            <div className="relative">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--ask-ai-muted)]" />
              <input
                ref={searchRef}
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder={t('assistant.fullscreen.search')}
                className="h-9 w-full rounded-xl border border-[var(--ask-ai-border)] bg-[var(--ask-ai-composer)] pe-3 ps-8 text-[13px] outline-none placeholder:text-[var(--ask-ai-muted)] focus:border-[color-mix(in_srgb,var(--brand-orange)_40%,var(--ask-ai-border))]"
              />
              <kbd className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 rounded border border-[var(--ask-ai-border)] px-1 text-[10px] text-[var(--ask-ai-muted)]">
                ⌘K
              </kbd>
            </div>
          ) : (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-9 w-full"
              onClick={() => {
                setSidebarCollapsed(false)
                queueMicrotask(() => searchRef.current?.focus())
              }}
            >
              <Search className="size-4" />
            </Button>
          )}
        </div>

        {!sidebarCollapsed ? (
          <div className="mt-3 min-h-0 flex-1 overflow-y-auto px-2 pb-4">
            {(['today', 'yesterday', 'week', 'older'] as HistoryPeriod[]).map(
              (period) => {
                const rows = grouped[period]
                if (!rows.length) return null
                return (
                  <div key={period} className="mb-3">
                    <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--ask-ai-muted)]">
                      {t(PERIOD_KEYS[period])}
                    </p>
                    <ul className="space-y-0.5">
                      {rows.map((h) => (
                        <li key={h.id} className="group relative">
                          <button
                            type="button"
                            onClick={() => void openConversation(h.id)}
                            className={cn(
                              'w-full truncate rounded-lg px-2 py-2 pe-16 text-start text-[13px] hover:bg-[var(--ask-ai-card-hover)]',
                              h.id === session.conversationId &&
                                'bg-[var(--ask-ai-card-hover)] font-medium',
                            )}
                          >
                            {h.title}
                          </button>
                          <span className="absolute end-1 top-1/2 hidden -translate-y-1/2 gap-0.5 group-hover:flex">
                            <button
                              type="button"
                              className="size-7 rounded-md text-[var(--ask-ai-muted)] hover:bg-[var(--ask-ai-card)]"
                              title={t('assistant.rename')}
                              onClick={async () => {
                                const next = window.prompt(
                                  t('assistant.rename'),
                                  h.title,
                                )
                                if (!next?.trim()) return
                                await session.rename(h.id, next.trim())
                              }}
                            >
                              <Pencil className="mx-auto size-3" />
                            </button>
                            <button
                              type="button"
                              className="size-7 rounded-md text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                              title={t('assistant.delete')}
                              onClick={async () => {
                                if (!window.confirm(t('assistant.delete'))) return
                                await session.remove(h.id)
                                if (h.id === routeId) navigate('/app/ai')
                              }}
                            >
                              <Trash2 className="mx-auto size-3" />
                            </button>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              },
            )}
            {!filteredHistory.length ? (
              <p className="px-2 py-4 text-[12px] text-[var(--ask-ai-muted)]">
                {searchQ
                  ? t('assistant.fullscreen.noSearchResults')
                  : t('assistant.fullscreen.emptyHistoryMuted')}
              </p>
            ) : null}
          </div>
        ) : (
          <div className="flex-1" />
        )}
      </aside>

      {/* Main */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center justify-end px-4 py-2">
          <button
            type="button"
            className="inline-flex size-8 items-center justify-center rounded-lg text-[var(--ask-ai-muted)] hover:bg-[var(--ask-ai-card-hover)] hover:text-[var(--ask-ai-fg)]"
            onClick={exitFullscreen}
            aria-label={t('assistant.collapse')}
            title={t('assistant.collapse')}
          >
            <Minimize2 className="size-4" />
          </button>
        </header>

        <div
          ref={scrollRef}
          onScroll={() => {
            const el = scrollRef.current
            if (el) stickBottom.current = nearBottom(el)
          }}
          className="min-h-0 flex-1 overflow-y-auto"
        >
          <div className="mx-auto w-full max-w-[760px] px-4 pb-10">
            {!inConversation ? (
              <WelcomeBlock
                suggestions={suggestions}
                recent={recentCards}
                locale={locale}
                scopeLabels={scopeLabels}
                generating={session.generating}
                quotaExceeded={Boolean(session.quota?.exceeded)}
                quotaPercent={session.quota?.dailyPercent ?? 0}
                quotaBlockMessage={
                  session.quota?.exceeded
                    ? session.quota.exceededReason === 'daily'
                      ? t('assistant.quotaDailyExceeded')
                      : t('assistant.quotaExceeded')
                    : null
                }
                mentions={session.mentions}
                onSearchMentions={session.onSearchMentions}
                onSend={(text, ents) => void onSend(text, ents)}
                onStop={session.stop}
                onDraftChange={session.setDraft}
                onSuggest={(s) => void onSend(s.prompt, [])}
                onShuffle={shuffleSuggestions}
                onOpenRecent={(id) => void openConversation(id)}
                onOpenVizInChat={onOpenVizInChat}
              />
            ) : (
              <>
                <AskAiMessageList
                  messages={session.messages}
                  onFeedback={(id, v) => void session.feedback(id, v)}
                  className="pb-4 pt-2"
                />
                {session.error ? (
                  <p
                    className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
                    role="alert"
                  >
                    {session.error}
                  </p>
                ) : null}
              </>
            )}
          </div>
        </div>

        {inConversation ? (
          <div className="shrink-0 border-t border-[var(--ask-ai-border)] bg-[color-mix(in_srgb,var(--ask-ai-bg)_90%,transparent)] px-4 py-3 backdrop-blur-md">
            <div className="mx-auto w-full max-w-[760px]">
              <AskAiComposer
                variant="hero"
                generating={session.generating}
                disabled={Boolean(session.quota?.exceeded)}
                usagePercent={session.quota?.dailyPercent}
                mentions={session.mentions}
                onSearchMentions={session.onSearchMentions}
                onSend={(text, ents) => void onSend(text, ents)}
                onStop={session.stop}
                onDraftChange={session.setDraft}
              />
            </div>
          </div>
        ) : null}
      </div>
    </motion.div>
  )
}

function WelcomeBlock({
  suggestions,
  recent,
  locale,
  scopeLabels,
  generating,
  quotaExceeded,
  quotaPercent,
  quotaBlockMessage,
  mentions,
  onSearchMentions,
  onSend,
  onStop,
  onDraftChange,
  onSuggest,
  onShuffle,
  onOpenRecent,
  onOpenVizInChat,
}: {
  suggestions: AskAiSuggestion[]
  recent: Array<{ id: string; title: string; updatedAt: string }>
  locale: string
  scopeLabels: string[]
  generating: boolean
  quotaExceeded: boolean
  quotaPercent: number
  quotaBlockMessage: string | null
  mentions: AiMentionItem[]
  onSearchMentions: (q: string) => void
  onSend: (text: string, ents: AiEntity[]) => void
  onStop: () => void
  onDraftChange: (d: string) => void
  onSuggest: (s: AskAiSuggestion) => void
  onShuffle: () => void
  onOpenRecent: (id: string) => void
  onOpenVizInChat: (prompt: string, content: string) => void
}) {
  const { t } = useI18n()
  const motionEnabled = useMotionEnabled()

  return (
    <div className="flex flex-col items-center">
      <div className="mt-12">
        <AskAiMark3d />
      </div>
      <h1 className="mt-6 whitespace-nowrap text-center text-[24px] font-semibold leading-tight tracking-tight">
        {t('assistant.subtitle')}
      </h1>
      {scopeLabels.length ? (
        <p className="mt-2 text-center text-[11px] text-[var(--ask-ai-muted)]">
          {t('assistant.scopeLabel')}{' '}
          <span className="text-[var(--ask-ai-fg)]/80">
            {scopeLabels.join(' · ')}
          </span>
        </p>
      ) : null}

      <div className="mt-8 w-full">
        {quotaBlockMessage ? (
          <p
            className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
            role="status"
          >
            {quotaBlockMessage}
          </p>
        ) : null}
        <AskAiComposer
          variant="hero"
          generating={generating}
          disabled={quotaExceeded}
          usagePercent={quotaPercent}
          mentions={mentions}
          onSearchMentions={onSearchMentions}
          onSend={onSend}
          onStop={onStop}
          onDraftChange={onDraftChange}
        />
        <div className="mt-6 flex items-center gap-2">
          <div className="relative min-h-14 min-w-0 flex-1 overflow-hidden">
            <div
              key={suggestions.map((s) => s.id).join('-')}
              className={cn(
                'grid grid-cols-3 gap-2',
                motionEnabled && 'ask-ai-suggest-swap',
              )}
            >
              {suggestions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onSuggest(s)}
                  className="ask-ai-suggest flex h-14 min-w-0 items-center gap-2.5 rounded-2xl border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card)] px-2.5 text-start"
                >
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card-hover)]">
                    <s.icon className="size-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium leading-4">
                      {t(s.titleKey)}
                    </span>
                    <span className="block truncate text-[12px] leading-4 text-[var(--ask-ai-muted)]">
                      {t(s.descKey)}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={onShuffle}
            aria-label={t('assistant.fullscreen.shuffle')}
            title={t('assistant.fullscreen.shuffle')}
            className="flex size-14 shrink-0 items-center justify-center rounded-2xl border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card)] hover:bg-[var(--ask-ai-card-hover)]"
          >
            <Dices className="size-5" />
          </button>
        </div>
      </div>

      {recent.length ? (
        <>
          <p className="ask-ai-sep">•••</p>
          <section className="w-full">
            <h2 className="mb-3 text-[14px] font-semibold">
              {t('assistant.fullscreen.resumeTitle')}
            </h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {recent.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onOpenRecent(r.id)}
                  className="rounded-xl border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card)] px-3 py-3 text-start hover:bg-[var(--ask-ai-card-hover)]"
                >
                  <p className="truncate text-[13px] font-medium">{r.title}</p>
                  <p className="mt-0.5 text-[11px] text-[var(--ask-ai-muted)]">
                    {relativeAge(r.updatedAt, locale)}
                  </p>
                </button>
              ))}
            </div>
          </section>
        </>
      ) : null}

      <p className="ask-ai-sep">•••</p>

      <section className="w-full">
        <AskAiVizTiles onOpenInConversation={onOpenVizInChat} />
      </section>
    </div>
  )
}
