import { Module } from '@nestjs/common'

import { PermissionGuard } from './guards/permission.guard'
import { PlatformRoleGuard } from './guards/platform-role.guard'
import { PlatformAdminService } from './platform-admin.service'
import { PlatformAdminsController } from './platform-admins.controller'
import { PlatformAuditController } from './platform-audit.controller'
import { PlatformAuditService } from './platform-audit.service'
import { PlatformInvitationService } from './platform-invitation.service'
import { PlatformInvitationsController } from './platform-invitations.controller'

@Module({
  controllers: [PlatformAdminsController, PlatformInvitationsController, PlatformAuditController],
  providers: [
    PlatformAdminService,
    PlatformInvitationService,
    PlatformAuditService,
    PlatformRoleGuard,
    PermissionGuard,
  ],
})
export class PlatformAdminModule {}
