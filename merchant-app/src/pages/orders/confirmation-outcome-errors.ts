import { isApiMessageCode } from '@afterlead/shared'

import { ApiError } from '@/lib/api'
import type { ApiMessageSource } from '@/lib/api-text'

export function isOrderChangedByOtherError(err: unknown): boolean {
  if (!(err instanceof ApiError) || err.status !== 409) return false
  const body = err.body as ApiMessageSource | null | undefined
  return isApiMessageCode(body?.messageCode) && body.messageCode === 'confirmation.orderChangedByOther'
}