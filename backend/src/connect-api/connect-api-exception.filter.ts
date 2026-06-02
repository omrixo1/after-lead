import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common'
import { ThrottlerException } from '@nestjs/throttler'
import type { Response } from 'express'

import {
  CONNECT_API_ERRORS,
  type ConnectApiErrorBody,
  type ConnectApiErrorCode,
} from './connect-api.errors'
import { ConnectApiException, isConnectApiErrorBody } from './connect-api.exception'

function httpExceptionMessage(exception: HttpException): string {
  const resp = exception.getResponse()
  if (typeof resp === 'string') return resp
  if (resp && typeof resp === 'object') {
    const msg = (resp as { message?: string | string[] }).message
    if (Array.isArray(msg)) return msg.join('; ')
    if (typeof msg === 'string') return msg
  }
  return exception.message
}

function mapStatusToCode(status: number): ConnectApiErrorCode {
  if (status === HttpStatus.UNAUTHORIZED) return 'CONNECT_AUTH_KEY_INVALID'
  if (status === HttpStatus.BAD_REQUEST) return 'CONNECT_ORDER_REJECTED'
  if (status === HttpStatus.TOO_MANY_REQUESTS) return 'CONNECT_RATE_LIMITED'
  if (status === HttpStatus.FORBIDDEN) return 'CONNECT_HTTPS_REQUIRED'
  return 'CONNECT_INTERNAL_ERROR'
}

@Catch()
export class ConnectApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>()

    if (exception instanceof ConnectApiException) {
      const body = exception.getResponse()
      if (isConnectApiErrorBody(body)) {
        res.status(body.statusCode).json(body)
        return
      }
    }

    if (exception instanceof ThrottlerException) {
      const def = CONNECT_API_ERRORS.CONNECT_RATE_LIMITED
      const body: ConnectApiErrorBody = {
        statusCode: def.status,
        code: 'CONNECT_RATE_LIMITED',
        message: def.message,
        retryAfter: 60,
      }
      res.status(def.status).json(body)
      return
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus()
      const resp = exception.getResponse()
      if (isConnectApiErrorBody(resp)) {
        res.status(status).json(resp)
        return
      }
      const code = mapStatusToCode(status)
      const body: ConnectApiErrorBody = {
        statusCode: status,
        code,
        message: httpExceptionMessage(exception),
      }
      res.status(status).json(body)
      return
    }

    const def = CONNECT_API_ERRORS.CONNECT_INTERNAL_ERROR
    const body: ConnectApiErrorBody = {
      statusCode: def.status,
      code: 'CONNECT_INTERNAL_ERROR',
      message: def.message,
    }
    res.status(def.status).json(body)
  }
}
