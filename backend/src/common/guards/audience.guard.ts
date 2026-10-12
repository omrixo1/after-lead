import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_ADMIN, TOKEN_AUDIENCE_APP } from '../../auth/token-audience'
import { IS_PUBLIC_KEY } from '../decorators/public.decorator'
import { REQUIRE_AUDIENCE_KEY } from '../decorators/require-audience.decorator'

function requestPath(req: Request): string {
  const raw = req.originalUrl || req.url || req.path || ''
  return raw.split('?')[0] || ''
}

/**
 * - Routes `/platform/*` → jeton `aud=admin` obligatoire.
 * - Décorateur `@RequireAudience(...)` pour les cas explicites.
 * - Tokens marchand (`aud=app`) refusés sur /platform même si platformRole est valide.
 */
@Injectable()
export class AudienceGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ])
    if (isPublic) return true

    const req = context.switchToHttp().getRequest<Request & { user?: JwtPayloadUser }>()
    const user = req.user
    if (!user) return true

    const required = this.reflector.getAllAndOverride<string[] | undefined>(REQUIRE_AUDIENCE_KEY, [
      context.getHandler(),
      context.getClass(),
    ])

    const path = requestPath(req)
    const audiences =
      required ??
      (path.startsWith('/platform') ? [TOKEN_AUDIENCE_ADMIN] : undefined)

    if (!audiences?.length) return true

    const aud = user.aud ?? TOKEN_AUDIENCE_APP
    if (!audiences.includes(aud)) {
      if (audiences.includes(TOKEN_AUDIENCE_ADMIN) && aud === TOKEN_AUDIENCE_APP) {
        throw new ForbiddenException(
          'Jeton marchand refusé — connectez-vous via admin.afterlead.io.',
        )
      }
      if (audiences.includes(TOKEN_AUDIENCE_APP) && aud === TOKEN_AUDIENCE_ADMIN) {
        throw new ForbiddenException(
          'Jeton admin refusé sur cette route marchand.',
        )
      }
      throw new ForbiddenException('Audience de jeton invalide.')
    }
    return true
  }
}
