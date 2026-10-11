import { Module } from '@nestjs/common'

import { DeveloperApiModule } from '../developer-api/developer-api.module'
import { FulfillmentCentersModule } from '../fulfillment-centers/fulfillment-center.module'

import { AppSettingsController } from './app-settings.controller'
import { AppSettingsService } from './app-settings.service'

@Module({
  imports: [FulfillmentCentersModule, DeveloperApiModule],
  controllers: [AppSettingsController],
  providers: [AppSettingsService],
  exports: [AppSettingsService],
})
export class AppSettingsModule {}
