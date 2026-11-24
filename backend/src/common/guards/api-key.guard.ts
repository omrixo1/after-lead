import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Reflector } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'

import { apiMessage } from '../api-text'
import { IS_PUBLIC_KEY } from '../decorators/public.decorator'

/**
 * Si `API_KEY` est défini, les routes exigent `x-api-key` sauf :
 * - routes `@Public()` (ex. login) ;
 * - requêtes avec `Authorization: Bearer` et JWT valide (navigateur après login).
 * Si `API_KEY` est absent ou vide, la garde est désactivée.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly config: ConfigService,
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ])
    if (isPublic) return true

    const expected = this.config.get<string>('API_KEY')?.trim()
    if (!expected) return true

    const req = context.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>
    }>()
    const authRaw = req.headers.authorization ?? req.headers.Authorization
    const auth = Array.isArray(authRaw) ? authRaw[0] : authRaw
    if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
      const token = auth.slice(7)
      try {
        await this.jwt.verifyAsync(token)
        return true
      } catch {
        /* JWT invalide : on retombe sur la clé API */
      }
    }

    const headerKeyRaw =
      req.headers['x-api-key'] ??
      req.headers['X-Api-Key'] ??
      req.headers['X-API-KEY']
    const headerKey = Array.isArray(headerKeyRaw) ? headerKeyRaw[0] : headerKeyRaw
    if (headerKey !== expected) {
      // A browser session token that is expired / invalid: say so (the app refreshes),
      // not « API key » — that message misled users into thinking the server broke.
      if (typeof auth === 'string' && auth.startsWith('Bearer ') && !headerKey) {
        throw new UnauthorizedException(apiMessage('auth.tokenInvalidOrStale'))
      }
      throw new UnauthorizedException('Invalid or missing API key')
    }
    return true
  }
}
