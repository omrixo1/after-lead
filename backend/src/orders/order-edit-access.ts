import { ForbiddenException } from '@nestjs/common'
import { canChangeCarrier, type OrderEditRole } from '@afterlead/shared'

import { apiMessage } from '../common/api-text'

export function assertCanChangeCarrier(role: OrderEditRole) {
  if (!canChangeCarrier(role)) {
    throw new ForbiddenException(apiMessage('orders.carrierChangeForbidden'))
  }
}
