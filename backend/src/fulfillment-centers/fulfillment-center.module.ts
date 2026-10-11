import { Module } from '@nestjs/common'

import { PrismaModule } from '../prisma/prisma.module'

import { ShipperFulfillmentCenterAdapter } from './adapters/shipper-fulfillment-center.adapter'
import { FulfillmentCenterDispatchService } from './fulfillment-center-dispatch.service'
import { FulfillmentCenterRegistry } from './fulfillment-center.registry'
import { MeFulfillmentPartnerCredentialsController } from './me-fulfillment-partner-credentials.controller'
import { UserFulfillmentPartnerCredentialsService } from './user-fulfillment-partner-credentials.service'

@Module({
  imports: [PrismaModule],
  controllers: [MeFulfillmentPartnerCredentialsController],
  providers: [
    ShipperFulfillmentCenterAdapter,
    FulfillmentCenterRegistry,
    FulfillmentCenterDispatchService,
    UserFulfillmentPartnerCredentialsService,
  ],
  exports: [
    FulfillmentCenterDispatchService,
    FulfillmentCenterRegistry,
    UserFulfillmentPartnerCredentialsService,
  ],
})
export class FulfillmentCentersModule {}
