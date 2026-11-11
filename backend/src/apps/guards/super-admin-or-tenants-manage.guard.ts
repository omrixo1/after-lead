import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common'
import { PlatformPermission, PlatformRole } from '@prisma/client'

import type { JwtPayloadUser } from '../../auth/strategies/jwt.strategy'
import { apiMessage } from '../../common/api-text'
import { PrismaService } from '../../prisma/prisma.service'

/** SUPER_ADMIN ou permission TENANTS_MANAGE. */
@Injectable()
export class SuperAdminOrTenantsManageGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<{ user?: JwtPayloadUser }>()
    const user = req.user
    if (!user) throw new ForbiddenException(apiMessage('apps.platformAccessRequired'))
    if (user.platformRole === PlatformRole.SUPER_ADMIN || user.isSuperAdmin) return true

    const grant = await this.prisma.platformAdminPermission.findUnique({
      where: { userId_permission: { userId: user.sub, permission: PlatformPermission.TENANTS_MANAGE } },
      select: { id: true },
    })
    if (!grant) throw new ForbiddenException(apiMessage('apps.tenantsManageRequired'))
    return true
  }
}
