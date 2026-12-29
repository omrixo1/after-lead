import { BadRequestException } from '@nestjs/common'
import {
  CUSTOMER_SHIPPING_FEE_MAX,
  isShippingFeeWaiveReason,
  storedReason,
  type ShippingFeeWaiveReason,
  type StoredReasonFields,
} from '@afterlead/shared'
import type { PrismaClient } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { moneyAmountText } from '../common/money-text'

export const SHIPPING_FEE_WAIVE_LABEL_FR: Record<ShippingFeeWaiveReason, string> = {
  commercial: 'Geste commercial',
  shopify_error: 'Erreur Shopify',
  loyal: 'Client fidèle',
}

export function parseCustomerShippingFee(raw: unknown): number {
  const next = Math.round(Number(raw) * 1000) / 1000
  if (!Number.isFinite(next) || next < 0 || next > CUSTOMER_SHIPPING_FEE_MAX) {
    throw new BadRequestException(apiMessage('orders.shippingFeeInvalid'))
  }
  return next
}

export function parseShippingFeeWaiveReason(raw: unknown): ShippingFeeWaiveReason | null {
  if (raw == null || raw === '') return null
  if (!isShippingFeeWaiveReason(raw)) {
    throw new BadRequestException(apiMessage('common.invalid', { field: 'shippingFeeWaiveReason' }))
  }
  return raw
}

export function shippingFeeHistoryFields(
  prevFee: number,
  nextFee: number,
  currency: string | null | undefined,
  waiveReason?: ShippingFeeWaiveReason | null,
): StoredReasonFields {
  const from = moneyAmountText(prevFee)
  const to = moneyAmountText(nextFee)
  const unit = currency || 'TND'
  if (waiveReason) {
    return storedReason('shippingFeeChangedNote', {
      from,
      to,
      currency: unit,
      note: SHIPPING_FEE_WAIVE_LABEL_FR[waiveReason],
    })
  }
  return storedReason('shippingFeeChanged', { from, to, currency: unit })
}

export function isShippingFeeLowered(prevFee: number, nextFee: number): boolean {
  return nextFee + 0.0005 < prevFee
}

function feeParam(value: string | undefined): number {
  return Number(String(value ?? '').replace(/\s/g, '').replace(',', '.'))
}

export async function attachShippingFeeWaiveReason(
  prisma: Pick<PrismaClient, 'orderStatusHistory'>,
  orderId: string,
  actorUserId: string | undefined,
  waiveReason: ShippingFeeWaiveReason,
  currency: string | null | undefined,
) {
  const last = await prisma.orderStatusHistory.findFirst({
    where: {
      orderId,
      actorUserId: actorUserId ?? undefined,
      reasonCode: { in: ['shippingFeeChanged', 'shippingFeeChangedNote'] },
    },
    orderBy: { enteredAt: 'desc' },
  })
  if (!last) return
  const params = (last.reasonParams ?? {}) as { from?: string; to?: string; currency?: string }
  const from = feeParam(params.from)
  const to = feeParam(params.to)
  if (!Number.isFinite(from) || !Number.isFinite(to) || !isShippingFeeLowered(from, to)) return
  const history = shippingFeeHistoryFields(from, to, params.currency || currency, waiveReason)
  await prisma.orderStatusHistory.update({
    where: { id: last.id },
    data: {
      reason: history.reason,
      reasonCode: history.reasonCode,
      reasonParams: history.reasonParams ?? undefined,
    },
  })
}
