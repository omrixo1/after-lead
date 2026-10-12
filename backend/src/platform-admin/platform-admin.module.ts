import { Module } from '@nestjs/common'

import { AppsModule } from '../apps/apps.module'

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
import { PlatformTenantsController } from './platform-tenants.controller'
import { PlatformTenantsService } from './platform-tenants.service'

@Module({
  imports: [AppsModule],
  controllers: [
    PlatformAdminsController,
    PlatformInvitationsController,
    PlatformAuditController,
    PlatformCompanyController,
    PlatformDashboardController,
    PlatformTenantsController,
  ],
  providers: [
    PlatformAdminService,
    PlatformCompanyService,
    PlatformInvitationService,
    PlatformAuditService,
    PlatformDashboardService,
    PlatformTenantsService,
    PlatformRoleGuard,
    PermissionGuard,
  ],
  exports: [PlatformAuditService],
})
export class PlatformAdminModule {}
