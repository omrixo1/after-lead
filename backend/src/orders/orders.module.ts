import { Module, forwardRef } from '@nestjs/common'

import { AppSettingsModule } from '../app-settings/app-settings.module'
import { ChannelsModule } from '../channels/channels.module'
import { CrmModule } from '../crm/crm.module'
import { FulfillmentCentersModule } from '../fulfillment-centers/fulfillment-center.module'
import { HrEarningsModule } from '../hr-earnings/hr-earnings.module'
import { InventoryModule } from '../inventory/inventory.module'
import { PackPickModule } from '../pack-pick/pack-pick.module'

import { OrderLifecycleService } from './order-lifecycle.service'
import { OrdersCodController } from './orders-cod.controller'
import { OrdersService } from './orders.service'
import { OrdersShopifyController } from './orders-shopify.controller'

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
  controllers: [OrdersCodController, OrdersShopifyController],
  providers: [OrdersService, OrderLifecycleService],
  exports: [OrdersService, OrderLifecycleService],
})
export class OrdersModule {}
