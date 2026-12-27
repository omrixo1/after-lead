import { ForbiddenException } from '@nestjs/common'
import { canChangeCarrier, canEditCustomerShippingFee, type OrderEditRole } from '@afterlead/shared'

import { apiMessage } from '../common/api-text'

export function assertCanEditCustomerShippingFee(role: OrderEditRole) {
  if (!canEditCustomerShippingFee(role)) {
    throw new ForbiddenException(apiMessage('orders.shippingFeeAgentForbidden'))
  }
}

export function assertCanChangeCarrier(role: OrderEditRole) {
  if (!canChangeCarrier(role)) {
    throw new ForbiddenException(apiMessage('orders.carrierChangeForbidden'))
  }
}
