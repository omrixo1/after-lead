import { useConfirm, useMotionEnabled } from '@afterlead/ui'
import {
  ChevronDown,
  FoldHorizontal,
  Maximize2,
  Plus,
  Trash2,
  UnfoldHorizontal,
  X,
} from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

import { AskAiComposer } from '@/components/ask-ai/ask-ai-composer'
import { AskAiDotsCanvas } from '@/components/ask-ai/ask-ai-dots-canvas'
import { AskAiErrorBubble } from '@/components/ask-ai/ask-ai-error-bubble'
import { useAskAiHost } from '@/components/ask-ai/ask-ai-host-context'
import { AskAiMark3d, AskAiSparkleIcon } from '@/components/ask-ai/ask-ai-mark-3d'
import { AskAiMessageList } from '@/components/ask-ai/ask-ai-message-list'
import { AskAiScopeChip } from '@/components/ask-ai/ask-ai-scope-chip'
import { useAskAiSession } from '@/components/ask-ai/ask-ai-session-context'
import { pickSuggestions } from '@/components/ask-ai/ask-ai-suggestions'
import { Button } from '@/components/ui/button'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useAuth } from '@/auth/auth-context'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

import './ask-ai.css'
import { localizeConversationTitle } from '@/lib/ask-ai-titles'

const SUPPORT_URL = 'https://wa.me/21600000000'
const PANEL_NARROW = 420
const PANEL_WIDE = 720
const PANEL_SPRING = { type: 'spring' as const, stiffness: 380, damping: 36 }
const CLOSE_EASE = { duration: 0.18, ease: [0.4, 0, 1, 1] as const }

function greetingKey(): MessageKey {
  const h = new Date().getHours()
  if (h < 12) return 'assistant.greeting.morning'
  if (h < 18) return 'assistant.greeting.afternoon'
  return 'assistant.greeting.evening'
}

function nearBottom(el: HTMLElement, threshold = 48) {
  return el.scrollHeight - el.scrollTop - el.clientHeight < threshold
}

