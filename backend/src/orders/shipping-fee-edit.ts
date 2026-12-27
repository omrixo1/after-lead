import { ForbiddenException } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'

import { apiMessage } from '../common/api-text'

/** Agents may see the customer delivery fee; only owners and admins may change it. */
export function assertCanEditCustomerShippingFee(role: MembershipRole | string | null | undefined) {
  if (role === MembershipRole.AGENT || role === 'AGENT') {
    throw new ForbiddenException(apiMessage('orders.shippingFeeAgentForbidden'))
  }
}
