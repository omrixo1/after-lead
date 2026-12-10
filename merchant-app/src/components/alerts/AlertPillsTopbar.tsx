import { Link } from 'react-router-dom'
import { Button } from '@afterlead/ui'

import {
  HANDOUTS_EMBALLAGE_PATH,
  OVERDUE_ALERT_KEY,
  useOverdueFullSurface,
  useOverdueHandouts,
} from '@/components/alerts/use-overdue-handouts'
import { Banner, BannerPill } from '@/components/ui/banner'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { snoozeBanner } from '@/lib/banner-snooze'
import { currentAppDateLocale } from '@/lib/date-format'
import { useI18n } from '@/lib/i18n'
import type { OverdueHandout } from '@/lib/wms-handout-api'

/**
 * Compact alert pills next to Scanner — shown when the full Banner is not on this page.
 */
export function AlertPillsTopbar() {
  const fullSurface = useOverdueFullSurface()
  if (fullSurface) return null
  return <OverduePill />
}

function OverduePill() {
  const { t } = useI18n()
  const { visible, items, fingerprint } = useOverdueHandouts(null)
  if (!visible) return null

  return (
    <Popover>
      <PopoverTrigger asChild>
        <BannerPill
          tone="warning"
          count={items.length}
          label={t('banner.pill.overdue')}
          aria-label={`${items.length} ${t('banner.pill.overdue')}`}
        />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 max-w-[calc(100vw-1.5rem)] rounded-xl p-2 shadow-pop" sideOffset={8}>
        <Banner
          tone="warning"
          title={t('wmsHandout.overdue.title')}
          summary={
            items.length === 1
              ? t('banner.overdue.summaryOne', { details: pillDetail(t, items[0]!) })
              : t('banner.overdue.summary', {
                  count: items.length,
                  details: items.map((h) => pillDetail(t, h)).join(', '),
                })
          }
          items={items.map((h) => ({
            id: h.handoutId,
            title: h.worker.name,
            description: pillDetail(t, h),
            action: (
              <Button asChild type="button" variant="secondary" size="sm" className="h-7 rounded-full px-2.5">
                <Link to={HANDOUTS_EMBALLAGE_PATH}>{t('banner.overdue.closeOne')}</Link>
              </Button>
            ),
          }))}
          seeLabel={t('banner.see')}
          hideLabel={t('banner.hide')}
          dismissLabel={t('banner.dismiss')}
          onDismiss={() => snoozeBanner(OVERDUE_ALERT_KEY, fingerprint)}
          actions={
            <Button asChild type="button" variant="secondary" size="sm" className="h-7 rounded-full px-2.5">
              <Link to={HANDOUTS_EMBALLAGE_PATH}>{t('banner.overdue.openAll')}</Link>
            </Button>
          }
          className="shadow-none"
        />
      </PopoverContent>
    </Popover>
  )
}

type Translate = ReturnType<typeof useI18n>['t']

function pillDetail(t: Translate, h: OverdueHandout): string {
  if (h.daysAgo === 1) return t('banner.overdue.sinceYesterday')
  if (h.daysAgo > 1) {
    return new Date(`${h.date}T00:00:00Z`).toLocaleDateString(currentAppDateLocale(), {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    })
  }
  return t('banner.overdue.shiftEnded', { end: h.shiftEnd })
}
