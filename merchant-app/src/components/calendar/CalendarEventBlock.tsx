import { cn } from '@/lib/utils'
import type { CalendarEventDto } from '@/lib/calendar-api'
import { formatTimeHm } from '@/lib/calendar-time'
import { TONE_STYLE } from '@/components/calendar/calendar-tones'
import { useI18n } from '@/lib/i18n'

export function CalendarEventBlock({
  event,
  compact,
  style,
  staggerIndex = 0,
  onClick,
}: {
  event: CalendarEventDto
  compact?: boolean
  style?: React.CSSProperties
  staggerIndex?: number
  onClick?: () => void
}) {
  const { locale } = useI18n()
  const tone = TONE_STYLE[event.tone] ?? TONE_STYLE.info
  const time =
    event.allDay || !event.start
      ? null
      : formatTimeHm(new Date(event.start), locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en-GB' : 'fr-TN')

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'calendar-event-enter group flex w-full min-w-0 overflow-hidden rounded-lg text-start',
        tone.bg,
        compact ? 'gap-1.5 px-1.5 py-0.5' : 'gap-2 px-2 py-1',
      )}
      style={{
        ...style,
        animationDelay: `${Math.min(staggerIndex, 40) * 20}ms`,
        borderInlineStartWidth: 3,
        borderInlineStartStyle: 'solid',
        borderInlineStartColor: 'transparent',
      }}
      data-tone={event.tone}
    >
      <span className={cn('w-0.5 shrink-0 self-stretch rounded-full', tone.bar)} aria-hidden />
      <span className="min-w-0 flex-1">
        {/* typography-ignore — calendar event title 12/500 */}
        <span className={cn('block truncate text-[12px] font-medium leading-4', tone.title)}>
          {event.kind === 'task' ? (
            <span className="me-1 inline-block size-3 rounded border border-content-secondary align-middle" />
          ) : null}
          {event.title}
        </span>
        {time && !compact ? (
          // typography-ignore — calendar time 11 px secondary
          <span className="block truncate text-[11px] leading-4 text-content-secondary">{time}</span>
        ) : null}
      </span>
    </button>
  )
}
