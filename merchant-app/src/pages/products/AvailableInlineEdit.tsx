import { useEffect, useRef, useState } from 'react'
import { Pencil } from 'lucide-react'

import { dt } from '@/components/data-table'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

function availTone(available: number, reorderPoint: number) {
  if (available <= 0) return 'text-red-600 dark:text-red-400'
  if (available <= reorderPoint) return 'text-amber-600 dark:text-amber-400'
  return 'text-emerald-700 dark:text-emerald-400'
}

/** Édition inline du Disponible : steppers −/+, Enter = save, Esc = cancel. */
export function AvailableInlineEdit({
  value,
  size = 'sm',
  sellWithoutStock,
  reorderPoint = 0,
  className,
  onSave,
}: {
  value: number
  size?: 'sm' | 'lg'
  sellWithoutStock: boolean
  reorderPoint?: number
  className?: string
  onSave: (nextAvailable: number) => void
}) {
  const { t } = useI18n()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(String(value))
  const [localError, setLocalError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!editing) setDraft(String(value))
  }, [value, editing])

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [editing])

  function commit() {
    const next = Math.trunc(Number(draft))
    if (!Number.isFinite(next)) {
      setLocalError(t('productsUi.avail.invalid'))
      return
    }
    if (next < 0 && !sellWithoutStock) {
      setLocalError(t('productsUi.avail.negative'))
      return
    }
    if (next === value) {
      setEditing(false)
      setLocalError(null)
      return
    }
    setLocalError(null)
    setEditing(false)
    onSave(next)
  }

  function cancel() {
    setDraft(String(value))
    setLocalError(null)
    setEditing(false)
  }

  function bump(delta: number) {
    const cur = Math.trunc(Number(draft))
    const base = Number.isFinite(cur) ? cur : value
    setDraft(String(base + delta))
    setLocalError(null)
  }

  if (!editing) {
    return (
      <button
        type="button"
        className={cn(
          'group inline-flex items-center gap-1.5 rounded-md text-left outline-none hover:bg-black/[0.04] focus-visible:ring-2 focus-visible:ring-neutral-300 dark:hover:bg-white/[0.06]',
          size === 'lg' ? 'px-0.5' : 'px-1 py-0.5',
          className,
        )}
        onClick={() => {
          setDraft(String(value))
          setLocalError(null)
          setEditing(true)
        }}
        title={t('productsUi.avail.edit')}
      >
        <span
          className={cn(
            'font-semibold tabular-nums',
            size === 'lg' ? 'text-[40px] leading-none tracking-tight' : 'text-[13px]',
            availTone(value, reorderPoint),
            dt.nums,
          )}
        >
          {value}
        </span>
        <Pencil
          className={cn(
            'shrink-0 text-neutral-400 opacity-0 transition-opacity group-hover:opacity-100',
            size === 'lg' ? 'size-4' : 'size-3',
          )}
        />
      </button>
    )
  }

  return (
    <div className={cn('space-y-1', className)} onClick={(e) => e.stopPropagation()}>
      <div
        className={cn(
          'inline-flex items-center gap-1 rounded-xl border border-neutral-300 bg-white dark:border-white/20 dark:bg-[#1a1a1a]',
          size === 'lg' ? 'p-1' : 'p-0.5',
        )}
      >
        <button
          type="button"
          data-available-edit
          className={cn(
            'inline-flex items-center justify-center rounded-lg text-[14px] font-medium hover:bg-neutral-100 dark:hover:bg-white/10',
            size === 'lg' ? 'size-9' : 'size-7',
          )}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => bump(-1)}
          aria-label={t('productsUi.avail.decrease')}
        >
          −
        </button>
        <input
          ref={inputRef}
          type="number"
          className={cn(
            'border-0 bg-transparent text-center outline-none tabular-nums',
            size === 'lg' ? 'w-20 text-[28px] font-semibold' : 'w-16 text-[13px] font-medium',
            dt.nums,
          )}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value)
            setLocalError(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commit()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              cancel()
            }
          }}
          onBlur={(e) => {
            const next = e.relatedTarget as HTMLElement | null
            if (next?.closest('[data-available-edit]')) return
            commit()
          }}
        />
        <button
          type="button"
          data-available-edit
          className={cn(
            'inline-flex items-center justify-center rounded-lg text-[14px] font-medium hover:bg-neutral-100 dark:hover:bg-white/10',
            size === 'lg' ? 'size-9' : 'size-7',
          )}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => bump(1)}
          aria-label={t('productsUi.avail.increase')}
        >
          +
        </button>
      </div>
      {localError ? <p className="text-[11px] text-red-600">{localError}</p> : null}
    </div>
  )
}
