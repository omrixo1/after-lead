import { HttpStatus } from '@nestjs/common'

export type StorefrontPublicErrorCode =
  | 'STOREFRONT_NOT_FOUND'
  | 'STOREFRONT_BAD_REQUEST'
  | 'STOREFRONT_RATE_LIMITED'
  | 'STOREFRONT_ERROR'

export type StorefrontPublicErrorBody = {
  statusCode: number
  code: StorefrontPublicErrorCode
  message: string
  retryAfter?: number
}

export const STOREFRONT_PUBLIC_ERRORS = {
  NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    code: 'STOREFRONT_NOT_FOUND' as const,
    message: 'Not found.',
  },
  BAD_REQUEST: {
    status: HttpStatus.BAD_REQUEST,
    code: 'STOREFRONT_BAD_REQUEST' as const,
    message: 'Invalid request.',
  },
  RATE_LIMITED: {
    status: HttpStatus.TOO_MANY_REQUESTS,
    code: 'STOREFRONT_RATE_LIMITED' as const,
    message: 'Too many requests.',
  },
  INTERNAL: {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    code: 'STOREFRONT_ERROR' as const,
    message: 'Something went wrong.',
  },
}
