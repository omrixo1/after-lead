import { Module, forwardRef } from '@nestjs/common'

import { AppsModule } from '../apps/apps.module'
import { InventoryModule } from '../inventory/inventory.module'
import { OrdersModule } from '../orders/orders.module'
import { ShippingModule } from '../shipping/shipping.module'
import { CarrierStageMappingController } from './carrier-stage-mapping.controller'
import { CarrierStageMappingService } from './carrier-stage-mapping.service'
import { ShipperController } from './shipper/shipper.controller'
import { ShipperCron } from './shipper/shipper.cron'
import { ShipperProductLinkService } from './shipper/shipper-product-links.service'
import { ShipperService } from './shipper/shipper.service'
import { ShipperWebhookController } from './shipper/shipper-webhook.controller'

@Module({
  imports: [
    forwardRef(() => AppsModule),
    forwardRef(() => OrdersModule),
    forwardRef(() => InventoryModule),
    forwardRef(() => ShippingModule),
  ],
  controllers: [ShipperController, ShipperWebhookController, CarrierStageMappingController],
  providers: [ShipperService, ShipperProductLinkService, ShipperCron, CarrierStageMappingService],
  exports: [ShipperService, ShipperProductLinkService, CarrierStageMappingService],
})
export class FulfillmentModule {}
