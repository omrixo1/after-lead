import { cn } from '@/lib/utils'
import type { CalendarEventDto } from '@/lib/calendar-api'
import { toneBarClass, toneBgClass } from '@/components/calendar/calendar-tones'
import { useI18n } from '@/lib/i18n'

export function CalendarEventBlock({
  event,
  compact,
  style,
  staggerIndex = 0,
  className,
  selected,
  column,
  showSubtitle = true,
  fill = false,
  inline = false,
  onClick,
}: {
  event: CalendarEventDto
  compact?: boolean
  style?: React.CSSProperties
  staggerIndex?: number
  className?: string
  selected?: boolean
  /** 0 = full / left half, 1 = right half when overlapping. */
  column?: 0 | 1 | null
  showSubtitle?: boolean
  /** Parent handles top/height; event fills the box. */
  fill?: boolean
  /** Flow layout (list view) instead of absolute grid cell. */
  inline?: boolean
  onClick?: (ev: React.MouseEvent) => void
}) {
  const { t } = useI18n()
  const overdue = Boolean(event.meta?.overdue)
  const subtitle =
    typeof event.meta?.subtitle === 'string'
      ? event.meta.subtitle
      : null

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'cal-ev calendar-event-enter',
        toneBgClass(event.tone),
        fill && 'is-fill',
        (compact || inline) && 'is-inline',
        compact && 'is-compact',
        column === 0 && 'half',
        column === 1 && 'half2',
        selected && 'sel',
        className,
      )}
      style={{
        ...style,
        animationDelay: `${Math.min(staggerIndex, 40) * 20}ms`,
      }}
      data-tone={event.tone}
    >
      {/* typography-ignore — calendar event title 11.5/600 */}
      <b>{event.title}</b>
      {showSubtitle && !compact && subtitle ? <small>{subtitle}</small> : null}
      {overdue ? <span className="tag">{t('calendar.tag.overdue')}</span> : null}
    </button>
  )
}

/** All-day chip (single line + ellipsis). */
export function CalendarAllDayChip({
  event,
  staggerIndex = 0,
  onClick,
}: {
  event: CalendarEventDto
  staggerIndex?: number
  onClick?: (ev: React.MouseEvent) => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('cal-chip calendar-event-enter', toneBgClass(event.tone))}
      style={{ animationDelay: `${Math.min(staggerIndex, 40) * 20}ms` }}
    >
      <i className={toneBarClass(event.tone)} />
      {event.title}
    </button>
  )
}
