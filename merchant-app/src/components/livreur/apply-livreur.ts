import { toast } from '@afterlead/ui'

import type { MessageKey } from '@/lib/i18n'
import { changeOrdersCarrier, type ChangeCarrierResult } from '@/lib/shipping-api'

type T = (key: MessageKey, params?: Record<string, string | number>) => string

/** Moves orders to a livreur and tells what happened (changed / to reprint / skipped, with the reason). */
export async function applyLivreur(
  token: string,
  orderIds: string[],
  carrierAccountId: string,
  t: T,
): Promise<ChangeCarrierResult> {
  const res = await changeOrdersCarrier(token, orderIds, carrierAccountId)
  if (res.changed.length > 0) toast.success(t('orderCarrier.changed', { count: res.changed.length }))
  if (res.reprint.length > 0) toast.warning(t('orderCarrier.changed.reprint', { count: res.reprint.length }))
  if (res.skipped.length > 0) {
    const reason = t(`orderCarrier.skip.${res.skipped[0]!.reason}` as MessageKey)
    toast.warning(t('orderCarrier.skipped', { count: res.skipped.length, reason }))
  }
  return res
}
