import { BadRequestException } from '@nestjs/common'
import { OrderStatus } from '@prisma/client'
import { checkDelegation, confirmZoneCheck } from '@afterlead/shared'

import { apiMessage } from '../common/api-text'

/**
 * A person setting the delivery zone: the délégation must be one of the gouvernorat's. Only checked when the
 * gouvernorat or the délégation changes, so editing anything else on an imported order never trips on old free text.
 */
export function assertDelegationInGovernorate(
  next: { shippingGov: string | null | undefined; shippingCity: string | null | undefined },
  before?: { shippingGov: string | null | undefined; shippingCity: string | null | undefined } | null,
) {
  if (before) {
    const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? '').trim() === (b ?? '').trim()
    if (same(next.shippingGov, before.shippingGov) && same(next.shippingCity, before.shippingCity)) return
  }
  const check = checkDelegation(next.shippingGov, next.shippingCity)
  if (check.kind === 'elsewhere') {
    throw new BadRequestException({
      code: 'DELEGATION_GOVERNORATE_MISMATCH',
      ...apiMessage('orders.delegationOtherGovernorate', {
        delegation: check.delegation,
        governorate: check.governorate,
        actual: check.actualGovernorate,
      }),
    })
  }
  if (check.kind === 'notInList') {
    throw new BadRequestException({
      code: 'DELEGATION_NOT_IN_GOVERNORATE',
      ...apiMessage('orders.delegationNotInGovernorate', { delegation: check.delegation, governorate: check.governorate }),
    })
  }
}

/**
 * Gouvernorat + délégation are mandatory to confirm an order, for every workspace and every carrier: a gouvernorat of
 * the list and a délégation of THAT gouvernorat. Used by every path that moves an order to CONFIRMED (and by the
 * manual order creation).
 */
export function assertZoneComplete(
  zone: { shippingGov: string | null | undefined; shippingCity: string | null | undefined },
  message: 'orders.confirmZoneRequired' | 'orders.zoneRequired' = 'orders.confirmZoneRequired',
) {
  const check = confirmZoneCheck(zone.shippingGov, zone.shippingCity)
  if (check.kind === 'ok') return
  if (check.kind === 'governorate' || check.kind === 'delegation') {
    throw new BadRequestException({
      code: check.kind === 'governorate' ? 'ZONE_GOVERNORATE_REQUIRED' : 'ZONE_DELEGATION_REQUIRED',
      ...apiMessage(message),
    })
  }
  if (check.kind === 'elsewhere') {
    throw new BadRequestException({
      code: 'DELEGATION_GOVERNORATE_MISMATCH',
      ...apiMessage('orders.delegationOtherGovernorate', {
        delegation: check.delegation,
        governorate: check.governorate,
        actual: check.actualGovernorate,
      }),
    })
  }
  throw new BadRequestException({
    code: 'DELEGATION_NOT_IN_GOVERNORATE',
    ...apiMessage('orders.delegationNotInGovernorate', { delegation: check.delegation, governorate: check.governorate }),
  })
}

/** Confirmed and not shipped yet: the zone can be changed but never left incomplete. */
const ZONE_REQUIRED_STATUSES: ReadonlySet<OrderStatus> = new Set([
  OrderStatus.CONFIRMED,
  OrderStatus.AWAITING_STOCK,
  OrderStatus.AWAITING_PARCEL,
  OrderStatus.PACKING,
  OrderStatus.READY_TO_SHIP,
])

export function zoneRequiredFor(status: OrderStatus): boolean {
  return ZONE_REQUIRED_STATUSES.has(status)
}
