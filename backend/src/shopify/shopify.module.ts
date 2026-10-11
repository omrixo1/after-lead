import { forwardRef, Module } from '@nestjs/common'

import { AppSettingsModule } from '../app-settings/app-settings.module'
import { ChannelsModule } from '../channels/channels.module'
import { CrmModule } from '../crm/crm.module'
import { SuperAdminGuard } from '../common/guards/super-admin.guard'
import { HrEarningsModule } from '../hr-earnings/hr-earnings.module'
import { InventoryModule } from '../inventory/inventory.module'
import { FulfillmentCentersModule } from '../fulfillment-centers/fulfillment-center.module'
import { PackPickModule } from '../pack-pick/pack-pick.module'

import { ShopifyController } from './shopify.controller'
import { ShopifyAdminController } from './shopify-admin.controller'
import { ShopifyComplianceService } from './shopify-compliance.service'
import { ShopifyWebhookAuthService } from './shopify-webhook-auth.service'
import { ShopifyWebhooksController } from './shopify-webhooks.controller'
import { OrdersCodController } from './orders-cod.controller'
import { OrderLifecycleService } from './order-lifecycle.service'
import { ShopifyService } from './shopify.service'
import { ShopifyWebhookRegistrationService } from './shopify-webhook-registration.service'

@Module({
  imports: [
    AppSettingsModule,
    CrmModule,
    HrEarningsModule,
    forwardRef(() => InventoryModule),
    forwardRef(() => ChannelsModule),
    forwardRef(() => PackPickModule),
    FulfillmentCentersModule,
  ],
  controllers: [
    ShopifyController,
    ShopifyAdminController,
    OrdersCodController,
    ShopifyWebhooksController,
  ],
  providers: [
    ShopifyService,
    ShopifyWebhookRegistrationService,
    ShopifyComplianceService,
    ShopifyWebhookAuthService,
    OrderLifecycleService,
    SuperAdminGuard,
  ],
  exports: [OrderLifecycleService, ShopifyService],
})
export class ShopifyModule {}
