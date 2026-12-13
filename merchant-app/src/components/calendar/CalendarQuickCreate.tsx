import { useEffect, useMemo, useRef, useState } from 'react'
import { Clock } from 'lucide-react'
import { Button } from '@afterlead/ui'

import { COLOUR_HEX_FOR_TONE } from '@/components/calendar/calendar-event-colours'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import type { CalendarTone } from '@/lib/calendar-api'
import { formatTimeHm } from '@/lib/calendar-time'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export type QuickCreateGhostBounds = {
  left: number
  top: number
  right: number
  bottom: number
}

export type QuickCreateState = {
  startIso: string
  endIso: string
  allDay: boolean
  /** Fallback anchor when ghost bounds are unavailable. */
  x: number
  y: number
  /** Viewport rectangle of the temporary ghost block (keeps the popover beside it). */
  ghost?: QuickCreateGhostBounds
}

const COLLISION_PADDING = 12
const POPOVER_ESTIMATE_W = 288

function pickPopoverSide(ghost: QuickCreateGhostBounds): 'left' | 'right' {
  if (typeof window === 'undefined') return 'right'
  const roomRight = window.innerWidth - COLLISION_PADDING - ghost.right
  const roomLeft = ghost.left - COLLISION_PADDING
  if (roomRight >= POPOVER_ESTIMATE_W) return 'right'
  if (roomLeft >= POPOVER_ESTIMATE_W) return 'left'
  return roomRight >= roomLeft ? 'right' : 'left'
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

  const placement = useMemo(() => {
    if (!state.ghost) {
      return {
        side: 'bottom' as const,
        align: 'start' as const,
        style: { left: state.x, top: state.y, width: 1, height: 1 },
      }
    }
    const side = pickPopoverSide(state.ghost)
    const style =
      side === 'right'
        ? {
            left: state.ghost.right,
            top: state.ghost.top,
            width: 1,
            height: Math.max(1, state.ghost.bottom - state.ghost.top),
          }
        : {
            left: state.ghost.left,
            top: state.ghost.top,
            width: 1,
            height: Math.max(1, state.ghost.bottom - state.ghost.top),
          }
    return { side, align: 'start' as const, style }
  }, [state.ghost, state.x, state.y])

  return (
    <Popover
      open
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
    >
      <PopoverAnchor asChild>
        <span
          className="pointer-events-none fixed z-[60]"
          style={placement.style}
          aria-hidden
        />
      </PopoverAnchor>
      <PopoverContent
        className="ev-qc z-[70] border-0 p-0 shadow-none"
        data-cal-surface=""
        align={placement.align}
        side={placement.side}
        sideOffset={COLLISION_PADDING}
        collisionPadding={COLLISION_PADDING}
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