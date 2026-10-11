import { PlatformPermission } from '@prisma/client'

export const ALL_PLATFORM_PERMISSIONS: PlatformPermission[] = [
  PlatformPermission.TENANTS_READ,
  PlatformPermission.TENANTS_MANAGE,
  PlatformPermission.USERS_READ,
  PlatformPermission.USERS_MANAGE,
  PlatformPermission.BILLING_READ,
  PlatformPermission.BILLING_MANAGE,
  PlatformPermission.AUDIT_READ,
]
