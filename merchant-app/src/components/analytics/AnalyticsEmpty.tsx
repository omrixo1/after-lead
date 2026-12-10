import { surface } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

/** Empty period state — never a grid of zero tiles. */
export function AnalyticsEmpty({
  title,
  hint,
  className,
}: {
  title?: string
  hint?: string
  className?: string
}) {
  const { t } = useI18n()
  return (
    <div
      className={cn(
        surface.card,
        'flex flex-col items-center justify-center gap-1 px-6 py-16 text-center',
        className,
      )}
    >
      <p className="text-label text-content">{title ?? t('analyticsUi.empty.title')}</p>
      <p className="text-body-md max-w-sm text-content-secondary">
        {hint ?? t('analyticsUi.empty.hint')}
      </p>
    </div>
  )
}
