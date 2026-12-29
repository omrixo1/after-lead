import { Module, forwardRef } from '@nestjs/common'

import { ActivityModule } from '../activity/activity.module'
import { ConfirmationModule } from '../confirmation/confirmation.module'
import { InventoryModule } from '../inventory/inventory.module'
import { SalesChannelsModule } from '../sales-channels/sales-channels.module'
import { ShippingModule } from '../shipping/shipping.module'
import { OrderChangeHooks } from './order-change-hooks.service'
import { OrderLineBackfillService } from './order-line-backfill.service'
import { OrderLookupService } from './order-lookup.service'
import { OrderUnblockService } from './order-unblock.service'
import { OrderOutboxService } from './order-outbox.service'
import { OrderSlaScheduler } from './order-sla.scheduler'
import { OrderTransitionService } from './order-transition.service'
import { OrderWorkflowController } from './order-workflow.controller'
import { OrderWorkflowService } from './order-workflow.service'
import { LeadImportController } from './lead-import.controller'
import { LeadImportPurgeCron } from './lead-import-purge.cron'
import { LeadImportService } from './lead-import.service'
import { OrdersController } from './orders.controller'
import { OrdersEventsService } from './orders-events.service'
import { OrdersService } from './orders.service'

@Module({
  imports: [
    forwardRef(() => InventoryModule),
    forwardRef(() => ShippingModule),
    SalesChannelsModule,
    ActivityModule,
    forwardRef(() => ConfirmationModule),
  ],
  controllers: [LeadImportController, OrdersController, OrderWorkflowController],
  providers: [
    OrderChangeHooks,
    OrdersService,
    LeadImportService,
    LeadImportPurgeCron,
    OrdersEventsService,
    OrderTransitionService,
    OrderOutboxService,
    OrderSlaScheduler,
    OrderWorkflowService,
    OrderLineBackfillService,
    OrderLookupService,
    OrderUnblockService,
  ],
  exports: [
    OrderChangeHooks,
    OrdersService,
    OrdersEventsService,
    OrderTransitionService,
    OrderOutboxService,
    OrderSlaScheduler,
    OrderWorkflowService,
    OrderLineBackfillService,
    OrderLookupService,
    OrderUnblockService,
  ],
})
export class OrdersModule {}
