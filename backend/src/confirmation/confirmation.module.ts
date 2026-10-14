import { Module, forwardRef } from '@nestjs/common'

import { InventoryModule } from '../inventory/inventory.module'
import { ConfirmationController } from './confirmation.controller'
import { ConfirmationQueueEventsService } from './confirmation-queue-events.service'
import { ConfirmationService } from './confirmation.service'

@Module({
  imports: [forwardRef(() => InventoryModule)],
  controllers: [ConfirmationController],
  providers: [ConfirmationService, ConfirmationQueueEventsService],
  exports: [ConfirmationService, ConfirmationQueueEventsService],
})
export class ConfirmationModule {}