export function AskAiPanel() {
  const {
    open,
    expanded,
    closePanel,
    setExpanded,
    assistantAvailable,
    enterFullscreen,
    scopeLabels,
    status,
  } = useAskAiHost()
  const session = useAskAiSession()
  const { user } = useAuth()
  const { t, locale } = useI18n()
  const confirm = useConfirm()
  const location = useLocation()
  const motionEnabled = useMotionEnabled()
  const reduceMotion = useReducedMotion()
  const pushLayout = useMediaQuery('(min-width: 1440px)')
  const enterX = locale === 'ar' ? '-100%' : '100%'
  const [historyOpen, setHistoryOpen] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickBottom = useRef(true)

  const targetWidth = expanded ? PANEL_WIDE : PANEL_NARROW
  const showWelcome =
    session.messages.length === 0 && !session.draft.trim()
  const showConversation =
    session.messages.length > 0 || Boolean(session.draft.trim())

  const suggestions = useMemo(
    () =>
      pickSuggestions({
        count: 5,
        role: user?.membershipRole,
        path: location.pathname,
        seed: 1,
        scopes: status?.scopes ?? null,
      }),
    [user?.membershipRole, location.pathname, status?.scopes],
  )

  useEffect(() => {
    if (!open) return
    void session.reloadHistory()
    void session.reloadQuota()
  }, [open, session.reloadHistory, session.reloadQuota])

  useEffect(() => {
    const el = scrollRef.current
    if (!el || !stickBottom.current) return
    el.scrollTo({
      top: el.scrollHeight,
      behavior: motionEnabled ? 'smooth' : 'auto',
    })
  }, [session.messages, session.generating, motionEnabled])

  if (!assistantAvailable) return null

  const panelInner = (
    <>
      <AskAiDotsCanvas
        active={open}
        idleAnchor={{ x: 0.42, y: 0.22 }}
        className="pointer-events-none absolute inset-0 z-0"
      />
      <header className="ask-ai-panel-header relative z-20 flex shrink-0 items-center gap-1 bg-transparent px-3 pb-1 pt-2">
          <div className="relative min-w-0 flex-1">
            <button
              type="button"
              className="flex max-w-full items-center gap-1 rounded-lg px-2 py-1.5 text-start text-body-md hover:bg-[var(--ask-ai-card-hover)]"
              onClick={() => setHistoryOpen((v) => !v)}
            >
              <span className="truncate">{localizeConversationTitle(session.title, t)}</span>
              <ChevronDown className="size-3.5 shrink-0 text-[var(--ask-ai-muted)]" />
            </button>
            {historyOpen ? (
              <div className="absolute start-0 top-full z-20 mt-1 w-[min(100%,320px)] overflow-hidden rounded-xl border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card)] shadow-xl">
                <div className="max-h-64 overflow-auto p-1">
                  {session.history.length === 0 ? (
                    <p className="px-2 py-3 text-body-sm text-[var(--ask-ai-muted)]">
                      {t('assistant.emptyHistory')}
                    </p>
                  ) : (
                    session.history.map((h) => (
                      <div
                        key={h.id}
                        className="group flex items-center gap-1 rounded-lg hover:bg-[var(--ask-ai-card-hover)]"
                      >
                        <button
                          type="button"
                          className="min-w-0 flex-1 truncate px-2 py-2 text-start text-body-md"
                          onClick={() => {
                            void session.loadConversation(h.id)
                            setHistoryOpen(false)
                          }}
                        >
                          {localizeConversationTitle(h.title, t)}
                        </button>
                        <button
                          type="button"
                          className="me-1 hidden size-7 items-center justify-center rounded-md text-red-500 hover:bg-red-50 group-hover:flex dark:hover:bg-red-950/40"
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
            onClick={() => void session.startNew()}
          >
            <Plus className="size-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8"
            aria-label={t('assistant.expand')}
            onClick={() => enterFullscreen(session.conversationId)}
          >
            <Maximize2 className="size-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8"
            aria-label={expanded ? t('assistant.collapseWidth') : t('assistant.widen')}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? (
              <FoldHorizontal className="size-4" />
            ) : (
              <UnfoldHorizontal className="size-4" />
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

      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
        <motion.div
          className="relative z-10 flex min-h-0 flex-1 flex-col"
          initial={motionEnabled ? { opacity: 0, y: 6 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={
            motionEnabled ? { ...PANEL_SPRING, delay: 0.06 } : { duration: 0 }
          }
        >
        <div className="shrink-0 px-3 pb-2">
          <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card)] px-3 py-2.5">
            <p className="text-body-md text-[var(--ask-ai-fg)]">
              {t('assistant.supportBanner')}
            </p>
            <a
              href={SUPPORT_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 shrink-0 items-center rounded-lg border border-[var(--ask-ai-border)] bg-transparent px-3 text-body-sm"
            >
              {t('assistant.supportLink')}
            </a>
          </div>
        </div>

        <div
          ref={scrollRef}
          onScroll={() => {
            const el = scrollRef.current
            if (el) stickBottom.current = nearBottom(el)
          }}
          className="relative min-h-0 flex-1 overflow-y-auto px-4 py-3"
        >
          <AnimatePresence mode="popLayout" initial={false}>
            {showWelcome ? (
              <motion.div
                key="welcome"
                initial={false}
                exit={
                  motionEnabled
                    ? { opacity: 0, scale: 0.98, transition: { duration: 0.16 } }
                    : { opacity: 0, transition: { duration: 0 } }
                }
                className="mx-auto flex max-w-md flex-col items-center pt-4 text-center"
              >
                <AskAiMark3d className="mb-5" />
                <div className="ask-ai-hero-copy relative z-10 flex flex-col items-center">
                  <h2 className="text-chart-value leading-7 tracking-tight">
                    {t(greetingKey(), { name: session.firstName })}
                  </h2>
                  <p className="mt-1 text-heading-md text-[var(--ask-ai-muted)]">
                    {t('assistant.subtitle')}
                  </p>
                  <AskAiScopeChip scopes={scopeLabels} />
                </div>
                <div className="mt-6 flex w-full flex-col gap-2">
                  {suggestions.map((s, i) => (
                    <motion.button
                      key={s.id}
                      type="button"
                      initial={motionEnabled ? { opacity: 0, y: 8 } : false}
                      animate={{ opacity: 1, y: 0 }}
                      transition={
                        motionEnabled
                          ? { ...PANEL_SPRING, delay: 0.08 + i * 0.04 }
                          : { duration: 0 }
                      }
                      whileHover={
                        motionEnabled
                          ? { y: -1, transition: { duration: 0.12 } }
                          : undefined
                      }
                      whileTap={motionEnabled ? { scale: 0.98 } : undefined}
                      onClick={() => {
                        stickBottom.current = true
                        void session.send(t(s.promptKey), [])
                      }}
                      className="ask-ai-suggest flex w-full items-center gap-3 px-3 py-3 text-start"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card-hover)]">
                        <s.icon className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0 text-start">
                        <span className="block text-heading-md">
                          {t(s.titleKey)}
                        </span>
                        <span className="mt-0.5 block text-body-md text-[var(--ask-ai-muted)]">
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
                initial={motionEnabled ? { opacity: 0, y: 12 } : false}
                animate={{ opacity: 1, y: 0 }}
                transition={
                  motionEnabled
                    ? { duration: 0.16, ease: [0.2, 0, 0, 1] }
                    : { duration: 0 }
                }
                className="mx-auto max-w-xl"
              >
                <AskAiMessageList
                  messages={session.messages}
                  onFeedback={(id, v) => void session.feedback(id, v)}
                  onFollowup={(label) => void session.send(label, [])}
                />
              </motion.div>
            ) : null}
          </AnimatePresence>

          {session.error ? (
            <AskAiErrorBubble
              className="mx-auto mt-3 max-w-xl"
              error={session.error}
              onRetry={() => void session.retryLast()}
            />
          ) : null}
        </div>

        <div className="shrink-0 space-y-1.5 p-3 pt-1">
          {session.quota ? (
            <p
              className={cn(
                'px-1 text-body-xs tabular-nums',
                session.quota.exceeded || (session.quota.dailyPercent ?? 0) >= 100
                  ? 'text-red-600 dark:text-red-400'
                  : (session.quota.dailyPercent ?? 0) >= 80
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-[var(--ask-ai-muted)]',
              )}
            >
              {t('assistant.usageToday', {
                percent: String(session.quota.dailyPercent ?? 0),
              })}
            </p>
          ) : null}
          {session.quota?.exceeded ? (
            <p
              className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-body-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
              role="status"
            >
              {session.quota.exceededReason === 'daily'
                ? t('assistant.quotaDailyExceeded')
                : t('assistant.quotaExceeded')}
              {session.quota.resetAt ? (
                <span className="mt-0.5 block text-body-xs opacity-80">
                  {t('assistant.quotaResetAt', {
                    time: new Date(session.quota.resetAt).toLocaleTimeString(
                      undefined,
                      { hour: '2-digit', minute: '2-digit' },
                    ),
                  })}
                </span>
              ) : null}
            </p>
          ) : null}
          <AskAiComposer
            generating={session.generating}
            disabled={Boolean(session.quota?.exceeded)}
            mentions={session.mentions}
            mentionsLoading={session.mentionsLoading}
            onSearchMentions={session.onSearchMentions}
            onSend={(text, ents) => {
              stickBottom.current = true
              void session.send(text, ents)
            }}
            onStop={session.stop}
            onDraftChange={session.setDraft}
          />
        </div>
        </motion.div>
      </div>
    </>
  )

  return (
    <AnimatePresence>
      {open ? (
        <motion.aside
          key="ask-ai-panel"
          initial={motionEnabled ? { x: enterX, opacity: 0 } : false}
          animate={{ x: 0, opacity: 1, width: targetWidth }}
          exit={
            motionEnabled
              ? { x: enterX, opacity: 0, transition: CLOSE_EASE }
              : { opacity: 0, transition: { duration: 0 } }
          }
          transition={motionEnabled ? PANEL_SPRING : { duration: 0 }}
          layout={!reduceMotion && motionEnabled}
          className={cn(
            'ask-ai-panel relative flex h-full min-h-0 flex-col overflow-hidden will-change-transform',
            pushLayout
              ? 'shrink-0'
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
  const {
    open,
    togglePanel,
    assistantAvailable,
    accessDenied,
    status,
    enterFullscreen,
  } = useAskAiHost()
  const { t } = useI18n()
  const isMac = useMemo(
    () =>
      typeof navigator !== 'undefined' &&
      /Mac|iPhone|iPad/.test(navigator.platform),
    [],
  )

  // Accès refusé par le tenant : bouton entièrement masqué (⌘J déjà désactivé).
  if (accessDenied) return null

  if (status && !assistantAvailable) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="hidden h-8 gap-1.5 rounded-[8px] px-2.5 text-body-md text-neutral-400 sm:inline-flex dark:text-neutral-500"
        disabled
        title={status.comingSoonMessage || t('assistant.comingSoonHint')}
        aria-label={t('assistant.comingSoon')}
      >
        <AskAiSparkleIcon className="size-3.5 opacity-60" />
        <span>{t('assistant.comingSoon')}</span>
      </Button>
    )
  }

  const topbarBtnClass = cn(
    'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-body-sm transition-colors',
    'border-neutral-200 bg-white text-neutral-800 hover:bg-neutral-50',
    'dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-100 dark:hover:bg-white/[0.08]',
    open &&
      'border-[color-mix(in_srgb,var(--brand-orange)_45%,#e5e5e5)] bg-[color-mix(in_srgb,var(--brand-orange)_10%,white)] text-neutral-900 dark:border-[color-mix(in_srgb,var(--brand-orange)_50%,transparent)] dark:bg-[color-mix(in_srgb,var(--brand-orange)_18%,transparent)] dark:text-white',
  )

  return (
    <>
      <button
        type="button"
        className={cn(topbarBtnClass, 'size-8 justify-center px-0 sm:hidden')}
        onClick={togglePanel}
        onDoubleClick={() => enterFullscreen()}
        aria-pressed={open}
        aria-label={t('assistant.open')}
      >
        <AskAiSparkleIcon className="size-[18px] text-[var(--brand-orange)]" />
      </button>
      <button
        type="button"
        className={cn(topbarBtnClass, 'hidden sm:inline-flex')}
        onClick={togglePanel}
        aria-pressed={open}
        aria-label={t('assistant.open')}
      >
        <AskAiSparkleIcon className="size-3.5 text-[var(--brand-orange)]" />
        <span>{t('assistant.open')}</span>
        <kbd className="ms-0.5 hidden rounded border border-[color-mix(in_srgb,var(--brand-orange)_25%,#d4d4d4)] px-1 text-body-xs font-normal text-neutral-500 lg:inline dark:border-white/15 dark:text-neutral-400">
          {isMac ? '⌘J' : 'Ctrl+J'}
        </kbd>
      </button>
    </>
  )
}
