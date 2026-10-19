import { Module, forwardRef } from '@nestjs/common'

import { InventoryModule } from '../inventory/inventory.module'
import { ShippingModule } from '../shipping/shipping.module'
import { AutomationController } from './automation.controller'
import { AutomationEngine } from './automation.service'
import { OrderLineBackfillService } from './order-line-backfill.service'
import { OrderLookupService } from './order-lookup.service'
import { OrderOutboxService } from './order-outbox.service'
import { OrderSlaScheduler } from './order-sla.scheduler'
import { OrderTransitionService } from './order-transition.service'
import { OrderWorkflowController } from './order-workflow.controller'
import { OrderWorkflowService } from './order-workflow.service'
import { OrdersController } from './orders.controller'
import { OrdersEventsService } from './orders-events.service'
import { OrdersService } from './orders.service'

@Module({
  imports: [forwardRef(() => InventoryModule), forwardRef(() => ShippingModule)],
  controllers: [OrdersController, OrderWorkflowController, AutomationController],
  providers: [
    OrdersService,
    OrdersEventsService,
    OrderTransitionService,
    OrderOutboxService,
    OrderSlaScheduler,
    OrderWorkflowService,
    AutomationEngine,
    OrderLineBackfillService,
    OrderLookupService,
  ],
  exports: [
    OrdersService,
    OrdersEventsService,
    OrderTransitionService,
    OrderOutboxService,
    OrderSlaScheduler,
    OrderWorkflowService,
    AutomationEngine,
    OrderLineBackfillService,
    OrderLookupService,
  ],
})
export class OrdersModule {}
