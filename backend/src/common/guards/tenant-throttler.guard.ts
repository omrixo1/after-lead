import { Injectable } from '@nestjs/common'
import { ThrottlerGuard } from '@nestjs/throttler'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../../auth/strategies/jwt.strategy'

type RequestWithUser = Request & { user?: JwtPayloadUser }

/**
 * Clé de rate limit : **par utilisateur dans le tenant** (`tenant:{id}:user:{sub}`) pour que
 * plusieurs agents actifs en parallèle ne se partagent pas un seul quota ; les autres tenants
 * restent isolés. Sans JWT : clé par IP (routes publiques). Compte sans `tenantId` (ex. certains
 * super-admins) : `user:{sub}`.
 */
function connectApiKeyFromRequest(req: Request): string | null {
  const raw =
    req.headers['x-afterlead-api-key'] ??
    req.headers['X-Afterlead-Api-Key']
  if (typeof raw === 'string' && raw.trim()) return raw.trim()
  if (Array.isArray(raw)) {
    const first = raw.find((v) => typeof v === 'string' && v.trim())
    if (first) return first.trim()
  }
  return null
}

@Injectable()
export class TenantThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(req: Record<string, unknown>): Promise<string> {
    const r = req as unknown as RequestWithUser
    const path = (r.originalUrl || r.url || r.path || '').split('?')[0] || ''
    if (path.startsWith('/connect/v1')) {
      const apiKey = connectApiKeyFromRequest(r)
      if (apiKey) return `connect:${apiKey.slice(0, 48)}`
    }
    const u = r.user
    if (u?.sub) {
      const tid = u.tenantId?.trim()
      if (tid) return `tenant:${tid}:user:${u.sub}`
      return `user:${u.sub}`
    }
    const fwd = r.headers['x-forwarded-for']
    const first =
      typeof fwd === 'string'
        ? fwd.split(',')[0]?.trim()
        : Array.isArray(fwd)
          ? fwd[0]
          : undefined
    const ip = first || r.ip || r.socket?.remoteAddress || 'unknown'
    return `ip:${ip}`
  }
}
