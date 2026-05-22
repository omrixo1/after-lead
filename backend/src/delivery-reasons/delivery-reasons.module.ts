import { Module } from '@nestjs/common'

import { DeliveryReasonsController } from './delivery-reasons.controller'
import { DeliveryReasonsService } from './delivery-reasons.service'

@Module({
  controllers: [DeliveryReasonsController],
  providers: [DeliveryReasonsService],
})
export class DeliveryReasonsModule {}
