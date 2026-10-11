import { HttpException } from '@nestjs/common'

import {
  CONNECT_API_ERRORS,
  type ConnectApiErrorBody,
  type ConnectApiErrorCode,
} from './connect-api.errors'

export class ConnectApiException extends HttpException {
  constructor(code: ConnectApiErrorCode, detail?: string) {
    const def = CONNECT_API_ERRORS[code]
    const body: ConnectApiErrorBody = {
      statusCode: def.status,
      code,
      message: detail?.trim() ? detail.trim() : def.message,
    }
    super(body, def.status)
  }
}

export function isConnectApiErrorBody(value: unknown): value is ConnectApiErrorBody {
  if (!value || typeof value !== 'object') return false
  const row = value as Record<string, unknown>
  return (
    typeof row.statusCode === 'number' &&
    typeof row.code === 'string' &&
    typeof row.message === 'string' &&
    row.code in CONNECT_API_ERRORS
  )
}
