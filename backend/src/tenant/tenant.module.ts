import { Module } from '@nestjs/common'

import { PrismaModule } from '../prisma/prisma.module'
import { TenantContextModule } from '../common/tenant/tenant-context.module'
import { TenantCompanyController } from './tenant-company.controller'
import { TenantCompanyService } from './tenant-company.service'
import { TenantProvisioningService } from './tenant-provisioning.service'

@Module({
  imports: [PrismaModule, TenantContextModule],
  controllers: [TenantCompanyController],
  providers: [TenantProvisioningService, TenantCompanyService],
  exports: [TenantProvisioningService, TenantCompanyService],
})
export class TenantModule {}
