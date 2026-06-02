import { forwardRef, Module } from '@nestjs/common'

import { AppSettingsModule } from '../app-settings/app-settings.module'
import { CrmModule } from '../crm/crm.module'
import { PrismaModule } from '../prisma/prisma.module'
import { InventoryModule } from '../inventory/inventory.module'
import { ShopifyModule } from '../shopify/shopify.module'

import { ManualAdapter } from './adapters/manual.adapter'
import { ShopifyAdapter } from './adapters/shopify.adapter'
import { WoocommerceAdapter } from './adapters/woocommerce.adapter'
import { ChannelService } from './channel.service'
import { ChannelsController } from './channels.controller'
import { FulfillmentCentersModule } from '../fulfillment-centers/fulfillment-center.module'
import { FulfillmentCenterAutoRoutingService } from './fulfillment-center-auto-routing.service'
import { WebhookReplayService } from './webhook-replay.service'

@Module({
  imports: [
    PrismaModule,
    AppSettingsModule,
    CrmModule,
    forwardRef(() => InventoryModule),
    forwardRef(() => ShopifyModule),
    FulfillmentCentersModule,
  ],
  controllers: [ChannelsController],
  providers: [
    ShopifyAdapter,
    WoocommerceAdapter,
    ManualAdapter,
    ChannelService,
    FulfillmentCenterAutoRoutingService,
    WebhookReplayService,
  ],
  exports: [ShopifyAdapter, WoocommerceAdapter, ManualAdapter, ChannelService],
})
export class ChannelsModule {}
