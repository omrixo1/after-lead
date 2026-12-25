import { useConfirm, useMotionEnabled, usePrompt } from '@afterlead/ui'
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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { AskAiComposer } from '@/components/ask-ai/ask-ai-composer'
import { AskAiDotsCanvas } from '@/components/ask-ai/ask-ai-dots-canvas'
import { AskAiErrorBubble } from '@/components/ask-ai/ask-ai-error-bubble'
import { useAskAiHost } from '@/components/ask-ai/ask-ai-host-context'
import { AskAiMark3d } from '@/components/ask-ai/ask-ai-mark-3d'
import { AskAiMessageList } from '@/components/ask-ai/ask-ai-message-list'
import { AskAiScopeChip } from '@/components/ask-ai/ask-ai-scope-chip'
import { useAskAiSession } from '@/components/ask-ai/ask-ai-session-context'
import {
  filterHistoryByQuery,
  groupHistoryByPeriod,
  pickSuggestions,
  relativeAge,
  type AskAiSuggestion,
  type HistoryPeriod,
} from '@/components/ask-ai/ask-ai-suggestions'
import { Button } from '@/components/ui/button'
import { DialogDescription, DialogTitle, Modal, ModalContent } from '@/components/ui/dialog'
import type { AiEntity, AiMentionItem } from '@/lib/ask-ai-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { PageLocationDetailProvider, usePageLocationDetail } from '@/components/layout/page-location-detail'
import { ShellLocation } from '@/components/layout/shell-location'
import { cn } from '@/lib/utils'

