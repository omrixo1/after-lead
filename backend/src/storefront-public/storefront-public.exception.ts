import { HttpException } from '@nestjs/common'

import {
  STOREFRONT_PUBLIC_ERRORS,
  type StorefrontPublicErrorBody,
  type StorefrontPublicErrorCode,
} from './storefront-public.errors'

export function isStorefrontPublicErrorBody(
  value: unknown,
): value is StorefrontPublicErrorBody {
  if (!value || typeof value !== 'object') return false
  const v = value as StorefrontPublicErrorBody
  return (
    typeof v.statusCode === 'number' &&
    typeof v.code === 'string' &&
    typeof v.message === 'string'
  )
}

export class StorefrontPublicException extends HttpException {
  constructor(code: StorefrontPublicErrorCode, message?: string, statusCode?: number) {
    const def =
      code === 'STOREFRONT_NOT_FOUND'
        ? STOREFRONT_PUBLIC_ERRORS.NOT_FOUND
        : code === 'STOREFRONT_BAD_REQUEST'
          ? STOREFRONT_PUBLIC_ERRORS.BAD_REQUEST
          : code === 'STOREFRONT_RATE_LIMITED'
            ? STOREFRONT_PUBLIC_ERRORS.RATE_LIMITED
            : STOREFRONT_PUBLIC_ERRORS.INTERNAL
    const body: StorefrontPublicErrorBody = {
      statusCode: statusCode ?? def.status,
      code,
      message: message ?? def.message,
    }
    super(body, body.statusCode)
  }
}
