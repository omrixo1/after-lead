import { Module } from '@nestjs/common'

import { ChannelsModule } from '../channels/channels.module'

import { PrestaShopController } from './prestashop.controller'
import { PrestaShopService } from './prestashop.service'

@Module({
  imports: [ChannelsModule],
  controllers: [PrestaShopController],
  providers: [PrestaShopService],
  exports: [PrestaShopService],
})
export class PrestaShopModule {}
