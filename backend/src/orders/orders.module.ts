import { Module, forwardRef } from '@nestjs/common'

import { InventoryModule } from '../inventory/inventory.module'
import { OrdersController } from './orders.controller'
import { OrdersEventsService } from './orders-events.service'
import { OrdersService } from './orders.service'

@Module({
  imports: [forwardRef(() => InventoryModule)],
  controllers: [OrdersController],
  providers: [OrdersService, OrdersEventsService],
  exports: [OrdersService, OrdersEventsService],
})
export class OrdersModule {}
