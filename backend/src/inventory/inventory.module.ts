import { Module, forwardRef } from '@nestjs/common'

import { AppSettingsModule } from '../app-settings/app-settings.module'
import { ChannelsModule } from '../channels/channels.module'

import { InventoryController } from './inventory.controller'
import { InventoryService } from './inventory.service'

@Module({
  imports: [AppSettingsModule, forwardRef(() => ChannelsModule)],
  controllers: [InventoryController],
  providers: [InventoryService],
  exports: [InventoryService],
})
export class InventoryModule {}
