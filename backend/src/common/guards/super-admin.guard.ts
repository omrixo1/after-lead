import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common'

import type { JwtPayloadUser } from '../../auth/strategies/jwt.strategy'

@Injectable()
export class SuperAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<{ user?: JwtPayloadUser }>()
    const user = req.user
    if (!user?.isSuperAdmin) {
      throw new ForbiddenException('Super admin only')
    }
    return true
  }
}
