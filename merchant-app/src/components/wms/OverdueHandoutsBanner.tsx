import { Link } from 'react-router-dom'
import { PackageX } from 'lucide-react'
import { Button } from '@afterlead/ui'

import {
  HANDOUTS_EMBALLAGE_PATH,
  OVERDUE_ALERT_KEY,
  useOverdueFullSurface,
  useOverdueHandouts,
} from '@/components/alerts/use-overdue-handouts'
import { Banner, type BannerListItem } from '@/components/ui/banner'
import { snoozeBanner } from '@/lib/banner-snooze'
import { currentAppDateLocale } from '@/lib/date-format'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { OverdueHandout } from '@/lib/wms-handout-api'

/**
 * Dotations still open after their shift. Full Banner on Accueil + Préparation;
 * other pages use the top-bar pill (AlertPillsTopbar).
 */
export function OverdueHandoutsBanner({
  warehouseId = null,
  inline = false,
}: {
  warehouseId?: string | null
  inline?: boolean
}) {
  const { t } = useI18n()
  const fullSurface = useOverdueFullSurface()
  const { visible, items, fingerprint } = useOverdueHandouts(warehouseId)

  if (!fullSurface || !visible) return null

  const detailBits = items.map((h) => overdueShort(t, h))
  const summary =
    items.length === 1
      ? t('banner.overdue.summaryOne', { details: detailBits[0] })
      : t('banner.overdue.summary', { count: items.length, details: detailBits.join(', ') })

  const listItems: BannerListItem[] = items.map((h) => ({
    id: h.handoutId,
    title: h.worker.name,
    description: overdueLine(t, h),
    action: (
      <Button asChild type="button" variant="secondary" size="sm" className="h-7 rounded-full px-2.5">
        <Link to={HANDOUTS_EMBALLAGE_PATH}>{t('banner.overdue.closeOne')}</Link>
      </Button>
    ),
  }))

  return (
    <Banner
      tone="warning"
      icon={PackageX}
      title={t('wmsHandout.overdue.title')}
      summary={summary}
      items={listItems}
      seeLabel={t('banner.see')}
      hideLabel={t('banner.hide')}
      dismissLabel={t('banner.dismiss')}
      onDismiss={() => snoozeBanner(OVERDUE_ALERT_KEY, fingerprint)}
      actions={
        <Button asChild type="button" variant="secondary" size="sm" className="h-7 rounded-full px-2.5">
          <Link to={HANDOUTS_EMBALLAGE_PATH}>{t('banner.overdue.openAll')}</Link>
        </Button>
      }
      className={cn(
        inline ? '' : 'rounded-none shadow-[0_1px_0_0_rgba(180,83,9,0.16)] dark:shadow-[0_1px_0_0_rgba(255,191,128,0.18)]',
      )}
      data-testid="overdue-handouts"
    />
  )
}

type Translate = ReturnType<typeof useI18n>['t']

function overdueShort(t: Translate, h: OverdueHandout): string {
  if (h.daysAgo === 1) return `${h.worker.name} (${t('banner.overdue.sinceYesterday')})`
  if (h.daysAgo > 1) {
    const date = new Date(`${h.date}T00:00:00Z`).toLocaleDateString(currentAppDateLocale(), {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    })
    return `${h.worker.name} (${date})`
  }
  return `${h.worker.name} (${t('banner.overdue.shiftEnded', { end: h.shiftEnd })})`
}

function overdueLine(t: Translate, h: OverdueHandout): string {
  const vars = { name: h.worker.name, n: h.held }
  if (h.daysAgo === 1) return t('wmsHandout.overdue.yesterday', vars)
  if (h.daysAgo > 1) {
    const date = new Date(`${h.date}T00:00:00Z`).toLocaleDateString(currentAppDateLocale(), {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    })
    return t('wmsHandout.overdue.older', { ...vars, date })
  }
  return t('wmsHandout.overdue.shift', { ...vars, end: h.shiftEnd })
}
