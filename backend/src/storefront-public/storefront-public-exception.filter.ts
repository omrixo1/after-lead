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
  STOREFRONT_PUBLIC_ERRORS,
  type StorefrontPublicErrorBody,
} from './storefront-public.errors'
import { StorefrontPublicException, isStorefrontPublicErrorBody } from './storefront-public.exception'

@Catch()
export class StorefrontPublicExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>()

    if (exception instanceof StorefrontPublicException) {
      const body = exception.getResponse()
      if (isStorefrontPublicErrorBody(body)) {
        res.status(body.statusCode).json(body)
        return
      }
    }

    if (exception instanceof ThrottlerException) {
      const body: StorefrontPublicErrorBody = {
        statusCode: STOREFRONT_PUBLIC_ERRORS.RATE_LIMITED.status,
        code: 'STOREFRONT_RATE_LIMITED',
        message: STOREFRONT_PUBLIC_ERRORS.RATE_LIMITED.message,
        retryAfter: 60,
      }
      res.status(body.statusCode).json(body)
      return
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus()
      const resp = exception.getResponse()
      if (isStorefrontPublicErrorBody(resp)) {
        res.status(status).json(resp)
        return
      }
      const safeStatus =
        status === HttpStatus.NOT_FOUND
          ? HttpStatus.NOT_FOUND
          : status === HttpStatus.BAD_REQUEST
            ? HttpStatus.BAD_REQUEST
            : status === HttpStatus.TOO_MANY_REQUESTS
              ? HttpStatus.TOO_MANY_REQUESTS
              : HttpStatus.INTERNAL_SERVER_ERROR
      const def =
        safeStatus === HttpStatus.NOT_FOUND
          ? STOREFRONT_PUBLIC_ERRORS.NOT_FOUND
          : safeStatus === HttpStatus.BAD_REQUEST
            ? STOREFRONT_PUBLIC_ERRORS.BAD_REQUEST
            : safeStatus === HttpStatus.TOO_MANY_REQUESTS
              ? STOREFRONT_PUBLIC_ERRORS.RATE_LIMITED
              : STOREFRONT_PUBLIC_ERRORS.INTERNAL
      const body: StorefrontPublicErrorBody = {
        statusCode: def.status,
        code: def.code,
        message: def.message,
      }
      res.status(def.status).json(body)
      return
    }

    const body: StorefrontPublicErrorBody = {
      statusCode: STOREFRONT_PUBLIC_ERRORS.INTERNAL.status,
      code: 'STOREFRONT_ERROR',
      message: STOREFRONT_PUBLIC_ERRORS.INTERNAL.message,
    }
    res.status(body.statusCode).json(body)
  }
}
