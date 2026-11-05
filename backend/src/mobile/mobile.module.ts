import { Module, forwardRef } from '@nestjs/common'

import { AuthModule } from '../auth/auth.module'
import { TenantContextModule } from '../common/tenant/tenant-context.module'
import { InventoryModule } from '../inventory/inventory.module'
import { ShippingModule } from '../shipping/shipping.module'

import { IdempotencyService } from './idempotency.service'
import { MobileAuthService } from './mobile-auth.service'
import { MobileCallMetaService } from './mobile-call-meta.service'
import { MobileConfigService } from './mobile-config.service'
import { MobileController } from './mobile.controller'
import { MobilePushService } from './mobile-push.service'
import { MobileScanService } from './mobile-scan.service'
import { MobileSyncService } from './mobile-sync.service'

@Module({
  imports: [
    AuthModule,
    forwardRef(() => ShippingModule),
    forwardRef(() => InventoryModule),
    TenantContextModule,
  ],
  controllers: [MobileController],
  providers: [
    MobileAuthService,
    MobileScanService,
    MobileSyncService,
    MobilePushService,
    MobileCallMetaService,
    MobileConfigService,
    IdempotencyService,
  ],
  exports: [MobilePushService, IdempotencyService],
})
export class MobileModule {}
