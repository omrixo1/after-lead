import { Module, forwardRef } from '@nestjs/common'

import { FulfillmentModule } from '../fulfillment/fulfillment.module'
import { InventoryModule } from '../inventory/inventory.module'
import { OrdersModule } from '../orders/orders.module'
import { AgentScoreService } from './agent-score.service'
import { AssignmentService } from './assignment.service'
import { BackupRerouteService } from './backup-reroute.service'
import { ConfirmationClaimService } from './confirmation-claim.service'
import { ConfirmationPresenceCron } from './confirmation-presence.cron'
import { ConfirmationController } from './confirmation.controller'
import { ConfirmationQueueEventsService } from './confirmation-queue-events.service'
import { ConfirmationService } from './confirmation.service'
import { ConfirmationSupervisorService } from './confirmation-supervisor.service'
import { UpsellPointsController } from './upsell-points.controller'
import { UpsellPointsService } from './upsell-points.service'

@Module({
  imports: [
    forwardRef(() => InventoryModule),
    forwardRef(() => OrdersModule),
    forwardRef(() => FulfillmentModule),
  ],
  controllers: [ConfirmationController, UpsellPointsController],
  providers: [
    ConfirmationService,
    ConfirmationClaimService,
    ConfirmationPresenceCron,
    ConfirmationSupervisorService,
    ConfirmationQueueEventsService,
    AssignmentService,
    BackupRerouteService,
    AgentScoreService,
    UpsellPointsService,
  ],
  exports: [
    ConfirmationService,
    ConfirmationQueueEventsService,
    AssignmentService,
    AgentScoreService,
    UpsellPointsService,
  ],
})
export class ConfirmationModule {}