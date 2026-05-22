import {
  BadGatewayException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

import { MetaTokenService } from './meta-token.service'

export type MetaGraphErrorBody = {
  error?: {
    message?: string
    code?: number
    error_subcode?: number
    type?: string
  }
}

export class MetaGraphApiError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly graphCode?: number,
    readonly retryAfterSec?: number,
  ) {
    super(message)
    this.name = 'MetaGraphApiError'
  }

  get isInvalidToken(): boolean {
    const c = this.graphCode
    return c === 190 || c === 102 || c === 463 || c === 467
  }

  get isRateLimited(): boolean {
    return this.statusCode === 429
  }

  get isServerError(): boolean {
    return this.statusCode >= 500 && this.statusCode < 600
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

@Injectable()
export class MetaGraphApiService {
  private readonly logger = new Logger(MetaGraphApiService.name)

  constructor(
    private readonly config: ConfigService,
    private readonly metaToken: MetaTokenService,
  ) {}

  apiVersion(): string {
    return (this.config.get<string>('META_API_VERSION') ?? 'v21.0').trim()
  }

  graphBase(): string {
    return `https://graph.facebook.com/${this.apiVersion()}`
  }

  buildUrl(path: string, params: Record<string, string>): string {
    const base = path.startsWith('http') ? path : `${this.graphBase()}/${path.replace(/^\//, '')}`
    const url = new URL(base)
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') url.searchParams.set(k, v)
    }
    return url.toString()
  }

  async fetchJson<T>(
    url: string,
    options?: { tenantId?: string; max429Retries?: number; max5xxRetries?: number },
  ): Promise<T> {
    const max429 = options?.max429Retries ?? 3
    const max5xx = options?.max5xxRetries ?? 2
    let attempt429 = 0
    let attempt5xx = 0

    for (;;) {
      let res: Response
      try {
        res = await fetch(url, { method: 'GET' })
      } catch (e) {
        throw new BadGatewayException(
          e instanceof Error ? e.message : 'Réseau Meta indisponible',
        )
      }

      const retryAfterHeader = res.headers.get('retry-after')
      const text = await res.text()
      let body: unknown = null
      try {
        body = text ? JSON.parse(text) : null
      } catch {
        body = text
      }

      if (res.ok) {
        return body as T
      }

      const errBody = body as MetaGraphErrorBody
      const graphCode = errBody?.error?.code
      const msg = errBody?.error?.message ?? `Meta API HTTP ${res.status}`
      const err = new MetaGraphApiError(
        msg,
        res.status,
        graphCode,
        retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : undefined,
      )

      if (err.isInvalidToken && options?.tenantId) {
        await this.metaToken.markTokenExpired(options.tenantId)
        throw new HttpException(
          {
            error: 'TOKEN_EXPIRED',
            message: 'Reconnectez votre compte Meta',
          },
          HttpStatus.UNAUTHORIZED,
        )
      }

      if (err.isRateLimited && attempt429 < max429) {
        attempt429 += 1
        const waitMs =
          (err.retryAfterSec && Number.isFinite(err.retryAfterSec)
            ? err.retryAfterSec
            : Math.min(60, 2 ** attempt429)) * 1000
        this.logger.warn(`Meta 429 — retry ${attempt429}/${max429} dans ${waitMs}ms`)
        await sleep(waitMs)
        continue
      }

      if (err.isRateLimited) {
        throw new HttpException(
          {
            error: 'RATE_LIMIT',
            message: 'Limite Meta atteinte — réessayez plus tard.',
            retryAfter: err.retryAfterSec ?? 60,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        )
      }

      if (err.isServerError && attempt5xx < max5xx) {
        attempt5xx += 1
        const waitMs = 1000 * attempt5xx
        this.logger.warn(`Meta ${res.status} — retry ${attempt5xx}/${max5xx}`)
        await sleep(waitMs)
        continue
      }

      throw new BadGatewayException(msg)
    }
  }

  async getWithAccessToken<T>(
    path: string,
    accessToken: string,
    params: Record<string, string> = {},
    tenantId?: string,
  ): Promise<T> {
    const url = this.buildUrl(path, { ...params, access_token: accessToken })
    return this.fetchJson<T>(url, { tenantId })
  }

  async getForTenant<T>(
    tenantId: string,
    path: string,
    accessToken: string,
    params: Record<string, string> = {},
  ): Promise<T> {
    return this.getWithAccessToken<T>(path, accessToken, params, tenantId)
  }

  async fetchAbsoluteUrl<T>(url: string, tenantId?: string): Promise<T> {
    return this.fetchJson<T>(url, { tenantId })
  }

  async fetchInsights(
    tenantId: string,
    adAccountId: string,
    accessToken: string,
    from: string,
    to: string,
    level: 'account' | 'campaign',
  ): Promise<Record<string, unknown>[]> {
    const timeRange = JSON.stringify({ since: from, until: to })
    const fields =
      'spend,impressions,clicks,cpm,cpc,ctr,actions,action_values,campaign_name,campaign_id,date_start,date_stop'
    const data = await this.getForTenant<{ data?: Record<string, unknown>[] }>(
      tenantId,
      `${adAccountId}/insights`,
      accessToken,
      {
        fields,
        time_range: timeRange,
        level,
        time_increment: '1',
      },
    )
    return data.data ?? []
  }
}
