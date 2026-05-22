import { ArrowUp, Mic, Plus, Square } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'

import { AskAiSuggestionChips } from '@/components/ask-ai/ask-ai-suggestion-chips'
import { Button } from '@/components/ui/button'
import { AFTER_LEAD_AI_PRODUCT_NAME } from '@/lib/after-lead-ai-brand'
import { cn } from '@/lib/utils'

const MIN_ROWS = 1
const MAX_ROWS = 6

export function AskAiComposer({
  disabled,
  isGenerating,
  onSend,
  onStop,
  onSuggestion,
  layout = 'bottom',
  showSuggestions = false,
  placeholder = 'Posez votre question',
}: {
  disabled?: boolean
  isGenerating: boolean
  onSend: (text: string) => void
  onStop: () => void
  onSuggestion?: (prompt: string) => void
  layout?: 'bottom' | 'centered'
  showSuggestions?: boolean
  placeholder?: string
}) {
  const [value, setValue] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const resize = useCallback(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    const lineHeight = 24
    const max = lineHeight * MAX_ROWS
    const min = lineHeight * MIN_ROWS
    el.style.height = `${Math.min(max, Math.max(min, el.scrollHeight))}px`
  }, [])

  useEffect(() => {
    resize()
  }, [value, resize])

  const submit = useCallback(() => {
    const text = value.trim()
    if (!text || disabled || isGenerating) return
    onSend(text)
    setValue('')
    requestAnimationFrame(resize)
  }, [disabled, isGenerating, onSend, resize, value])

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      submit()
    }
  }

  const canSend = value.trim().length > 0 && !disabled && !isGenerating

  return (
    <div
      className={cn(
        'ask-ai-composer w-full',
        layout === 'centered' ? 'max-w-3xl px-4' : 'mx-auto max-w-3xl shrink-0 px-4 pb-4 pt-2 sm:px-6',
      )}
    >
      <div
        className={cn(
          'ask-ai-input-pill flex min-h-[52px] items-center gap-0.5 rounded-[26px] border border-[var(--ask-ai-border)]',
          'bg-[var(--ask-ai-input)] px-1.5 py-1.5 transition-colors focus-within:border-[var(--ask-ai-muted)]/40 focus-within:bg-[var(--ask-ai-input-hover)]',
        )}
      >
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-9 shrink-0 self-center rounded-full p-0 text-[var(--ask-ai-muted)] hover:bg-[var(--ask-ai-hover)] hover:text-[var(--ask-ai-text)] active:translate-y-0"
          aria-label="Joindre un fichier (bientôt)"
          disabled
        >
          <Plus className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
        </Button>
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={MIN_ROWS}
          disabled={disabled}
          placeholder={placeholder}
          aria-label={`Message pour ${AFTER_LEAD_AI_PRODUCT_NAME}`}
          className={cn(
            'my-0.5 max-h-[144px] min-h-6 min-w-0 flex-1 resize-none bg-transparent px-1 py-2 text-base leading-6',
            'text-[var(--ask-ai-text)] placeholder:text-[var(--ask-ai-muted)] outline-none',
          )}
        />
        <div className="flex shrink-0 items-center gap-0.5 self-center">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9 shrink-0 rounded-full p-0 text-[var(--ask-ai-muted)] hover:bg-[var(--ask-ai-hover)] hover:text-[var(--ask-ai-text)] active:translate-y-0"
            aria-label="Saisie vocale (bientôt)"
            disabled
          >
            <Mic className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
          </Button>
          {isGenerating ? (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-9 shrink-0 rounded-full bg-[var(--ask-ai-primary)] p-0 text-[var(--ask-ai-primary-fg)] hover:bg-[var(--ask-ai-primary-hover)] active:translate-y-0"
              onClick={onStop}
              aria-label="Arrêter la génération"
            >
              <Square className="size-3.5 shrink-0 fill-current" aria-hidden />
            </Button>
          ) : (
            <Button
              type="button"
              size="icon"
              disabled={!canSend}
              className={cn(
                'size-9 shrink-0 rounded-full p-0 transition-all active:translate-y-0',
                canSend
                  ? 'bg-[var(--ask-ai-primary)] text-[var(--ask-ai-primary-fg)] hover:bg-[var(--ask-ai-primary-hover)]'
                  : 'bg-[var(--ask-ai-send-idle)] text-[var(--ask-ai-send-idle-fg)]',
              )}
              onClick={submit}
              aria-label="Envoyer le message"
            >
              <ArrowUp className="size-5 shrink-0" strokeWidth={2.25} aria-hidden />
            </Button>
          )}
        </div>
      </div>
      {showSuggestions && onSuggestion ? (
        <AskAiSuggestionChips onSelect={onSuggestion} />
      ) : layout === 'bottom' ? (
        <p className="mt-2 text-center text-[11px] text-[var(--ask-ai-muted)]">
          {AFTER_LEAD_AI_PRODUCT_NAME} peut faire des erreurs. Vérifiez les données critiques dans l’ERP.
        </p>
      ) : null}
    </div>
  )
}
