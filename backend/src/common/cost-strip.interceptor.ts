import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common'
import type { Request } from 'express'
import { Observable, from, switchMap } from 'rxjs'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { PrismaService } from '../prisma/prisma.service'
import { PERMISSION_PRESETS, expandPermissionKeys, sanitizePermissionKeys } from '../team/permissions'
import { TenantContextService } from './tenant/tenant-context.service'

const COST_KEY =
  /^(costPrice|unitCost|cost|costs|cogs|margin|marginPct|marginRate|marginHint|grossMargin|grossProfit|profit|avgCost)$/i
const HOME_AMOUNT_KEY = /^(revenue|ca|turnover|salesAmount|grossSales|margin|marginPct|toCollect)$/i

function strip(value: unknown, keys: RegExp): unknown {
  if (Array.isArray(value)) return value.map((item) => strip(item, keys))
  if (!value || typeof value !== 'object') return value
  if (value instanceof Date) return value
  const out: Record<string, unknown> = {}
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (keys.test(key)) continue
    out[key] = strip(child, keys)
  }
  return out
}

@Injectable()
export class CostStripInterceptor implements NestInterceptor {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly prisma: PrismaService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request & { user?: JwtPayloadUser }>()
    const user = req.user
    const path = (req.originalUrl || req.url || '').split('?')[0] || ''
    if (!user || user.aud !== TOKEN_AUDIENCE_APP) return next.handle()

    return from(this.keysFor(user)).pipe(
      switchMap((keys) =>
        next.handle().pipe(
          switchMap(async (body) => {
            if (body == null || typeof body !== 'object') return body
            const canCosts = keys.has('analytics.view_costs')
            const canHomeAmounts = keys.has('home.view_amounts')
            let nextBody = body
            if (!canCosts) nextBody = strip(nextBody, COST_KEY)
            if (path.startsWith('/dashboard') && !canHomeAmounts) {
              nextBody = strip(nextBody, HOME_AMOUNT_KEY)
            }
            return nextBody
          }),
        ),
      ),
    )
  }

  private async keysFor(user: JwtPayloadUser): Promise<Set<string>> {
    try {
      const membership = await this.tenantContext.requireActiveMembership(user)
      if (membership.role === 'OWNER') {
        return new Set(['analytics.view_costs', 'home.view_amounts'])
      }
      const rows = await this.prisma.workTeamMember.findMany({
        where: { userId: user.sub, team: { tenantId: membership.tenantId } },
        select: { team: { select: { permissions: true } } },
      })
      const keys = new Set(rows.flatMap((row) => sanitizePermissionKeys(row.team.permissions)))
      if (membership.role === 'TENANT_ADMIN' && rows.length === 0) {
        for (const key of expandPermissionKeys([...PERMISSION_PRESETS.sub_admin])) keys.add(key)
      }
      return keys
    } catch {
      return new Set()
    }
  }
}
