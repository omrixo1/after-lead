import { SetMetadata } from '@nestjs/common'
import { PlatformPermission } from '@prisma/client'

export const PLATFORM_PERMISSION_KEY = 'platformPermission'

export const RequirePermission = (permission: PlatformPermission) =>
  SetMetadata(PLATFORM_PERMISSION_KEY, permission)
