import {
  Catch,
  ExceptionFilter,
  ArgumentsHost,
  HttpStatus,
} from '@nestjs/common'
import { ThrottlerException } from '@nestjs/throttler'
import type { Request, Response } from 'express'

import { CONNECT_API_ERRORS } from '../../connect-api/connect-api.errors'

function requestPath(req: Request): string {
  const raw = req.originalUrl || req.url || req.path || ''
  return raw.split('?')[0] || '/'
}

@Catch(ThrottlerException)
export class ThrottlerExceptionFilter implements ExceptionFilter {
  catch(_exception: ThrottlerException, host: ArgumentsHost) {
    const ctx = host.switchToHttp()
    const req = ctx.getRequest<Request>()
    const response = ctx.getResponse<Response>()
    const retryAfter = 60
    const path = requestPath(req)

    if (path.startsWith('/connect/v1')) {
      const def = CONNECT_API_ERRORS.CONNECT_RATE_LIMITED
      response.status(def.status).json({
        statusCode: def.status,
        code: 'CONNECT_RATE_LIMITED',
        message: def.message,
        retryAfter,
      })
      return
    }

    response.status(HttpStatus.TOO_MANY_REQUESTS).json({
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      message: 'Trop de requêtes — patientez quelques secondes.',
      retryAfter: 30,
    })
  }
}
