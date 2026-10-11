import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { PlatformPermission, PlatformRole } from '@prisma/client'

import type { JwtPayloadUser } from '../../auth/strategies/jwt.strategy'
import { PrismaService } from '../../prisma/prisma.service'
import { PLATFORM_PERMISSION_KEY } from '../decorators/require-permission.decorator'

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const permission = this.reflector.getAllAndOverride<PlatformPermission | undefined>(
      PLATFORM_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    )
    if (!permission) return true

    const req = context.switchToHttp().getRequest<{ user?: JwtPayloadUser }>()
    const user = req.user
    if (!user) throw new ForbiddenException('Permission manquante.')
    if (user.platformRole === PlatformRole.SUPER_ADMIN) return true

    const grant = await this.prisma.platformAdminPermission.findUnique({
      where: { userId_permission: { userId: user.sub, permission } },
      select: { id: true },
    })
    if (!grant) throw new ForbiddenException('Permission manquante.')
    return true
  }
}
