import { Loader2, SendHorizontal, Square } from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'

import { Button } from '@/components/ui/button'
import type { AiEntity, AiMentionItem } from '@/lib/ask-ai-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const SHORTCUTS = [
  { key: 'assistant.shortcut.metrics', prompt: 'Donne-moi les métriques du jour (confirmation, livraison, CA).' },
  { key: 'assistant.shortcut.stock', prompt: 'Quels produits ont un stock bas ?' },
  { key: 'assistant.shortcut.help', prompt: 'Comment connecter un transporteur ?' },
] as const

export function AskAiComposer({
  disabled,
  generating,
  mentions,
  onSearchMentions,
  onSend,
  onStop,
}: {
  disabled?: boolean
  generating?: boolean
  mentions: AiMentionItem[]
  onSearchMentions: (q: string) => void
  onSend: (text: string, mentions: AiEntity[]) => void
  onStop: () => void
}) {
  const { t } = useI18n()
  const [value, setValue] = useState('')
  const [picker, setPicker] = useState<'@' | '?' | null>(null)
  const [mentionQ, setMentionQ] = useState('')
  const [picked, setPicked] = useState<AiEntity[]>([])
  const taRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (picker === '@') onSearchMentions(mentionQ)
  }, [picker, mentionQ, onSearchMentions])

  const send = () => {
    const text = value.trim()
    if (!text || generating || disabled) return
    onSend(text, picked)
    setValue('')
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
    if (e.key === '?') {
      setPicker('?')
    }
    if (e.key === 'Escape') setPicker(null)
  }

  const onChange = (next: string) => {
    setValue(next)
    const at = next.lastIndexOf('@')
    if (at >= 0 && !next.slice(at + 1).includes(' ')) {
      setPicker('@')
      setMentionQ(next.slice(at + 1))
    } else if (picker === '@') {
      setPicker(null)
    }
  }

  return (
    <div className="relative">
      {picker === '@' && mentions.length > 0 ? (
        <div className="absolute bottom-full mb-2 max-h-48 w-full overflow-auto rounded-xl border border-neutral-200 bg-white p-1 shadow-lg dark:border-white/10 dark:bg-[#1a1a1a]">
          {mentions.map((m) => (
            <button
              key={`${m.type}-${m.id}`}
              type="button"
              className="flex w-full flex-col items-start rounded-lg px-2.5 py-2 text-start hover:bg-neutral-50 dark:hover:bg-white/5"
              onClick={() => {
                setPicked((prev) => [...prev, { type: m.type, id: m.id, label: m.label }])
                setValue((v) => {
                  const at = v.lastIndexOf('@')
                  return at >= 0 ? `${v.slice(0, at)}@${m.label} ` : `${v}@${m.label} `
                })
                setPicker(null)
                taRef.current?.focus()
              }}
            >
              <span className="text-[13px] font-medium">{m.label}</span>
              <span className="text-[11px] text-neutral-500">
                {m.type}
                {m.subtitle ? ` · ${m.subtitle}` : ''}
              </span>
            </button>
          ))}
        </div>
      ) : null}

      {picker === '?' ? (
        <div className="absolute bottom-full mb-2 w-full rounded-xl border border-neutral-200 bg-white p-1 shadow-lg dark:border-white/10 dark:bg-[#1a1a1a]">
          <p className="px-2.5 py-1.5 text-[11px] font-medium uppercase tracking-wide text-neutral-400">
            {t('assistant.shortcutsTitle')}
          </p>
          {SHORTCUTS.map((s) => (
            <button
              key={s.key}
              type="button"
              className="flex w-full rounded-lg px-2.5 py-2 text-start text-[13px] hover:bg-neutral-50 dark:hover:bg-white/5"
              onClick={() => {
                setPicker(null)
                onSend(s.prompt, [])
                setValue('')
              }}
            >
              {t(s.key)}
            </button>
          ))}
        </div>
      ) : null}

      {picked.length ? (
        <div className="mb-2 flex flex-wrap gap-1">
          {picked.map((p) => (
            <span
              key={`${p.type}-${p.id}`}
              className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] dark:bg-white/10"
            >
              @{p.label}
            </span>
          ))}
        </div>
      ) : null}

      <div
        className={cn(
          'flex items-end gap-2 rounded-2xl border border-neutral-200 bg-white p-2 dark:border-white/10 dark:bg-[#111]',
        )}
      >
        <textarea
          ref={taRef}
          rows={2}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t('assistant.placeholder')}
          className="min-h-[44px] max-h-32 flex-1 resize-none bg-transparent px-2 py-1.5 text-[13px] outline-none placeholder:text-neutral-400"
        />
        {generating ? (
          <Button
            type="button"
            size="icon"
            variant="secondary"
            className="size-9 shrink-0 rounded-xl"
            onClick={onStop}
            aria-label={t('assistant.stop')}
          >
            <Square className="size-3.5 fill-current" />
          </Button>
        ) : (
          <Button
            type="button"
            size="icon"
            className="size-9 shrink-0 rounded-xl"
            disabled={!value.trim() || disabled}
            onClick={send}
            aria-label={t('assistant.send')}
          >
            {disabled ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <SendHorizontal className="size-4" />
            )}
          </Button>
        )}
      </div>
    </div>
  )
}
