import { ArrowUp } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'

/**
 * « 3 nouvelles commandes · Afficher » — orders that entered the current tab while the user was reading it are
 * announced here instead of being inserted under the cursor.
 */
export function NewOrdersBanner({ count, onShow }: { count: number; onShow: () => void }) {
  const { t } = useI18n()
  if (count <= 0) return null
  return (
    <div
      role="status"
      aria-live="polite"
      className="motion-row-enter flex shrink-0 items-center justify-center gap-2 border-b border-surface-border bg-primary/10 px-4 py-1.5 text-[13px] font-medium text-neutral-900 dark:text-neutral-50"
    >
      <span className="tabular-nums">
        {count === 1 ? t('ordersUi.newArrivals.one') : t('ordersUi.newArrivals.other', { count })}
      </span>
      <span aria-hidden className="text-neutral-400">
        ·
      </span>
      <Button type="button" variant="ghost" size="sm" className="h-6 gap-1 px-2 text-primary" onClick={onShow}>
        <ArrowUp className="size-3.5" aria-hidden />
        {t('ordersUi.newArrivalsShow')}
      </Button>
    </div>
  )
}
