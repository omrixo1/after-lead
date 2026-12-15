import { useI18n } from '@/lib/i18n'
import type { OrderPrepack } from '@/lib/wms-handout-api'

import { useOrderPrepack } from './handout-queries'
import { prepackLabelKey } from './handout-utils'

/** Order drawer: « Colis prêt disponible / réservé / utilisé » when the order matches a template. */
export function OrderPrepackChip({
  orderId,
  canBeAvailable,
  prepack: prepackProp,
}: {
  orderId: string
  canBeAvailable: boolean
  /** Embedded by GET /orders/:id — skips /prepack/orders when set. */
  prepack?: OrderPrepack | null
}) {
  const { t } = useI18n()
  const fetched = useOrderPrepack(orderId, prepackProp === undefined)
  const prepack = prepackProp !== undefined ? prepackProp : fetched
  if (!prepack || (prepack.status === 'AVAILABLE' && !canBeAvailable)) return null
  return (
    <span
      title={prepack.name}
      className="rounded-md bg-violet-100 px-1.5 py-0.5 text-xs font-medium text-violet-900 dark:bg-violet-950/50 dark:text-violet-200"
    >
      {t(prepackLabelKey(prepack))}
    </span>
  )
}
