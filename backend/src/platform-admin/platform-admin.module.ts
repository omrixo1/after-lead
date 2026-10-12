import { Module } from '@nestjs/common'

import { PermissionGuard } from './guards/permission.guard'
import { PlatformRoleGuard } from './guards/platform-role.guard'
import { PlatformAdminService } from './platform-admin.service'
import { PlatformAdminsController } from './platform-admins.controller'
import { PlatformCompanyController } from './platform-company.controller'
import { PlatformCompanyService } from './platform-company.service'
import { PlatformAuditController } from './platform-audit.controller'
import { PlatformAuditService } from './platform-audit.service'
import { PlatformInvitationService } from './platform-invitation.service'
import { PlatformInvitationsController } from './platform-invitations.controller'

import { PlatformDashboardController } from './platform-dashboard.controller'
import { PlatformDashboardService } from './platform-dashboard.service'

@Module({
  controllers: [
    PlatformAdminsController,
    PlatformInvitationsController,
    PlatformAuditController,
    PlatformCompanyController,
    PlatformDashboardController,
  ],
  providers: [
    PlatformAdminService,
    PlatformCompanyService,
    PlatformInvitationService,
    PlatformAuditService,
    PlatformDashboardService,
    PlatformRoleGuard,
    PermissionGuard,
  ],
  exports: [PlatformAuditService],
})
export class PlatformAdminModule {}
