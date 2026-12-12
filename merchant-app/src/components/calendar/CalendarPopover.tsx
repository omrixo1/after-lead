import { toneBarClass } from '@/components/calendar/calendar-tones'
import type { CalendarEventDto } from '@/lib/calendar-api'
import { CALENDAR_TZ, formatTimeHm, tunisDateKey } from '@/lib/calendar-time'
import { useI18n } from '@/lib/i18n'

export function CalendarPopover({
  event,
  style,
  onClose,
  onCall,
  onOpenOrder,
  onReschedule,
  onOpenManifest,
  onOpenHandout,
  onCloseHandout,
  onOpenPurchase,
  onEdit,
  onDelete,
}: {
  event: CalendarEventDto
  style?: React.CSSProperties
  onClose: () => void
  onCall?: () => void
  onOpenOrder?: () => void
  onReschedule?: () => void
  onOpenManifest?: () => void
  onOpenHandout?: () => void
  onCloseHandout?: () => void
  onOpenPurchase?: () => void
  onEdit?: () => void
  onDelete?: () => void
}) {
  const { t, locale } = useI18n()
  const dateLocale = locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en-GB' : 'fr-TN'
  const when = new Intl.DateTimeFormat(dateLocale, {
    timeZone: CALENDAR_TZ,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(event.start))
  const time = event.allDay
    ? t('calendar.allDay')
    : formatTimeHm(new Date(event.start), dateLocale)
  const attempts = event.meta?.attempts
  const phone = event.meta?.phone
  const total = event.meta?.total
  const currency = (event.meta?.currency as string) || 'TND'

  return (
    <div className="cal-pop" style={style} aria-label={event.title} onClick={(e) => e.stopPropagation()}>
      {/* typography-ignore — calendar mockup */}
      <h5 className="flex items-center gap-2 text-[14px] font-semibold text-[color:var(--cal-ink)]">
        <span className={`cal-chk ${toneBarClass(event.tone)}`} style={{ width: 10, height: 10, borderRadius: 9 }} />
        {event.title}
      </h5>
      {/* typography-ignore — calendar mockup */}
      <div className="mt-1.5 flex justify-between text-[12px] text-[color:var(--cal-ink2)]">
        <span>{t('calendar.when')}</span>
        <b className="font-medium text-[color:var(--cal-ink)]">
          {when} · {time}
        </b>
      </div>
      {typeof attempts === 'number' ? (
        // typography-ignore — calendar mockup
        <div className="mt-1.5 flex justify-between text-[12px] text-[color:var(--cal-ink2)]">
          <span>{t('calendar.attempt')}</span>
          <b className="font-medium text-[color:var(--cal-ink)]">{attempts}</b>
        </div>
      ) : null}
      {typeof phone === 'string' && phone ? (
        // typography-ignore — calendar mockup
        <div className="mt-1.5 flex justify-between text-[12px] text-[color:var(--cal-ink2)]">
          <span>{t('calendar.phone')}</span>
          <b className="font-medium text-[color:var(--cal-ink)]">{phone}</b>
        </div>
      ) : null}
      {typeof total === 'number' && Number.isFinite(total) ? (
        // typography-ignore — calendar mockup
        <div className="mt-1.5 flex justify-between text-[12px] text-[color:var(--cal-ink2)]">
          <span>{t('calendar.amount')}</span>
          <b className="font-medium text-[color:var(--cal-ink)]">
            {total.toLocaleString(dateLocale, { minimumFractionDigits: 3, maximumFractionDigits: 3 })}{' '}
            {currency}
          </b>
        </div>
      ) : null}
      {typeof event.meta?.subtitle === 'string' ? (
        // typography-ignore — calendar mockup
        <p className="mt-2 text-[12px] text-[color:var(--cal-ink2)]">{event.meta.subtitle}</p>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {event.source === 'callbacks' ? (
          <>
            {onCall ? (
              <button type="button" className="cal-pill primary" onClick={onCall}>
                {t('calendar.call')}
              </button>
            ) : null}
            {onOpenOrder ? (
              <button type="button" className="cal-pill" onClick={onOpenOrder}>
                {t('calendar.openOrder')}
              </button>
            ) : null}
            {onReschedule ? (
              <button type="button" className="cal-pill" onClick={onReschedule}>
                {t('calendar.reschedule')}
              </button>
            ) : null}
          </>
        ) : null}
        {event.source === 'pickups' && onOpenManifest ? (
          <button type="button" className="cal-pill primary" onClick={onOpenManifest}>
            {t('calendar.openManifest')}
          </button>
        ) : null}
        {event.source === 'handouts' ? (
          <>
            {onOpenHandout ? (
              <button type="button" className="cal-pill" onClick={onOpenHandout}>
                {t('calendar.openHandout')}
              </button>
            ) : null}
            {onCloseHandout ? (
              <button type="button" className="cal-pill primary" onClick={onCloseHandout}>
                {t('calendar.closeHandout')}
              </button>
            ) : null}
          </>
        ) : null}
        {event.source === 'purchases' && onOpenPurchase ? (
          <button type="button" className="cal-pill primary" onClick={onOpenPurchase}>
            {t('calendar.openPurchase')}
          </button>
        ) : null}
        {(event.source === 'personal' || event.source === 'team') && (event.editable || true) ? (
          <>
            {onEdit ? (
              <button type="button" className="cal-pill primary" onClick={onEdit}>
                {t('calendar.edit')}
              </button>
            ) : null}
            {onDelete ? (
              <button type="button" className="cal-pill" onClick={onDelete}>
                {t('calendar.delete')}
              </button>
            ) : null}
          </>
        ) : null}
        {event.source === 'deliveries' && onOpenOrder ? (
          <button type="button" className="cal-pill primary" onClick={onOpenOrder}>
            {t('calendar.openOrder')}
          </button>
        ) : null}
        <button type="button" className="cal-pill" onClick={onClose}>
          {t('calendar.modal.cancel')}
        </button>
      </div>
      <span className="sr-only">{tunisDateKey(new Date(event.start))}</span>
    </div>
  )
}
