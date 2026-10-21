import { forwardRef, Module } from '@nestjs/common'

import { AppsModule } from '../apps/apps.module'
import { SalesChannelsController } from './sales-channels.controller'
import { SalesChannelsService } from './sales-channels.service'

@Module({
  // forwardRef : AppsModule importe aussi SalesChannelsModule (ingestion).
  imports: [forwardRef(() => AppsModule)],
  controllers: [SalesChannelsController],
  providers: [SalesChannelsService],
  exports: [SalesChannelsService],
})
export class SalesChannelsModule {}
