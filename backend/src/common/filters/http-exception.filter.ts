import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common'
import type { Response } from 'express'

import { formatApiText, isApiMessageCode, type ApiMessageCode, type ApiMessageParams } from '@afterlead/shared'

import { isDbUnavailableError } from '../../prisma/db-url'
import { isShopifyPublicBrowserPath, shopifyPublicErrorHtml } from '../../apps/core/shopify-public-html'
import {
  getRequestId,
  type RequestWithId,
} from '../request-id'
import {
  mapStatusToCode,
  safeMessage,
  sanitizePublicDetail,
  type AppLocale,
  type SafeErrorCode,
} from '../safe-error-messages'

type ExceptionBody = {
  statusCode: number
  code: SafeErrorCode
  message: string
  requestId: string
  /** Never include stack / paths. Optional sanitized hint only. */
  detail?: string
  retryAfter?: number
  /** Coded message (`apiMessage()`): the app translates it; `message` is already in the request locale. */
  messageCode?: ApiMessageCode
  messageParams?: ApiMessageParams
}

function pickLocale(req: RequestWithId): AppLocale {
  const q = typeof req.query?.locale === 'string' ? req.query.locale : ''
  const header = String(req.headers['accept-language'] ?? '')
  const raw = q || header.split(',')[0] || 'fr'
  if (raw.startsWith('en')) return 'en'
  if (raw.startsWith('ar')) return 'ar'
  return 'fr'
}

function extractCode(
  exception: unknown,
  status: number,
): SafeErrorCode {
  if (exception instanceof HttpException) {
    const res = exception.getResponse()
    if (typeof res === 'object' && res && 'code' in res) {
      const code = String((res as { code: unknown }).code)
      const known: SafeErrorCode[] = [
        'INTERNAL_ERROR',
        'VALIDATION_ERROR',
        'UNAUTHORIZED',
        'FORBIDDEN',
        'NOT_FOUND',
        'CONFLICT',
        'RATE_LIMITED',
        'NETWORK_ERROR',
        'SERVICE_UNAVAILABLE',
        'AI_DISABLED',
        'AI_QUOTA_EXCEEDED',
        'AI_ACCESS_DENIED',
        'AI_PROVIDER_TIMEOUT',
        'AI_PROVIDER_UNAVAILABLE',
        'AI_UNAVAILABLE',
      ]
      if (known.includes(code as SafeErrorCode)) return code as SafeErrorCode
    }
  }
  return mapStatusToCode(status)
}

@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpException')

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp()
    const response = ctx.getResponse<Response>()
    const request = ctx.getRequest<RequestWithId>()
    const requestId = getRequestId(request)
    const locale = pickLocale(request)

    let status = HttpStatus.INTERNAL_SERVER_ERROR
    let rawMessage: unknown
    let retryAfter: number | undefined
    let messageCode: ApiMessageCode | undefined
    let messageParams: ApiMessageParams | undefined

    if (exception instanceof HttpException) {
      status = exception.getStatus()
      const body = exception.getResponse()
      if (typeof body === 'string') rawMessage = body
      else if (body && typeof body === 'object') {
        const o = body as Record<string, unknown>
        rawMessage = o.message ?? o.error
        if (typeof o.retryAfter === 'number') retryAfter = o.retryAfter
        if (isApiMessageCode(o.messageCode)) {
          messageCode = o.messageCode
          if (o.messageParams && typeof o.messageParams === 'object') {
            messageParams = o.messageParams as ApiMessageParams
          }
        }
      }
    } else if (isDbUnavailableError(exception)) {
      status = HttpStatus.SERVICE_UNAVAILABLE
      retryAfter = 2
    } else if (exception instanceof Error) {
      rawMessage = exception.message
    }

    const code = extractCode(exception, status)
    const isProd = process.env.NODE_ENV === 'production'

    // Prefer known safe messages for mapped codes; keep HttpException message
    // only when it's already a short user-facing string without paths.
    // In production, INTERNAL_ERROR always uses the friendly catalog message.
    let message = safeMessage(code, locale)
    if (
      !(isProd && code === 'INTERNAL_ERROR') &&
      code !== 'INTERNAL_ERROR' &&
      typeof rawMessage === 'string' &&
      rawMessage.length > 0 &&
      rawMessage.length < 220 &&
      !/[\\/]Users[\\/]|node_modules|ENOENT|at\s+\S+\s+\(/.test(rawMessage)
    ) {
      message = rawMessage
    }
    if (messageCode) message = formatApiText({ code: messageCode, params: messageParams }, locale)

    // Full server-side log (stack, paths, raw messages OK here)
    const errObj = exception instanceof Error ? exception : new Error(String(exception))
    const poolTimeout = /Timed out fetching a new connection from the connection pool/i.test(
      errObj.message,
    )
    const poolLimit = process.env.DATABASE_URL?.match(/connection_limit=(\d+)/i)?.[1]
    this.logger.error(
      `[${requestId}] ${request.method} ${request.url} → ${status} ${code}: ${errObj.message}` +
        (poolTimeout
          ? ` | prisma_pool_timeout connection_limit=${poolLimit ?? '(unset)'} (check for multiple local API processes)`
          : ''),
      errObj.stack,
    )

    const payload: ExceptionBody = {
      statusCode: status,
      code,
      message,
      requestId,
    }
    // Never leak detail/stack/paths/raw internals to clients in production.
    if (!isProd) {
      const detail = sanitizePublicDetail(
        typeof rawMessage === 'string' ? rawMessage : undefined,
      )
      if (detail && detail !== message) payload.detail = detail
    }
    if (retryAfter != null) payload.retryAfter = retryAfter
    if (messageCode) {
      payload.messageCode = messageCode
      if (messageParams) payload.messageParams = messageParams
    }

    // Jamais écraser une réponse déjà envoyée (ex. redirect OAuth) —
    // sinon ERR_HTTP_HEADERS_SENT peut faire planter le process.
    if (response.headersSent) {
      this.logger.warn(
        `[${requestId}] skip exception body — headers already sent (${status} ${code})`,
      )
      return
    }
    if (status === HttpStatus.SERVICE_UNAVAILABLE && retryAfter != null) {
      response.setHeader('Retry-After', String(retryAfter))
    }
    if (isShopifyPublicBrowserPath(request.url) || isShopifyPublicBrowserPath(request.originalUrl)) {
      response.status(status).type('html').send(shopifyPublicErrorHtml(message, status, 'Connexion Shopify'))
      return
    }
    response.status(status).json(payload)
  }
}
