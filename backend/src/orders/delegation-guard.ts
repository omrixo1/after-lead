import { BadRequestException } from '@nestjs/common'
import { checkDelegation } from '@afterlead/shared'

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
