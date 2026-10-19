import { Module, forwardRef } from '@nestjs/common'

import { InventoryModule } from '../inventory/inventory.module'
import { ShippingModule } from '../shipping/shipping.module'
import { OrderLineBackfillService } from './order-line-backfill.service'
import { OrderLookupService } from './order-lookup.service'
import { OrderOutboxService } from './order-outbox.service'
import { OrderSlaScheduler } from './order-sla.scheduler'
import { OrderTransitionService } from './order-transition.service'
import { OrdersController } from './orders.controller'
import { OrdersEventsService } from './orders-events.service'
import { OrdersService } from './orders.service'

@Module({
  imports: [forwardRef(() => InventoryModule), forwardRef(() => ShippingModule)],
  controllers: [OrdersController],
  providers: [
    OrdersService,
    OrdersEventsService,
    OrderTransitionService,
    OrderOutboxService,
    OrderSlaScheduler,
    OrderLineBackfillService,
    OrderLookupService,
  ],
  exports: [
    OrdersService,
    OrdersEventsService,
    OrderTransitionService,
    OrderOutboxService,
    OrderSlaScheduler,
    OrderLineBackfillService,
    OrderLookupService,
  ],
})
export class OrdersModule {}
