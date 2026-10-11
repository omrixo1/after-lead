'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { cn } from '@/lib/cn'
import { useLandingMotionEnabled } from '@/lib/landing-motion'
import { LANDING_BTN_RADIUS } from '@/lib/landing-radius'

import { ScrollReveal } from './motion-ui'
import { useElementInView } from './reveal'
import { useLocale } from './locale-provider'

import './ask-afterlead-ai.css'

const PLACEHOLDER_INTERVAL_MS = 5200
const PLACEHOLDER_INTERVAL_MOBILE_MS = 8000

const GRAIN_BG = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='1.35' numOctaves='5' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`

function SparkleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12 2l1.2 4.2L17.5 7.5 13.2 8.7 12 13l-1.2-4.3L6.5 7.5l4.3-1.3L12 2zm7 9l.8 2.8L22.5 15l-2.7.8L19 18.5l-.8-2.7L15.5 15l2.7-.8L19 11zm-14 3l.9 3.1L9 18.5l-3.1.9L5 22.5l-.9-3.1L1 18.5l3.1-.9L5 14.5z" />
    </svg>
  )
}

function SendIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  )
}

export function AskAfterLeadAi() {
  const { t } = useLocale()
  const motionEnabled = useLandingMotionEnabled()
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [query, setQuery] = useState('')
  const [focused, setFocused] = useState(false)
  const [placeholderIndex, setPlaceholderIndex] = useState(0)
  const [sectionRef, sectionInView] = useElementInView<HTMLElement>()

  const placeholders = t.askAi.placeholders
  const activePlaceholder = placeholders[placeholderIndex] ?? placeholders[0]
  const canSend = query.trim().length > 0

  useEffect(() => {
    if (!sectionInView || query || focused || placeholders.length <= 1) return

    const interval = motionEnabled ? PLACEHOLDER_INTERVAL_MS : PLACEHOLDER_INTERVAL_MOBILE_MS
    const id = window.setInterval(() => {
      setPlaceholderIndex((current) => (current + 1) % placeholders.length)
    }, interval)

    return () => window.clearInterval(id)
  }, [sectionInView, query, focused, placeholders.length, motionEnabled])

  const applyPrompt = useCallback((prompt: string) => {
    setQuery(prompt)
    setPlaceholderIndex(placeholders.indexOf(prompt))
    requestAnimationFrame(() => textareaRef.current?.focus())
  }, [placeholders])

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      if (canSend) {
        textareaRef.current?.blur()
      }
    }
  }

  return (
    <ScrollReveal>
      <section
        ref={sectionRef}
        id="ask-afterlead-ai"
        className="relative overflow-hidden bg-background px-4 py-16 sm:px-6 sm:py-20 md:py-24"
        aria-labelledby="ask-afterlead-ai-title"
      >
        {motionEnabled ? (
          <div
            className="ask-ai__grain pointer-events-none absolute inset-0 max-md:hidden"
            style={{ backgroundImage: GRAIN_BG, backgroundSize: '72px 72px' }}
            aria-hidden
          />
        ) : null}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-border to-transparent"
          aria-hidden
        />
        <div
          className="ask-ai__glow-top pointer-events-none absolute left-1/2 top-0 h-[420px] w-[min(100%,720px)] -translate-x-1/2"
          aria-hidden
        />
        <div
          className="ask-ai__glow-bottom pointer-events-none absolute bottom-0 left-1/2 h-[280px] w-[min(100%,640px)] -translate-x-1/2"
          aria-hidden
        />

        <div className="relative mx-auto max-w-[760px] text-center">
          <div className="ask-ai__eyebrow inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground max-md:backdrop-blur-none sm:backdrop-blur-sm">
            <SparkleIcon className="size-3.5 text-brand" />
            {t.askAi.eyebrow}
          </div>

          <h2
            id="ask-afterlead-ai-title"
            className="mt-5 text-[clamp(1.75rem,4vw,2.625rem)] font-medium tracking-tight text-foreground"
          >
            {t.askAi.title}
          </h2>
          <p className="mx-auto mt-4 max-w-[34rem] text-[15px] leading-relaxed text-muted-foreground sm:text-base">
            {t.askAi.subtitle}
          </p>

          <div className="group relative mt-10 sm:mt-12">
            <label htmlFor="ask-afterlead-ai-input" className="sr-only">
              {t.askAi.inputLabel}
            </label>
            <div
              className={cn(
                'ask-ai__composer-glow pointer-events-none absolute -inset-px rounded-[28px] opacity-0 blur-md transition-opacity duration-300',
                focused ? 'opacity-100' : 'group-hover:opacity-60',
              )}
              aria-hidden
            />
            <div
              className={cn(
                'ask-ai__composer relative flex items-end rounded-[28px] px-5 py-4 ring-1 transition-[box-shadow,ring-color,border-color] duration-300 sm:px-6 sm:py-5',
                focused && 'ask-ai__composer--focused',
              )}
            >
              <div className="relative min-h-[3.75rem] flex-1 text-start">
                {!query && !focused ? (
                  <div
                    className="pointer-events-none absolute inset-0 flex items-center pe-2"
                    aria-hidden
                  >
                    <p
                      key={activePlaceholder}
                      className="ask-ai-placeholder text-start text-[15px] leading-snug text-muted-foreground sm:text-base"
                    >
                      {activePlaceholder}
                    </p>
                  </div>
                ) : null}
                <textarea
                  ref={textareaRef}
                  id="ask-afterlead-ai-input"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onFocus={() => setFocused(true)}
                  onBlur={() => setFocused(false)}
                  onKeyDown={handleKeyDown}
                  placeholder={focused && !query ? activePlaceholder : undefined}
                  rows={2}
                  className="relative z-[1] w-full resize-none bg-transparent text-start text-[15px] leading-snug text-foreground caret-brand outline-none placeholder:text-muted-foreground sm:text-base"
                />
              </div>
              <button
                type="button"
                aria-label={t.askAi.submitLabel}
                disabled={!canSend}
                className={cn(
                  `ask-ai__send ms-3 inline-flex size-9 shrink-0 items-center justify-center ${LANDING_BTN_RADIUS} transition-all duration-200 sm:size-10`,
                  canSend && 'ask-ai__send--active',
                )}
              >
                <SendIcon className="size-4" />
              </button>
            </div>
            <p className="mt-3 text-[12px] text-muted-foreground">{t.askAi.hint}</p>
          </div>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-2 sm:mt-8 sm:gap-2.5">
            {t.askAi.chips.map((chip) => {
              const selected = query === chip.prompt
              return (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => applyPrompt(chip.prompt)}
                  className={cn(
                    `ask-ai__chip ${LANDING_BTN_RADIUS} px-4 py-2 text-[13px] font-medium transition-all duration-200 sm:px-4 sm:py-2.5 sm:text-[14px]`,
                    selected && 'ask-ai__chip--selected',
                  )}
                >
                  {chip.label}
                </button>
              )
            })}
          </div>
        </div>
      </section>
    </ScrollReveal>
  )
}
