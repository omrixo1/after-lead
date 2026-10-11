import { HttpStatus } from '@nestjs/common'

export const CONNECT_API_ERRORS = {
  CONNECT_HTTPS_REQUIRED: {
    status: HttpStatus.FORBIDDEN,
    message: 'HTTPS is required for Connect API in production.',
  },
  CONNECT_AUTH_HEADERS_MISSING: {
    status: HttpStatus.UNAUTHORIZED,
    message:
      'Missing authentication headers: x-afterlead-api-key, x-afterlead-timestamp, and x-afterlead-api-signature are required.',
  },
  CONNECT_AUTH_TIMESTAMP_INVALID: {
    status: HttpStatus.UNAUTHORIZED,
    message:
      'Invalid x-afterlead-timestamp. Use Unix time in seconds or milliseconds.',
  },
  CONNECT_AUTH_TIMESTAMP_EXPIRED: {
    status: HttpStatus.UNAUTHORIZED,
    message: 'Request timestamp is outside the allowed window (±5 minutes).',
  },
  CONNECT_AUTH_KEY_INVALID: {
    status: HttpStatus.UNAUTHORIZED,
    message: 'Invalid or revoked API key.',
  },
  CONNECT_AUTH_SIGNATURE_INVALID: {
    status: HttpStatus.UNAUTHORIZED,
    message:
      'HMAC signature does not match the request. Use the raw UTF-8 body for the SHA-256 hash.',
  },
  CONNECT_ORDER_BODY_INVALID: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Order JSON failed validation.',
  },
  CONNECT_PRODUCTS_BODY_INVALID: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Products JSON failed validation.',
  },
  CONNECT_ORDER_REJECTED: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Order could not be processed.',
  },
  CONNECT_RATE_LIMITED: {
    status: HttpStatus.TOO_MANY_REQUESTS,
    message: 'Rate limit exceeded (30 requests per minute per API key).',
  },
  CONNECT_INTERNAL_ERROR: {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    message: 'Unexpected server error. Retry later or contact support.',
  },
} as const

export type ConnectApiErrorCode = keyof typeof CONNECT_API_ERRORS

export type ConnectApiErrorBody = {
  statusCode: number
  code: ConnectApiErrorCode
  message: string
  retryAfter?: number
}
