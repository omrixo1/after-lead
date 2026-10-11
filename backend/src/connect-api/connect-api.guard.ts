import { ConfigService } from '@nestjs/config'
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common'
import type { Request } from 'express'

import { DeveloperApiCredentialService } from '../developer-api/developer-api-credential.service'
import { CONNECT_API_SIGNATURE_MAX_SKEW_SEC } from '../developer-api/developer-api.types'
import {
  buildConnectApiSignaturePayload,
  isConnectApiTimestampFresh,
  parseConnectApiTimestamp,
  verifyConnectApiSignature,
} from '../developer-api/developer-api-signature.util'
import type { RequestWithRawBody } from '../common/raw-body'
import { rawBodyUtf8 } from '../common/raw-body'

import { ConnectApiException } from './connect-api.exception'
import {
  CONNECT_API_KEY_HEADER,
  CONNECT_API_SIGNATURE_HEADER,
  CONNECT_API_TIMESTAMP_HEADER,
  CONNECT_AUTH_CONTEXT_KEY,
} from './connect-api.constants'

function headerValue(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string {
  const direct = headers[name]
  if (typeof direct === 'string' && direct.trim()) return direct.trim()
  if (Array.isArray(direct)) {
    const first = direct.find((v) => typeof v === 'string' && v.trim())
    if (first) return first.trim()
  }
  const lower = name.toLowerCase()
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== lower) continue
    if (typeof value === 'string' && value.trim()) return value.trim()
    if (Array.isArray(value)) {
      const first = value.find((v) => typeof v === 'string' && v.trim())
      if (first) return first.trim()
    }
  }
  return ''
}

function requestBodyRaw(req: RequestWithRawBody): string {
  const raw = rawBodyUtf8(req)
  if (raw != null) return raw
  if (req.body == null) return ''
  if (typeof req.body === 'string') return req.body
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8')
  return JSON.stringify(req.body)
}

function requestPath(req: Request): string {
  const raw = req.originalUrl || req.url || req.path || ''
  return raw.split('?')[0] || '/'
}

@Injectable()
export class ConnectApiGuard implements CanActivate {
  constructor(
    private readonly credentials: DeveloperApiCredentialService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<
      RequestWithRawBody & { [CONNECT_AUTH_CONTEXT_KEY]?: unknown }
    >()

    if (this.config.get<string>('NODE_ENV') === 'production') {
      const protoHeader = req.headers['x-forwarded-proto']
      const proto =
        typeof protoHeader === 'string'
          ? protoHeader.split(',')[0]?.trim()
          : Array.isArray(protoHeader)
            ? protoHeader[0]
            : req.protocol
      if (proto !== 'https') {
        throw new ConnectApiException('CONNECT_HTTPS_REQUIRED')
      }
    }

    const apiKey = headerValue(req.headers, CONNECT_API_KEY_HEADER)
    const timestampRaw = headerValue(req.headers, CONNECT_API_TIMESTAMP_HEADER)
    const signature = headerValue(req.headers, CONNECT_API_SIGNATURE_HEADER)

    if (!apiKey || !timestampRaw || !signature) {
      throw new ConnectApiException('CONNECT_AUTH_HEADERS_MISSING')
    }

    const timestampSec = parseConnectApiTimestamp(timestampRaw)
    if (timestampSec == null) {
      throw new ConnectApiException('CONNECT_AUTH_TIMESTAMP_INVALID')
    }
    const nowSec = Math.floor(Date.now() / 1000)
    if (!isConnectApiTimestampFresh(timestampSec, nowSec, CONNECT_API_SIGNATURE_MAX_SKEW_SEC)) {
      throw new ConnectApiException('CONNECT_AUTH_TIMESTAMP_EXPIRED')
    }

    let verified
    try {
      verified = await this.credentials.verifyRequest({ apiKey })
    } catch {
      throw new ConnectApiException('CONNECT_AUTH_KEY_INVALID')
    }

    const bodyRaw = requestBodyRaw(req)
    const payload = buildConnectApiSignaturePayload({
      timestamp: timestampRaw.trim(),
      method: req.method,
      path: requestPath(req),
      bodyRaw,
    })

    if (!verifyConnectApiSignature(verified.signingSecret, payload, signature)) {
      throw new ConnectApiException('CONNECT_AUTH_SIGNATURE_INVALID')
    }

    req[CONNECT_AUTH_CONTEXT_KEY] = verified
    return true
  }
}
