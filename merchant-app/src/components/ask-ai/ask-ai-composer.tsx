import { useMotionEnabled, Spinner } from '@afterlead/ui'
import { ArrowUp, Settings2, Square } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'

import { SearchResults } from '@/components/ui/search-results'
import type { AiEntity, AiMentionItem } from '@/lib/ask-ai-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const SHORTCUTS = [
  { key: 'assistant.shortcut.metrics', promptKey: 'assistant.prompt.metrics' },
  { key: 'assistant.shortcut.stock', promptKey: 'assistant.prompt.lowStock' },
  { key: 'assistant.shortcut.help', promptKey: 'assistant.prompt.connectCarrierShort' },
] as const

export function AskAiComposer({
  disabled,
  generating,
  mentions,
  mentionsLoading = false,
  onSearchMentions,
  onSend,
  onStop,
  onDraftChange,
  variant = 'panel',
  usagePercent,
  className,
}: {
  disabled?: boolean
  generating?: boolean
  mentions: AiMentionItem[]
  mentionsLoading?: boolean
  onSearchMentions: (q: string) => void
  onSend: (text: string, mentions: AiEntity[]) => void
  onStop: () => void
  onDraftChange?: (draft: string) => void
  variant?: 'panel' | 'hero'
  /** Affiché en bas du composer seulement si ≥ 50. */
  usagePercent?: number
  className?: string
}) {
  const { t } = useI18n()
  const motionEnabled = useMotionEnabled()
  const [value, setValue] = useState('')
  const [focused, setFocused] = useState(false)
  const [picker, setPicker] = useState<'@' | '?' | null>(null)
  const [mentionQ, setMentionQ] = useState('')
  const [picked, setPicked] = useState<AiEntity[]>([])
  const taRef = useRef<HTMLTextAreaElement>(null)
  const canSend = Boolean(value.trim()) && !disabled && !generating
  const hero = variant === 'hero'
  const showUsage = typeof usagePercent === 'number' && usagePercent >= 50

  useEffect(() => {
    if (picker === '@') onSearchMentions(mentionQ)
  }, [picker, mentionQ, onSearchMentions])

  useLayoutEffect(() => {
    const el = taRef.current
    if (!el) return
    el.style.height = 'auto'
    const minH = hero ? 56 : 44
    const next = Math.min(hero ? 160 : 128, Math.max(minH, el.scrollHeight))
    el.style.height = `${next}px`
  }, [value, hero])

  const send = () => {
    const text = value.trim()
    if (!text || generating || disabled) return
    onSend(text, picked)
    setValue('')
    onDraftChange?.('')
    setPicked([])
    setPicker(null)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send()
      return
    }
    if (e.key === '@') {
      setPicker('@')
      setMentionQ('')
    }
    if (e.key === '?') setPicker('?')
    if (e.key === 'Escape') setPicker(null)
  }

  const onChange = (next: string) => {
    setValue(next)
    onDraftChange?.(next)
    const at = next.lastIndexOf('@')
    if (at >= 0 && !next.slice(at + 1).includes(' ')) {
      setPicker('@')
      setMentionQ(next.slice(at + 1))
    } else if (picker === '@') {
      setPicker(null)
    }
  }

  return (
    <div className={cn('relative', className)}>
      <AnimatePresence>
        {picker === '@' && mentionQ.trim() ? (
          <motion.div
            key="mentions"
            initial={motionEnabled ? { opacity: 0, scale: 0.96, y: 6 } : false}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              motionEnabled
                ? { opacity: 0, scale: 0.96, y: 4, transition: { duration: 0.12 } }
                : undefined
            }
            transition={
              motionEnabled
                ? { type: 'spring', stiffness: 420, damping: 32 }
                : { duration: 0 }
            }
            style={{ transformOrigin: 'bottom left' }}
            className="absolute bottom-full z-10 mb-2 w-full overflow-hidden rounded-xl border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card)] shadow-lg"
          >
            <SearchResults
              query={mentionQ}
              isPending={mentionsLoading}
              isFetching={mentionsLoading}
              isFetched={!mentionsLoading}
              itemCount={mentions.length}
              emptyGeneric
              rowKind="text"
              listProps={{ className: 'max-h-48 overflow-auto p-1' }}
            >
              {mentions.map((m) => (
                <li key={`${m.type}-${m.id}`}>
                  <button
                    type="button"
                    className="flex w-full flex-col items-start rounded-lg px-2.5 py-2 text-start hover:bg-[var(--ask-ai-card-hover)]"
                    onClick={() => {
                      setPicked((prev) => [
                        ...prev,
                        { type: m.type, id: m.id, label: m.label },
                      ])
                      setValue((v) => {
                        const idx = v.lastIndexOf('@')
                        return idx >= 0
                          ? `${v.slice(0, idx)}@${m.label} `
                          : `${v}@${m.label} `
                      })
                      setPicker(null)
                      taRef.current?.focus()
                    }}
                  >
                    <span className="text-label">{m.label}</span>
                    <span className="text-body-xs text-[var(--ask-ai-muted)]">
                      {m.type}
                      {m.subtitle ? ` · ${m.subtitle}` : ''}
                    </span>
                  </button>
                </li>
              ))}
            </SearchResults>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {picker === '?' ? (
          <motion.div
            key="shortcuts"
            initial={motionEnabled ? { opacity: 0, scale: 0.96, y: 6 } : false}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={motionEnabled ? { opacity: 0, scale: 0.96, transition: { duration: 0.12 } } : undefined}
            transition={
              motionEnabled
                ? { type: 'spring', stiffness: 420, damping: 32 }
                : { duration: 0 }
            }
            className="absolute bottom-full z-10 mb-2 w-full rounded-xl border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card)] p-1 shadow-lg"
          >
            <p className="px-2.5 py-1.5 text-body-xs uppercase tracking-wide text-[var(--ask-ai-muted)]">
              {t('assistant.shortcutsTitle')}
            </p>
            {SHORTCUTS.map((s) => (
              <button
                key={s.key}
                type="button"
                className="flex w-full rounded-lg px-2.5 py-2 text-start text-body-md hover:bg-[var(--ask-ai-card-hover)]"
                onClick={() => {
                  setPicker(null)
                  onSend(t(s.promptKey), [])
                  setValue('')
                  onDraftChange?.('')
                }}
              >
                {t(s.key)}
              </button>
            ))}
          </motion.div>
        ) : null}
      </AnimatePresence>

      {picked.length ? (
        <div className="mb-2 flex flex-wrap gap-1">
          {picked.map((p) => (
            <span
              key={`${p.type}-${p.id}`}
              className="rounded-full border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card)] px-2 py-0.5 text-body-xs"
            >
              @{p.label}
            </span>
          ))}
        </div>
      ) : null}

      <div
        className={cn(
          'border bg-[var(--ask-ai-composer)] shadow-[0_1px_2px_color-mix(in_srgb,var(--brand-black)_4%,transparent)] transition-[box-shadow,border-color] duration-150',
          hero ? 'min-h-[110px] rounded-[20px] p-4' : 'rounded-2xl p-3',
          focused
            ? 'border-[var(--ask-ai-accent)] shadow-[0_0_0_1px_var(--ask-ai-accent),0_0_0_4px_color-mix(in_srgb,var(--ask-ai-accent)_22%,transparent)]'
            : 'border-[var(--ask-ai-border)]',
        )}
      >
        <textarea
          ref={taRef}
          rows={1}
          value={value}
          disabled={disabled}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t('assistant.placeholder')}
          className={cn(
            'w-full resize-none overflow-hidden bg-transparent text-[var(--ask-ai-fg)] outline-none placeholder:text-[var(--ask-ai-muted)]',
            hero
              ? 'max-h-40 min-h-[56px] text-heading-lg'
              : 'max-h-32 min-h-[44px] text-body-md',
          )}
        />
        <div className="mt-2 flex items-center gap-2">
          <span className="inline-flex h-7 items-center rounded-full border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card-hover)] px-2.5 text-body-sm text-[var(--ask-ai-fg)]">
            {t('assistant.modeAsk')}
          </span>
          <button
            type="button"
            className="inline-flex size-7 items-center justify-center rounded-full text-[var(--ask-ai-muted)] transition hover:bg-[var(--ask-ai-card-hover)] hover:text-[var(--ask-ai-fg)]"
            aria-label={t('assistant.composerSettings')}
            onClick={() => setPicker((p) => (p === '?' ? null : '?'))}
          >
            <Settings2 className="size-3.5" />
          </button>
          {showUsage ? (
            <span
              className={cn(
                'ms-1 text-body-xs tabular-nums text-[var(--ask-ai-muted)]',
                usagePercent! >= 100
                  ? 'text-red-600 dark:text-red-400'
                  : usagePercent! >= 80
                    ? 'text-amber-600 dark:text-amber-400'
                    : null,
              )}
            >
              {t('assistant.usageTodayShort', {
                percent: String(Math.round(usagePercent!)),
              })}
            </span>
          ) : null}
          <div className="ms-auto" />
          <button
            type="button"
            disabled={generating ? false : !canSend}
            onClick={generating ? onStop : send}
            aria-label={generating ? t('assistant.stop') : t('assistant.send')}
            className={cn(
              'relative inline-flex size-9 items-center justify-center overflow-hidden rounded-full transition',
              generating || canSend
                ? 'bg-[var(--ask-ai-accent)] text-[var(--ask-ai-accent-fg)] shadow-[0_4px_12px_color-mix(in_srgb,var(--brand-orange)_35%,transparent)] hover:brightness-110'
                : 'cursor-not-allowed bg-neutral-200 text-neutral-400 dark:bg-white/10 dark:text-neutral-600',
            )}
          >
            <AnimatePresence mode="wait" initial={false}>
              {generating ? (
                <motion.span
                  key="stop"
                  initial={motionEnabled ? { opacity: 0, scale: 0.7 } : false}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={motionEnabled ? { opacity: 0, scale: 0.7 } : undefined}
                  transition={{ duration: motionEnabled ? 0.12 : 0 }}
                  className="absolute inset-0 flex items-center justify-center"
                >
                  <Square className="size-3.5 fill-current" />
                </motion.span>
              ) : disabled ? (
                <motion.span
                  key="load"
                  initial={false}
                  animate={{ opacity: 1 }}
                  className="absolute inset-0 flex items-center justify-center"
                >
                  <Spinner />
                </motion.span>
              ) : (
                <motion.span
                  key="send"
                  initial={motionEnabled ? { opacity: 0, scale: 0.7 } : false}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={motionEnabled ? { opacity: 0, scale: 0.7 } : undefined}
                  transition={{ duration: motionEnabled ? 0.12 : 0 }}
                  className="absolute inset-0 flex items-center justify-center"
                >
                  <ArrowUp className="size-4 stroke-[2.5]" />
                </motion.span>
              )}
            </AnimatePresence>
          </button>
        </div>
      </div>
    </div>
  )
}
