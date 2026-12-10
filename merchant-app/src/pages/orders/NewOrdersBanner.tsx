import { ArrowUp } from 'lucide-react'
import { Button } from '@afterlead/ui'

import { Banner } from '@/components/ui/banner'
import { useI18n } from '@/lib/i18n'

/**
 * « 3 nouvelles commandes · Afficher » — orders that entered the current tab while the user was reading it are
 * announced here instead of being inserted under the cursor.
 */
export function NewOrdersBanner({ count, onShow }: { count: number; onShow: () => void }) {
  const { t } = useI18n()
  if (count <= 0) return null
  return (
    <Banner
      tone="info"
      role="status"
      title={count === 1 ? t('ordersUi.newArrivals.one') : t('ordersUi.newArrivals.other', { count })}
      actions={
        <Button type="button" variant="secondary" size="sm" className="h-7 gap-1 rounded-full px-2.5" onClick={onShow}>
          <ArrowUp className="size-3.5" aria-hidden />
          {t('ordersUi.newArrivalsShow')}
        </Button>
      }
      className="rounded-none"
    />
  )
}
