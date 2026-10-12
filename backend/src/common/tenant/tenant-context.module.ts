import { Global, Module } from '@nestjs/common'

import { PrismaModule } from '../../prisma/prisma.module'
import { TenantRoleGuard } from '../guards/tenant-role.guard'
import { TenantContextService } from './tenant-context.service'

@Global()
@Module({
  imports: [PrismaModule],
  providers: [TenantContextService, TenantRoleGuard],
  exports: [TenantContextService, TenantRoleGuard],
})
export class TenantContextModule {}
