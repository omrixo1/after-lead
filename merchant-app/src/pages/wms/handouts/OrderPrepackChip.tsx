import { useI18n } from '@/lib/i18n'

import { useOrderPrepack } from './handout-queries'
import { prepackLabelKey } from './handout-utils'

/** Order drawer: « Colis prêt disponible / réservé / utilisé » when the order matches a template. */
export function OrderPrepackChip({ orderId, canBeAvailable }: { orderId: string; canBeAvailable: boolean }) {
  const { t } = useI18n()
  const prepack = useOrderPrepack(orderId)
  if (!prepack || (prepack.status === 'AVAILABLE' && !canBeAvailable)) return null
  return (
    <span
      title={prepack.name}
      className="rounded-md bg-violet-100 px-1.5 py-0.5 text-xs font-semibold text-violet-900 dark:bg-violet-950/50 dark:text-violet-200"
    >
      {t(prepackLabelKey(prepack), { code: prepack.code })}
    </span>
  )
}