import '@/components/ask-ai/ask-ai.css'
import { localizeConversationTitle } from '@/lib/ask-ai-titles'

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
  const confirm = useConfirm()
  const prompt = usePrompt()

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQ, setSearchQ] = useState('')
  const [suggestSeed, setSuggestSeed] = useState(0)
  const [excludeIds, setExcludeIds] = useState<string[]>([])
  const searchRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickBottom = useRef(true)

  /** Accueil type référence : pas encore de messages ni de brouillon. */
  const showWelcome =
    session.messages.length === 0 && !session.draft.trim()
  usePageLocationDetail(routeId ? localizeConversationTitle(session.title, t) : null)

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

  // The provider no longer prefetches: this page needs the history list and the quota meter.
  useEffect(() => {
    void session.reloadHistory()
    void session.reloadQuota()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per visit
  }, [])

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
      setSearchOpen(true)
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

  const focusSearch = useCallback(() => {
    setSidebarCollapsed(false)
    setSearchOpen(true)
    queueMicrotask(() => searchRef.current?.focus())
  }, [])

  if (status && !assistantAvailable) {
    return (
      <Modal open onOpenChange={(next) => !next && exitFullscreen()}>
        <ModalContent
          size="md"
          overlayClassName="ask-ai-fullscreen-backdrop"
          className="ask-ai-panel ask-ai-fullscreen max-w-lg items-center justify-center border-[var(--ask-ai-border)] p-8 text-center shadow-2xl"
        >
          <DialogTitle className="sr-only">{t('assistant.fullscreen.brand')}</DialogTitle>
          <DialogDescription className="max-w-md text-heading-lg text-[var(--ask-ai-muted)]">
            {status.comingSoonMessage || t('assistant.comingSoonHint')}
          </DialogDescription>
        </ModalContent>
      </Modal>
    )
  }

  return (
    <PageLocationDetailProvider>
    <Modal open onOpenChange={(next) => !next && exitFullscreen()}>
      <ModalContent
        size="lg"
        overlayClassName="ask-ai-fullscreen-backdrop"
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          ;(e.currentTarget as HTMLElement | null)?.focus()
        }}
        className="ask-ai-panel ask-ai-fullscreen inset-3 max-h-none w-auto max-w-none translate-x-0 translate-y-0 flex-row rounded-3xl border-[var(--ask-ai-border)] bg-[var(--ask-ai-bg)] text-[var(--ask-ai-fg)] shadow-2xl sm:inset-4 md:inset-6 lg:inset-8"
      >
      <DialogTitle className="sr-only">{t('assistant.fullscreen.brand')}</DialogTitle>
      <DialogDescription className="sr-only">{t('assistant.fullscreen.desc')}</DialogDescription>
      {/* Fond points + glow pointeur — toute la boîte flottante */}
      <AskAiDotsCanvas
        active
        idleAnchor={{ x: 0.58, y: 0.32 }}
        className="pointer-events-none absolute inset-0 z-0"
      />
      {/* Sidebar — format référence « Chat » */}
      <aside
        className={cn(
          'relative z-20 flex h-full shrink-0 flex-col border-e border-[var(--ask-ai-border)] bg-[color-mix(in_srgb,var(--ask-ai-bg)_82%,transparent)] transition-[width] duration-200',
          sidebarCollapsed ? 'w-14' : 'w-[240px]',
        )}
      >
        <div
          className={cn(
            'flex items-center gap-2 px-3 pt-3.5',
            sidebarCollapsed && 'flex-col px-2',
          )}
        >
          {!sidebarCollapsed ? (
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <AskAiMark3d size="sm" />
              <p className="truncate text-body-md tracking-tight">
                {t('assistant.fullscreen.brand')}
              </p>
            </div>
          ) : (
            <AskAiMark3d size="sm" />
          )}
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8 shrink-0 text-[var(--ask-ai-muted)]"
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

        <div className={cn('mt-4 space-y-0.5 px-2', sidebarCollapsed && 'px-1.5')}>
          <button
            type="button"
            onClick={() => void onNew()}
            className={cn(
              'flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-body-md text-[var(--ask-ai-fg)] hover:bg-[var(--ask-ai-card-hover)]',
              sidebarCollapsed && 'justify-center px-0',
            )}
          >
            <Plus className="size-4 shrink-0" />
            {!sidebarCollapsed ? t('assistant.fullscreen.newChat') : null}
          </button>
          {!sidebarCollapsed && searchOpen ? (
            <div className="relative px-0.5 pt-1">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-[var(--ask-ai-muted)]" />
              <input
                type="search"
                name="app-search"
                autoComplete="off"
                ref={searchRef}
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                onBlur={() => {
                  if (!searchQ.trim()) setSearchOpen(false)
                }}
                placeholder={t('assistant.fullscreen.searchPlaceholder')}
                aria-label={t('assistant.fullscreen.searchPlaceholder')}
                className="h-9 w-full rounded-lg border border-[var(--ask-ai-border)] bg-[var(--ask-ai-composer)] pe-3 ps-8 text-body-md outline-none placeholder:text-[var(--ask-ai-muted)] focus:border-[color-mix(in_srgb,var(--brand-orange)_40%,var(--ask-ai-border))]"
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={focusSearch}
              className={cn(
                'flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-body-md text-[var(--ask-ai-muted)] hover:bg-[var(--ask-ai-card-hover)] hover:text-[var(--ask-ai-fg)]',
                sidebarCollapsed && 'justify-center px-0',
              )}
            >
              <Search className="size-4 shrink-0" />
              {!sidebarCollapsed ? t('assistant.fullscreen.search') : null}
            </button>
          )}
        </div>

        {!sidebarCollapsed ? (
          <div className="mt-4 min-h-0 flex-1 overflow-y-auto px-2 pb-4">
            {(['today', 'yesterday', 'week', 'older'] as HistoryPeriod[]).map(
              (period) => {
                const rows = grouped[period]
                if (!rows.length) return null
                return (
                  <div key={period} className="mb-3">
                    <p className="px-2.5 pb-1.5 text-body-sm text-[var(--ask-ai-muted)]">
                      {t(PERIOD_KEYS[period])}
                    </p>
                    <ul className="space-y-0.5">
                      {rows.map((h) => (
                        <li key={h.id} className="group relative">
                          <button
                            type="button"
                            onClick={() => void openConversation(h.id)}
                            className={cn(
                              'w-full truncate rounded-lg px-2.5 py-2 pe-16 text-start text-body-md text-[var(--ask-ai-muted)] hover:bg-[var(--ask-ai-card-hover)] hover:text-[var(--ask-ai-fg)]',
                              h.id === session.conversationId &&
                                'bg-[var(--ask-ai-card-hover)] font-medium text-[var(--ask-ai-fg)]',
                            )}
                          >
                            {localizeConversationTitle(h.title, t)}
                          </button>
                          <span className="absolute end-1 top-1/2 hidden -translate-y-1/2 gap-0.5 group-hover:flex">
                            <button
                              type="button"
                              className="size-7 rounded-md text-[var(--ask-ai-muted)] hover:bg-[var(--ask-ai-card)]"
                              title={t('assistant.rename')}
                              onClick={async () => {
                                const next = await prompt({
                                  title: t('assistant.renameTitle'),
                                  label: t('assistant.rename'),
                                  defaultValue: h.title,
                                  confirmLabel: t('common.save'),
                                  cancelLabel: t('common.cancel'),
                                })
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
                                if (
                                  !(await confirm({
                                    title: t('assistant.deleteTitle'),
                                    description: t('assistant.delete'),
                                    tone: 'danger',
                                    confirmLabel: t('common.delete'),
                                    cancelLabel: t('common.cancel'),
                                  }))
                                )
                                  return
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
              <p className="px-2.5 py-4 text-body-sm text-[var(--ask-ai-muted)]">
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
      <div className="relative z-10 flex min-w-0 flex-1 flex-col bg-transparent">
        <header className="relative z-20 flex shrink-0 items-center justify-between gap-3 px-4 py-2">
          <ShellLocation />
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

        <div className="relative flex min-h-0 flex-1 flex-col">
          <div
            ref={scrollRef}
            onScroll={() => {
              const el = scrollRef.current
              if (el) stickBottom.current = nearBottom(el)
            }}
            className="relative z-10 min-h-0 flex-1 overflow-y-auto"
          >
            <div
              className={cn(
                'mx-auto w-full px-4',
                showWelcome
                  ? 'flex min-h-full max-w-[720px] flex-col justify-center pb-16 pt-6'
                  : 'max-w-[760px] pb-10 pt-2',
              )}
            >
              {showWelcome ? (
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
                  mentionsLoading={session.mentionsLoading}
                  onSearchMentions={session.onSearchMentions}
                  onSend={(text, ents) => void onSend(text, ents)}
                  onStop={session.stop}
                  onDraftChange={session.setDraft}
                  onSuggest={(s) => void onSend(t(s.promptKey), [])}
                  onShuffle={shuffleSuggestions}
                  onOpenRecent={(id) => void openConversation(id)}
                  onSearchAll={focusSearch}
                />
              ) : (
                <>
                  <AskAiMessageList
                    messages={session.messages}
                    onFeedback={(id, v) => void session.feedback(id, v)}
                    onFollowup={(label) => void onSend(label, [])}
                    className="pb-4 pt-2"
                  />
                  {session.error ? (
                    <AskAiErrorBubble
                      className="mb-3"
                      error={session.error}
                      onRetry={() => void session.retryLast()}
                    />
                  ) : null}
                </>
              )}
            </div>
          </div>

          {!showWelcome ? (
            <div className="relative z-10 shrink-0 border-t border-[var(--ask-ai-border)] bg-[color-mix(in_srgb,var(--ask-ai-bg)_92%,transparent)] px-4 py-3 backdrop-blur-md">
              <div className="mx-auto w-full max-w-[760px]">
                <AskAiComposer
                  variant="hero"
                  generating={session.generating}
                  disabled={Boolean(session.quota?.exceeded)}
                  usagePercent={session.quota?.dailyPercent}
                  mentions={session.mentions}
                  mentionsLoading={session.mentionsLoading}
                  onSearchMentions={session.onSearchMentions}
                  onSend={(text, ents) => void onSend(text, ents)}
                  onStop={session.stop}
                  onDraftChange={session.setDraft}
                />
              </div>
            </div>
          ) : null}
        </div>
      </div>
      </ModalContent>
    </Modal>
    </PageLocationDetailProvider>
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
  mentionsLoading,
  onSearchMentions,
  onSend,
  onStop,
  onDraftChange,
  onSuggest,
  onShuffle,
  onOpenRecent,
  onSearchAll,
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
  mentionsLoading: boolean
  onSearchMentions: (q: string) => void
  onSend: (text: string, ents: AiEntity[]) => void
  onStop: () => void
  onDraftChange: (d: string) => void
  onSuggest: (s: AskAiSuggestion) => void
  onShuffle: () => void
  onOpenRecent: (id: string) => void
  onSearchAll: () => void
}) {
  const { t } = useI18n()
  const motionEnabled = useMotionEnabled()

  return (
    <div className="flex w-full flex-col items-center">
      <AskAiMark3d size="md" className="mb-5" />
      <div className="ask-ai-hero-copy relative z-10 flex flex-col items-center">
        <h1 className="text-center text-display-md leading-tight tracking-tight">
          {t('assistant.subtitle')}
        </h1>
        <AskAiScopeChip scopes={scopeLabels} />
      </div>

      <div className="mt-8 w-full">
        {quotaBlockMessage ? (
          <p
            className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-body-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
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
          mentionsLoading={mentionsLoading}
          onSearchMentions={onSearchMentions}
          onSend={onSend}
          onStop={onStop}
          onDraftChange={onDraftChange}
        />

        {/* Chips suggestions sous le composer */}
        <div className="mt-5 flex items-stretch gap-2">
          <div className="relative min-h-[52px] min-w-0 flex-1 overflow-hidden">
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
                  className="ask-ai-suggest flex min-h-[52px] min-w-0 items-center gap-2 px-2.5 py-2 text-start"
                >
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card-hover)]">
                    <s.icon className="size-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body-sm leading-4">
                      {t(s.titleKey)}
                    </span>
                    <span className="block truncate text-body-xs text-[var(--ask-ai-muted)]">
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
            className="flex size-[52px] shrink-0 items-center justify-center rounded-xl border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card)] hover:bg-[var(--ask-ai-card-hover)]"
          >
            <Dices className="size-4" />
          </button>
        </div>
      </div>

      {recent.length ? (
        <section className="mt-14 w-full">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-heading-lg tracking-tight">
                {t('assistant.fullscreen.resumeTitle')}
              </h2>
              <p className="mt-0.5 text-heading-md text-[var(--ask-ai-muted)]">
                {t('assistant.fullscreen.resumeSubtitle')}
              </p>
            </div>
            <button
              type="button"
              onClick={onSearchAll}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--ask-ai-border)] bg-transparent px-3 text-body-sm text-[var(--ask-ai-fg)] hover:bg-[var(--ask-ai-card-hover)]"
            >
              <Search className="size-3.5 text-[var(--ask-ai-muted)]" />
              {t('assistant.fullscreen.searchAll')}
            </button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {recent.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onOpenRecent(r.id)}
                className="flex items-center gap-3 rounded-xl border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card)] px-3.5 py-3.5 text-start transition hover:bg-[var(--ask-ai-card-hover)]"
              >
                <span className="min-w-0 flex-1 truncate text-heading-md">
                  {localizeConversationTitle(r.title, t)}
                </span>
                <span className="shrink-0 text-body-sm tabular-nums text-[var(--ask-ai-muted)]">
                  {relativeAge(r.updatedAt, locale)}
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  )
}
