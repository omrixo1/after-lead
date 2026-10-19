import { Module, forwardRef } from '@nestjs/common'

import { AppsModule } from '../apps/apps.module'
import { InventoryModule } from '../inventory/inventory.module'
import { OrdersModule } from '../orders/orders.module'
import { ShipperController } from './shipper/shipper.controller'
import { ShipperCron } from './shipper/shipper.cron'
import { ShipperService } from './shipper/shipper.service'
import { ShipperWebhookController } from './shipper/shipper-webhook.controller'

@Module({
  imports: [forwardRef(() => AppsModule), forwardRef(() => OrdersModule), forwardRef(() => InventoryModule)],
  controllers: [ShipperController, ShipperWebhookController],
  providers: [ShipperService, ShipperCron],
  exports: [ShipperService],
})
export class FulfillmentModule {}
