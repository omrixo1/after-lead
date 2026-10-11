import { Module } from '@nestjs/common'

import { PermissionGuard } from './guards/permission.guard'
import { PlatformRoleGuard } from './guards/platform-role.guard'
import { PlatformAdminService } from './platform-admin.service'
import { PlatformAdminsController } from './platform-admins.controller'
import { PlatformAuditController } from './platform-audit.controller'
import { PlatformAuditService } from './platform-audit.service'

@Module({
  controllers: [PlatformAdminsController, PlatformAuditController],
  providers: [PlatformAdminService, PlatformAuditService, PlatformRoleGuard, PermissionGuard],
})
export class PlatformAdminModule {}
