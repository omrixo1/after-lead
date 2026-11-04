import { Global, Module } from '@nestjs/common'

import { PrismaModule } from '../../prisma/prisma.module'
import { TenantRoleGuard } from '../guards/tenant-role.guard'
import { TenantContextService } from './tenant-context.service'
import { TenantMetaCacheService } from './tenant-meta-cache.service'

@Global()
@Module({
  imports: [PrismaModule],
  providers: [TenantContextService, TenantMetaCacheService, TenantRoleGuard],
  exports: [TenantContextService, TenantMetaCacheService, TenantRoleGuard],
})
export class TenantContextModule {}
