import { useRef } from 'react'

import { cn } from '@/lib/utils'

/**
 * Saisie d’heure « HH:MM » toujours en 24 h.
 * Le natif `type="time"` affiche am/pm selon la locale du navigateur
 * (Chrome ignore l’attribut `lang` sur ce champ) — d’où ce champ texte
 * contrôlé : jamais de « 04:00 pm », toujours « 16:00 ».
 */
export function Time24Input({
  value,
  onChange,
  disabled,
  className,
  placeholder = '16:00',
}: {
  value: string
  onChange: (v: string) => void
  disabled?: boolean
  className?: string
  placeholder?: string
}) {
  const normalized = /^\d{1,2}:\d{2}/.test(value) ? value.slice(0, 5) : value
  const lastValid = useRef(normalized)

  return (
    <input
      type="text"
      inputMode="numeric"
      lang="fr"
      placeholder={placeholder}
      pattern="([01]?[0-9]|2[0-3]):[0-5][0-9]"
      value={normalized}
      disabled={disabled}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^\d:]/g, '').slice(0, 5)
        onChange(raw)
      }}
      onBlur={() => {
        const m = /^(\d{1,2}):(\d{2})$/.exec(normalized)
        if (!m) {
          onChange(lastValid.current)
          return
        }
        const h = Math.min(23, Math.max(0, Number(m[1])))
        const min = Math.min(59, Math.max(0, Number(m[2])))
        const next = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
        lastValid.current = next
        onChange(next)
      }}
      className={cn(
        'text-field h-[36px] w-full min-w-0 rounded-[10px] border border-neutral-300 bg-white px-[12px] py-0 tabular-nums text-neutral-900 outline-none transition-colors',
        'placeholder:text-neutral-400 focus-visible:border-neutral-500 focus-visible:ring-2 focus-visible:ring-neutral-900/15',
        'disabled:cursor-not-allowed disabled:bg-neutral-50 disabled:text-neutral-400 disabled:opacity-70',
        'dark:border-neutral-500 dark:bg-neutral-950 dark:text-neutral-100 dark:focus-visible:border-neutral-400 dark:focus-visible:ring-white/20',
        className,
      )}
    />
  )
}
