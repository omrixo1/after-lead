import { Module, forwardRef } from '@nestjs/common'

import { InventoryModule } from '../inventory/inventory.module'
import { OrdersModule } from '../orders/orders.module'
import { ConfirmationClaimService } from './confirmation-claim.service'
import { ConfirmationController } from './confirmation.controller'
import { ConfirmationQueueEventsService } from './confirmation-queue-events.service'
import { ConfirmationService } from './confirmation.service'
import { ConfirmationSupervisorService } from './confirmation-supervisor.service'

@Module({
  imports: [forwardRef(() => InventoryModule), forwardRef(() => OrdersModule)],
  controllers: [ConfirmationController],
  providers: [
    ConfirmationService,
    ConfirmationClaimService,
    ConfirmationSupervisorService,
    ConfirmationQueueEventsService,
  ],
  exports: [ConfirmationService, ConfirmationQueueEventsService],
})
export class ConfirmationModule {}