import { useMemo, useState } from 'react'
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { currentAppDateLocale } from '@/lib/date-format'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

function parseYmd(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [y, m, d] = value.split('-').map(Number)
  const dt = new Date(y!, m! - 1, d!)
  return Number.isNaN(dt.getTime()) ? null : dt
}

function toYmd(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1)
}

/** Design-system date picker (Popover calendar) — no native `<input type="date">`. */
export function DatePicker({
  value,
  onChange,
  id,
  disabled,
  className,
  placeholder,
}: {
  value: string
  onChange: (next: string) => void
  id?: string
  disabled?: boolean
  className?: string
  placeholder?: string
}) {
  const { t } = useI18n()
  const selected = parseYmd(value)
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(() => startOfMonth(selected ?? new Date()))

  const label = useMemo(() => {
    if (!selected) return placeholder ?? t('supplier.choose')
    return selected.toLocaleDateString(currentAppDateLocale(), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  }, [selected, placeholder, t])

  const cells = useMemo(() => {
    const first = startOfMonth(cursor)
    const startPad = (first.getDay() + 6) % 7 // Monday-first
    const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate()
    const out: Array<{ key: string; day: number | null; ymd?: string }> = []
    for (let i = 0; i < startPad; i++) out.push({ key: `pad-${i}`, day: null })
    for (let day = 1; day <= daysInMonth; day++) {
      const dt = new Date(cursor.getFullYear(), cursor.getMonth(), day)
      out.push({ key: toYmd(dt), day, ymd: toYmd(dt) })
    }
    return out
  }, [cursor])

  const monthLabel = cursor.toLocaleDateString(currentAppDateLocale(), {
    month: 'long',
    year: 'numeric',
  })

  const weekdays = useMemo(() => {
    const base = new Date(2024, 0, 1) // Monday
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base)
      d.setDate(base.getDate() + i)
      return d.toLocaleDateString(currentAppDateLocale(), { weekday: 'narrow' })
    })
  }, [])

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setCursor(startOfMonth(selected ?? new Date()))
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="secondary"
          disabled={disabled}
          className={cn(
            'h-[36px] w-full justify-between rounded-[10px] px-[12px] font-normal',
            !selected && 'text-neutral-400 dark:text-neutral-500',
            className,
          )}
        >
          <span className="truncate">{label}</span>
          <CalendarIcon className="size-3.5 opacity-60" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[280px] p-3" align="start">
        <div className="mb-2 flex items-center justify-between gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('common.previous')}
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <p className="text-button capitalize">{monthLabel}</p>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('common.next')}
            onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
        <div className="mb-1 grid grid-cols-7 gap-0.5 text-center text-body-xs text-neutral-500">
          {weekdays.map((d, i) => (
            <span key={i}>{d}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-0.5">
          {cells.map((c) =>
            c.day == null ? (
              <span key={c.key} className="size-8" />
            ) : (
              <button
                key={c.key}
                type="button"
                className={cn(
                  'size-8 rounded-lg text-button tabular-nums transition-colors',
                  c.ymd === value
                    ? 'bg-neutral-900 font-medium text-white dark:bg-neutral-100 dark:text-neutral-900'
                    : 'hover:bg-neutral-100 dark:hover:bg-white/10',
                )}
                onClick={() => {
                  onChange(c.ymd!)
                  setOpen(false)
                }}
              >
                {c.day}
              </button>
            ),
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
