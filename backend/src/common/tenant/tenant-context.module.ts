import { Global, Module } from '@nestjs/common'

import { TenantRoleGuard } from '../guards/tenant-role.guard'
import { TenantContextService } from './tenant-context.service'

@Global()
@Module({
  providers: [TenantContextService, TenantRoleGuard],
  exports: [TenantContextService, TenantRoleGuard],
})
export class TenantContextModule {}
