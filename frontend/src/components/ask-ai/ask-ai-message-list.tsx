import { useMotionEnabled } from '@afterlead/ui'
import { Check, Copy, ThumbsDown, ThumbsUp } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useState } from 'react'

import { AskAiMarkdown } from '@/components/ask-ai/ask-ai-markdown'
import type { UiMessage } from '@/components/ask-ai/ask-ai-session-context'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export function AskAiMessageList({
  messages,
  onFeedback,
  onFollowup,
  className,
}: {
  messages: UiMessage[]
  onFeedback: (messageId: string, value: 1 | -1 | null) => void
  onFollowup?: (label: string) => void
  className?: string
}) {
  const { t } = useI18n()
  const motionEnabled = useMotionEnabled()
  const reduceMotion = useReducedMotion()
  const [copiedId, setCopiedId] = useState<string | null>(null)

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      <AnimatePresence mode="popLayout" initial={false}>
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
                      className={!m.streaming ? 'ask-ai-md-enter' : undefined}
                    />
                    {m.streaming ? (
                      <span className="ask-ai-caret inline-block align-text-bottom" />
                    ) : null}
                  </div>
                )}
                {!m.streaming && m.followups?.length ? (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {m.followups.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => onFollowup?.(f.label)}
                        className="inline-flex max-w-full items-center rounded-full border border-[var(--ask-ai-border)] bg-[var(--ask-ai-card-hover)] px-2.5 py-1 text-[11px] text-[var(--ask-ai-fg)] hover:border-[color-mix(in_srgb,var(--brand-orange)_40%,var(--ask-ai-border))]"
                      >
                        <span className="truncate">{f.label}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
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
                      onClick={() =>
                        onFeedback(m.id, m.feedback === 1 ? null : 1)
                      }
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
                      onClick={() =>
                        onFeedback(m.id, m.feedback === -1 ? null : -1)
                      }
                    >
                      <ThumbsDown className="size-3.5" />
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
