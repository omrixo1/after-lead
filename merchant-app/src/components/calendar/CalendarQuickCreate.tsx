import { useEffect, useRef, useState } from 'react'
import { Clock } from 'lucide-react'
import { Button } from '@afterlead/ui'

import { COLOUR_HEX_FOR_TONE } from '@/components/calendar/calendar-event-colours'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import type { CalendarTone } from '@/lib/calendar-api'
import { formatTimeHm } from '@/lib/calendar-time'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export type QuickCreateState = {
  startIso: string
  endIso: string
  allDay: boolean
  /** Anchor position in viewport. */
  x: number
  y: number
  /** Grid geometry for the ghost block (optional). */
  ghost?: { topPx: number; heightPx: number; dayKey: string }
}

export function CalendarQuickCreate({
  state,
  colour = 'info',
  calendarLabel,
  onClose,
  onSave,
  onMoreOptions,
  busy,
}: {
  state: QuickCreateState
  colour?: CalendarTone
  calendarLabel: string
  onClose: () => void
  onSave: (title: string) => void | Promise<void>
  onMoreOptions: (title: string) => void
  busy?: boolean
}) {
  const { t, locale } = useI18n()
  const dateLocale = locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en-GB' : 'fr-TN'
  const [title, setTitle] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const id = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [state.startIso])

  const start = new Date(state.startIso)
  const end = new Date(state.endIso)
  const dateLabel = new Intl.DateTimeFormat(dateLocale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(start)
  const timeLabel = state.allDay
    ? t('calendar.allDay')
    : `${formatTimeHm(start, dateLocale)} – ${formatTimeHm(end, dateLocale)}`

  return (
    <Popover
      open
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
    >
      <PopoverAnchor asChild>
        <span
          className="pointer-events-none fixed z-[60] size-px"
          style={{ left: state.x, top: state.y }}
        />
      </PopoverAnchor>
      <PopoverContent
        className="ev-qc z-[70] border-0 p-0 shadow-none"
        align="start"
        side="bottom"
        sideOffset={8}
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          inputRef.current?.focus()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            void onSave(title.trim() || t('calendar.untitled'))
          }
          if (e.key === 'Escape') {
            e.preventDefault()
            onClose()
          }
        }}
      >
        <input
          ref={inputRef}
          className="ev-qc-title"
          value={title}
          placeholder={t('calendar.modal.titlePlaceholder')}
          onChange={(e) => setTitle(e.target.value)}
          aria-label={t('calendar.modal.field.title')}
        />
        <div className="ev-qc-meta">
          <Clock className="size-3.5 shrink-0" />
          <span>
            {dateLabel} · {timeLabel}
          </span>
        </div>
        <div className="ev-qc-meta">
          <span
            className="ev-dot"
            style={{ background: COLOUR_HEX_FOR_TONE[colour] ?? '#2bb3d6' }}
          />
          {calendarLabel}
        </div>
        <div className="ev-qc-foot">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => onMoreOptions(title.trim())}
          >
            {t('calendar.quick.more')}
          </Button>
          <div className="flex-1" />
          <Button
            type="button"
            variant="primary"
            size="sm"
            loading={busy}
            className={cn(!title.trim() && 'opacity-90')}
            onClick={() => void onSave(title.trim() || t('calendar.untitled'))}
          >
            {t('calendar.modal.save')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
