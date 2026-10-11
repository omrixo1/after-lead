import { Module } from '@nestjs/common'

import { AppSettingsModule } from '../app-settings/app-settings.module'

import { InventoryController } from './inventory.controller'
import { InventoryService } from './inventory.service'

@Module({
  imports: [AppSettingsModule],
  controllers: [InventoryController],
  providers: [InventoryService],
  exports: [InventoryService],
})
export class InventoryModule {}
